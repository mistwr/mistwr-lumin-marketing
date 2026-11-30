'use client';
import { useState } from 'react';
import { api, Badge, Button, Card, Empty, PageHead, useAction, useFetch } from '@/components/ui';
import { AssetCard, AssetModal, type A } from '@/components/Asset';

type K = { id: string; keyword: string; cluster: string | null; intent: string | null; priority: number; used: boolean };

export default function SEO() {
  const { data: kw, reload: reloadK } = useFetch<{ keywords: K[] }>('/api/brand-current?part=keywords', 20000);
  const { data: posts, reload } = useFetch<{ assets: A[] }>('/api/assets?kind=blog&limit=60', 15000);
  const { busy, run } = useAction();
  const [open, setOpen] = useState<A | null>(null);
  const list = kw?.keywords ?? [];
  const clusters = [...new Set(list.map((k) => k.cluster ?? 'geral'))];
  return (
    <div className="space-y-5">
      <PageHead title="SEO & Blog" sub="Keywords reais do Google, artigos completos e publicação automática no teu site (WordPress ou webhook).">
        <Button variant="soft" busy={busy} onClick={() => run(() => api('/api/actions', { body: { action: 'keywords' } }), 'A pesquisar keywords…').then(() => setTimeout(reloadK, 8000))}>Pesquisar keywords</Button>
        <Button busy={busy} onClick={() => run(() => api('/api/create', { body: { type: 'blog', method: 'create' } }), 'A escrever o próximo artigo…').then(() => setTimeout(reload, 5000))}>Escrever próximo artigo</Button>
      </PageHead>
      {!list.length ? <Empty title="Sem keywords" text="Carrega em Pesquisar keywords. Usamos as sugestões reais do Google para o teu nicho." /> : (
        <div className="grid md:grid-cols-3 gap-3">
          {clusters.map((c) => (
            <Card key={c} className="space-y-2">
              <div className="display">{c}</div>
              {list.filter((k) => (k.cluster ?? 'geral') === c).map((k) => (
                <div key={k.id} className={`flex items-center gap-2 text-sm ${k.used ? 'opacity-40 line-through' : ''}`}>
                  <Badge tone={k.priority === 1 ? 'ok' : k.priority === 2 ? 'warn' : 'mute'}>P{k.priority}</Badge>
                  <span className="flex-1">{k.keyword}</span>
                  {!k.used && <button className="text-xs text-lumin" onClick={() => run(() => api('/api/create', { body: { type: 'blog', method: 'create', keyword: k.keyword } }), 'A escrever…')}>escrever</button>}
                  <button className="text-xs text-mute" onClick={() => run(() => api('/api/actions', { body: { action: 'keyword_delete', id: k.id } })).then(reloadK)}>✕</button>
                </div>
              ))}
            </Card>
          ))}
        </div>
      )}
      <h2 className="display text-lg">Artigos</h2>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{(posts?.assets ?? []).map((a) => <AssetCard key={a.id} a={a} onOpen={() => setOpen(a)} />)}</div>
      <AssetModal a={open} onClose={() => setOpen(null)} onChange={reload} />
    </div>
  );
}
