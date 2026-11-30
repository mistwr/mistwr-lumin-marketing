import { z } from 'zod';
import { askJSON, generateImage, speak } from '../ai';
import { brandContext } from '../dna';
import { db } from '../supabase/admin';
import { mirror, upload, rid } from '../storage';
import { pageText } from '../scrape';
import { loadBrand } from './image';
import type { Product, Ref } from '../types';

/*
 * Vídeo: a API Sora da OpenAI foi encerrada em set/2026, por isso o vídeo usa a fila do fal.ai
 * (Kling, Veo, Wan, Seedance… escolhes o modelo por variável de ambiente).
 * O roteiro, a imagem inicial e a voz continuam na OpenAI.
 */
const FAL = 'https://queue.fal.run';
const I2V = () => process.env.FAL_I2V_MODEL || 'fal-ai/kling-video/v2.1/standard/image-to-video';
const T2V = () => process.env.FAL_T2V_MODEL || 'fal-ai/kling-video/v2.1/standard/text-to-video';
const MERGE = () => process.env.FAL_MERGE_MODEL || 'fal-ai/ffmpeg-api/merge-audio-video';
const NATIVE_AUDIO = () => process.env.FAL_NATIVE_AUDIO === 'true';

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

  const s = await askJSON({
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
    copy: { hook: s.hook, voiceover: s.voiceover, start_frame_prompt: s.start_frame_prompt, motion_prompt: s.motion_prompt, seconds: opts.seconds ?? 5, start_image: opts.imageUrl ?? null, stage: 'start' },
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
    const speech = NATIVE_AUDIO() ? ` The person says in ${a.language}: "${copy.voiceover}"` : '';
    const job = await falSubmit(I2V(), {
      prompt: `${copy.motion_prompt}${speech}`,
      image_url: start,
      duration: String(copy.seconds ?? 5),
      aspect_ratio: '9:16',
    });
    await db().from('assets').update({ copy: { ...copy, start_image: start, stage: 'submitted', fal: job }, media: [] }).eq('id', assetId);
    return { retryInSec: 45 };
  }

  if (copy.stage === 'submitted') {
    const r = await falPoll(copy.fal);
    if (!r.done) return { retryInSec: 30 };
    if (!NATIVE_AUDIO() && copy.voiceover) {
      const mp3 = await speak(copy.voiceover);
      const audio = await upload(`${brand.id}/vo-${rid()}.mp3`, mp3, 'audio/mpeg');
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
    const job = await falSubmit(T2V(), { prompt: copy.motion_prompt, duration: String(copy.seconds ?? 5), aspect_ratio: '9:16' });
    await db().from('assets').update({ copy: { ...copy, stage: 'submitted', fal: job } }).eq('id', assetId);
    return { retryInSec: 45 };
  }
  return {};
}
