import { handle, body, need, requireBrand, kick, HttpError } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/supabase/admin';
import { enqueue, drain } from '@/lib/jobs';
import { resolveDecision } from '@/lib/adsLoop';
import { relayoutEmail, sendEmail, type Layout, type Theme } from '@/lib/gen/email';

export const maxDuration = 60;

/** Ações avulsas: relatórios, SEO, piloto automático, emails, tarefas agendadas, worker manual. */
export const POST = handle(async (req: Request) => {
  const b = await body(req);
  if (b.action === 'drain') {
    // Processa a fila diretamente (útil fora da Netlify ou para "forçar"). Até ~50s.
    if (req.headers.get('x-worker-secret') !== process.env.WORKER_SECRET) await requireUser();
    return { processed: await drain(50000, 3) };
  }
  const { brand } = await requireBrand();
  const ctx = { brandId: brand.id, orgId: brand.org_id };
  switch (b.action) {
    case 'report': await enqueue('report', { kind: b.kind ?? 'weekly' }, ctx); break;
    case 'audit': await enqueue('audit', {}, ctx); break;
    case 'metrics': await enqueue('metrics', {}, ctx); break;
    case 'keywords': await enqueue('research_keywords', {}, ctx); break;
    case 'autopilot_now': await enqueue('nightly', { force: true }, ctx); await enqueue('schedule', {}, { ...ctx, runAt: new Date(Date.now() + 15 * 60000) }); break;
    case 'schedule': await enqueue('schedule', {}, ctx); break;
    case 'ads_loop_now': await enqueue('metrics', {}, ctx); await enqueue('ads_loop', { force: true }, { ...ctx, runAt: new Date(Date.now() + 3 * 60000) }); break;
    case 'decision': return resolveDecision(brand.id, need(b.id, 'id'), !!b.approve);
    case 'email_layout': await relayoutEmail(need(b.assetId, 'assetId'), b.layout as Layout, b.theme as Theme); return { ok: true };
    case 'email_send': {
      const { data: ch } = await db().from('channels').select('account_id').eq('brand_id', brand.id).eq('provider', 'resend').limit(1).maybeSingle();
      if (!ch) throw new HttpError(400, 'Configura o envio de email (Resend) nas Definições');
      const to = String(need(b.to, 'Destinatários')).split(/[\s,;]+/).filter(Boolean);
      return sendEmail(need(b.assetId, 'assetId'), to, ch.account_id);
    }
    case 'task_save': {
      const row = { brand_id: brand.id, name: need(b.name, 'Nome'), instruction: need(b.instruction, 'Instrução'), cron_days: b.days ?? [1], hour: Number(b.hour ?? 8), active: b.active ?? true };
      if (b.id) await db().from('scheduled_tasks').update(row).eq('id', b.id).eq('brand_id', brand.id);
      else await db().from('scheduled_tasks').insert(row);
      return { ok: true };
    }
    case 'task_delete': await db().from('scheduled_tasks').delete().eq('id', b.id).eq('brand_id', brand.id); return { ok: true };
    case 'task_run': await enqueue('task', { taskId: need(b.id, 'id') }, ctx); break;
    case 'keyword_delete': await db().from('seo_keywords').delete().eq('id', b.id).eq('brand_id', brand.id); return { ok: true };
    default: throw new HttpError(400, 'Ação desconhecida');
  }
  kick();
  return { ok: true };
});
