'use client';
import { useEffect, useState } from 'react';
import { api, Badge, Button, Card, Field, Input, PageHead, Textarea, fmtDate, useAction, useFetch } from '@/components/ui';

const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
type Decision = { id: string; action: string; old_budget: number | null; new_budget: number | null; reason: string; status: string; error: string | null; created_at: string; ad_campaigns: { name: string } | null };
const ADS0 = { enabled: false, max_daily_total: 20, max_step_pct: 30, auto_scale: false, auto_pause: true, auto_creatives: true };
const TONE: Record<string, 'ok' | 'warn' | 'bad' | 'mute'> = { applied: 'ok', pending: 'warn', failed: 'bad', rejected: 'mute', skipped: 'mute' };
const LABEL: Record<string, string> = { applied: 'aplicado', pending: 'à espera de ti', failed: 'erro', rejected: 'recusado', skipped: 'sem ação' };
type Task = { id: string; name: string; instruction: string; cron_days: number[]; hour: number; active: boolean; last_run_at: string | null };

export default function Autopilot() {
  const { data } = useFetch<any>('/api/brand-current');
  const { data: ch } = useFetch<{ channels: { id: string; provider: string; name: string }[] }>('/api/channels');
  const { data: tasks, reload } = useFetch<{ tasks: Task[] }>('/api/brand-current?part=tasks');
  const { data: dec, reload: reloadDec } = useFetch<{ decisions: Decision[] }>('/api/brand-current?part=decisions');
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

      <Card className="space-y-5">
        {(() => {
          const ads = { ...ADS0, ...(ap.ads ?? {}) };
          const setAds = (patch: Partial<typeof ADS0>) => setAp({ ...ap, ads: { ...ads, ...patch } });
          const box = (k: 'auto_scale' | 'auto_pause' | 'auto_creatives', label: string, hint: string) => (
            <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={!!ads[k]} onChange={(e) => setAds({ [k]: e.target.checked })} className="w-5 h-5 mt-0.5 accent-[#a0ffb8]" /><span>{label} <span className="text-mute">{hint}</span></span></label>
          );
          return (<>
            <div className="flex items-center justify-between gap-3">
              <div><div className="display text-lg">Agente de anúncios</div><p className="text-sm text-mute">Todos os dias às 8h lê os resultados da Meta, decide e ajusta orçamentos dentro dos teus limites. Lançar campanhas novas continua a precisar do teu OK.</p></div>
              <button onClick={() => { const n = { ...ap, ads: { ...ads, enabled: !ads.enabled } }; setAp(n); save(n); }} className={`shrink-0 w-16 h-9 rounded-full p-1 transition ${ads.enabled ? 'bg-lumin' : 'bg-panel2 border border-line'}`}>
                <span className={`block w-7 h-7 rounded-full bg-ink transition ${ads.enabled ? 'translate-x-7' : ''}`} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Teto diário total (€)" hint="Soma de todas as campanhas ativas"><Input type="number" min={1} value={ads.max_daily_total} onChange={(e) => setAds({ max_daily_total: Number(e.target.value) })} /></Field>
              <Field label="Subida máx. por dia (%)"><Input type="number" min={5} max={100} value={ads.max_step_pct} onChange={(e) => setAds({ max_step_pct: Number(e.target.value) })} /></Field>
            </div>
            <div className="space-y-2">
              {box('auto_pause', 'Pausar/reduzir sozinho', '(corta o que está a queimar dinheiro)')}
              {box('auto_scale', 'Escalar sozinho', '(sobe orçamento dos vencedores, sempre abaixo do teto)')}
              {box('auto_creatives', 'Criar criativos novos', '(quando um anúncio cansa, gera ideias novas para o swipe)')}
            </div>
            <div className="flex gap-2">
              <Button busy={busy} onClick={() => save()}>Guardar</Button>
              <Button variant="soft" busy={busy} onClick={() => run(() => api('/api/actions', { body: { action: 'ads_loop_now' } }), 'Métricas a sincronizar; o agente decide daqui a ~3 min')}>Correr agora</Button>
            </div>
            <div className="space-y-2">
              {!(dec?.decisions ?? []).length && <p className="text-sm text-mute">Ainda sem decisões.</p>}
              {(dec?.decisions ?? []).map((d) => (
                <div key={d.id} className="border border-line rounded-xl p-3 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium flex-1 min-w-[140px]">{d.ad_campaigns?.name ?? 'Campanha'} · {d.action.replace('_', ' ')}{d.new_budget != null && d.old_budget != null && d.new_budget !== d.old_budget ? ` ${d.old_budget}€ → ${d.new_budget}€` : ''}</span>
                    <Badge tone={TONE[d.status]}>{LABEL[d.status] ?? d.status}</Badge>
                  </div>
                  <div className="text-xs text-mute">{fmtDate(d.created_at)} · {d.error ?? d.reason}</div>
                  {d.status === 'pending' && (
                    <div className="flex gap-2 pt-1">
                      <Button busy={busy} onClick={() => run(() => api('/api/actions', { body: { action: 'decision', id: d.id, approve: true } }), 'Aplicado').then(reloadDec)}>Aprovar</Button>
                      <Button variant="ghost" busy={busy} onClick={() => run(() => api('/api/actions', { body: { action: 'decision', id: d.id, approve: false } }), 'Recusado').then(reloadDec)}>Recusar</Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>);
        })()}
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
