import { db } from './supabase/admin';
import { adviseBudget, setCampaignBudget, setCampaignStatus } from './ads';
import { enqueue } from './jobs';
import type { AdsAutopilot, Brand } from './types';

export const ADS_DEFAULTS: AdsAutopilot = {
  enabled: false,
  max_daily_total: 20, // teto de gasto diário somado de todas as campanhas (€)
  max_step_pct: 30, // subida máxima por decisão
  auto_scale: false, // subir orçamento sem perguntar (dentro do teto)
  auto_pause: true, // pausar/reduzir o que está a queimar dinheiro
  auto_creatives: true, // pedir criativos novos quando há fadiga
};

/**
 * Loop diário do agente de anúncios (corre às 8h, depois das métricas das 6h):
 * lê 14 dias de resultados → decide (skill "ads") → aplica só o que estiver dentro dos limites → regista tudo.
 * Nunca ativa campanhas novas: lançar continua a ser aprovação tua no painel.
 */
export async function adsLoop(brandId: string, force = false) {
  const { data: b } = await db().from('brands').select('*').eq('id', brandId).single();
  const brand = b as Brand;
  const cfg = { ...ADS_DEFAULTS, ...(brand?.autopilot?.ads ?? {}) };
  if (!brand || (!cfg.enabled && !force)) return { skipped: true };

  const { data: camps } = await db().from('ad_campaigns').select('id, daily_budget, status').eq('brand_id', brandId).in('status', ['active', 'paused']);
  const byId = new Map((camps ?? []).map((c) => [c.id, c]));
  let total = (camps ?? []).filter((c) => c.status === 'active').reduce((s, c) => s + Number(c.daily_budget), 0);

  const { advice } = await adviseBudget(brand);
  const day = new Date().toISOString().slice(0, 10);
  const log: Record<string, unknown>[] = [];
  let wantCreatives = false;

  for (const a of advice) {
    const c = byId.get(a.campaign_id);
    if (!c) continue;
    const old = Number(c.daily_budget);
    const row: Record<string, unknown> = { brand_id: brandId, campaign_id: c.id, day, action: a.action, old_budget: old, new_budget: a.new_daily_budget, reason: a.reason, status: 'skipped' };
    try {
      switch (a.action) {
        case 'pausar':
          if (c.status !== 'active') break;
          if (cfg.auto_pause) { await setCampaignStatus(c.id, false); total -= old; row.status = 'applied'; } else row.status = 'pending';
          break;
        case 'reduzir': {
          const nb = Math.max(1, Math.min(old, Number(a.new_daily_budget ?? old * 0.7)));
          row.new_budget = nb;
          if (cfg.auto_pause) { await setCampaignBudget(c.id, nb); if (c.status === 'active') total -= old - nb; row.status = 'applied'; } else row.status = 'pending';
          break;
        }
        case 'aumentar': {
          if (c.status !== 'active') break; // só escala o que tu já ativaste
          let nb = Math.min(Number(a.new_daily_budget ?? old), old * (1 + cfg.max_step_pct / 100));
          nb = Math.min(nb, old + Math.max(0, cfg.max_daily_total - total)); // nunca passa o teto
          nb = Math.round(nb * 100) / 100;
          row.new_budget = nb;
          if (nb <= old) { row.reason = `${a.reason} — travado pelo teto de ${cfg.max_daily_total} €/dia`; break; }
          if (cfg.auto_scale) { await setCampaignBudget(c.id, nb); total += nb - old; row.status = 'applied'; } else row.status = 'pending';
          break;
        }
        case 'trocar_criativo':
          wantCreatives = true;
          row.status = cfg.auto_creatives ? 'applied' : 'pending';
          break;
        default:
          row.status = 'applied';
      }
    } catch (e) {
      row.status = 'failed';
      row.error = (e as Error).message;
    }
    log.push(row);
  }

  if (wantCreatives && cfg.auto_creatives) await enqueue('nightly', { force: true }, { brandId, orgId: brand.org_id });
  if (log.length) await db().from('ad_decisions').insert(log);
  return { decisions: log.length, applied: log.filter((r) => r.status === 'applied').length, pending: log.filter((r) => r.status === 'pending').length, total_daily: total };
}

/** Aprovação manual de uma decisão pendente (botão no painel). */
export async function resolveDecision(brandId: string, id: string, approve: boolean) {
  const { data: d } = await db().from('ad_decisions').select('*').eq('id', id).eq('brand_id', brandId).single();
  if (!d || d.status !== 'pending') throw new Error('Decisão já tratada');
  if (!approve) { await db().from('ad_decisions').update({ status: 'rejected' }).eq('id', id); return { ok: true }; }
  if (d.action === 'pausar') await setCampaignStatus(d.campaign_id, false);
  else if ((d.action === 'aumentar' || d.action === 'reduzir') && d.new_budget) await setCampaignBudget(d.campaign_id, Number(d.new_budget));
  else if (d.action === 'trocar_criativo') await enqueue('nightly', { force: true }, { brandId });
  await db().from('ad_decisions').update({ status: 'applied' }).eq('id', id);
  return { ok: true };
}
