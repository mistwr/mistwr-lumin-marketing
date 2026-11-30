import { handle, body, need, requireBrand, kick, HttpError } from '@/lib/api';
import { db } from '@/lib/supabase/admin';
import { enqueue } from '@/lib/jobs';
import { channelFits } from '@/lib/publish';

export const GET = handle(async (req: Request) => {
  const { brand } = await requireBrand();
  const sp = new URL(req.url).searchParams;
  const from = sp.get('from') ?? new Date(Date.now() - 7 * 864e5).toISOString();
  const to = sp.get('to') ?? new Date(Date.now() + 60 * 864e5).toISOString();
  const { data } = await db().from('calendar').select('id, scheduled_at, status, permalink, error, asset_id, channel_id, assets(title, kind, media, caption), channels(provider, name)')
    .eq('brand_id', brand.id).gte('scheduled_at', from).lte('scheduled_at', to).order('scheduled_at');
  return { slots: data ?? [] };
});

export const POST = handle(async (req: Request) => {
  const b = await body(req);
  const { brand } = await requireBrand();
  const { data: asset } = await db().from('assets').select('id, kind').eq('id', need(b.assetId, 'assetId')).eq('brand_id', brand.id).single();
  const channelIds: string[] = b.channelIds ?? (b.channelId ? [b.channelId] : []);
  if (!channelIds.length) throw new HttpError(400, 'Escolhe pelo menos um canal');
  const { data: chans } = await db().from('channels').select('id, provider').eq('brand_id', brand.id).in('id', channelIds);
  const when = b.now ? new Date() : new Date(need(b.scheduledAt, 'Data'));
  const rows = (chans ?? []).filter((c) => channelFits(c.provider, asset!.kind)).map((c) => ({ brand_id: brand.id, asset_id: asset!.id, channel_id: c.id, scheduled_at: when.toISOString(), status: 'scheduled' }));
  if (!rows.length) throw new HttpError(400, 'Nenhum dos canais aceita este tipo de conteúdo');
  const { data } = await db().from('calendar').insert(rows).select('id');
  await db().from('assets').update({ swipe: 'approved' }).eq('id', asset!.id);
  if (b.now) {
    for (const r of data ?? []) {
      await db().from('calendar').update({ status: 'publishing' }).eq('id', r.id);
      await enqueue('publish', { calendarId: r.id }, { brandId: brand.id, orgId: brand.org_id, maxAttempts: 2 });
    }
    kick();
  }
  return { ok: true, count: rows.length };
});

export const PATCH = handle(async (req: Request) => {
  const b = await body(req);
  const { brand } = await requireBrand();
  const patch: Record<string, unknown> = {};
  if (b.scheduledAt) patch.scheduled_at = new Date(b.scheduledAt).toISOString();
  if (b.retry) { patch.status = 'scheduled'; patch.error = null; }
  await db().from('calendar').update(patch).eq('id', need(b.id, 'id')).eq('brand_id', brand.id);
  return { ok: true };
});

export const DELETE = handle(async (req: Request) => {
  const { id } = await body(req);
  const { brand } = await requireBrand();
  await db().from('calendar').delete().eq('id', id).eq('brand_id', brand.id);
  return { ok: true };
});
