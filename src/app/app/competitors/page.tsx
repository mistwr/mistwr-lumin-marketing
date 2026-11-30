'use client';
import { useState } from 'react';
import { api, Badge, Button, Card, Empty, Field, Input, Modal, PageHead, Select, useAction, useFetch } from '@/components/ui';

type Ad = { id: string; competitor_id: string; page_name: string; body: string | null; title: string | null; image_url: string | null; snapshot_url: string; days_running: number | null };
type C = { id: string; name: string; page_id: string | null; last_synced_at: string | null };

export default function Competitors() {
  const { data, reload } = useFetch<{ competitors: C[]; ads: Ad[] }>('/api/brand-current?part=competitors', 15000);
  const { data: prods } = useFetch<{ products: { id: string; name: string }[] }>('/api/brand-current?part=products');
  const [q, setQ] = useState('');
  const [results, setResults] = useState<{ page_id: string; page_name: string; ads: number }[]>([]);
  const [filter, setFilter] = useState('');
  const [clone, setClone] = useState<Ad | null>(null);
  const [cl, setCl] = useState({ n: 3, aspect: 'feed', productId: '', note: '' });
  const { busy, run } = useAction();
  const ads = (data?.ads ?? []).filter((a) => !filter || a.competitor_id === filter);

  return (
    <div className="space-y-4">
      <PageHead title="Concorrentes" sub="Anúncios ativos na Meta. Os que estão ativos há mais tempo costumam ser os que funcionam: clona a ideia com a tua marca." />
      <Card className="space-y-3">
        <div className="flex gap-2">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome do concorrente (como aparece no Facebook)" onKeyDown={(e) => e.key === 'Enter' && run(() => api<any>(`/api/competitors?q=${encodeURIComponent(q)}`)).then((r) => r && setResults(r.results))} />
          <Button busy={busy} onClick={() => run(() => api<any>(`/api/competitors?q=${encodeURIComponent(q)}`)).then((r) => r && setResults(r.results))}>Procurar</Button>
        </div>
        {results.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {results.map((r) => (
              <button key={r.page_id} onClick={() => run(() => api('/api/competitors', { body: { name: r.page_name, page_id: r.page_id } }), `A puxar anúncios de ${r.page_name}…`).then(() => { setResults([]); setQ(''); setTimeout(reload, 5000); })}
                className="rounded-xl border border-line px-3 py-2 text-sm hover:border-lumin/50">{r.page_name} <span className="text-mute">· {r.ads} ads</span></button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setFilter('')} className={`text-xs rounded-lg px-2 py-1 border ${!filter ? 'border-lumin text-lumin' : 'border-line text-mute'}`}>Todos</button>
          {(data?.competitors ?? []).map((c) => (
            <span key={c.id} className={`inline-flex items-center gap-2 text-xs rounded-lg px-2 py-1 border ${filter === c.id ? 'border-lumin text-lumin' : 'border-line text-mute'}`}>
              <button onClick={() => setFilter(c.id)}>{c.name}</button>
              <button title="atualizar" onClick={() => run(() => api('/api/competitors', { body: { action: 'sync', id: c.id } }), 'A atualizar…')}>⟳</button>
              <button title="remover" onClick={() => run(() => api('/api/competitors', { method: 'DELETE', body: { id: c.id } })).then(reload)}>✕</button>
            </span>
          ))}
        </div>
      </Card>

      {!ads.length ? <Empty title="Sem anúncios ainda" text="Adiciona concorrentes acima. É preciso ligar a Meta em Canais & conta (ou definir META_ADLIB_TOKEN)." /> : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {ads.map((a) => (
            <Card key={a.id} className="!p-2 space-y-2">
              {a.image_url ? <img src={a.image_url} className="aspect-square w-full object-cover rounded-xl" alt="" /> : <a href={a.snapshot_url} target="_blank" className="aspect-square rounded-xl bg-panel2 grid place-items-center text-xs text-mute">ver anúncio ↗</a>}
              <div className="flex items-center justify-between gap-1"><span className="text-xs font-medium truncate">{a.page_name}</span>{a.days_running != null && <Badge tone={a.days_running > 30 ? 'ok' : 'mute'}>{a.days_running}d</Badge>}</div>
              <p className="text-xs text-mute line-clamp-3">{a.body}</p>
              <Button className="w-full" variant="soft" onClick={() => setClone(a)}>Clonar com a minha marca</Button>
            </Card>
          ))}
        </div>
      )}

      <Modal open={!!clone} onClose={() => setClone(null)} title="Clonar anúncio">
        <div className="space-y-3">
          <p className="text-sm text-mute">Recriamos a ideia e a estrutura com a tua marca, produto e tom. O texto e as imagens do concorrente nunca são copiados.</p>
          <Field label="Produto"><Select value={cl.productId} onChange={(e) => setCl({ ...cl, productId: e.target.value })} options={[{ value: '', label: 'Marca em geral' }, ...(prods?.products ?? []).map((p) => ({ value: p.id, label: p.name }))]} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Formato"><Select value={cl.aspect} onChange={(e) => setCl({ ...cl, aspect: e.target.value })} options={[{ value: 'feed', label: 'Feed' }, { value: 'square', label: 'Quadrado' }, { value: 'story', label: 'Story' }]} /></Field>
            <Field label="Quantos"><Input type="number" min={1} max={6} value={cl.n} onChange={(e) => setCl({ ...cl, n: Number(e.target.value) })} /></Field>
          </div>
          <Field label="Direção (opcional)"><Input value={cl.note} onChange={(e) => setCl({ ...cl, note: e.target.value })} placeholder="ex.: com oferta de 10%" /></Field>
          <Button className="w-full" busy={busy} onClick={() => run(() => api('/api/competitors', { body: { action: 'clone', adId: clone!.id, ...cl, productId: cl.productId || null } }), 'A clonar… vê no Swipe').then(() => setClone(null))}>Clonar</Button>
        </div>
      </Modal>
    </div>
  );
}
