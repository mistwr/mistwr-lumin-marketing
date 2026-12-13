import { z } from 'zod';
import { db } from './supabase/admin';
import { graph } from './publish/meta';
import { decrypt } from './crypto';
import { askJSON } from './ai';
import { brandContext } from './dna';
import type { Brand } from './types';

/**
 * Cria campanha → conjunto → criativo → anúncio na Meta, TUDO EM PAUSA.
 * O cliente ativa no painel (aprovação no telemóvel) — nunca gastamos dinheiro sem confirmação.
 */
export async function launchMetaCampaign(campaignId: string) {
  const { data: c } = await db().from('ad_campaigns').select('*, assets(*), channels(*)').eq('id', campaignId).single();
  if (!c) throw new Error('Campanha não existe');
  const ch = c.channels;
  if (!ch || ch.provider !== 'meta_ads') throw new Error('Liga uma conta de anúncios Meta primeiro');
  const asset = c.assets;
  if (!asset?.media?.[0]) throw new Error('A campanha precisa de um criativo com imagem ou vídeo');
  const token = decrypt(ch.token_enc);
  const act = ch.account_id.startsWith('act_') ? ch.account_id : `act_${ch.account_id}`;
  const pageId = (ch.meta?.page_id as string) || (ch.meta?.pages as any[])?.[0]?.id;
  if (!pageId) throw new Error('Não encontrei a página do Facebook associada à conta de anúncios');
  await db().from('ad_campaigns').update({ status: 'creating', error: null }).eq('id', campaignId);

  try {
    const camp = await graph(`/${act}/campaigns`, { name: c.name, objective: c.objective, status: 'PAUSED', special_ad_categories: [], is_adset_budget_sharing_enabled: 'false', access_token: token }, 'POST');
    const optimization = c.objective === 'OUTCOME_LEADS' ? 'LEAD_GENERATION' : c.objective === 'OUTCOME_AWARENESS' ? 'REACH' : c.objective === 'OUTCOME_ENGAGEMENT' ? 'POST_ENGAGEMENT' : 'LINK_CLICKS';
    const adset = await graph(`/${act}/adsets`, {
      name: `${c.name} · conjunto`, campaign_id: camp.id, daily_budget: String(Math.round(Number(c.daily_budget) * 100)),
      billing_event: 'IMPRESSIONS', optimization_goal: optimization, bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
      targeting: { geo_locations: { countries: c.countries }, age_min: c.age_min, age_max: c.age_max, targeting_automation: { advantage_audience: 1 } },
      status: 'PAUSED', access_token: token,
      ...(optimization === 'LEAD_GENERATION' ? { promoted_object: { page_id: pageId } } : {}),
    }, 'POST');

    const isVideo = asset.kind === 'video';
    let creativeSpec: Record<string, unknown>;
    const message = [asset.caption].filter(Boolean).join('\n');
    const link = c.link || asset.copy?.cta_url || 'https://luminai.pt';
    const cta = { type: c.objective === 'OUTCOME_LEADS' ? 'SIGN_UP' : 'LEARN_MORE', value: { link } };
    if (isVideo) {
      const vid = await graph(`/${act}/advideos`, { file_url: asset.media[0], access_token: token }, 'POST');
      creativeSpec = { page_id: pageId, video_data: { video_id: vid.id, message, title: asset.title, call_to_action: cta, image_url: asset.copy?.start_image } };
    } else {
      const img = await graph(`/${act}/adimages`, { url: asset.media[0], access_token: token }, 'POST').catch(async () => {
        const bytes = Buffer.from(await (await fetch(asset.media[0])).arrayBuffer()).toString('base64');
        return graph(`/${act}/adimages`, { bytes, access_token: token }, 'POST');
      });
      const hash = Object.values(img.images ?? {})[0] as { hash: string };
      creativeSpec = { page_id: pageId, link_data: { image_hash: hash.hash, link, message, name: asset.copy?.headline ?? asset.title, call_to_action: cta } };
    }
    const creative = await graph(`/${act}/adcreatives`, { name: `${c.name} · criativo`, object_story_spec: creativeSpec, access_token: token }, 'POST');
    const ad = await graph(`/${act}/ads`, { name: `${c.name} · anúncio`, adset_id: adset.id, creative: { creative_id: creative.id }, status: 'PAUSED', access_token: token }, 'POST');
    await db().from('ad_campaigns').update({ status: 'paused', meta_campaign_id: camp.id, meta_adset_id: adset.id, meta_ad_id: ad.id }).eq('id', campaignId);
    return { campaign: camp.id, ad: ad.id };
  } catch (e) {
    await db().from('ad_campaigns').update({ status: 'failed', error: (e as Error).message }).eq('id', campaignId);
    throw e;
  }
}

export async function setCampaignStatus(campaignId: string, active: boolean) {
  const { data: c } = await db().from('ad_campaigns').select('*, channels(token_enc)').eq('id', campaignId).single();
  if (!c?.meta_campaign_id) throw new Error('Campanha ainda não foi criada na Meta');
  const token = decrypt(c.channels.token_enc);
  const status = active ? 'ACTIVE' : 'PAUSED';
  for (const id of [c.meta_campaign_id, c.meta_adset_id, c.meta_ad_id].filter(Boolean)) await graph(`/${id}`, { status, access_token: token }, 'POST');
  await db().from('ad_campaigns').update({ status: active ? 'active' : 'paused' }).eq('id', campaignId);
}

export async function setCampaignBudget(campaignId: string, daily: number) {
  const { data: c } = await db().from('ad_campaigns').select('*, channels(token_enc)').eq('id', campaignId).single();
  if (!c?.meta_adset_id) throw new Error('Campanha ainda não foi criada na Meta');
  await graph(`/${c.meta_adset_id}`, { daily_budget: String(Math.round(daily * 100)), access_token: decrypt(c.channels.token_enc) }, 'POST');
  await db().from('ad_campaigns').update({ daily_budget: daily }).eq('id', campaignId);
}

/** Recomendações de orçamento a partir das métricas reais. */
export async function adviseBudget(brand: Brand) {
  const { data: camps } = await db().from('ad_campaigns').select('id, name, daily_budget, status, objective').eq('brand_id', brand.id).in('status', ['active', 'paused']);
  if (!camps?.length) return { advice: [] };
  const { data: m } = await db().from('metrics').select('campaign_id, impressions, clicks, spend, conversions, day').eq('brand_id', brand.id).not('campaign_id', 'is', null).gte('day', new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10));
  const agg = camps.map((c) => {
    const rows = (m ?? []).filter((r) => r.campaign_id === c.id);
    const spend = rows.reduce((s, r) => s + Number(r.spend), 0), clicks = rows.reduce((s, r) => s + r.clicks, 0), impr = rows.reduce((s, r) => s + r.impressions, 0), conv = rows.reduce((s, r) => s + r.conversions, 0);
    return { ...c, spend, clicks, impressions: impr, conversions: conv, ctr: impr ? clicks / impr : 0, cpc: clicks ? spend / clicks : null, cpa: conv ? spend / conv : null };
  });
  return askJSON({ skills: ['ads'],
    schema: z.object({ advice: z.array(z.object({ campaign_id: z.string(), action: z.enum(['aumentar', 'manter', 'reduzir', 'pausar', 'trocar_criativo']), new_daily_budget: z.number().nullable(), reason: z.string() })) }),
    system: 'És gestor de media paga. Recomendas mudanças de orçamento prudentes (máx. +30% por vez) com base em dados de 14 dias.',
    user: `${brandContext(brand)}\n\nCAMPANHAS (14 dias): ${JSON.stringify(agg)}\nDevolve {"advice":[{campaign_id, action, new_daily_budget, reason}]}`,
  });
}
