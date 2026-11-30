import { cookies } from 'next/headers';
import { handle, body, need, requireBrand, kick } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/supabase/admin';
import { enqueue } from '@/lib/jobs';

/** Cria marca a partir do URL e começa o scan. */
export const POST = handle(async (req: Request) => {
  const { orgId } = await requireUser();
  const b = await body<{ url: string; goal?: string; name?: string }>(req);
  const url = need(b.url, 'Indica o site').trim();
  const { data, error } = await db().from('brands').insert({
    org_id: orgId, url: /^https?:\/\//.test(url) ? url : `https://${url}`, goal: b.goal ?? null,
    name: b.name || url.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0], status: 'scanning',
  }).select('id').single();
  if (error) throw error;
  await enqueue('scan', {}, { brandId: data.id, orgId });
  kick();
  (await cookies()).set('brand', data.id, { path: '/', httpOnly: true, sameSite: 'lax', maxAge: 31536000 });
  return { id: data.id };
});

const EDITABLE = ['name', 'url', 'logo_url', 'colors', 'fonts', 'niche', 'tone', 'audience', 'pains', 'value_props', 'usps', 'dos', 'donts', 'languages', 'goal', 'autopilot'];

export const PATCH = handle(async (req: Request) => {
  const b = await body(req);
  const { brand } = await requireBrand(b.id);
  const patch = Object.fromEntries(Object.entries(b).filter(([k]) => EDITABLE.includes(k)));
  if (patch.autopilot) patch.autopilot = { ...brand.autopilot, ...patch.autopilot };
  await db().from('brands').update(patch).eq('id', brand.id);
  if (b.rescan) { await enqueue('scan', {}, { brandId: brand.id, orgId: brand.org_id }); kick(); }
  return { ok: true };
});

export const PUT = handle(async (req: Request) => {
  // escolher marca ativa
  const { id } = await body(req);
  const { brand } = await requireBrand(id);
  (await cookies()).set('brand', brand.id, { path: '/', httpOnly: true, sameSite: 'lax', maxAge: 31536000 });
  return { ok: true };
});

export const DELETE = handle(async (req: Request) => {
  const { id } = await body(req);
  const { brand } = await requireBrand(id);
  await db().from('brands').delete().eq('id', brand.id);
  (await cookies()).delete('brand');
  return { ok: true };
});
