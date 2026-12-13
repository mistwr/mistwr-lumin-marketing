import { z } from 'zod';
import { db } from './supabase/admin';
import { graph } from './publish/meta';
import { decrypt } from './crypto';
import { askJSON } from './ai';
import { brandContext } from './dna';
import { adviseBudget } from './ads';
import type { Brand } from './types';

const today = () => new Date().toISOString().slice(0, 10);

async function saveMetric(row: Record<string, any>) {
  let q = db().from('metrics').select('id').eq('day', row.day);
  q = row.calendar_id ? q.eq('calendar_id', row.calendar_id) : q.is('calendar_id', null);
  q = row.campaign_id ? q.eq('campaign_id', row.campaign_id) : q.is('campaign_id', null);
  const { data } = await q.maybeSingle();
  if (data) await db().from('metrics').update(row).eq('id', data.id);
  else await db().from('metrics').insert(row);
}

/** Lê métricas orgânicas e de anúncios dos últimos 30 dias. */
export async function syncMetrics(brandId: string) {
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const { data: slots } = await db().from('calendar').select('id, asset_id, external_id, channels(provider, token_enc)').eq('brand_id', brandId).eq('status', 'published').gte('scheduled_at', since);
  let n = 0;
  for (const s of slots ?? []) {
    const ch = s.channels as any;
    if (!ch || !s.external_id) continue;
    const token = decrypt(ch.token_enc);
    try {
      if (ch.provider === 'instagram') {
        const r = await graph(`/${s.external_id}/insights`, { metric: 'reach,likes,comments,shares,saved,views', access_token: token });
        const v = Object.fromEntries((r.data ?? []).map((d: any) => [d.name, d.values?.[0]?.value ?? d.total_value?.value ?? 0]));
        await saveMetric({ brand_id: brandId, asset_id: s.asset_id, calendar_id: s.id, provider: 'instagram', day: today(), reach: v.reach ?? 0, impressions: v.views ?? 0, likes: v.likes ?? 0, comments: v.comments ?? 0, shares: v.shares ?? 0, saves: v.saved ?? 0, raw: v });
        n++;
      } else if (ch.provider === 'facebook') {
        const r = await graph(`/${s.external_id}`, { fields: 'reactions.summary(true).limit(0),comments.summary(true).limit(0),shares', access_token: token });
        const ins = await graph(`/${s.external_id}/insights`, { metric: 'post_impressions,post_impressions_unique,post_clicks', access_token: token }).catch(() => ({ data: [] }));
        const v = Object.fromEntries((ins.data ?? []).map((d: any) => [d.name, d.values?.[0]?.value ?? 0]));
        await saveMetric({ brand_id: brandId, asset_id: s.asset_id, calendar_id: s.id, provider: 'facebook', day: today(), impressions: v.post_impressions ?? 0, reach: v.post_impressions_unique ?? 0, clicks: v.post_clicks ?? 0, likes: r.reactions?.summary?.total_count ?? 0, comments: r.comments?.summary?.total_count ?? 0, shares: r.shares?.count ?? 0, raw: { ...v } });
        n++;
      }
    } catch (e) { console.warn('métricas', s.id, (e as Error).message); }
  }

  const { data: camps } = await db().from('ad_campaigns').select('id, asset_id, meta_ad_id, channels(token_enc)').eq('brand_id', brandId).in('status', ['active', 'paused']).not('meta_ad_id', 'is', null);
  for (const c of camps ?? []) {
    try {
      const r = await graph(`/${c.meta_ad_id}/insights`, { fields: 'impressions,reach,clicks,spend,actions', date_preset: 'last_7d', time_increment: '1', access_token: decrypt((c.channels as any).token_enc) });
      for (const d of r.data ?? []) {
        const conv = (d.actions ?? []).filter((a: any) => /lead|purchase|complete_registration|offsite_conversion/.test(a.action_type)).reduce((s: number, a: any) => s + Number(a.value), 0);
        await saveMetric({ brand_id: brandId, asset_id: c.asset_id, campaign_id: c.id, provider: 'meta_ads', day: d.date_start, impressions: Number(d.impressions ?? 0), reach: Number(d.reach ?? 0), clicks: Number(d.clicks ?? 0), spend: Number(d.spend ?? 0), conversions: conv, raw: d });
        n++;
      }
    } catch (e) { console.warn('métricas ads', c.id, (e as Error).message); }
  }
  await updateScores(brandId);
  return n;
}

/** As referências e ângulos que geram mais interação sobem de score → o lote seguinte usa-os mais. */
export async function updateScores(brandId: string) {
  const { data } = await db().from('metrics').select('asset_id, reach, impressions, likes, comments, shares, saves, clicks, assets(ref_id, angle)').eq('brand_id', brandId).not('asset_id', 'is', null);
  if (!data?.length) return;
  const perAsset = new Map<string, { er: number; ref: string | null; angle: string | null }>();
  for (const m of data as any[]) {
    const base = Math.max(m.reach || m.impressions || 0, 1);
    const er = (m.likes + m.comments * 2 + m.shares * 3 + m.saves * 3 + m.clicks * 2) / base;
    const cur = perAsset.get(m.asset_id);
    if (!cur || er > cur.er) perAsset.set(m.asset_id, { er, ref: m.assets?.ref_id ?? null, angle: m.assets?.angle ?? null });
  }
  const avg = [...perAsset.values()].reduce((s, x) => s + x.er, 0) / perAsset.size || 1;
  const byRef = new Map<string, number[]>();
  for (const x of perAsset.values()) if (x.ref) byRef.set(x.ref, [...(byRef.get(x.ref) ?? []), x.er / avg]);
  for (const [ref, arr] of byRef) {
    const score = Math.max(0.2, Math.min(5, arr.reduce((a, b) => a + b, 0) / arr.length));
    const { data: r } = await db().from('refs').select('score, org_id').eq('id', ref).single();
    // refs da org: score direto; refs globais: média móvel (aprende com todos os clientes)
    const next = r?.org_id ? score : Number(((r?.score ?? 1) * 0.9 + score * 0.1).toFixed(3));
    await db().from('refs').update({ score: next }).eq('id', ref);
  }
  for (const [assetId, x] of perAsset) await db().from('assets').update({ score: Number((x.er * 100).toFixed(2)) }).eq('id', assetId);
  // ângulos: média normalizada (global, aprende com todos os clientes)
  const byAngle = new Map<string, number[]>();
  for (const x of perAsset.values()) if (x.angle) byAngle.set(x.angle, [...(byAngle.get(x.angle) ?? []), x.er / avg]);
  for (const [angle, arr] of byAngle) {
    const s = arr.reduce((a, b) => a + b, 0) / arr.length;
    const { data: row } = await db().from('angles').select('id, score').or(`key.eq.${angle},name.eq.${angle}`).maybeSingle();
    if (row) await db().from('angles').update({ score: Number((row.score * 0.8 + s * 0.2).toFixed(3)) }).eq('id', row.id);
  }
}

const Report = z.object({
  headline: z.string(),
  summary: z.string(),
  kpis: z.array(z.object({ label: z.string(), value: z.string(), trend: z.enum(['up', 'down', 'flat']) })),
  top_posts: z.array(z.object({ asset_id: z.string(), why: z.string() })).max(3),
  recommendations: z.array(z.object({ type: z.enum(['conteudo', 'orcamento', 'canal', 'horario', 'oferta']), text: z.string() })),
  next_content: z.array(z.object({ angle: z.string(), idea: z.string() })).max(6),
});

/** Relatório diário/semanal/mensal com recomendações (conteúdo, orçamento, canais). */
export async function buildReport(brandId: string, kind: 'daily' | 'weekly' | 'monthly') {
  const { data: brand } = await db().from('brands').select('*').eq('id', brandId).single();
  const days = kind === 'daily' ? 1 : kind === 'weekly' ? 7 : 30;
  const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const { data: m } = await db().from('metrics').select('asset_id, provider, day, impressions, reach, clicks, likes, comments, shares, saves, spend, conversions, assets(title, angle, kind)').eq('brand_id', brandId).gte('day', since);
  const { count: made } = await db().from('assets').select('id', { count: 'exact', head: true }).eq('brand_id', brandId).gte('created_at', since);
  const { count: published } = await db().from('calendar').select('id', { count: 'exact', head: true }).eq('brand_id', brandId).eq('status', 'published').gte('scheduled_at', since);
  const budget = await adviseBudget(brand as Brand).catch(() => ({ advice: [] }));
  const report = await askJSON({ skills: ['analytics', 'ads'],
    schema: Report,
    system: 'És o analista de marketing do cliente. Explicas resultados em linguagem simples, com números, e dizes exatamente o que fazer a seguir.',
    user: `${brandContext(brand as Brand)}\n\nPERÍODO: últimos ${days} dia(s)\nCONTEÚDOS CRIADOS: ${made ?? 0}\nPUBLICADOS: ${published ?? 0}\nMÉTRICAS: ${JSON.stringify(m ?? []).slice(0, 9000)}\nRECOMENDAÇÕES DE ORÇAMENTO: ${JSON.stringify(budget.advice)}\n\nDevolve {headline, summary, kpis, top_posts, recommendations, next_content}. Se não houver métricas, diz o que ligar/publicar para começar a medir.`,
  });
  await db().from('reports').insert({ brand_id: brandId, kind, content: { ...report, budget: budget.advice } });
  return report;
}
