import { handle, body, need, requireBrand, kick } from '@/lib/api';
import { db } from '@/lib/supabase/admin';
import { searchAdvertisers } from '@/lib/publish/meta';
import { enqueue } from '@/lib/jobs';

export const GET = handle(async (req: Request) => {
  const { brand } = await requireBrand();
  const q = new URL(req.url).searchParams.get('q');
  const country = new URL(req.url).searchParams.get('country') ?? 'PT';
  return { results: await searchAdvertisers(brand.id, need(q, 'Escreve o nome do concorrente'), country) };
});

export const POST = handle(async (req: Request) => {
  const b = await body(req);
  const { brand } = await requireBrand();
  if (b.action === 'sync') {
    await enqueue('sync_competitor', { competitorId: need(b.id, 'id') }, { brandId: brand.id, orgId: brand.org_id }); kick();
    return { ok: true };
  }
  if (b.action === 'clone') {
    // anúncio do concorrente → referência → criativos com a nossa marca
    const { data: ad } = await db().from('competitor_ads').select('*').eq('id', need(b.adId, 'adId')).eq('brand_id', brand.id).single();
    const { data: ref } = await db().from('refs').insert({
      org_id: brand.org_id, brand_id: brand.id, name: `Clone · ${ad.page_name}`, niche: brand.niche ?? 'geral', format: b.aspect ?? 'feed',
      blueprint: `Anúncio de concorrente ativo há ${ad.days_running ?? '?'} dias (sinal de que converte). Recria a IDEIA e a ESTRUTURA (hook, oferta, hierarquia) com a nossa marca. Texto original só como contexto, NUNCA copiar: ${(ad.body ?? '').slice(0, 600)}`,
      image_url: ad.image_url, source: 'competitor',
    }).select('id').single();
    await enqueue('gen_images', { refId: ref!.id, productId: b.productId ?? null, aspect: b.aspect ?? 'feed', n: b.n ?? 3, method: 'clone', note: b.note ?? null }, { brandId: brand.id, orgId: brand.org_id });
    kick();
    return { ok: true, refId: ref!.id };
  }
  const { data, error } = await db().from('competitors').insert({ brand_id: brand.id, name: need(b.name, 'Nome'), page_id: b.page_id ?? null, country: b.country ?? 'PT' }).select('*').single();
  if (error) throw error;
  if (data.page_id) { await enqueue('sync_competitor', { competitorId: data.id }, { brandId: brand.id, orgId: brand.org_id }); kick(); }
  return data;
});

export const DELETE = handle(async (req: Request) => {
  const { id } = await body(req);
  const { brand } = await requireBrand();
  await db().from('competitors').delete().eq('id', id).eq('brand_id', brand.id);
  return { ok: true };
});
