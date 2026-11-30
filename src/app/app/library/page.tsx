'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Empty, Input, PageHead, Tabs, useFetch } from '@/components/ui';
import { AssetCard, AssetModal, type A } from '@/components/Asset';

function Library() {
  const sp = useSearchParams();
  const [kind, setKind] = useState(sp.get('kind') ?? '');
  const [swipe, setSwipe] = useState('');
  const [q, setQ] = useState('');
  const url = `/api/assets?limit=120${kind ? `&kind=${kind}` : ''}${swipe ? `&swipe=${swipe}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}`;
  const { data, reload } = useFetch<{ assets: A[] }>(url, 10000);
  const [open, setOpen] = useState<A | null>(null);
  const list = data?.assets ?? [];
  return (
    <div className="space-y-4">
      <PageHead title="Biblioteca" sub="Todo o conteúdo criado. Toca num item para editar, traduzir, agendar ou publicar." />
      <Tabs value={kind} onChange={setKind} items={[{ value: '', label: 'Tudo' }, { value: 'image', label: 'Imagens' }, { value: 'carousel', label: 'Carrosséis' }, { value: 'video', label: 'Vídeos' }, { value: 'email', label: 'Emails' }, { value: 'blog', label: 'Blog' }]} />
      <div className="flex gap-2">
        <Tabs value={swipe} onChange={setSwipe} items={[{ value: '', label: 'Todos' }, { value: 'approved', label: 'Aprovados' }, { value: 'saved', label: 'Guardados' }, { value: 'pending', label: 'Por rever' }, { value: 'rejected', label: 'Rejeitados' }]} />
        <Input placeholder="Procurar…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
      </div>
      {!list.length ? <Empty title="Nada aqui ainda" text="Cria conteúdo ou espera pelo lote do piloto automático." /> : (
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3">
          {list.map((a) => <AssetCard key={a.id} a={a} onOpen={() => setOpen(a)} />)}
        </div>
      )}
      <AssetModal a={open ? list.find((x) => x.id === open.id) ?? open : null} onClose={() => setOpen(null)} onChange={reload} />
    </div>
  );
}
export default function Page() { return <Suspense><Library /></Suspense>; }
