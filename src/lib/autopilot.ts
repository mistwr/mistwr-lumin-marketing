import { db } from './supabase/admin';
import { createImageAssets } from './gen/image';
import { createVideoAsset } from './gen/video';
import { channelFits } from './publish';
import type { Autopilot, Brand, Product, Ref } from './types';

function weightedPick<T extends { score?: number }>(items: T[], used: Map<T, number>): T | undefined {
  if (!items.length) return undefined;
  const weights = items.map((i) => Math.max(0.05, Number(i.score ?? 1)) / (1 + (used.get(i) ?? 0) * 1.5));
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) { r -= weights[i]; if (r <= 0) { used.set(items[i], (used.get(items[i]) ?? 0) + 1); return items[i]; } }
  return items[items.length - 1];
}

/**
 * Lote noturno: mantém o baralho de swipe cheio.
 * Combina produto × referência × ângulo, dando mais peso ao que tem melhor score e ao que o cliente aprovou.
 */
export async function nightlyBatch(brandId: string, force = false) {
  const { data: b } = await db().from('brands').select('*').eq('id', brandId).single();
  const brand = b as Brand;
  if (!brand || (!force && !brand.autopilot?.enabled)) return { created: 0, ids: [] as string[], videos: [] as string[] };
  const ap = brand.autopilot as Autopilot;
  const { count: pending } = await db().from('assets').select('id', { count: 'exact', head: true }).eq('brand_id', brandId).eq('swipe', 'pending').neq('status', 'failed');
  const want = Math.max(0, (ap.batch_size ?? 12) - (pending ?? 0));
  if (!want) return { created: 0, ids: [], videos: [] };

  const { data: products } = await db().from('products').select('*').eq('brand_id', brandId).eq('active', true);
  const { data: refs } = await db().from('refs').select('*')
    .or(`org_id.is.null,org_id.eq.${brand.org_id}`).eq('kind', 'image').in('format', ['feed', 'square', 'story']);
  const niche = brand.niche ?? 'geral';
  const pool = ((refs ?? []) as Ref[]).filter((r) => !r.brand_id || r.brand_id === brandId).filter((r) => r.niche === 'geral' || r.niche === niche || r.brand_id === brandId || r.org_id)
    .map((r) => ({ ...r, score: r.score * (r.niche === niche || r.brand_id ? 1.6 : 1) }));
  const { data: angles } = await db().from('angles').select('key, name, score');

  const usedP = new Map(), usedR = new Map(), usedA = new Map();
  const videos = Math.round(want * (ap.video_share ?? 0));
  const images = want - videos;
  const ids: string[] = [];
  const vids: string[] = [];
  const lang = brand.languages?.[0] ?? 'pt-PT';

  // imagens em grupos de 2 conceitos por referência
  for (let i = 0; i < images; i += 2) {
    const ref = weightedPick(pool, usedR);
    const product = weightedPick((products ?? []) as (Product & { score?: number })[], usedP);
    const angle = ref?.angle ?? weightedPick((angles ?? []) as { key: string; name: string; score: number }[], usedA)?.name;
    const aspect = ref?.format === 'story' ? 'story' : ref?.format === 'square' ? 'square' : 'feed';
    try {
      ids.push(...await createImageAssets({ brandId, productId: product?.id, refId: ref?.id, aspect, n: Math.min(2, images - i), language: lang, angle, method: 'batch' }));
    } catch (e) { console.warn('lote', (e as Error).message); }
  }
  for (let i = 0; i < videos; i++) {
    const product = weightedPick((products ?? []) as (Product & { score?: number })[], usedP);
    try {
      vids.push(await createVideoAsset({ brandId, method: i % 2 ? 'ugc' : 'create', productId: product?.id, language: lang }));
    } catch (e) { console.warn('lote vídeo', (e as Error).message); }
  }
  return { created: ids.length + vids.length, ids, videos: vids };
}

/** Distribui conteúdo aprovado pelos próximos horários livres dos canais do piloto automático. */
export async function autoSchedule(brandId: string) {
  const { data: b } = await db().from('brands').select('*').eq('id', brandId).single();
  const brand = b as Brand;
  const ap = brand.autopilot as Autopilot;
  const { data: channels } = await db().from('channels').select('id, provider').eq('brand_id', brandId)
    .in('id', ap.channels?.length ? ap.channels : ['00000000-0000-0000-0000-000000000000']);
  if (!channels?.length) return 0;
  const swipes = ap.auto_approve ? ['approved', 'pending'] : ['approved'];
  const { data: assets } = await db().from('assets').select('id, kind, created_at').eq('brand_id', brandId).eq('status', 'ready').in('swipe', swipes).in('kind', ['image', 'carousel', 'video', 'blog']).order('created_at');
  const { data: booked } = await db().from('calendar').select('asset_id, scheduled_at, channel_id').eq('brand_id', brandId).gte('scheduled_at', new Date(Date.now() - 864e5).toISOString());
  const bookedAssets = new Set((booked ?? []).map((x) => x.asset_id));
  const todo = (assets ?? []).filter((a) => !bookedAssets.has(a.id));
  if (!todo.length) return 0;

  // gera horários: N posts/semana distribuídos, nas horas preferidas (hora de Lisboa ≈ UTC; ajusta com TZ_OFFSET)
  const perWeek = Math.max(1, Math.min(21, ap.posts_per_week ?? 5));
  const hours = ap.post_hours?.length ? ap.post_hours : [12, 19];
  const offset = Number(process.env.TZ_OFFSET_HOURS ?? 0);
  const taken = new Set((booked ?? []).map((x) => `${x.channel_id}|${x.scheduled_at.slice(0, 13)}`));
  const slots: Date[] = [];
  const stepDays = 7 / perWeek;
  for (let k = 0; slots.length < todo.length && k < 60; k++) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + 1 + Math.floor(k * stepDays));
    d.setUTCHours(hours[k % hours.length] - offset, 0, 0, 0);
    slots.push(d);
  }
  let n = 0;
  for (let i = 0; i < todo.length && i < slots.length; i++) {
    const a = todo[i];
    for (const ch of channels.filter((c) => channelFits(c.provider, a.kind))) {
      const key = `${ch.id}|${slots[i].toISOString().slice(0, 13)}`;
      if (taken.has(key)) continue;
      taken.add(key);
      await db().from('calendar').insert({ brand_id: brandId, asset_id: a.id, channel_id: ch.id, scheduled_at: slots[i].toISOString(), status: 'scheduled' });
      n++;
    }
  }
  return n;
}
