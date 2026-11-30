'use client';
import { useMemo, useState } from 'react';
import { api, Badge, Button, Card, Empty, PageHead, useAction, useFetch, fmtDate } from '@/components/ui';

type S = { id: string; scheduled_at: string; status: string; permalink: string | null; error: string | null; assets: { title: string; kind: string; media: string[] } | null; channels: { provider: string; name: string } | null };

export default function Calendar() {
  const [offset, setOffset] = useState(0);
  const from = new Date(); from.setDate(1); from.setMonth(from.getMonth() + offset); from.setHours(0, 0, 0, 0);
  const to = new Date(from); to.setMonth(to.getMonth() + 1);
  const { data, reload } = useFetch<{ slots: S[] }>(`/api/calendar?from=${from.toISOString()}&to=${to.toISOString()}`, 20000);
  const { busy, run } = useAction();
  const [view, setView] = useState<'month' | 'list'>('list');
  const slots = data?.slots ?? [];
  const byDay = useMemo(() => {
    const m = new Map<string, S[]>();
    for (const s of slots) { const k = new Date(s.scheduled_at).toDateString(); m.set(k, [...(m.get(k) ?? []), s]); }
    return m;
  }, [slots]);
  const days: Date[] = [];
  const first = new Date(from); first.setDate(1 - ((from.getDay() + 6) % 7));
  for (let i = 0; i < 42; i++) { const d = new Date(first); d.setDate(first.getDate() + i); days.push(d); }
  const tone = (s: string) => (s === 'published' ? 'ok' : s === 'failed' ? 'bad' : s === 'publishing' ? 'warn' : 'mute');

  return (
    <div className="space-y-4">
      <PageHead title="Calendário" sub="Conteúdo agendado e publicado.">
        <Button variant="soft" busy={busy} onClick={() => run(() => api('/api/actions', { body: { action: 'schedule' } }), 'A preencher o calendário com o conteúdo aprovado…').then(() => setTimeout(reload, 4000))}>Preencher automaticamente</Button>
      </PageHead>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={() => setOffset(offset - 1)}>‹</Button>
          <span className="display capitalize">{from.toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' })}</span>
          <Button variant="ghost" onClick={() => setOffset(offset + 1)}>›</Button>
        </div>
        <div className="flex gap-1">
          <Button variant={view === 'list' ? 'primary' : 'ghost'} onClick={() => setView('list')}>Lista</Button>
          <Button variant={view === 'month' ? 'primary' : 'ghost'} onClick={() => setView('month')}>Mês</Button>
        </div>
      </div>

      {view === 'month' ? (
        <div className="grid grid-cols-7 gap-1 text-xs">
          {['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((d) => <div key={d} className="text-mute text-center py-1 font-mono">{d}</div>)}
          {days.map((d) => {
            const list = byDay.get(d.toDateString()) ?? [];
            return (
              <div key={d.toISOString()} className={`min-h-20 rounded-lg border border-line p-1 ${d.getMonth() !== from.getMonth() ? 'opacity-30' : ''} ${d.toDateString() === new Date().toDateString() ? 'border-lumin/50' : ''}`}>
                <div className="text-mute">{d.getDate()}</div>
                <div className="flex flex-wrap gap-0.5 mt-1">
                  {list.slice(0, 4).map((s) => s.assets?.media?.[0] && s.assets.kind !== 'video'
                    ? <img key={s.id} src={s.assets.media[0]} className={`w-7 h-7 rounded object-cover ring-1 ${s.status === 'published' ? 'ring-lumin' : s.status === 'failed' ? 'ring-bad' : 'ring-line'}`} alt="" />
                    : <span key={s.id} className="w-7 h-7 rounded bg-panel2 grid place-items-center">{s.assets?.kind === 'video' ? '▶' : '¶'}</span>)}
                  {list.length > 4 && <span className="text-mute">+{list.length - 4}</span>}
                </div>
              </div>
            );
          })}
        </div>
      ) : !slots.length ? <Empty title="Nada agendado neste mês" text="Aprova conteúdo no Swipe e usa 'Preencher automaticamente', ou agenda a partir da Biblioteca." /> : (
        <div className="space-y-2">
          {slots.map((s) => (
            <Card key={s.id} className="flex items-center gap-3 !p-3">
              {s.assets?.media?.[0] && s.assets.kind !== 'video' ? <img src={s.assets.media[0]} className="w-14 h-14 rounded-lg object-cover" alt="" /> : <div className="w-14 h-14 rounded-lg bg-panel2 grid place-items-center">{s.assets?.kind === 'video' ? '▶' : '¶'}</div>}
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">{s.assets?.title}</div>
                <div className="text-xs text-mute">{fmtDate(s.scheduled_at)} · {s.channels?.provider} {s.channels?.name}</div>
                {s.error && <div className="text-xs text-bad truncate">{s.error}</div>}
              </div>
              <Badge tone={tone(s.status) as any}>{s.status}</Badge>
              {s.permalink && <a href={s.permalink} target="_blank" className="text-xs text-lumin">ver</a>}
              {s.status === 'failed' && <button className="text-xs text-warn" onClick={() => run(() => api('/api/calendar', { method: 'PATCH', body: { id: s.id, retry: true, scheduledAt: new Date().toISOString() } }), 'Vai tentar de novo').then(reload)}>repetir</button>}
              {s.status !== 'published' && <button className="text-xs text-mute hover:text-bad" onClick={() => run(() => api('/api/calendar', { method: 'DELETE', body: { id: s.id } })).then(reload)}>✕</button>}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
