import { handle, body, need, requireBrand, kick } from '@/lib/api';
import { db } from '@/lib/supabase/admin';
import { enqueue } from '@/lib/jobs';

/** Swipe: approve (direita), reject (esquerda), save (cima), more (gerar mais como este). */
export const POST = handle(async (req: Request) => {
  const { id, action, note } = await body(req);
  const { brand } = await requireBrand();
  need(id, 'id');
  const map: Record<string, string> = { approve: 'approved', reject: 'rejected', save: 'saved' };
  if (map[action]) await db().from('assets').update({ swipe: map[action] }).eq('id', id).eq('brand_id', brand.id);
  await db().from('feedback').insert({ brand_id: brand.id, asset_id: id, action: action === 'more' ? 'save' : action, note: note ?? null });
  if (action === 'more') { await enqueue('variations', { assetId: id, n: 3 }, { brandId: brand.id, orgId: brand.org_id }); kick(); }
  if (action === 'approve' && brand.autopilot?.enabled && brand.autopilot.channels?.length) { await enqueue('schedule', {}, { brandId: brand.id, orgId: brand.org_id }); kick(); }
  return { ok: true };
});
