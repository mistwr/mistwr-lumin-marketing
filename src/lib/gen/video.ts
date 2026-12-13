import { z } from 'zod';
import { askJSON, generateImage } from '../ai';
import { voiceUrl, falSubmit as falQueue, GROK_EDIT, GROK_EXTEND } from '../fal';
import { advanceStory } from './story';
import { brandContext } from '../dna';
import { db } from '../supabase/admin';
import { mirror, upload, rid } from '../storage';
import { pageText } from '../scrape';
import { loadBrand } from './image';
import type { Product, Ref } from '../types';

/*
 * Vídeo pela fila do fal.ai — os mesmos motores do LUMIN AI Studio (mistwr/videoteste, netlify/functions/_lib.mjs),
 * tudo com uma só FAL_KEY. A API Sora da OpenAI foi encerrada em set/2026.
 * Predefinido: Wan 2.2 (open source, Apache 2.0). O roteiro, a imagem inicial e a voz vêm da OpenAI.
 */
const FAL = 'https://queue.fal.run';
const MERGE = () => process.env.FAL_MERGE_MODEL || 'fal-ai/ffmpeg-api/merge-audio-video';
const S2V = () => process.env.FAL_S2V_MODEL || 'fal-ai/wan/v2.2-14b/speech-to-video'; // UGC com lábios sincronizados
const RES = () => (process.env.FAL_VIDEO_RESOLUTION as '480p' | '580p' | '720p') || '720p';
const NEGATIVE = 'blurry, distorted hands, extra fingers, warped text, watermark, logo artifacts, flicker, low quality';
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, Math.round(Number(n) || a)));

type In = { prompt: string; image_url?: string; seconds: number; audio?: boolean };
type Engine = { label: string; audio: boolean; i2v: string; t2v: string; build: (kind: 'i2v' | 't2v', o: In) => Record<string, unknown> };

/** audio = o modelo gera som/voz nativos (dispensa TTS + junção). */
export const ENGINES: Record<string, Engine> = {
  wan: {
    label: 'Wan 2.2 (open source)', audio: false,
    i2v: 'fal-ai/wan/v2.2-a14b/image-to-video', t2v: 'fal-ai/wan/v2.2-a14b/text-to-video',
    build: (k, o) => ({ prompt: o.prompt, ...(k === 'i2v' ? { image_url: o.image_url } : {}), num_frames: clamp(o.seconds * 16 + 1, 17, 161), frames_per_second: 16, resolution: RES(), aspect_ratio: '9:16', negative_prompt: NEGATIVE, video_quality: 'high' }),
  },
  ltx: {
    label: 'LTX-2.3 Fast (open source, som nativo)', audio: true,
    i2v: 'fal-ai/ltx-2.3/image-to-video/fast', t2v: 'fal-ai/ltx-2.3/text-to-video/fast',
    build: (k, o) => ({ prompt: o.prompt, ...(k === 'i2v' ? { image_url: o.image_url } : { aspect_ratio: '9:16' }), duration: [6, 8, 10].reduce((b, x) => (Math.abs(x - o.seconds) < Math.abs(b - o.seconds) ? x : b), 6), resolution: '1080p', generate_audio: !!o.audio }),
  },
  grok: {
    label: 'Grok Imagine 1.5 Lite (barato, som nativo)', audio: true,
    i2v: 'xai/grok-imagine-video/v1.5/lite/image-to-video', t2v: 'xai/grok-imagine-video/v1.5/lite/text-to-video',
    build: (k, o) => ({ prompt: o.prompt, ...(k === 'i2v' ? { image_url: o.image_url } : { aspect_ratio: '9:16' }), duration: clamp(o.seconds, 3, 15), resolution: '720p' }),
  },
  'kling-std': {
    label: 'Kling 3.0 Standard', audio: true,
    i2v: 'fal-ai/kling-video/v3/standard/image-to-video', t2v: 'fal-ai/kling-video/v3/standard/text-to-video',
    build: (k, o) => ({ prompt: o.prompt, ...(k === 'i2v' ? { start_image_url: o.image_url } : { aspect_ratio: '9:16' }), duration: String(clamp(o.seconds, 3, 15)), generate_audio: !!o.audio }),
  },
  'kling-pro': {
    label: 'Kling 3.0 Pro (topo)', audio: true,
    i2v: 'fal-ai/kling-video/v3/pro/image-to-video', t2v: 'fal-ai/kling-video/v3/pro/text-to-video',
    build: (k, o) => ({ prompt: o.prompt, ...(k === 'i2v' ? { start_image_url: o.image_url } : { aspect_ratio: '9:16' }), duration: String(clamp(o.seconds, 3, 15)), generate_audio: !!o.audio, negative_prompt: 'blur, distort, low quality, watermark, text' }),
  },
  veo: {
    label: 'Veo 3.1 Fast (Google, 8s)', audio: true,
    i2v: 'fal-ai/veo3.1/fast/image-to-video', t2v: 'fal-ai/veo3.1/fast',
    build: (k, o) => ({ prompt: o.prompt, ...(k === 'i2v' ? { image_url: o.image_url } : { aspect_ratio: '9:16' }), duration: '8s', generate_audio: !!o.audio, resolution: '720p' }),
  },
};
const engineOf = (key?: string | null) => ENGINES[key ?? ''] ?? ENGINES[process.env.FAL_VIDEO_ENGINE ?? 'wan'] ?? ENGINES.wan;

async function falSubmit(model: string, input: Record<string, unknown>) {
  if (!process.env.FAL_KEY) throw new Error('Falta FAL_KEY para gerar vídeo');
  const r = await fetch(`${FAL}/${model}`, {
    method: 'POST',
    headers: { authorization: `Key ${process.env.FAL_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  const j = await r.json();
  if (!r.ok) throw new Error('fal.ai: ' + JSON.stringify(j).slice(0, 300));
  return { status_url: j.status_url as string, response_url: j.response_url as string };
}

async function falPoll(job: { status_url: string; response_url: string }) {
  const h = { authorization: `Key ${process.env.FAL_KEY}` };
  const s = await (await fetch(job.status_url, { headers: h })).json();
  if (s.status === 'COMPLETED') {
    const out = await (await fetch(job.response_url, { headers: h })).json();
    const url = out?.video?.url ?? out?.output?.video?.url ?? out?.url;
    if (!url) throw new Error('fal.ai sem vídeo: ' + JSON.stringify(out).slice(0, 200));
    return { done: true as const, url: url as string };
  }
  if (s.status === 'FAILED' || s.error) throw new Error('Vídeo falhou: ' + JSON.stringify(s).slice(0, 200));
  return { done: false as const };
}

const Script = z.object({
  title: z.string(),
  caption: z.string(),
  hashtags: z.array(z.string()),
  hook: z.string(),
  voiceover: z.string().describe('texto falado, 10-25 palavras, natural'),
  start_frame_prompt: z.string().describe('inglês: primeira imagem do vídeo, vertical, com produto e cores da marca'),
  motion_prompt: z.string().describe('inglês: movimento de câmara e ação durante o vídeo'),
});

export type VideoMethod = 'create' | 'image_to_video' | 'url' | 'ugc' | 'clone' | 'variation' | 'translate';

export async function createVideoAsset(opts: {
  brandId: string;
  method: VideoMethod;
  idea?: string | null;
  productId?: string | null;
  refId?: string | null;
  imageUrl?: string | null;   // image_to_video
  sourceUrl?: string | null;  // url → vídeo
  parentId?: string | null;   // variação / tradução
  language?: string;
  actor?: string | null;      // UGC: descrição do ator
  seconds?: number;
  engine?: string | null;    // wan | ltx | grok | kling-std | kling-pro | veo
  voice?: string | null;     // voz ElevenLabs (Aria, Roger…) ou OpenAI (alloy, nova…)
}) {
  const brand = await loadBrand(opts.brandId);
  const product = opts.productId ? (await db().from('products').select('*').eq('id', opts.productId).single()).data as Product : null;
  const ref = opts.refId ? (await db().from('refs').select('*').eq('id', opts.refId).single()).data as Ref : null;
  const parent = opts.parentId ? (await db().from('assets').select('*').eq('id', opts.parentId).single()).data : null;
  const lang = opts.language ?? parent?.language ?? brand.languages?.[0] ?? 'pt-PT';
  let source = '';
  if (opts.sourceUrl) { const p = await pageText(opts.sourceUrl); source = `${p.title}\n${p.text}`; }

  const style = opts.method === 'ugc'
    ? `Estilo UGC: uma pessoa real (${opts.actor || 'adulto simpático, 25-40 anos'}) a falar para a câmara do telemóvel, luz natural, casa real, segura o produto. A voz é dela, na primeira pessoa.`
    : 'Estilo anúncio curto para Reels/TikTok: gancho nos 2 primeiros segundos, movimento de câmara dinâmico, produto em destaque.';

  const s = await askJSON({ skills: ['ad-creative', 'video'],
    schema: Script,
    system: 'És realizador de anúncios curtos de performance para Reels e TikTok. Roteiros curtos, gancho forte, uma única cena contínua (o modelo de vídeo gera 5-10s).',
    user: [
      brandContext(brand),
      product ? `PRODUTO: ${product.name} ${product.price ? `(${product.price}€)` : ''} — ${product.description ?? ''}` : '',
      ref ? `ESTRUTURA DE REFERÊNCIA: ${ref.blueprint}` : '',
      parent ? `BASEADO NO VÍDEO: "${parent.title}" — roteiro original: ${parent.copy?.voiceover ?? ''}. ${opts.method === 'translate' ? 'Mantém tudo igual, só muda a língua.' : 'Cria uma variação com outro gancho e outro enquadramento.'}` : '',
      source ? `CONTEÚDO DE ORIGEM: ${source.slice(0, 4000)}` : '',
      opts.idea ? `IDEIA DO CLIENTE: ${opts.idea}` : '',
      style,
      `Língua da voz e legenda: ${lang}. Devolve {title, caption, hashtags, hook, voiceover, start_frame_prompt, motion_prompt}.`,
    ].filter(Boolean).join('\n\n'),
  });

  const { data } = await db().from('assets').insert({
    brand_id: brand.id, kind: 'video', status: 'generating', method: opts.method,
    title: s.title, caption: s.caption, hashtags: s.hashtags.map((h) => h.replace(/^#?/, '#')),
    copy: { hook: s.hook, voiceover: s.voiceover, start_frame_prompt: s.start_frame_prompt, motion_prompt: s.motion_prompt, seconds: opts.seconds ?? 5, start_image: opts.imageUrl ?? null, stage: 'start', engine: opts.engine ?? parent?.copy?.engine ?? process.env.FAL_VIDEO_ENGINE ?? 'wan', voice: opts.voice ?? parent?.copy?.voice ?? null },
    prompt: s.motion_prompt, language: lang, aspect: 'story', product_id: product?.id ?? null, ref_id: ref?.id ?? null, parent_id: parent?.id ?? null,
  }).select('id').single();
  return data!.id as string;
}

/**
 * Máquina de estados do vídeo. Devolve `retryInSec` quando é preciso voltar mais tarde.
 * start → (imagem inicial) → submitted → (vídeo pronto) → merge? → ready
 */
export async function advanceVideo(assetId: string): Promise<{ retryInSec?: number }> {
  const { data: a } = await db().from('assets').select('*').eq('id', assetId).single();
  if (!a) throw new Error('Asset não existe');
  if (a.method === 'story') return advanceStory(assetId);
  const copy = { ...(a.copy ?? {}) } as Record<string, any>;
  const brand = await loadBrand(a.brand_id);

  if (copy.stage === 'start') {
    let start = copy.start_image as string | null;
    if (!start) {
      const imgs: string[] = [];
      if (a.product_id) {
        const { data: p } = await db().from('products').select('image_url').eq('id', a.product_id).single();
        if (p?.image_url) imgs.push(p.image_url);
      }
      const buf = await generateImage({
        prompt: `${copy.start_frame_prompt}\nVertical 9:16 photo, realistic, no text overlays. Brand colors: ${brand.colors.join(', ')}.${imgs.length ? ' Keep the product identical to the provided product photo.' : ''}`,
        aspect: 'story', images: imgs,
      });
      start = await upload(`${brand.id}/vframe-${rid()}.png`, buf, 'image/png');
    }
    const seconds = Number(copy.seconds ?? 5);
    const eng = engineOf(copy.engine);
    // UGC num motor sem voz (Wan): voz OpenAI primeiro → speech-to-video com lábios sincronizados
    if (a.method === 'ugc' && copy.voiceover && !eng.audio) {
      const audio = await voiceUrl(copy.voiceover, brand.id, copy.voice);
      const job = await falSubmit(S2V(), { prompt: `${copy.motion_prompt} The person speaks naturally to the phone camera.`, image_url: start, audio_url: audio, num_frames: clamp(Math.round((seconds * 16) / 4) * 4, 40, 120), frames_per_second: 16, resolution: RES(), negative_prompt: NEGATIVE });
      await db().from('assets').update({ copy: { ...copy, start_image: start, audio, stage: 'submitted', has_audio: true, fal: job }, media: [] }).eq('id', assetId);
      return { retryInSec: 60 };
    }
    // motores com som nativo: a fala vai no prompt e o próprio modelo gera a voz
    const speech = eng.audio && copy.voiceover ? ` The person says in ${a.language}, clearly: "${copy.voiceover}"` : '';
    const job = await falSubmit(eng.i2v, eng.build('i2v', { prompt: `${copy.motion_prompt}${speech}`, image_url: start, seconds, audio: eng.audio }));
    await db().from('assets').update({ copy: { ...copy, start_image: start, stage: 'submitted', has_audio: eng.audio, fal: job }, media: [] }).eq('id', assetId);
    return { retryInSec: 45 };
  }

  if (copy.stage === 'submitted') {
    const r = await falPoll(copy.fal);
    if (!r.done) return { retryInSec: 30 };
    if (!copy.has_audio && copy.voiceover) {
      const audio = await voiceUrl(copy.voiceover, brand.id, copy.voice);
      const merge = await falSubmit(MERGE(), { video_url: r.url, audio_url: audio });
      await db().from('assets').update({ copy: { ...copy, stage: 'merging', fal: merge, raw_video: r.url, audio } }).eq('id', assetId);
      return { retryInSec: 20 };
    }
    const url = await mirror(r.url, `${brand.id}/vid-${rid()}.mp4`);
    await db().from('assets').update({ media: [url], status: 'ready', copy: { ...copy, stage: 'done' } }).eq('id', assetId);
    return {};
  }

  if (copy.stage === 'merging') {
    try {
      const r = await falPoll(copy.fal);
      if (!r.done) return { retryInSec: 20 };
      const url = await mirror(r.url, `${brand.id}/vid-${rid()}.mp4`);
      await db().from('assets').update({ media: [url], status: 'ready', copy: { ...copy, stage: 'done' } }).eq('id', assetId);
    } catch {
      // se a junção falhar, entrega o vídeo sem voz
      const url = await mirror(copy.raw_video, `${brand.id}/vid-${rid()}.mp4`);
      await db().from('assets').update({ media: [url], status: 'ready', copy: { ...copy, stage: 'done', note: 'sem voz' } }).eq('id', assetId);
    }
    return {};
  }

  // texto → vídeo puro (sem imagem inicial)
  if (copy.stage === 't2v') {
    const eng = engineOf(copy.engine);
    const job = await falSubmit(eng.t2v, eng.build('t2v', { prompt: copy.motion_prompt, seconds: Number(copy.seconds ?? 5), audio: eng.audio }));
    await db().from('assets').update({ copy: { ...copy, stage: 'submitted', has_audio: eng.audio, fal: job } }).eq('id', assetId);
    return { retryInSec: 45 };
  }
  return {};
}

/** Editar (instrução) ou prolongar um vídeo existente com o Grok Imagine — como no Studio. */
export async function editOrExtendVideo(opts: { assetId: string; mode: 'edit' | 'extend'; instruction: string; seconds?: number }) {
  const { data: a } = await db().from('assets').select('*').eq('id', opts.assetId).single();
  if (!a?.media?.[0]) throw new Error('O vídeo original ainda não está pronto');
  const job = opts.mode === 'edit'
    ? await falQueue(GROK_EDIT, { prompt: opts.instruction.slice(0, 2500), video_url: a.media[0], resolution: 'auto' })
    : await falQueue(GROK_EXTEND, { prompt: opts.instruction.slice(0, 2500), video_url: a.media[0], duration: Math.max(2, Math.min(10, Math.round(opts.seconds ?? 6))) });
  const { data } = await db().from('assets').insert({
    brand_id: a.brand_id, kind: 'video', status: 'generating', method: opts.mode === 'edit' ? 'edit' : 'extend', parent_id: a.id,
    title: a.title, caption: a.caption, hashtags: a.hashtags, language: a.language, aspect: a.aspect, angle: a.angle, product_id: a.product_id,
    copy: { ...(a.copy ?? {}), stage: 'submitted', has_audio: true, fal: job, instruction: opts.instruction },
    prompt: opts.instruction,
  }).select('id').single();
  return data!.id as string;
}
