import { handle, body, need, requireBrand } from '@/lib/api';
import { db } from '@/lib/supabase/admin';

/** Adiciona referência própria (imagem carregada, asset da biblioteca, ou só uma descrição de estrutura). */
export const POST = handle(async (req: Request) => {
  const b = await body(req);
  const { brand } = await requireBrand();
  let image = b.image_url ?? null;
  if (b.assetId) image = (await db().from('assets').select('media').eq('id', b.assetId).eq('brand_id', brand.id).single()).data?.media?.[0] ?? null;
  const { data, error } = await db().from('refs').insert({
    org_id: brand.org_id, brand_id: brand.id, kind: b.kind ?? 'image', name: b.name || 'Referência', niche: brand.niche ?? 'geral',
    format: b.format ?? 'feed', angle: b.angle ?? null, blueprint: b.blueprint || 'Recria a estrutura, o enquadramento e a hierarquia visual da imagem de referência.',
    image_url: need(image ?? b.blueprint, 'Envia uma imagem ou descreve a estrutura') && image, source: b.assetId ? 'asset' : 'upload',
  }).select('*').single();
  if (error) throw error;
  return data;
});

export const DELETE = handle(async (req: Request) => {
  const { id } = await body(req);
  const { brand } = await requireBrand();
  await db().from('refs').delete().eq('id', id).eq('org_id', brand.org_id);
  return { ok: true };
});
