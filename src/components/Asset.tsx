'use client';
import { useState } from 'react';
import { api, Badge, Button, Field, Input, Modal, Select, Textarea, useAction, useFetch, fmtDate } from './ui';

export type A = {
  id: string; kind: string; status: string; swipe: string; method: string; title: string | null; caption: string | null; hashtags: string[];
  copy: any; media: string[]; html: string | null; markdown: string | null; language: string; aspect: string; angle: string | null; error: string | null; created_at: string;
};

const KIND: Record<string, string> = { image: 'Imagem', carousel: 'Carrossel', video: 'Vídeo', email: 'Email', blog: 'Blog', copy: 'Texto' };
const ratio = (a: string) => (a === 'story' ? 'aspect-[9/16]' : a === 'feed' ? 'aspect-[4/5]' : a === 'landscape' ? 'aspect-video' : 'aspect-square');

export function Media({ a, big }: { a: A; big?: boolean }) {
  const [i, setI] = useState(0);
  if (a.status === 'generating' && !a.media?.length) {
    return <div className={`${ratio(a.aspect)} w-full rounded-xl bg-panel2 grid place-items-center text-xs font-mono text-lumin pulse-soft`}>a gerar…</div>;
  }
  if (a.status === 'failed') return <div className={`${ratio(a.aspect)} w-full rounded-xl bg-bad/10 grid place-items-center text-xs text-bad p-3 text-center`}>Falhou: {a.error?.slice(0, 120)}</div>;
  if (a.kind === 'video') return a.media[0] ? <video src={a.media[0]} controls={big} muted loop playsInline autoPlay={!big} className={`${ratio('story')} w-full rounded-xl object-cover bg-black`} /> : null;
  if (a.kind === 'email') return big
    ? <iframe srcDoc={a.html ?? ''} className="w-full h-[70vh] rounded-xl bg-white" />
    : <div className="aspect-[4/5] w-full rounded-xl overflow-hidden bg-white relative"><iframe srcDoc={a.html ?? ''} className="absolute top-0 left-0 w-[600px] h-[750px] origin-top-left pointer-events-none" style={{ transform: 'scale(0.42)' }} /></div>;
  if (a.kind === 'blog') return (
    <div className="space-y-2">
      {a.media[0] ? <img src={a.media[0]} className="aspect-video w-full rounded-xl object-cover" alt="" /> : <div className="aspect-video rounded-xl bg-panel2" />}
      {big && <article className="prose-invert text-sm whitespace-pre-wrap leading-relaxed max-h-[50vh] overflow-y-auto bg-ink rounded-xl p-4 border border-line">{a.markdown}</article>}
    </div>
  );
  const list = a.media ?? [];
  return (
    <div className="relative">
      {list[i] ? <img src={list[i]} alt={a.title ?? ''} className={`${ratio(a.aspect)} w-full rounded-xl object-cover bg-panel2`} /> : <div className={`${ratio(a.aspect)} rounded-xl bg-panel2`} />}
      {list.length > 1 && (
        <div className="absolute bottom-2 inset-x-0 flex justify-center gap-1">
          {list.map((_, j) => <button key={j} onClick={(e) => { e.stopPropagation(); setI(j); }} className={`w-2 h-2 rounded-full ${j === i ? 'bg-lumin' : 'bg-white/50'}`} />)}
        </div>
      )}
    </div>
  );
}

export function AssetCard({ a, onOpen }: { a: A; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="text-left rounded-2xl bg-panel border border-line p-2 hover:border-lumin/40 transition">
      <Media a={a} />
      <div className="px-1.5 pt-2 pb-1 space-y-1">
        <div className="flex gap-1 flex-wrap">
          <Badge>{KIND[a.kind] ?? a.kind}</Badge>
          {a.swipe === 'approved' && <Badge tone="ok">aprovado</Badge>}
          {a.swipe === 'saved' && <Badge tone="warn">guardado</Badge>}
          {a.language !== 'pt-PT' && <Badge>{a.language}</Badge>}
        </div>
        <div className="text-sm font-medium line-clamp-2">{a.title}</div>
      </div>
    </button>
  );
}

type Ch = { id: string; provider: string; name: string };
const LANGS = 'en,es,fr,de,it,pt-BR,nl,pl,ro,uk,ar,zh,ja';

/** Detalhe de um conteúdo com todas as ações (editar, variações, traduzir, agendar, publicar, anúncio…). */
export function AssetModal({ a, onClose, onChange }: { a: A | null; onClose: () => void; onChange: () => void }) {
  const { busy, run } = useAction();
  const { data: ch } = useFetch<{ channels: Ch[] }>(a ? '/api/channels' : null);
  const [caption, setCaption] = useState('');
  const [instr, setInstr] = useState('');
  const [langs, setLangs] = useState('en,es');
  const [when, setWhen] = useState('');
  const [sel, setSel] = useState<string[]>([]);
  const [to, setTo] = useState('');
  const [tab, setTab] = useState<'main' | 'schedule' | 'more'>('main');
  const [lastId, setLastId] = useState<string | null>(null);
  if (a && a.id !== lastId) { setLastId(a.id); setCaption([a.caption, a.hashtags?.join(' ')].filter(Boolean).join('\n\n')); setTab('main'); setSel([]); }
  if (!a) return null;

  const isVisual = ['image', 'carousel'].includes(a.kind);
  const channels = (ch?.channels ?? []).filter((c) => (a.kind === 'blog' ? ['wordpress', 'webhook'].includes(c.provider) : ['instagram', 'facebook', 'linkedin', 'tiktok'].includes(c.provider)));
  const create = (body: Record<string, unknown>, ok: string) => run(() => api('/api/create', { body }), ok).then(onChange);

  const saveCaption = () => {
    const tags = caption.match(/#[\p{L}\d_]+/gu) ?? [];
    const text = caption.replace(/#[\p{L}\d_]+/gu, '').trim();
    return run(() => api('/api/assets', { method: 'PATCH', body: { id: a.id, caption: text, hashtags: tags } }), 'Guardado').then(onChange);
  };

  return (
    <Modal open onClose={onClose} title={a.title ?? 'Conteúdo'} wide>
      <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-5">
        <div className="space-y-2">
          <Media a={a} big />
          <div className="flex gap-2 flex-wrap">
            {a.media.map((m, i) => <a key={i} href={m} download target="_blank" className="text-xs text-lumin underline">Descarregar {a.media.length > 1 ? i + 1 : ''}</a>)}
            {a.kind === 'email' && <button className="text-xs text-lumin underline" onClick={() => navigator.clipboard.writeText(a.html ?? '')}>Copiar HTML</button>}
            {a.kind === 'blog' && <button className="text-xs text-lumin underline" onClick={() => navigator.clipboard.writeText(a.markdown ?? '')}>Copiar markdown</button>}
          </div>
          <div className="text-xs text-mute font-mono">{a.method} · {a.copy?.engine ?? a.angle ?? '—'} · {fmtDate(a.created_at)}</div>
          {a.method === 'story' && a.copy?.board?.scenes && (
            <div className="space-y-2 pt-2">
              <div className="text-xs font-mono text-mute uppercase">Cenas {a.status === 'generating' ? `· ${a.copy.stage}` : ''}</div>
              {a.copy.actor_image && <div className="flex items-center gap-2 text-xs text-mute"><img src={a.copy.actor_image} className="w-10 h-14 rounded object-cover" alt="" />Ator: {a.copy.board.actor?.name}</div>}
              {a.copy.board.scenes.map((sc: any, i: number) => (
                <div key={i} className="flex gap-2 items-start border border-line rounded-lg p-2">
                  {a.copy.frames?.[i] ? <img src={a.copy.frames[i]} className="w-12 h-20 rounded object-cover" alt="" /> : <div className="w-12 h-20 rounded bg-panel2" />}
                  <div className="flex-1 text-xs"><b>{i + 1}. {sc.title}</b><div className="text-mute italic">“{sc.voiceover}”</div></div>
                  {a.status === 'ready' && a.copy.frames?.[i] && <button className="text-xs text-lumin" onClick={() => create({ type: 'redo_scene', assetId: a.id, index: i }, `A refazer a cena ${i + 1}…`)}>refazer</button>}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="flex gap-1 bg-ink rounded-xl p-1 border border-line">
            {(['main', 'schedule', 'more'] as const).map((t) => (
              <button key={t} onClick={() => setTab(t)} className={`flex-1 py-1.5 rounded-lg text-sm ${tab === t ? 'bg-panel2 text-white' : 'text-mute'}`}>{t === 'main' ? 'Editar' : t === 'schedule' ? 'Publicar' : 'Mais'}</button>
            ))}
          </div>

          {tab === 'main' && (
            <>
              {a.kind === 'email' && <div className="text-sm"><span className="text-mute">Assunto:</span> {a.title}<br /><span className="text-mute">Pré-texto:</span> {a.caption}</div>}
              {a.kind !== 'email' && (
                <Field label="Legenda + hashtags">
                  <Textarea rows={6} value={caption} onChange={(e) => setCaption(e.target.value)} />
                </Field>
              )}
              {a.kind !== 'email' && <Button variant="soft" busy={busy} onClick={saveCaption}>Guardar legenda</Button>}
              {isVisual && a.kind === 'image' && (
                <Field label="Editar a imagem com uma instrução" hint='Ex.: "fundo branco", "preço maior", "tom mais divertido"'>
                  <div className="flex gap-2">
                    <Input value={instr} onChange={(e) => setInstr(e.target.value)} placeholder="O que mudar?" />
                    <Button busy={busy} disabled={!instr} onClick={() => create({ type: 'edit_image', assetId: a.id, instruction: instr }, 'A editar… aparece na Biblioteca')}>Editar</Button>
                  </div>
                </Field>
              )}
              {a.kind === 'email' && (
                <div className="grid grid-cols-2 gap-2">
                  <Select defaultValue={a.copy?.layout} onChange={(e) => run(() => api('/api/actions', { body: { action: 'email_layout', assetId: a.id, layout: e.target.value, theme: a.copy?.theme ?? 'light' } }), 'Layout mudado').then(onChange)}
                    options={['hero', 'editorial', 'founder', 'grid', 'minimal', 'announcement'].map((v) => ({ value: v, label: `Layout: ${v}` }))} />
                  <Select defaultValue={a.copy?.theme} onChange={(e) => run(() => api('/api/actions', { body: { action: 'email_layout', assetId: a.id, layout: a.copy?.layout ?? 'hero', theme: e.target.value } }), 'Tema mudado').then(onChange)}
                    options={['light', 'dark', 'brand'].map((v) => ({ value: v, label: `Tema: ${v}` }))} />
                </div>
              )}
              <div className="flex gap-2 flex-wrap">
                <Button variant="soft" busy={busy} onClick={() => run(() => api('/api/swipe', { body: { id: a.id, action: 'approve' } }), 'Aprovado').then(onChange)}>✓ Aprovar</Button>
                <Button variant="soft" busy={busy} onClick={() => create({ type: a.kind === 'video' ? 'video' : a.kind === 'email' ? 'email' : a.kind === 'blog' ? 'blog' : 'variations', method: 'variation', assetId: a.id, n: 3 }, 'A criar variações')}>⟲ Variações</Button>
              </div>
            </>
          )}

          {tab === 'schedule' && (
            <>
              {a.kind === 'email' ? (
                <Field label="Enviar email para" hint="Separa por vírgulas. Precisa do Resend nas Definições.">
                  <div className="flex gap-2">
                    <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="cliente@exemplo.pt" />
                    <Button busy={busy} disabled={!to} onClick={() => run(() => api('/api/actions', { body: { action: 'email_send', assetId: a.id, to } }), 'Email enviado')}>Enviar</Button>
                  </div>
                </Field>
              ) : !channels.length ? (
                <p className="text-sm text-mute">Ainda não tens canais ligados. Vai a <a href="/app/settings" className="text-lumin underline">Canais & conta</a>.</p>
              ) : (
                <>
                  <Field label="Canais">
                    <div className="flex flex-wrap gap-2">
                      {channels.map((c) => (
                        <button key={c.id} onClick={() => setSel((s) => s.includes(c.id) ? s.filter((x) => x !== c.id) : [...s, c.id])}
                          className={`px-3 py-1.5 rounded-lg text-sm border ${sel.includes(c.id) ? 'border-lumin text-lumin bg-lumin/10' : 'border-line text-mute'}`}>{c.provider} · {c.name}</button>
                      ))}
                    </div>
                  </Field>
                  <Field label="Data e hora"><Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
                  <div className="flex gap-2 flex-wrap">
                    <Button busy={busy} disabled={!sel.length || !when || a.status !== 'ready'} onClick={() => run(() => api('/api/calendar', { body: { assetId: a.id, channelIds: sel, scheduledAt: new Date(when).toISOString() } }), 'Agendado').then(onChange)}>Agendar</Button>
                    <Button variant="soft" busy={busy} disabled={!sel.length || a.status !== 'ready'} onClick={() => run(() => api('/api/calendar', { body: { assetId: a.id, channelIds: sel, now: true } }), 'A publicar agora…').then(onChange)}>Publicar já</Button>
                  </div>
                </>
              )}
              {a.kind === 'video' && a.media?.[0] && (
                <Field label="Editar ou prolongar o vídeo (Grok Imagine)" hint='Ex.: "muda o fundo para uma praia", "continua com o produto em close-up"'>
                  <div className="flex gap-2 flex-wrap">
                    <Input value={instr} onChange={(e) => setInstr(e.target.value)} placeholder="Instrução" className="flex-1 min-w-[180px]" />
                    <Button variant="soft" busy={busy} disabled={!instr} onClick={() => create({ type: 'video_edit', mode: 'edit', assetId: a.id, instruction: instr }, 'A editar o vídeo…')}>Editar</Button>
                    <Button variant="soft" busy={busy} disabled={!instr} onClick={() => create({ type: 'video_edit', mode: 'extend', assetId: a.id, instruction: instr, seconds: 6 }, 'A prolongar o vídeo…')}>Prolongar</Button>
                  </div>
                </Field>
              )}
              {isVisual || a.kind === 'video' ? <a href={`/app/ads?asset=${a.id}`} className="block text-sm text-lumin underline">Usar este criativo num anúncio Meta →</a> : null}
            </>
          )}

          {tab === 'more' && (
            <>
              <Field label="Traduzir para" hint="Códigos separados por vírgula (en, es, fr, de, it, pt-BR…). Mais de 99 línguas.">
                <div className="flex gap-2">
                  <Input value={langs} onChange={(e) => setLangs(e.target.value)} placeholder={LANGS} />
                  <Button busy={busy} onClick={() => {
                    const languages = langs.split(/[\s,]+/).filter(Boolean);
                    return isVisual && a.kind === 'image' ? create({ type: 'translate_image', assetId: a.id, languages }, 'A traduzir')
                      : create({ type: a.kind === 'video' ? 'video' : a.kind === 'email' ? 'email' : 'blog', method: 'translate', assetId: a.id, languages }, 'A traduzir');
                  }}>Traduzir</Button>
                </div>
              </Field>
              <div className="flex gap-2 flex-wrap">
                {isVisual && <Button variant="soft" busy={busy} onClick={() => run(() => api('/api/refs', { body: { assetId: a.id, name: a.title, format: a.aspect } }), 'Guardado como referência')}>❖ Usar como referência</Button>}
                {isVisual && <Button variant="soft" busy={busy} onClick={() => create({ type: 'video', method: 'image_to_video', imageUrl: a.media[0], note: a.title }, 'A animar a imagem')}>▶ Transformar em vídeo</Button>}
                {a.kind !== 'blog' && a.kind !== 'email' && <Button variant="soft" busy={busy} onClick={() => create({ type: 'blog', method: 'from_post', sourceAssetId: a.id }, 'A escrever artigo')}>¶ Criar artigo a partir disto</Button>}
                <Button variant="danger" busy={busy} onClick={() => run(() => api('/api/assets', { method: 'DELETE', body: { id: a.id } }), 'Apagado').then(() => { onChange(); onClose(); })}>Apagar</Button>
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
