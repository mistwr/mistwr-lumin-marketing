'use client';
import { useEffect, useState } from 'react';
import { api, Button, Card, Chips, Field, Input, PageHead, Textarea, uploadFile, useAction, useFetch } from '@/components/ui';

type P = { id: string; name: string; description: string | null; price: number | null; image_url: string | null; url: string | null; active: boolean };

export default function DNA() {
  const { data, reload } = useFetch<any>('/api/brand-current');
  const { data: prods, reload: reloadP } = useFetch<{ products: P[] }>('/api/brand-current?part=products');
  const [b, setB] = useState<any>(null);
  const { busy, run } = useAction();
  useEffect(() => { if (data?.brand) setB(data.brand); }, [data]);
  if (!b) return <div className="text-mute pulse-soft">A carregar…</div>;
  const set = (k: string, v: unknown) => setB({ ...b, [k]: v });
  const save = () => run(() => api('/api/brands', { method: 'PATCH', body: b }), 'Brand DNA guardado').then(reload);

  return (
    <div className="space-y-5">
      <PageHead title="Brand DNA" sub="Tudo o que a IA sabe sobre a tua marca. Cada conteúdo segue isto.">
        <Button variant="soft" busy={busy} onClick={() => run(() => api('/api/brands', { method: 'PATCH', body: { id: b.id, rescan: true } }), 'A ler o site de novo…')}>Voltar a ler o site</Button>
        <Button busy={busy} onClick={save}>Guardar</Button>
      </PageHead>

      <div className="grid md:grid-cols-3 gap-4">
        <Card className="space-y-4">
          <Field label="Logo">
            <div className="flex items-center gap-3">
              <div className="w-20 h-20 rounded-xl bg-white/90 grid place-items-center overflow-hidden">{b.logo_url ? <img src={b.logo_url} className="max-w-full max-h-full object-contain" alt="logo" /> : <span className="text-ink text-xs">sem logo</span>}</div>
              <label className="text-sm text-lumin cursor-pointer">Trocar<input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) set('logo_url', await uploadFile(f)); }} /></label>
            </div>
          </Field>
          <Field label="Nome"><Input value={b.name ?? ''} onChange={(e) => set('name', e.target.value)} /></Field>
          <Field label="Site"><Input value={b.url ?? ''} onChange={(e) => set('url', e.target.value)} /></Field>
          <Field label="Nicho"><Input value={b.niche ?? ''} onChange={(e) => set('niche', e.target.value)} /></Field>
          <Field label="Cores (hex)">
            <div className="flex gap-2 flex-wrap">
              {(b.colors ?? []).map((c: string, i: number) => (
                <label key={i} className="relative">
                  <span className="block w-10 h-10 rounded-lg border border-line" style={{ background: c }} />
                  <input type="color" value={c} onChange={(e) => set('colors', b.colors.map((x: string, j: number) => (j === i ? e.target.value : x)))} className="absolute inset-0 opacity-0" />
                </label>
              ))}
              <button className="w-10 h-10 rounded-lg border border-dashed border-line text-mute" onClick={() => set('colors', [...(b.colors ?? []), '#a0ffb8'])}>+</button>
              {b.colors?.length > 0 && <button className="text-xs text-mute" onClick={() => set('colors', b.colors.slice(0, -1))}>remover</button>}
            </div>
          </Field>
          <Field label="Tipografia"><Chips value={b.fonts ?? []} onChange={(v) => set('fonts', v)} /></Field>
          <Field label="Línguas" hint="A primeira é a principal. Ex.: pt-PT, en, es"><Chips value={b.languages ?? []} onChange={(v) => set('languages', v)} /></Field>
        </Card>

        <Card className="md:col-span-2 space-y-4">
          <Field label="Objetivo de marketing"><Input value={b.goal ?? ''} onChange={(e) => set('goal', e.target.value)} /></Field>
          <Field label="Tom de voz" hint='Podes escrever coisas como "mais divertido, frases curtas, trata o cliente por tu"'><Textarea value={b.tone ?? ''} onChange={(e) => set('tone', e.target.value)} /></Field>
          <Field label="Público"><Textarea value={b.audience ?? ''} onChange={(e) => set('audience', e.target.value)} /></Field>
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="Dores do público"><Chips value={b.pains ?? []} onChange={(v) => set('pains', v)} /></Field>
            <Field label="Propostas de valor"><Chips value={b.value_props ?? []} onChange={(v) => set('value_props', v)} /></Field>
            <Field label="Diferenciais"><Chips value={b.usps ?? []} onChange={(v) => set('usps', v)} /></Field>
            <Field label="Fazer sempre"><Chips value={b.dos ?? []} onChange={(v) => set('dos', v)} /></Field>
            <Field label="Nunca fazer"><Chips value={b.donts ?? []} onChange={(v) => set('donts', v)} /></Field>
          </div>
        </Card>
      </div>

      <Products list={prods?.products ?? []} reload={reloadP} />
    </div>
  );
}

function Products({ list, reload }: { list: P[]; reload: () => void }) {
  const { busy, run } = useAction();
  const [n, setN] = useState({ name: '', price: '', description: '', image_url: '' });
  return (
    <Card className="space-y-4">
      <div className="flex items-center justify-between"><h2 className="display text-lg">Produtos e serviços</h2><span className="text-xs text-mute">{list.length} itens · com foto real a IA mantém o produto idêntico</span></div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {list.map((p) => (
          <div key={p.id} className={`rounded-xl border border-line p-2 space-y-2 ${p.active ? '' : 'opacity-50'}`}>
            <label className="block aspect-square rounded-lg bg-panel2 overflow-hidden cursor-pointer">
              {p.image_url ? <img src={p.image_url} className="w-full h-full object-cover" alt="" /> : <span className="h-full grid place-items-center text-xs text-mute">+ foto</span>}
              <input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) { const url = await uploadFile(f); await run(() => api('/api/products', { method: 'PATCH', body: { id: p.id, image_url: url } })); reload(); } }} />
            </label>
            <div className="text-sm font-medium line-clamp-2">{p.name}</div>
            <div className="text-xs text-mute">{p.price ? `${p.price} €` : '—'}</div>
            <div className="flex justify-between text-xs">
              <button className="text-mute" onClick={() => run(() => api('/api/products', { method: 'PATCH', body: { id: p.id, active: !p.active } })).then(reload)}>{p.active ? 'desativar' : 'ativar'}</button>
              <button className="text-bad" onClick={() => run(() => api('/api/products', { method: 'DELETE', body: { id: p.id } })).then(reload)}>apagar</button>
            </div>
          </div>
        ))}
      </div>
      <div className="grid md:grid-cols-[1fr_120px_2fr_auto_auto] gap-2 items-end">
        <Input placeholder="Nome" value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} />
        <Input placeholder="Preço" inputMode="decimal" value={n.price} onChange={(e) => setN({ ...n, price: e.target.value })} />
        <Input placeholder="Descrição" value={n.description} onChange={(e) => setN({ ...n, description: e.target.value })} />
        <label className="text-sm text-lumin cursor-pointer px-2">{n.image_url ? 'foto ✓' : '+ foto'}<input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) setN({ ...n, image_url: await uploadFile(f) }); }} /></label>
        <Button busy={busy} disabled={!n.name} onClick={() => run(() => api('/api/products', { body: { ...n, price: n.price ? Number(n.price.replace(',', '.')) : null } }), 'Produto adicionado').then(() => { setN({ name: '', price: '', description: '', image_url: '' }); reload(); })}>Adicionar</Button>
      </div>
    </Card>
  );
}
