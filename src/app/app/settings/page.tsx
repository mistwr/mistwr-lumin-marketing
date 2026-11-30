'use client';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, Badge, Button, Card, Field, Input, PageHead, useAction, useFetch, useToast } from '@/components/ui';

type Ch = { id: string; provider: string; account_id: string; name: string; expires_at: string | null; meta: any };

function Settings() {
  const sp = useSearchParams();
  const toast = useToast();
  const { data, reload } = useFetch<{ channels: Ch[] }>('/api/channels');
  const { busy, run } = useAction();
  const [wp, setWp] = useState({ site_url: '', username: '', app_password: '', draft: false });
  const [hook, setHook] = useState({ url: '', secret: '' });
  const [resend, setResend] = useState('');
  useEffect(() => {
    if (sp.get('ligado')) toast(`${sp.get('ligado')} ligado ✓`);
    if (sp.get('erro')) toast(sp.get('erro')!, 'err');
  }, [sp, toast]);
  const list = data?.channels ?? [];
  const OAUTH = [
    { p: 'meta', label: 'Meta', desc: 'Páginas Facebook, Instagram Business, contas de anúncios e biblioteca de anúncios dos concorrentes.' },
    { p: 'linkedin', label: 'LinkedIn', desc: 'Publicar no teu perfil (páginas de empresa precisam de aprovação da LinkedIn).' },
    { p: 'tiktok', label: 'TikTok', desc: 'Vídeos e carrosséis. Até a app ser auditada pela TikTok, os posts ficam privados.' },
  ];

  return (
    <div className="space-y-5">
      <PageHead title="Canais & conta" sub="Liga as redes sociais, o site e o email." />
      <div className="grid md:grid-cols-3 gap-3">
        {OAUTH.map((o) => (
          <Card key={o.p} className="space-y-2">
            <div className="display text-lg">{o.label}</div>
            <p className="text-sm text-mute">{o.desc}</p>
            <a href={`/api/oauth/${o.p}/start`}><Button className="w-full mt-2">Ligar {o.label}</Button></a>
          </Card>
        ))}
      </div>

      <Card className="space-y-2">
        <div className="display text-lg">Ligados</div>
        {!list.length && <p className="text-sm text-mute">Nenhum canal ainda.</p>}
        {list.map((c) => (
          <div key={c.id} className="flex items-center gap-3 border-b border-line last:border-0 py-2">
            <Badge tone="ok">{c.provider}</Badge>
            <span className="flex-1 text-sm">{c.name} <span className="text-mute text-xs">{c.account_id}</span></span>
            {c.provider === 'meta_ads' && c.meta?.pages?.length > 1 && (
              <select className="rounded-lg bg-ink border border-line text-xs px-2 py-1" value={c.meta.page_id ?? ''} onChange={(e) => run(() => api('/api/channels', { body: { provider: 'meta_ads', id: c.id, meta: { ...c.meta, page_id: e.target.value } } }), 'Página dos anúncios atualizada').then(reload)}>
                <option value="">Página dos anúncios…</option>{c.meta.pages.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            )}
            {c.expires_at && new Date(c.expires_at) < new Date(Date.now() + 7 * 864e5) && <Badge tone="warn">renovar</Badge>}
            <button className="text-xs text-mute hover:text-bad" onClick={() => run(() => api('/api/channels', { method: 'DELETE', body: { id: c.id } })).then(reload)}>desligar</button>
          </div>
        ))}
      </Card>

      <div className="grid md:grid-cols-3 gap-3">
        <Card className="space-y-3">
          <div className="display">WordPress (blog)</div>
          <Input placeholder="https://oteusite.pt" value={wp.site_url} onChange={(e) => setWp({ ...wp, site_url: e.target.value })} />
          <Input placeholder="utilizador" value={wp.username} onChange={(e) => setWp({ ...wp, username: e.target.value })} />
          <Input placeholder="application password" value={wp.app_password} onChange={(e) => setWp({ ...wp, app_password: e.target.value })} />
          <label className="flex gap-2 text-sm text-mute"><input type="checkbox" checked={wp.draft} onChange={(e) => setWp({ ...wp, draft: e.target.checked })} /> publicar como rascunho</label>
          <Button busy={busy} onClick={() => run(() => api('/api/channels', { body: { provider: 'wordpress', ...wp } }), 'WordPress ligado').then(reload)}>Ligar</Button>
        </Card>
        <Card className="space-y-3">
          <div className="display">Webhook SEO (qualquer site)</div>
          <p className="text-xs text-mute">Enviamos POST JSON com title, slug, html, markdown, meta e capa. Header x-lumin-secret.</p>
          <Input placeholder="https://oteusite.pt/api/lumin" value={hook.url} onChange={(e) => setHook({ ...hook, url: e.target.value })} />
          <Input placeholder="segredo (opcional)" value={hook.secret} onChange={(e) => setHook({ ...hook, secret: e.target.value })} />
          <Button busy={busy} onClick={() => run(() => api('/api/channels', { body: { provider: 'webhook', ...hook } }), 'Webhook ligado').then(reload)}>Ligar</Button>
        </Card>
        <Card className="space-y-3">
          <div className="display">Email (Resend)</div>
          <Field label="Remetente" hint="Domínio verificado no Resend"><Input placeholder="Loja <ola@loja.pt>" value={resend} onChange={(e) => setResend(e.target.value)} /></Field>
          <Button busy={busy} onClick={() => run(() => api('/api/channels', { body: { provider: 'resend', from: resend } }), 'Email configurado').then(reload)}>Guardar</Button>
        </Card>
      </div>
      <Card className="flex items-center justify-between">
        <div><div className="display">Fila de trabalho</div><p className="text-sm text-mute">Se algo parecer parado, força o processamento da fila.</p></div>
        <Button variant="soft" busy={busy} onClick={() => run(() => api<any>('/api/actions', { body: { action: 'drain' } })).then((r) => r && toast(`${r.processed} tarefas processadas`))}>Processar agora</Button>
      </Card>
    </div>
  );
}
export default function Page() { return <Suspense><Settings /></Suspense>; }
