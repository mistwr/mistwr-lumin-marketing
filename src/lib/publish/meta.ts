import * as cheerio from 'cheerio';
import { db } from '../supabase/admin';
import { decrypt, encrypt } from '../crypto';
import { mirror, rid } from '../storage';

export const GRAPH = `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || 'v24.0'}`;

export async function graph<T = any>(path: string, params: Record<string, unknown> = {}, method: 'GET' | 'POST' | 'DELETE' = 'GET'): Promise<T> {
  const url = new URL(path.startsWith('http') ? path : `${GRAPH}${path}`);
  let body: string | undefined;
  if (method === 'GET') {
    for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, typeof v === 'string' ? v : JSON.stringify(v));
  } else {
    body = new URLSearchParams(Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]))).toString();
  }
  const r = await fetch(url, { method, body, headers: body ? { 'content-type': 'application/x-www-form-urlencoded' } : undefined });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error('Meta: ' + (j.error?.error_user_msg || j.error?.message || r.statusText));
  return j as T;
}

// ───────────── OAuth ─────────────
export const META_SCOPES = [
  'pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'pages_manage_metadata',
  'instagram_basic', 'instagram_content_publish', 'instagram_manage_insights', 'read_insights',
  'business_management', 'ads_management', 'ads_read',
];

export function metaAuthUrl(state: string, redirect: string) {
  const u = new URL(`https://www.facebook.com/${process.env.META_GRAPH_VERSION || 'v24.0'}/dialog/oauth`);
  u.searchParams.set('client_id', process.env.META_APP_ID!);
  u.searchParams.set('redirect_uri', redirect);
  u.searchParams.set('state', state);
  u.searchParams.set('scope', META_SCOPES.join(','));
  return u.toString();
}

/** Troca o code por token longo e guarda páginas FB, contas IG e contas de anúncios. */
export async function metaConnect(brandId: string, code: string, redirect: string) {
  const short = await graph('/oauth/access_token', { client_id: process.env.META_APP_ID, client_secret: process.env.META_APP_SECRET, redirect_uri: redirect, code });
  const long = await graph('/oauth/access_token', { grant_type: 'fb_exchange_token', client_id: process.env.META_APP_ID, client_secret: process.env.META_APP_SECRET, fb_exchange_token: short.access_token });
  const userToken = long.access_token as string;
  const pages = await graph('/me/accounts', { access_token: userToken, fields: 'id,name,access_token,instagram_business_account{id,username,profile_picture_url}', limit: 100 });
  const rows: any[] = [];
  for (const p of pages.data ?? []) {
    rows.push({ brand_id: brandId, provider: 'facebook', account_id: p.id, name: p.name, token_enc: encrypt(p.access_token), meta: {} });
    if (p.instagram_business_account) {
      rows.push({ brand_id: brandId, provider: 'instagram', account_id: p.instagram_business_account.id, name: '@' + p.instagram_business_account.username, token_enc: encrypt(p.access_token), meta: { page_id: p.id, picture: p.instagram_business_account.profile_picture_url } });
    }
  }
  const ads = await graph('/me/adaccounts', { access_token: userToken, fields: 'id,name,currency,account_status', limit: 50 }).catch(() => ({ data: [] }));
  for (const a of ads.data ?? []) {
    rows.push({ brand_id: brandId, provider: 'meta_ads', account_id: a.id, name: a.name, token_enc: encrypt(userToken), meta: { currency: a.currency, pages: (pages.data ?? []).map((p: any) => ({ id: p.id, name: p.name })) }, expires_at: new Date(Date.now() + 55 * 864e5).toISOString() });
  }
  if (rows.length) await db().from('channels').upsert(rows, { onConflict: 'brand_id,provider,account_id' });
  return rows.length;
}

// ───────────── Publicação orgânica ─────────────
async function waitContainer(id: string, token: string) {
  for (let i = 0; i < 40; i++) {
    const s = await graph(`/${id}`, { fields: 'status_code', access_token: token });
    if (s.status_code === 'FINISHED') return;
    if (s.status_code === 'ERROR') throw new Error('Instagram rejeitou o media');
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error('Instagram demorou demasiado a processar o vídeo');
}

export async function publishInstagram(igId: string, tokenEnc: string, opts: { kind: string; media: string[]; caption: string; story?: boolean }) {
  const token = decrypt(tokenEnc);
  let creation: string;
  if (opts.kind === 'carousel' && opts.media.length > 1) {
    const children: string[] = [];
    for (const m of opts.media.slice(0, 10)) {
      const c = await graph(`/${igId}/media`, { image_url: m, is_carousel_item: 'true', access_token: token }, 'POST');
      children.push(c.id);
    }
    creation = (await graph(`/${igId}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption: opts.caption, access_token: token }, 'POST')).id;
  } else if (opts.kind === 'video') {
    creation = (await graph(`/${igId}/media`, { media_type: opts.story ? 'STORIES' : 'REELS', video_url: opts.media[0], caption: opts.caption, share_to_feed: 'true', access_token: token }, 'POST')).id;
    await waitContainer(creation, token);
  } else {
    creation = (await graph(`/${igId}/media`, { image_url: opts.media[0], caption: opts.caption, ...(opts.story ? { media_type: 'STORIES' } : {}), access_token: token }, 'POST')).id;
  }
  const pub = await graph(`/${igId}/media_publish`, { creation_id: creation, access_token: token }, 'POST');
  const info = await graph(`/${pub.id}`, { fields: 'permalink', access_token: token }).catch(() => ({}));
  return { id: pub.id as string, url: (info as any).permalink ?? null };
}

export async function publishFacebook(pageId: string, tokenEnc: string, opts: { kind: string; media: string[]; caption: string }) {
  const token = decrypt(tokenEnc);
  if (opts.kind === 'video') {
    const r = await graph(`/${pageId}/videos`, { file_url: opts.media[0], description: opts.caption, access_token: token }, 'POST');
    return { id: r.id as string, url: `https://facebook.com/${r.id}` };
  }
  if (opts.media.length > 1) {
    const ids: string[] = [];
    for (const m of opts.media.slice(0, 10)) ids.push((await graph(`/${pageId}/photos`, { url: m, published: 'false', access_token: token }, 'POST')).id);
    const r = await graph(`/${pageId}/feed`, { message: opts.caption, attached_media: ids.map((id) => ({ media_fbid: id })), access_token: token }, 'POST');
    return { id: r.id as string, url: `https://facebook.com/${r.id}` };
  }
  if (!opts.media.length) {
    const r = await graph(`/${pageId}/feed`, { message: opts.caption, access_token: token }, 'POST');
    return { id: r.id as string, url: `https://facebook.com/${r.id}` };
  }
  const r = await graph(`/${pageId}/photos`, { url: opts.media[0], caption: opts.caption, access_token: token }, 'POST');
  return { id: (r.post_id ?? r.id) as string, url: `https://facebook.com/${r.post_id ?? r.id}` };
}

// ───────────── Ad Library (concorrentes) ─────────────
async function adLibToken(brandId: string) {
  if (process.env.META_ADLIB_TOKEN) return process.env.META_ADLIB_TOKEN;
  const { data } = await db().from('channels').select('token_enc').eq('brand_id', brandId).eq('provider', 'meta_ads').limit(1).maybeSingle();
  if (data?.token_enc) return decrypt(data.token_enc);
  throw new Error('Para ver anúncios de concorrentes liga a Meta (Definições → Canais) ou define META_ADLIB_TOKEN.');
}

/** Procura anunciantes pelo nome. Devolve páginas únicas. */
export async function searchAdvertisers(brandId: string, q: string, country = 'PT') {
  const token = await adLibToken(brandId);
  const r = await graph('/ads_archive', {
    access_token: token, search_terms: q, ad_reached_countries: [country], ad_active_status: 'ACTIVE', ad_type: 'ALL',
    fields: 'page_id,page_name', limit: 100,
  });
  const map = new Map<string, { page_id: string; page_name: string; ads: number }>();
  for (const a of r.data ?? []) {
    const cur = map.get(a.page_id) ?? { page_id: a.page_id, page_name: a.page_name, ads: 0 };
    cur.ads++;
    map.set(a.page_id, cur);
  }
  return [...map.values()].sort((a, b) => b.ads - a.ads).slice(0, 15);
}

async function snapshotImage(snapshotUrl: string): Promise<string | null> {
  try {
    const html = await (await fetch(snapshotUrl, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(12000) })).text();
    const $ = cheerio.load(html);
    const src = $('img').map((_, el) => $(el).attr('src')).get().find((s) => /scontent|fbcdn/.test(s) && !/profile|s60x60|p60x60/.test(s));
    if (src) return src;
    const m = html.match(/"original_image_url":"([^"]+)"/) || html.match(/"resized_image_url":"([^"]+)"/) || html.match(/"video_preview_image_url":"([^"]+)"/);
    return m ? JSON.parse(`"${m[1]}"`) : null;
  } catch { return null; }
}

/** Puxa os anúncios ativos de um concorrente para a galeria. */
export async function syncCompetitor(competitorId: string) {
  const { data: c } = await db().from('competitors').select('*').eq('id', competitorId).single();
  if (!c?.page_id) throw new Error('Concorrente sem página Meta');
  const token = await adLibToken(c.brand_id);
  const r = await graph('/ads_archive', {
    access_token: token, search_page_ids: [c.page_id], ad_reached_countries: [c.country || 'PT'], ad_active_status: 'ACTIVE',
    fields: 'id,page_name,ad_creative_bodies,ad_creative_link_titles,ad_snapshot_url,ad_delivery_start_time', limit: 40,
  });
  let n = 0;
  for (const ad of r.data ?? []) {
    const started = ad.ad_delivery_start_time ? new Date(ad.ad_delivery_start_time) : null;
    const days = started ? Math.round((Date.now() - started.getTime()) / 864e5) : null;
    let image = await snapshotImage(ad.ad_snapshot_url);
    if (image) image = await mirror(image, `${c.brand_id}/comp-${rid()}.jpg`).catch(() => image);
    await db().from('competitor_ads').upsert({
      competitor_id: c.id, brand_id: c.brand_id, ad_archive_id: ad.id, page_name: ad.page_name,
      body: ad.ad_creative_bodies?.[0] ?? null, title: ad.ad_creative_link_titles?.[0] ?? null,
      image_url: image, snapshot_url: ad.ad_snapshot_url, started_at: started?.toISOString() ?? null, days_running: days, raw: ad,
    }, { onConflict: 'competitor_id,ad_archive_id' });
    n++;
  }
  await db().from('competitors').update({ last_synced_at: new Date().toISOString() }).eq('id', c.id);
  return n;
}
