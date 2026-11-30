'use client';
import { useMemo, useState } from 'react';
import { api, Badge, Button, Card, Empty, PageHead, Tabs, useAction, useFetch } from '@/components/ui';

type R = { id: string; kind: string; content: any; created_at: string };
type M = { day: string; provider: string; reach: number; impressions: number; clicks: number; likes: number; comments: number; shares: number; saves: number; spend: number; conversions: number; asset_id: string; assets: { title: string; media: string[]; kind: string } | null };

export default function Analytics() {
  const { data: rep, reload } = useFetch<{ reports: R[] }>('/api/brand-current?part=reports', 20000);
  const { data: met } = useFetch<{ metrics: M[] }>('/api/brand-current?part=metrics');
  const [kind, setKind] = useState('weekly');
  const { busy, run } = useAction();
  const reports = (rep?.reports ?? []).filter((r) => r.kind === kind);
  const r = reports[0]?.content;
  const m = met?.metrics ?? [];
  const tot = useMemo(() => m.reduce((t, x) => ({ reach: t.reach + x.reach, clicks: t.clicks + x.clicks, eng: t.eng + x.likes + x.comments + x.shares + x.saves, spend: t.spend + Number(x.spend), conv: t.conv + x.conversions }), { reach: 0, clicks: 0, eng: 0, spend: 0, conv: 0 }), [m]);
  const days = useMemo(() => {
    const map = new Map<string, number>();
    for (const x of m) map.set(x.day, (map.get(x.day) ?? 0) + (x.reach || x.impressions));
    return [...map.entries()].sort();
  }, [m]);
  const max = Math.max(1, ...days.map(([, v]) => v));
  const top = useMemo(() => {
    const per = new Map<string, M & { score: number }>();
    for (const x of m) { const s = x.likes + x.comments * 2 + x.shares * 3 + x.saves * 3 + x.clicks * 2; const cur = per.get(x.asset_id); if (!cur || s > cur.score) per.set(x.asset_id, { ...x, score: s }); }
    return [...per.values()].sort((a, b) => b.score - a.score).slice(0, 6);
  }, [m]);

  return (
    <div className="space-y-5">
      <PageHead title="Resultados" sub="Métricas dos últimos 30 dias e relatórios com o que fazer a seguir.">
        <Button variant="soft" busy={busy} onClick={() => run(() => api('/api/actions', { body: { action: 'metrics' } }), 'A atualizar métricas…')}>Atualizar métricas</Button>
        <Button busy={busy} onClick={() => run(() => api('/api/actions', { body: { action: 'report', kind } }), 'A preparar o relatório…').then(() => setTimeout(reload, 8000))}>Gerar relatório</Button>
      </PageHead>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[['Alcance', tot.reach], ['Interações', tot.eng], ['Cliques', tot.clicks], ['Gasto ads', tot.spend.toFixed(2) + '€'], ['Conversões', tot.conv]].map(([l, v]) => (
          <Card key={l as string}><div className="text-xs font-mono text-mute uppercase">{l}</div><div className="display text-2xl mt-1">{v}</div></Card>
        ))}
      </div>
      {days.length > 1 && (
        <Card>
          <div className="text-xs font-mono text-mute uppercase mb-3">Alcance por dia</div>
          <div className="flex items-end gap-1 h-32">
            {days.map(([d, v]) => <div key={d} title={`${d}: ${v}`} className="flex-1 bg-lumin/70 rounded-t" style={{ height: `${(v / max) * 100}%` }} />)}
          </div>
        </Card>
      )}
      {top.length > 0 && (
        <Card>
          <div className="text-xs font-mono text-mute uppercase mb-3">Melhores conteúdos</div>
          <div className="grid grid-cols-3 md:grid-cols-6 gap-2">
            {top.map((t) => <div key={t.asset_id} className="space-y-1">{t.assets?.media?.[0] && t.assets.kind !== 'video' ? <img src={t.assets.media[0]} className="aspect-square w-full rounded-lg object-cover" alt="" /> : <div className="aspect-square rounded-lg bg-panel2" />}<div className="text-[11px] text-mute line-clamp-2">{t.assets?.title}</div></div>)}
          </div>
        </Card>
      )}
      <Tabs value={kind} onChange={setKind} items={[{ value: 'daily', label: 'Diário' }, { value: 'weekly', label: 'Semanal' }, { value: 'monthly', label: 'Mensal' }, { value: 'strategy', label: 'Estratégia' }]} />
      {!r ? <Empty title="Sem relatório" text="Gera um relatório ou espera pelo automático (diário 7h, semanal à segunda, mensal no dia 1)." /> : kind === 'strategy' ? (
        <Card><div className="display text-lg">Auditoria {r.score}/100</div><p className="text-sm text-mute mt-1">{r.summary}</p><Button className="mt-3" variant="soft" onClick={() => run(() => api('/api/actions', { body: { action: 'audit' } }), 'A refazer a auditoria…')}>Refazer auditoria</Button></Card>
      ) : (
        <Card className="space-y-3">
          <h3 className="display text-xl">{r.headline}</h3>
          <p className="text-sm text-mute">{r.summary}</p>
          <div className="flex flex-wrap gap-2">{r.kpis?.map((k: any, i: number) => <Badge key={i} tone={k.trend === 'up' ? 'ok' : k.trend === 'down' ? 'bad' : 'mute'}>{k.label}: {k.value}</Badge>)}</div>
          <div className="space-y-1">{r.recommendations?.map((x: any, i: number) => <div key={i} className="text-sm"><Badge>{x.type}</Badge> {x.text}</div>)}</div>
          {r.next_content?.length > 0 && (
            <div className="space-y-1">
              <div className="text-xs font-mono text-mute uppercase">Próximo conteúdo sugerido</div>
              {r.next_content.map((x: any, i: number) => (
                <div key={i} className="flex items-center gap-2 text-sm"><span className="flex-1"><b>{x.angle}:</b> {x.idea}</span>
                  <button className="text-xs text-lumin" onClick={() => run(() => api('/api/create', { body: { type: 'image', method: 'create', n: 2, note: x.idea, angle: x.angle } }), 'A criar…')}>criar</button></div>
              ))}
            </div>
          )}
          <div className="text-xs text-mute">{new Date(reports[0].created_at).toLocaleString('pt-PT')}</div>
        </Card>
      )}
    </div>
  );
}
