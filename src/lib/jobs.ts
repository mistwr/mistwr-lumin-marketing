import { db } from './supabase/admin';
import { scanBrand, auditBrand } from './dna';
import { createImageAssets, renderImageAsset, variations, translateImage, createCarousel, renderCarouselSlide } from './gen/image';
import { createVideoAsset, advanceVideo, editOrExtendVideo } from './gen/video';
import { createStoryAd, redoScene } from './gen/story';
import { createEmails, renderEmailHero } from './gen/email';
import { createBlogPost, renderBlogCover, researchKeywords } from './gen/blog';
import { syncCompetitor } from './publish/meta';
import { publishSlot } from './publish';
import { launchMetaCampaign } from './ads';
import { syncMetrics, buildReport } from './metrics';
import { nightlyBatch, autoSchedule } from './autopilot';
import { runInstruction } from './chat';
import { adsLoop } from './adsLoop';

export type JobType =
  | 'scan' | 'audit' | 'gen_images' | 'render_image' | 'gen_carousel' | 'render_slide' | 'variations' | 'translate_image'
  | 'gen_video' | 'gen_story' | 'video_edit' | 'redo_scene' | 'video_step' | 'gen_email' | 'email_hero' | 'gen_blog' | 'blog_cover' | 'research_keywords'
  | 'sync_competitor' | 'publish' | 'launch_campaign' | 'metrics' | 'report' | 'nightly' | 'schedule' | 'task' | 'ads_loop';

export interface Job { id: string; org_id: string | null; brand_id: string | null; type: JobType; payload: any; attempts: number; max_attempts: number }

export async function enqueue(type: JobType, payload: Record<string, unknown>, ctx: { brandId?: string | null; orgId?: string | null; runAt?: Date; maxAttempts?: number } = {}) {
  let orgId = ctx.orgId ?? null;
  if (!orgId && ctx.brandId) orgId = (await db().from('brands').select('org_id').eq('id', ctx.brandId).single()).data?.org_id ?? null;
  const { data, error } = await db().from('jobs').insert({
    type, payload, brand_id: ctx.brandId ?? null, org_id: orgId, run_at: (ctx.runAt ?? new Date()).toISOString(), max_attempts: ctx.maxAttempts ?? 3,
  }).select('id').single();
  if (error) throw error;
  return data.id as string;
}

/** Acorda o worker em background (Netlify). Sem bloquear o pedido. */
export function kick() {
  const base = process.env.URL || process.env.SITE_URL;
  if (!base) return;
  fetch(`${base}/.netlify/functions/worker-background`, { method: 'POST', headers: { 'x-worker-secret': process.env.WORKER_SECRET ?? '' } }).catch(() => {});
}

async function usage(orgId: string | null, kind: string, units = 1) {
  if (!orgId) return;
  await db().from('usage').insert({ org_id: orgId, kind, units });
}

async function run(job: Job): Promise<unknown> {
  const p = job.payload ?? {};
  const b = job.brand_id!;
  const ctx = { brandId: b, orgId: job.org_id };
  switch (job.type) {
    case 'scan': {
      const r = await scanBrand(b);
      await enqueue('audit', {}, ctx);
      await enqueue('research_keywords', {}, ctx);
      await enqueue('nightly', { force: true }, ctx); // primeiro baralho de swipe
      return r;
    }
    case 'audit': return auditBrand(b);
    case 'gen_images': {
      const ids = await createImageAssets({ brandId: b, ...p });
      for (const id of ids) await enqueue('render_image', { assetId: id }, ctx);
      return { ids };
    }
    case 'render_image': await usage(job.org_id, 'image'); return renderImageAsset(p.assetId);
    case 'gen_carousel': {
      const c = await createCarousel({ brandId: b, ...p });
      await enqueue('render_slide', { assetId: c.id, index: 0, total: c.slides }, ctx);
      return c;
    }
    case 'render_slide': {
      await usage(job.org_id, 'image');
      await renderCarouselSlide(p.assetId, p.index);
      if (p.index + 1 < p.total) await enqueue('render_slide', { ...p, index: p.index + 1 }, ctx);
      return { index: p.index };
    }
    case 'variations': {
      const ids = await variations(p.assetId, p.n ?? 3, p.note);
      for (const id of ids) await enqueue('render_image', { assetId: id }, ctx);
      return { ids };
    }
    case 'translate_image': {
      const ids = await translateImage(p.assetId, p.languages);
      for (const id of ids) await enqueue('render_image', { assetId: id }, ctx);
      return { ids };
    }
    case 'gen_video': {
      const id = await createVideoAsset({ brandId: b, ...p });
      await enqueue('video_step', { assetId: id }, { ...ctx, maxAttempts: 2 });
      return { id };
    }
    case 'gen_story': {
      const id = await createStoryAd({ brandId: b, ...p });
      await enqueue('video_step', { assetId: id }, { ...ctx, maxAttempts: 2 });
      return { id };
    }
    case 'video_edit': {
      const id = await editOrExtendVideo(p as any);
      await enqueue('video_step', { assetId: id }, { ...ctx, runAt: new Date(Date.now() + 40000), maxAttempts: 2 });
      return { id };
    }
    case 'redo_scene': {
      await redoScene(p.assetId, p.index, p.motion);
      await enqueue('video_step', { assetId: p.assetId }, { ...ctx, runAt: new Date(Date.now() + 45000), maxAttempts: 2 });
      return { ok: true };
    }
    case 'video_step': {
      if (job.attempts === 1) await usage(job.org_id, 'video');
      if ((p.polls ?? 0) > 120) throw new Error('O vídeo demorou demasiado (mais de 40 minutos)');
      const r = await advanceVideo(p.assetId);
      if (r.retryInSec) await enqueue('video_step', { assetId: p.assetId, polls: (p.polls ?? 0) + 1 }, { ...ctx, runAt: new Date(Date.now() + r.retryInSec * 1000), maxAttempts: 2 });
      return r;
    }
    case 'gen_email': {
      const ids = await createEmails({ brandId: b, ...p });
      if (p.withHero !== false) for (const id of ids) await enqueue('email_hero', { assetId: id }, ctx);
      return { ids };
    }
    case 'email_hero': await usage(job.org_id, 'image'); return renderEmailHero(p.assetId);
    case 'gen_blog': {
      const id = await createBlogPost({ brandId: b, ...p });
      await enqueue('blog_cover', { assetId: id }, ctx);
      return { id };
    }
    case 'blog_cover': await usage(job.org_id, 'image'); return renderBlogCover(p.assetId);
    case 'research_keywords': return researchKeywords(b);
    case 'sync_competitor': return syncCompetitor(p.competitorId);
    case 'publish': return publishSlot(p.calendarId);
    case 'launch_campaign': return launchMetaCampaign(p.campaignId);
    case 'metrics': return syncMetrics(b);
    case 'ads_loop': return adsLoop(b, !!p.force);
    case 'report': return buildReport(b, p.kind ?? 'weekly');
    case 'nightly': {
      const r = await nightlyBatch(b, !!p.force);
      for (const id of r.ids) await enqueue('render_image', { assetId: id }, ctx);
      for (const id of r.videos) await enqueue('video_step', { assetId: id }, { ...ctx, maxAttempts: 2 });
      return { created: r.created };
    }
    case 'schedule': return autoSchedule(b);
    case 'task': {
      const { data: t } = await db().from('scheduled_tasks').select('*').eq('id', p.taskId).single();
      if (!t) return null;
      const out = await runInstruction(t.brand_id, t.instruction);
      await db().from('scheduled_tasks').update({ last_run_at: new Date().toISOString() }).eq('id', t.id);
      return out;
    }
  }
  throw new Error('Tipo de job desconhecido: ' + job.type);
}

const ASSET_JOBS = new Set(['render_image', 'render_slide', 'video_step', 'email_hero', 'blog_cover']);

export async function processJob(job: Job) {
  try {
    const result = await run(job);
    await db().from('jobs').update({ status: 'done', result: (result ?? null) as any, error: null }).eq('id', job.id);
  } catch (e) {
    const msg = (e as Error).message?.slice(0, 1000) ?? 'erro';
    const final = job.attempts >= job.max_attempts;
    await db().from('jobs').update({
      status: final ? 'failed' : 'queued', error: msg,
      run_at: new Date(Date.now() + 30000 * job.attempts ** 2).toISOString(), locked_at: null,
    }).eq('id', job.id);
    if (final && ASSET_JOBS.has(job.type) && job.payload?.assetId) await db().from('assets').update({ status: 'failed', error: msg }).eq('id', job.payload.assetId);
    if (final && job.type === 'publish' && job.payload?.calendarId) await db().from('calendar').update({ status: 'failed', error: msg }).eq('id', job.payload.calendarId);
    if (final && job.type === 'scan' && job.brand_id) await db().from('brands').update({ status: 'error' }).eq('id', job.brand_id);
    console.error(`[job ${job.type}]`, msg);
  }
}

/** Processa jobs até acabar a fila ou o tempo. Usado pelo worker em background. */
export async function drain(deadlineMs: number, parallel = Number(process.env.WORKER_PARALLEL ?? 4)) {
  const start = Date.now();
  let done = 0;
  while (Date.now() - start < deadlineMs) {
    const { data, error } = await db().rpc('claim_jobs', { n: parallel });
    if (error) throw error;
    const jobs = (data ?? []) as Job[];
    if (!jobs.length) break;
    await Promise.all(jobs.map(processJob));
    done += jobs.length;
  }
  return done;
}
