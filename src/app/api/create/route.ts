import { handle, body, requireBrand, kick, HttpError } from '@/lib/api';
import { db } from '@/lib/supabase/admin';
import { enqueue, type JobType } from '@/lib/jobs';

/**
 * Ponto único de criação. `type`:
 * image (create | clone | url) · carousel · variations · translate_image · edit_image
 * video (create | image_to_video | url | ugc | clone | variation | translate)
 * email (create | swipe | variation | clone | url | translate) · blog (create | from_post | variation | url | translate)
 */
export const POST = handle(async (req: Request) => {
  const b = await body(req);
  const { brand } = await requireBrand();
  const ctx = { brandId: brand.id, orgId: brand.org_id };
  const lang = b.language || brand.languages?.[0] || 'pt-PT';
  let type: JobType;
  let payload: Record<string, unknown>;

  switch (b.type) {
    case 'image':
      type = 'gen_images';
      payload = { n: Math.min(Number(b.n ?? 3), 8), aspect: b.aspect ?? 'feed', productId: b.productId ?? null, refId: b.refId ?? null, note: b.note ?? null, angle: b.angle ?? null, language: lang, method: b.method ?? 'create', sourceUrl: b.sourceUrl ?? null };
      break;
    case 'carousel':
      type = 'gen_carousel';
      payload = { topic: b.topic ?? b.note ?? 'Dicas da marca', slides: Math.min(Number(b.slides ?? 5), 10), aspect: b.aspect ?? 'feed', language: lang, productId: b.productId ?? null, refId: b.refId ?? null };
      break;
    case 'variations':
      type = 'variations'; payload = { assetId: b.assetId, n: Math.min(Number(b.n ?? 3), 6), note: b.note ?? null }; break;
    case 'translate_image':
      type = 'translate_image'; payload = { assetId: b.assetId, languages: b.languages ?? ['en'] }; break;
    case 'edit_image': {
      const { data: a } = await db().from('assets').select('*').eq('id', b.assetId).eq('brand_id', brand.id).single();
      if (!a?.media?.[0]) throw new HttpError(400, 'Esta imagem ainda não está pronta');
      const { data: n } = await db().from('assets').insert({
        brand_id: brand.id, kind: 'image', status: 'generating', method: 'edit', parent_id: a.id, title: a.title, caption: a.caption, hashtags: a.hashtags, copy: a.copy,
        prompt: `Edit the first image following this instruction, keep everything else identical (layout, product, logo, colors, text unless asked): ${b.instruction}`,
        language: a.language, aspect: a.aspect, angle: a.angle, product_id: a.product_id, ref_id: a.ref_id,
      }).select('id').single();
      await db().from('feedback').insert({ brand_id: brand.id, asset_id: a.id, action: 'edit', note: b.instruction });
      type = 'render_image'; payload = { assetId: n!.id };
      break;
    }
    case 'video':
      type = 'gen_video';
      payload = { method: b.method ?? 'create', idea: b.note ?? b.idea ?? null, productId: b.productId ?? null, refId: b.refId ?? null, imageUrl: b.imageUrl ?? null, sourceUrl: b.sourceUrl ?? null, parentId: b.assetId ?? null, language: lang, actor: b.actor ?? null, seconds: b.seconds ?? 5, engine: b.engine ?? null, voice: b.voice ?? null };
      break;
    case 'story':
      type = 'gen_story';
      payload = { idea: b.note ?? b.idea ?? null, productId: b.productId ?? null, scenes: Math.min(Number(b.scenes ?? 4), 8), engine: b.engine ?? null, language: lang, voice: b.voice ?? null, actor: b.actor ?? null, seconds: b.seconds ?? 5 };
      break;
    case 'video_edit':
      type = 'video_edit';
      payload = { assetId: b.assetId, mode: b.mode === 'extend' ? 'extend' : 'edit', instruction: b.instruction ?? b.note ?? '', seconds: b.seconds ?? 6 };
      break;
    case 'redo_scene':
      type = 'redo_scene';
      payload = { assetId: b.assetId, index: Number(b.index ?? 0), motion: b.motion ?? null };
      break;
    case 'email':
      type = 'gen_email';
      payload = { method: b.method ?? 'create', n: b.n ?? (b.method === 'swipe' ? 4 : 1), topic: b.note ?? b.topic ?? null, refId: b.refId ?? null, sourceUrl: b.sourceUrl ?? null, screenshotUrl: b.screenshotUrl ?? null, parentId: b.assetId ?? null, language: lang, layout: b.layout, theme: b.theme, withHero: b.withHero ?? true };
      break;
    case 'blog':
      type = 'gen_blog';
      payload = { method: b.method ?? 'create', keyword: b.keyword ?? null, topic: b.note ?? b.topic ?? null, sourceAssetId: b.sourceAssetId ?? null, sourceUrl: b.sourceUrl ?? null, parentId: b.assetId ?? null, language: lang, words: b.words ?? 1200 };
      break;
    default:
      throw new HttpError(400, 'Tipo desconhecido');
  }
  // traduções de vídeo/email/blog para várias línguas: um job por língua
  if (b.method === 'translate' && Array.isArray(b.languages) && ['gen_video', 'gen_email', 'gen_blog'].includes(type)) {
    for (const l of b.languages) await enqueue(type, { ...payload, language: l }, ctx);
  } else {
    await enqueue(type, payload, ctx);
  }
  kick();
  return { ok: true };
});
