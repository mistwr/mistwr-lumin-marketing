'use client';
import { useEffect, useState } from 'react';
import { api, Badge, Button, Card, Field, Input, PageHead, Textarea, useAction, useFetch } from '@/components/ui';

const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
type Task = { id: string; name: string; instruction: string; cron_days: number[]; hour: number; active: boolean; last_run_at: string | null };

export default function Autopilot() {
  const { data } = useFetch<any>('/api/brand-current');
  const { data: ch } = useFetch<{ channels: { id: string; provider: string; name: string }[] }>('/api/channels');
  const { data: tasks, reload } = useFetch<{ tasks: Task[] }>('/api/brand-current?part=tasks');
  const [ap, setAp] = useState<any>(null);
  const [t, setT] = useState({ name: '', instruction: '', days: [1], hour: 8 });
  const { busy, run } = useAction();
  useEffect(() => { if (data?.brand) setAp(data.brand.autopilot); }, [data]);
  if (!ap) return <div className="text-mute pulse-soft">A carregar…</div>;
  const social = (ch?.channels ?? []).filter((c) => ['instagram', 'facebook', 'linkedin', 'tiktok', 'wordpress', 'webhook'].includes(c.provider));
  const save = (next = ap) => run(() => api('/api/brands', { method: 'PATCH', body: { id: data.brand.id, autopilot: next } }), 'Guardado');

  return (
    <div className="space-y-5">
      <PageHead title="Piloto automático" sub="Todas as noites a LUMIN cria ideias novas, tu fazes swipe de manhã e ela publica nos horários certos.">
        <Button variant="soft" busy={busy} onClick={() => run(() => api('/api/actions', { body: { action: 'autopilot_now' } }), 'A gerar um lote agora…')}>Correr agora</Button>
      </PageHead>
      <Card className="space-y-5">
        <div className="flex items-center justify-between">
          <div><div className="display text-lg">Estado</div><p className="text-sm text-mute">Lote às 2h, agendamento às 3h, métricas às 6h, relatório às 7h (hora de Lisboa).</p></div>
          <button onClick={() => { const n = { ...ap, enabled: !ap.enabled }; setAp(n); save(n); }} className={`w-16 h-9 rounded-full p-1 transition ${ap.enabled ? 'bg-lumin' : 'bg-panel2 border border-line'}`}>
            <span className={`block w-7 h-7 rounded-full bg-ink transition ${ap.enabled ? 'translate-x-7' : ''}`} />
          </button>
        </div>
        <div className="grid md:grid-cols-4 gap-3">
          <Field label="Ideias por noite" hint="O baralho de swipe fica sempre com este tamanho"><Input type="number" min={2} max={40} value={ap.batch_size} onChange={(e) => setAp({ ...ap, batch_size: Number(e.target.value) })} /></Field>
          <Field label="Posts por semana"><Input type="number" min={1} max={21} value={ap.posts_per_week} onChange={(e) => setAp({ ...ap, posts_per_week: Number(e.target.value) })} /></Field>
          <Field label="% de vídeos"><Input type="number" min={0} max={100} value={Math.round((ap.video_share ?? 0) * 100)} onChange={(e) => setAp({ ...ap, video_share: Number(e.target.value) / 100 })} /></Field>
          <Field label="Horas de publicação" hint="ex.: 12, 19"><Input value={(ap.post_hours ?? []).join(', ')} onChange={(e) => setAp({ ...ap, post_hours: e.target.value.split(/[\s,]+/).map(Number).filter((n) => n >= 0 && n < 24) })} /></Field>
        </div>
        <Field label="Publicar em">
          <div className="flex flex-wrap gap-2">
            {!social.length && <span className="text-sm text-mute">Liga canais em <a className="text-lumin underline" href="/app/settings">Canais & conta</a>.</span>}
            {social.map((c) => {
              const on = ap.channels?.includes(c.id);
              return <button key={c.id} onClick={() => setAp({ ...ap, channels: on ? ap.channels.filter((x: string) => x !== c.id) : [...(ap.channels ?? []), c.id] })} className={`px-3 py-1.5 rounded-lg text-sm border ${on ? 'border-lumin text-lumin bg-lumin/10' : 'border-line text-mute'}`}>{c.provider} · {c.name}</button>;
            })}
          </div>
        </Field>
        <label className="flex items-center gap-3 text-sm">
          <input type="checkbox" checked={!!ap.auto_approve} onChange={(e) => setAp({ ...ap, auto_approve: e.target.checked })} className="w-5 h-5 accent-[#a0ffb8]" />
          Publicar sem aprovação <span className="text-mute">(não recomendado: o swipe dá-te controlo e ensina a IA)</span>
        </label>
        <Button busy={busy} onClick={() => save()}>Guardar</Button>
      </Card>

      <Card className="space-y-4">
        <div><div className="display text-lg">Tarefas agendadas</div><p className="text-sm text-mute">Instruções em linguagem normal que correm sozinhas. Ex.: "Todas as segundas, 3 posts de oferta para o produto mais caro".</p></div>
        {(tasks?.tasks ?? []).map((x) => (
          <div key={x.id} className="flex flex-wrap items-center gap-2 border border-line rounded-xl p-3">
            <div className="flex-1 min-w-[200px]"><div className="text-sm font-medium">{x.name}</div><div className="text-xs text-mute">{x.instruction}</div></div>
            <Badge>{x.cron_days.map((d) => DAYS[d]).join(' ')} · {x.hour}h</Badge>
            <Button variant="ghost" onClick={() => run(() => api('/api/actions', { body: { action: 'task_run', id: x.id } }), 'A correr…')}>▶</Button>
            <Button variant="ghost" onClick={() => run(() => api('/api/actions', { body: { action: 'task_delete', id: x.id } })).then(reload)}>✕</Button>
          </div>
        ))}
        <div className="grid md:grid-cols-[1fr_2fr] gap-2">
          <Input placeholder="Nome" value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} />
          <Textarea rows={1} placeholder="Instrução" value={t.instruction} onChange={(e) => setT({ ...t, instruction: e.target.value })} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {DAYS.map((d, i) => <button key={d} onClick={() => setT({ ...t, days: t.days.includes(i) ? t.days.filter((x) => x !== i) : [...t.days, i] })} className={`w-10 py-1 rounded-lg text-xs border ${t.days.includes(i) ? 'border-lumin text-lumin' : 'border-line text-mute'}`}>{d}</button>)}
          <Input type="number" min={0} max={23} value={t.hour} onChange={(e) => setT({ ...t, hour: Number(e.target.value) })} className="!w-20" />
          <Button busy={busy} disabled={!t.name || !t.instruction} onClick={() => run(() => api('/api/actions', { body: { action: 'task_save', ...t } }), 'Tarefa criada').then(() => { setT({ name: '', instruction: '', days: [1], hour: 8 }); reload(); })}>Adicionar</Button>
        </div>
      </Card>
    </div>
  );
}
