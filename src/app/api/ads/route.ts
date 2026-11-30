import { handle, body, need, requireBrand, kick } from '@/lib/api';
import { db } from '@/lib/supabase/admin';
import { enqueue } from '@/lib/jobs';
import { setCampaignStatus, setCampaignBudget, adviseBudget } from '@/lib/ads';

export const GET = handle(async () => {
  const { brand } = await requireBrand();
  const { data } = await db().from('ad_campaigns').select('*, assets(title, media, kind)').eq('brand_id', brand.id).order('created_at', { ascending: false });
  const { data: m } = await db().from('metrics').select('campaign_id, impressions, clicks, spend, conversions').eq('brand_id', brand.id).not('campaign_id', 'is', null);
  const totals = new Map<string, any>();
  for (const r of m ?? []) {
    const t = totals.get(r.campaign_id) ?? { impressions: 0, clicks: 0, spend: 0, conversions: 0 };
    t.impressions += r.impressions; t.clicks += r.clicks; t.spend += Number(r.spend); t.conversions += r.conversions;
    totals.set(r.campaign_id, t);
  }
  return { campaigns: (data ?? []).map((c) => ({ ...c, totals: totals.get(c.id) ?? null })) };
});

export const POST = handle(async (req: Request) => {
  const b = await body(req);
  const { brand } = await requireBrand();
  if (b.action === 'advise') return adviseBudget(brand);
  const { data, error } = await db().from('ad_campaigns').insert({
    brand_id: brand.id, channel_id: need(b.channelId, 'Escolhe a conta de anúncios'), asset_id: need(b.assetId, 'Escolhe o criativo'),
    name: b.name || `LUMIN · ${new Date().toLocaleDateString('pt-PT')}`, objective: b.objective ?? 'OUTCOME_TRAFFIC', daily_budget: Number(b.dailyBudget ?? 5),
    link: b.link ?? brand.url, countries: b.countries ?? ['PT'], age_min: b.ageMin ?? 18, age_max: b.ageMax ?? 65, status: 'draft',
  }).select('id').single();
  if (error) throw error;
  await enqueue('launch_campaign', { campaignId: data.id }, { brandId: brand.id, orgId: brand.org_id, maxAttempts: 1 });
  kick();
  return { id: data.id };
});

export const PATCH = handle(async (req: Request) => {
  const b = await body(req);
  const { brand } = await requireBrand();
  const { data: c } = await db().from('ad_campaigns').select('id').eq('id', need(b.id, 'id')).eq('brand_id', brand.id).single();
  if ('active' in b) await setCampaignStatus(c!.id, !!b.active);
  if (b.dailyBudget) await setCampaignBudget(c!.id, Number(b.dailyBudget));
  return { ok: true };
});
