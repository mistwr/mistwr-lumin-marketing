import { handle, requireBrand } from '@/lib/api';
import { db } from '@/lib/supabase/admin';

export const GET = handle(async () => {
  const { brand } = await requireBrand();
  const { data } = await db().from('jobs').select('id, type, status, error, created_at, attempts').eq('brand_id', brand.id).order('created_at', { ascending: false }).limit(30);
  const { count: active } = await db().from('jobs').select('id', { count: 'exact', head: true }).eq('brand_id', brand.id).in('status', ['queued', 'running']).lte('run_at', new Date().toISOString());
  return { jobs: data ?? [], active: active ?? 0, brandStatus: brand.status };
});
