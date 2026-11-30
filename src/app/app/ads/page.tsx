'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, Badge, Button, Card, Empty, Field, Input, PageHead, Select, useAction, useFetch } from '@/components/ui';

type Camp = { id: string; name: string; objective: string; daily_budget: number; status: string; error: string | null; assets: { title: string; media: string[]; kind: string } | null; totals: { impressions: number; clicks: number; spend: number; conversions: number } | null };

function Ads() {
  const sp = useSearchParams();
  const { data, reload } = useFetch<{ campaigns: Camp[] }>('/api/ads', 15000);
  const { data: ch } = useFetch<{ channels: { id: string; provider: string; name: string }[] }>('/api/channels');
  const { data: assets } = useFetch<{ assets: { id: string; title: string; media: string[]; kind: string }[] }>('/api/assets?status=ready&limit=60');
  const accounts = (ch?.channels ?? []).filter((c) => c.provider === 'meta_ads');
  const creatives = (assets?.assets ?? []).filter((a) => ['image', 'video', 'carousel'].includes(a.kind) && a.media?.length);
  const [f, setF] = useState({ assetId: sp.get('asset') ?? '', channelId: '', objective: 'OUTCOME_TRAFFIC', dailyBudget: 5, link: '', countries: 'PT', ageMin: 18, ageMax: 65 });
  const [advice, setAdvice] = useState<any[] | null>(null);
  const { busy, run } = useAction();

  return (
    <div className="space-y-5">
      <PageHead title="Anúncios Meta" sub="As campanhas são criadas EM PAUSA. Só gastam dinheiro quando carregas em Ativar.">
        <Button variant="soft" busy={busy} onClick={() => run(() => api<any>('/api/ads', { body: { action: 'advise' } })).then((r) => r && setAdvice(r.advice))}>Sugestões de orçamento</Button>
      </PageHead>

      {advice && (
        <Card className="space-y-2">
          <div className="display">Recomendações (últimos 14 dias)</div>
          {!advice.length && <p className="text-sm text-mute">Ainda não há dados suficientes.</p>}
          {advice.map((a, i) => {
            const c = data?.campaigns.find((x) => x.id === a.campaign_id);
            return (
              <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
                <Badge tone={a.action === 'aumentar' ? 'ok' : a.action === 'pausar' || a.action === 'reduzir' ? 'bad' : 'warn'}>{a.action}</Badge>
                <b>{c?.name}</b> <span className="text-mute">{a.reason}</span>
                {a.new_daily_budget && <Button variant="soft" onClick={() => run(() => api('/api/ads', { method: 'PATCH', body: { id: a.campaign_id, dailyBudget: a.new_daily_budget } }), 'Orçamento atualizado').then(reload)}>Aplicar {a.new_daily_budget}€/dia</Button>}
              </div>
            );
          })}
        </Card>
      )}

      {!accounts.length ? (
        <Empty title="Liga a tua conta de anúncios" text="Em Canais & conta, liga a Meta. As contas de anúncios aparecem automaticamente."><a href="/app/settings"><Button>Ligar Meta</Button></a></Empty>
      ) : (
        <Card className="space-y-4">
          <div className="display">Nova campanha</div>
          <div className="grid grid-cols-3 md:grid-cols-6 gap-2 max-h-64 overflow-y-auto">
            {creatives.map((a) => (
              <button key={a.id} onClick={() => setF({ ...f, assetId: a.id })} className={`rounded-xl border-2 overflow-hidden ${f.assetId === a.id ? 'border-lumin' : 'border-transparent'}`}>
                {a.kind === 'video' ? <video src={a.media[0]} muted className="aspect-square w-full object-cover" /> : <img src={a.media[0]} className="aspect-square w-full object-cover" alt="" />}
              </button>
            ))}
          </div>
          <div className="grid md:grid-cols-3 gap-3">
            <Field label="Conta"><Select value={f.channelId} onChange={(e) => setF({ ...f, channelId: e.target.value })} options={[{ value: '', label: 'Escolher…' }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]} /></Field>
            <Field label="Objetivo"><Select value={f.objective} onChange={(e) => setF({ ...f, objective: e.target.value })} options={[{ value: 'OUTCOME_TRAFFIC', label: 'Tráfego para o site' }, { value: 'OUTCOME_LEADS', label: 'Leads' }, { value: 'OUTCOME_ENGAGEMENT', label: 'Interação' }, { value: 'OUTCOME_AWARENESS', label: 'Notoriedade' }, { value: 'OUTCOME_SALES', label: 'Vendas (precisa de pixel)' }]} /></Field>
            <Field label="Orçamento diário (€)"><Input type="number" min={1} value={f.dailyBudget} onChange={(e) => setF({ ...f, dailyBudget: Number(e.target.value) })} /></Field>
            <Field label="Link de destino"><Input value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} placeholder="https://…" /></Field>
            <Field label="Países" hint="Códigos separados por vírgula"><Input value={f.countries} onChange={(e) => setF({ ...f, countries: e.target.value })} /></Field>
            <Field label="Idade"><div className="flex gap-2"><Input type="number" value={f.ageMin} onChange={(e) => setF({ ...f, ageMin: Number(e.target.value) })} /><Input type="number" value={f.ageMax} onChange={(e) => setF({ ...f, ageMax: Number(e.target.value) })} /></div></Field>
          </div>
          <Button busy={busy} disabled={!f.assetId || !f.channelId} onClick={() => run(() => api('/api/ads', { body: { ...f, countries: f.countries.split(/[\s,]+/).filter(Boolean).map((c) => c.toUpperCase()) } }), 'A criar a campanha em pausa…').then(() => setTimeout(reload, 4000))}>Criar campanha (em pausa)</Button>
        </Card>
      )}

      <div className="space-y-2">
        {(data?.campaigns ?? []).map((c) => (
          <Card key={c.id} className="flex flex-wrap items-center gap-3 !p-3">
            {c.assets?.media?.[0] && (c.assets.kind === 'video' ? <video src={c.assets.media[0]} muted className="w-14 h-14 rounded-lg object-cover" /> : <img src={c.assets.media[0]} className="w-14 h-14 rounded-lg object-cover" alt="" />)}
            <div className="flex-1 min-w-[160px]">
              <div className="text-sm font-medium">{c.name}</div>
              <div className="text-xs text-mute">{c.objective.replace('OUTCOME_', '').toLowerCase()} · {c.daily_budget}€/dia</div>
              {c.error && <div className="text-xs text-bad">{c.error}</div>}
            </div>
            {c.totals && <div className="text-xs text-mute font-mono">{c.totals.impressions} impr · {c.totals.clicks} cliques · {c.totals.spend.toFixed(2)}€ · {c.totals.conversions} conv</div>}
            <Badge tone={c.status === 'active' ? 'ok' : c.status === 'failed' ? 'bad' : 'warn'}>{c.status}</Badge>
            {c.status === 'paused' && <Button busy={busy} onClick={() => run(() => api('/api/ads', { method: 'PATCH', body: { id: c.id, active: true } }), 'Campanha ativa').then(reload)}>Ativar</Button>}
            {c.status === 'active' && <Button variant="soft" busy={busy} onClick={() => run(() => api('/api/ads', { method: 'PATCH', body: { id: c.id, active: false } }), 'Em pausa').then(reload)}>Pausar</Button>}
          </Card>
        ))}
      </div>
    </div>
  );
}
export default function Page() { return <Suspense><Ads /></Suspense>; }
