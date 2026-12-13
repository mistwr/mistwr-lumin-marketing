import { db } from './supabase/admin';
import { enqueue } from './jobs';

/** Hora local (Lisboa por defeito). */
function local(d = new Date()) {
  const tz = process.env.TZ_NAME || 'Europe/Lisbon';
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', weekday: 'short', day: '2-digit', year: 'numeric', month: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return { hour: Number(get('hour')), dow: days.indexOf(get('weekday')), day: Number(get('day')), date: `${get('year')}-${get('month')}-${get('day')}` };
}

/** Enfileira uma vez por chave (evita repetir o mesmo trabalho na mesma janela). */
async function once(type: Parameters<typeof enqueue>[0], brandId: string, key: string, payload: Record<string, unknown> = {}) {
  const { data } = await db().from('jobs').select('id').eq('type', type).eq('brand_id', brandId).eq('payload->>key', key).limit(1);
  if (data?.length) return false;
  await enqueue(type, { ...payload, key }, { brandId });
  return true;
}

/** Corre a cada 10 minutos. */
export async function tick() {
  const now = new Date();
  const t = local(now);
  let queued = 0;

  // 1) publicações vencidas
  const { data: due } = await db().from('calendar').select('id, brand_id').eq('status', 'scheduled').lte('scheduled_at', now.toISOString()).not('channel_id', 'is', null).limit(50);
  for (const s of due ?? []) {
    await db().from('calendar').update({ status: 'publishing' }).eq('id', s.id).eq('status', 'scheduled');
    await enqueue('publish', { calendarId: s.id }, { brandId: s.brand_id, maxAttempts: 2 });
    queued++;
  }

  const { data: brands } = await db().from('brands').select('id, autopilot, status').eq('status', 'ready');
  for (const b of brands ?? []) {
    const ap = b.autopilot ?? {};
    // 2) lote noturno às 2h + agendamento às 3h
    if (ap.enabled && t.hour === 2 && (await once('nightly', b.id, `nightly:${t.date}`))) queued++;
    if (ap.enabled && t.hour === 3 && (await once('schedule', b.id, `schedule:${t.date}`))) queued++;
    // 3) métricas às 6h, relatório diário às 7h, semanal à segunda, mensal no dia 1
    if (t.hour === 6 && (await once('metrics', b.id, `metrics:${t.date}`))) queued++;
    if (t.hour === 7 && (await once('report', b.id, `daily:${t.date}`, { kind: 'daily' }))) queued++;
    if (t.hour === 7 && t.dow === 1 && (await once('report', b.id, `weekly:${t.date}`, { kind: 'weekly' }))) queued++;
    if (t.hour === 7 && t.day === 1 && (await once('report', b.id, `monthly:${t.date}`, { kind: 'monthly' }))) queued++;
    // 3b) agente de anúncios às 8h (depois das métricas)
    if (ap.ads?.enabled && t.hour === 8 && (await once('ads_loop', b.id, `ads:${t.date}`))) queued++;
    // 4) concorrentes: atualiza à segunda às 5h
    if (t.hour === 5 && t.dow === 1) {
      const { data: comps } = await db().from('competitors').select('id').eq('brand_id', b.id);
      for (const c of comps ?? []) if (await once('sync_competitor', b.id, `comp:${c.id}:${t.date}`, { competitorId: c.id })) queued++;
    }
  }

  // 5) tarefas agendadas do utilizador
  const { data: tasks } = await db().from('scheduled_tasks').select('id, brand_id, cron_days, hour, last_run_at').eq('active', true).eq('hour', t.hour);
  for (const task of tasks ?? []) {
    if (!task.cron_days.includes(t.dow)) continue;
    if (await once('task', task.brand_id, `task:${task.id}:${t.date}`, { taskId: task.id })) queued++;
  }
  return queued;
}
