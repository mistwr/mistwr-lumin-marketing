'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { api, Badge, Button, Card, Field, Input, PageHead, Select, Textarea, uploadFile, useAction, useFetch } from '@/components/ui';

type Ref = { id: string; org_id: string | null; name: string; niche: string; format: string; angle: string | null; blueprint: string; image_url: string | null; source: string; score: number; uses?: number };

export default function References() {
  const { data, reload } = useFetch<{ refs: Ref[] }>('/api/brand-current?part=refs');
  const [niche, setNiche] = useState('todos');
  const [n, setN] = useState({ name: '', blueprint: '', format: 'feed', image_url: '' });
  const { busy, run } = useAction();
  const refs = data?.refs ?? [];
  const niches = useMemo(() => ['todos', 'minhas', ...new Set(refs.map((r) => r.niche))], [refs]);
  const list = refs.filter((r) => niche === 'todos' || (niche === 'minhas' ? !!r.org_id : r.niche === niche));
  return (
    <div className="space-y-4">
      <PageHead title="Referências" sub="A biblioteca de formatos que convertem. Cada criativo recria a estrutura de uma referência com a tua marca. As que dão melhores resultados sobem no ranking." />
      <Card className="space-y-3">
        <div className="display">Adicionar referência própria</div>
        <div className="grid md:grid-cols-[1fr_140px_auto] gap-2">
          <Input placeholder="Nome (ex.: Anúncio da Zara que gostei)" value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} />
          <Select value={n.format} onChange={(e) => setN({ ...n, format: e.target.value })} options={[{ value: 'feed', label: 'Feed' }, { value: 'square', label: 'Quadrado' }, { value: 'story', label: 'Story' }, { value: 'landscape', label: 'Horizontal' }, { value: 'email', label: 'Email' }]} />
          <label className="rounded-xl border border-dashed border-line px-4 py-2.5 text-sm text-lumin cursor-pointer text-center">{n.image_url ? 'imagem ✓' : '+ imagem'}<input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) setN({ ...n, image_url: await uploadFile(f) }); }} /></label>
        </div>
        <Field label="Estrutura (opcional se carregares imagem)"><Textarea value={n.blueprint} onChange={(e) => setN({ ...n, blueprint: e.target.value })} placeholder="ex.: produto ao centro, preço grande em cima à direita, faixa com CTA em baixo" /></Field>
        <Button busy={busy} disabled={!n.image_url && !n.blueprint} onClick={() => run(() => api('/api/refs', { body: n }), 'Referência adicionada').then(() => { setN({ name: '', blueprint: '', format: 'feed', image_url: '' }); reload(); })}>Adicionar</Button>
      </Card>
      <div className="flex gap-1 flex-wrap">{niches.map((x) => <button key={x} onClick={() => setNiche(x)} className={`text-xs rounded-lg px-2.5 py-1 border ${niche === x ? 'border-lumin text-lumin' : 'border-line text-mute'}`}>{x}</button>)}</div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {list.map((r) => (
          <Card key={r.id} className="!p-2 space-y-2">
            {r.image_url ? <img src={r.image_url} className="aspect-square w-full object-cover rounded-xl" alt="" /> : <div className="aspect-square rounded-xl bg-ink border border-line p-3 text-[11px] text-mute overflow-hidden">{r.blueprint}</div>}
            <div className="text-sm font-medium">{r.name}</div>
            <div className="flex gap-1 flex-wrap"><Badge>{r.niche}</Badge><Badge>{r.format}</Badge>{r.angle && <Badge>{r.angle}</Badge>}<Badge tone={r.score > 1.2 ? 'ok' : 'mute'}>score {Number(r.score).toFixed(1)}</Badge></div>
            <div className="flex gap-2">
              <Link href={`/app/create?t=${r.format === 'email' ? 'email' : 'image'}&m=clone&ref=${r.id}`} className="flex-1"><Button variant="soft" className="w-full">Usar</Button></Link>
              {r.org_id && <Button variant="ghost" onClick={() => run(() => api('/api/refs', { method: 'DELETE', body: { id: r.id } })).then(reload)}>✕</Button>}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
