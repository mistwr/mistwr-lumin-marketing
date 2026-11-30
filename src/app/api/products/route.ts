import { handle, body, need, requireBrand } from '@/lib/api';
import { db } from '@/lib/supabase/admin';

const F = ['name', 'description', 'price', 'currency', 'url', 'image_url', 'active'];
const pick = (o: any) => Object.fromEntries(Object.entries(o).filter(([k]) => F.includes(k)));

export const POST = handle(async (req: Request) => {
  const b = await body(req);
  const { brand } = await requireBrand();
  const { data, error } = await db().from('products').insert({ ...pick(b), name: need(b.name, 'Nome obrigatório'), brand_id: brand.id }).select('*').single();
  if (error) throw error;
  return data;
});

export const PATCH = handle(async (req: Request) => {
  const b = await body(req);
  const { brand } = await requireBrand();
  await db().from('products').update(pick(b)).eq('id', need(b.id, 'id')).eq('brand_id', brand.id);
  return { ok: true };
});

export const DELETE = handle(async (req: Request) => {
  const { id } = await body(req);
  const { brand } = await requireBrand();
  await db().from('products').delete().eq('id', id).eq('brand_id', brand.id);
  return { ok: true };
});
