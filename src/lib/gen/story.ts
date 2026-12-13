import { z } from 'zod';
import { askJSON } from '../ai';
import { brandContext } from '../dna';
import { db } from '../supabase/admin';
import { mirror, rid } from '../storage';
import { falSubmit, falPollAll, falPoll, voiceUrl, IMAGE_PRO, IMAGE_EDIT, MERGE_AV, MERGE_VIDEOS, type FalJob } from '../fal';
import { loadBrand } from './image';
import { ENGINES } from './video';
import type { Product } from '../types';

/*
 * Anúncio em vídeo com várias cenas — o pipeline do LUMIN AI Studio (Drama IA) adaptado a marketing:
 * guião → ator com cara fixa (Nano Banana Pro) → frames de cada cena com o MESMO ator + produto + logo (Nano Banana Pro Edit)
 * → cada cena em vídeo (motor à escolha) → voz por cena (ElevenLabs/OpenAI, ou nativa do motor) → montagem final.
 */

const Board = z.object({
  title: z.string(),
  caption: z.string(),
  hashtags: z.array(z.string()),
  actor: z.object({ name: z.string(), look: z.string().describe('inglês: aparência física detalhada e roupa, fotografia realista') }),
  style: z.string().describe('inglês: estilo visual comum a todas as cenas (luz, lente, paleta com as cores da marca)'),
  scenes: z.array(z.object({
    title: z.string(),
    frame_prompt: z.string().describe('inglês: composição da primeira imagem da cena, o ator e o produto'),
    motion_prompt: z.string().describe('inglês: ação e movimento de câmara'),
    voiceover: z.string().describe('fala desta cena, 6-16 palavras'),
    show_product: z.boolean(),
  })).min(2).max(8),
});

export async function createStoryAd(opts: {
  brandId: string; idea?: string | null; productId?: string | null; scenes?: number; engine?: string | null;
  language?: string; voice?: string | null; actor?: string | null; seconds?: number;
}) {
  const brand = await loadBrand(opts.brandId);
  const product = opts.productId ? (await db().from('products').select('*').eq('id', opts.productId).single()).data as Product : null;
  const lang = opts.language ?? brand.languages?.[0] ?? 'pt-PT';
  const n = Math.max(2, Math.min(8, opts.scenes ?? 4));
  const b = await askJSON({ skills: ['ad-creative', 'video', 'marketing-psychology'],
    schema: Board,
    system: 'És realizador de anúncios de performance. Escreves anúncios curtos em várias cenas, com o mesmo protagonista do princípio ao fim: gancho na cena 1, problema, produto como solução, prova e CTA na última cena.',
    user: [
      brandContext(brand),
      product ? `PRODUTO: ${product.name}${product.price ? ` (${product.price}€)` : ''} — ${product.description ?? ''}` : '',
      opts.idea ? `IDEIA: ${opts.idea}` : '',
      opts.actor ? `PROTAGONISTA: ${opts.actor}` : '',
      `Cenas: ${n} (cada uma com ${opts.seconds ?? 5}s). Língua da voz e da legenda: ${lang}.`,
      'Devolve {title, caption, hashtags, actor:{name, look}, style, scenes:[{title, frame_prompt, motion_prompt, voiceover, show_product}]}.',
    ].filter(Boolean).join('\n\n'),
  });
  const { data } = await db().from('assets').insert({
    brand_id: brand.id, kind: 'video', status: 'generating', method: 'story', title: b.title, caption: b.caption,
    hashtags: b.hashtags.map((h) => h.replace(/^#?/, '#')), language: lang, aspect: 'story', product_id: product?.id ?? null,
    prompt: b.style,
    copy: { stage: 'actor', board: b, engine: opts.engine ?? process.env.FAL_VIDEO_ENGINE ?? 'wan', voice: opts.voice ?? 'Aria', seconds: opts.seconds ?? 5, voiceover: b.scenes.map((s) => s.voiceover).join(' ') },
  }).select('id').single();
  return data!.id as string;
}

const save = (id: string, copy: Record<string, unknown>, extra: Record<string, unknown> = {}) => db().from('assets').update({ copy, ...extra }).eq('id', id);

/** Máquina de estados. Cada passo submete jobs ao fal.ai e volta quando estão prontos. */
export async function advanceStory(assetId: string): Promise<{ retryInSec?: number }> {
  const { data: a } = await db().from('assets').select('*').eq('id', assetId).single();
  if (!a) throw new Error('Asset não existe');
  const brand = await loadBrand(a.brand_id);
  const c = { ...(a.copy ?? {}) } as Record<string, any>;
  const board = c.board as z.infer<typeof Board>;
  const scenes = board.scenes;
  const eng = ENGINES[c.engine] ?? ENGINES.wan;
  const product = a.product_id ? (await db().from('products').select('image_url').eq('id', a.product_id).single()).data : null;
  const logo = brand.logo_url && !brand.logo_url.endsWith('.svg') ? brand.logo_url : null;

  switch (c.stage) {
    // 1) ator: um retrato de referência que fixa a cara para todas as cenas
    case 'actor': {
      const job = await falSubmit(IMAGE_PRO(), { prompt: `Photorealistic portrait reference of the lead actor, ${board.actor.look}. Neutral background, soft light, sharp face, upper body, looking at camera. ${board.style}`, num_images: 1, aspect_ratio: '9:16', resolution: '1K', output_format: 'png' });
      await save(assetId, { ...c, stage: 'actor_wait', jobs: [job] });
      return { retryInSec: 20 };
    }
    case 'actor_wait': {
      const url = await falPoll(c.jobs[0]);
      if (!url) return { retryInSec: 15 };
      const actor = await mirror(url, `${brand.id}/actor-${rid()}.png`);
      await save(assetId, { ...c, stage: 'frames', actor_image: actor, jobs: [] });
      return { retryInSec: 1 };
    }
    // 2) frames: o MESMO ator (+ produto + logo) em cada cena
    case 'frames': {
      const jobs: FalJob[] = [];
      for (const s of scenes) {
        const refs = [c.actor_image, s.show_product && product?.image_url, s.show_product && logo].filter(Boolean) as string[];
        jobs.push(await falSubmit(IMAGE_EDIT(), {
          prompt: `${s.frame_prompt}. The person is EXACTLY the actor from image 1 (same face, hair, body, outfit).${s.show_product && product?.image_url ? ' The product is EXACTLY the one in image 2, keep label and shape.' : ''}${s.show_product && logo ? ' Place the brand logo from the last image small and legible.' : ''} Vertical 9:16, photorealistic, no text overlays. ${board.style}`,
          image_urls: refs, num_images: 1, aspect_ratio: '9:16', resolution: '1K', output_format: 'png',
        }));
      }
      await save(assetId, { ...c, stage: 'frames_wait', jobs, frames: [] });
      return { retryInSec: 25 };
    }
    case 'frames_wait': {
      const r = await falPollAll(c.jobs, c.frames ?? []);
      if (!r.ready) { await save(assetId, { ...c, frames: r.urls }); return { retryInSec: 15 }; }
      await save(assetId, { ...c, stage: 'clips', frames: r.urls, jobs: [] }, { media: [] });
      return { retryInSec: 1 };
    }
    // 3) clips: cada cena em vídeo (voz nativa se o motor tiver som)
    case 'clips': {
      const jobs: FalJob[] = [];
      for (let i = 0; i < scenes.length; i++) {
        const s = scenes[i];
        const speech = eng.audio ? ` The actor says in ${a.language}, clearly: "${s.voiceover}"` : '';
        jobs.push(await falSubmit(eng.i2v, eng.build('i2v', { prompt: `${s.motion_prompt}${speech}`, image_url: c.frames[i], seconds: Number(c.seconds ?? 5), audio: eng.audio })));
      }
      await save(assetId, { ...c, stage: 'clips_wait', jobs, raw: [] });
      return { retryInSec: 60 };
    }
    case 'clips_wait': {
      const r = await falPollAll(c.jobs, c.raw ?? []);
      if (!r.ready) { await save(assetId, { ...c, raw: r.urls }); return { retryInSec: 30 }; }
      // raw = clips sem voz extra (nunca se junta voz duas vezes); clips = versão final de cada cena
      await save(assetId, { ...c, stage: eng.audio ? 'final' : 'voices', raw: r.urls, clips: r.urls, jobs: [] });
      return { retryInSec: 1 };
    }
    // 4) vozes por cena (ElevenLabs/OpenAI) e junção com cada clip
    case 'voices': {
      const jobs: FalJob[] = [];
      for (let i = 0; i < scenes.length; i++) {
        const audio = await voiceUrl(scenes[i].voiceover, brand.id, c.voice);
        jobs.push(await falSubmit(MERGE_AV(), { video_url: c.raw[i], audio_url: audio, start_offset: 0 }));
      }
      await save(assetId, { ...c, stage: 'voices_wait', jobs, voiced: [] });
      return { retryInSec: 20 };
    }
    case 'voices_wait': {
      let r;
      try { r = await falPollAll(c.jobs, c.voiced ?? []); }
      catch { r = { urls: c.raw, ready: true }; } // se a junção falhar, segue sem voz
      if (!r.ready) { await save(assetId, { ...c, voiced: r.urls }); return { retryInSec: 15 }; }
      await save(assetId, { ...c, stage: 'final', clips: r.urls, jobs: [] });
      return { retryInSec: 1 };
    }
    // 5) montagem final
    case 'final': {
      if (c.clips.length === 1) {
        const url = await mirror(c.clips[0], `${brand.id}/story-${rid()}.mp4`);
        await save(assetId, { ...c, stage: 'done' }, { media: [url], status: 'ready' });
        return {};
      }
      const job = await falSubmit(MERGE_VIDEOS(), { video_urls: c.clips });
      await save(assetId, { ...c, stage: 'final_wait', jobs: [job] });
      return { retryInSec: 20 };
    }
    case 'final_wait': {
      const url = await falPoll(c.jobs[0]);
      if (!url) return { retryInSec: 15 };
      const final = await mirror(url, `${brand.id}/story-${rid()}.mp4`);
      await save(assetId, { ...c, stage: 'done', final }, { media: [final], status: 'ready' });
      return {};
    }
  }
  return {};
}

/** Refaz só uma cena (frame + clip) e volta a montar — como "regenerar cena" no Studio. */
export async function redoScene(assetId: string, index: number, newMotion?: string) {
  const { data: a } = await db().from('assets').select('copy').eq('id', assetId).single();
  const c = { ...(a?.copy ?? {}) } as Record<string, any>;
  if (!c.board?.scenes?.[index]) throw new Error('Cena não existe');
  if (newMotion) c.board.scenes[index].motion_prompt = newMotion;
  const frames = [...(c.frames ?? [])];
  const raw = [...(c.raw ?? c.clips ?? [])];
  raw[index] = null;
  // volta a gerar só o clip desta cena, os outros ficam
  const eng = ENGINES[c.engine] ?? ENGINES.wan;
  const s = c.board.scenes[index];
  const speech = eng.audio ? ` The actor says clearly: "${s.voiceover}"` : '';
  const jobs = raw.map(() => null) as (FalJob | null)[];
  jobs[index] = await falSubmit(eng.i2v, eng.build('i2v', { prompt: `${s.motion_prompt}${speech}`, image_url: frames[index], seconds: Number(c.seconds ?? 5), audio: eng.audio }));
  await db().from('assets').update({ status: 'generating', copy: { ...c, stage: 'clips_wait', jobs, raw } }).eq('id', assetId);
}
