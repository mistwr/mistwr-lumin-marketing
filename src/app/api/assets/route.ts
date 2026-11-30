import { handle, body, need, requireBrand } from '@/lib/api';
import { db } from '@/lib/supabase/admin';

export const GET = handle(async (req: Request) => {
  const { brand } = await requireBrand();
  const sp = new URL(req.url).searchParams;
  let q = db().from('assets').select('id, kind, status, swipe, method, title, caption, hashtags, copy, media, html, markdown, language, aspect, angle, error, created_at, parent_id').eq('brand_id', brand.id);
  if (sp.get('kind')) q = q.eq('kind', sp.get('kind')!);
  if (sp.get('swipe')) q = q.eq('swipe', sp.get('swipe')!);
  if (sp.get('status')) q = q.eq('status', sp.get('status')!);
  if (sp.get('q')) q = q.or(`title.ilike.%${sp.get('q')}%,caption.ilike.%${sp.get('q')}%`);
  if (sp.get('ids')) q = q.in('id', sp.get('ids')!.split(','));
  const { data } = await q.order('created_at', { ascending: false }).limit(Number(sp.get('limit') ?? 60));
  return { assets: data ?? [] };
});

export const PATCH = handle(async (req: Request) => {
  const b = await body(req);
  const { brand } = await requireBrand();
  const patch: Record<string, unknown> = {};
  for (const k of ['title', 'caption', 'hashtags', 'swipe', 'markdown', 'html', 'copy']) if (k in b) patch[k] = b[k];
  await db().from('assets').update(patch).eq('id', need(b.id, 'id')).eq('brand_id', brand.id);
  if ('caption' in b || 'title' in b) await db().from('feedback').insert({ brand_id: brand.id, asset_id: b.id, action: 'edit' });
  return { ok: true };
});

export const DELETE = handle(async (req: Request) => {
  const { id } = await body(req);
  const { brand } = await requireBrand();
  await db().from('assets').delete().eq('id', id).eq('brand_id', brand.id);
  return { ok: true };
});
