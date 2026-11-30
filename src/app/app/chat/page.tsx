'use client';
import { useEffect, useRef, useState } from 'react';
import { api, Button, PageHead, Textarea, useFetch, useToast } from '@/components/ui';

type M = { id?: string; role: 'user' | 'assistant'; content: string; meta?: { actions?: string[] } };
const SUGGEST = ['Cria 5 posts de Natal com tom divertido', 'Que ângulos os meus concorrentes não estão a usar?', 'Faz um reel UGC do meu produto mais vendido', 'Escreve um email de Black Friday', 'Como correram as publicações esta semana?', 'A partir de agora, nunca uses emojis'];

export default function Chat() {
  const { data } = useFetch<{ messages: M[] }>('/api/chat');
  const [list, setList] = useState<M[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (data) setList(data.messages); }, [data]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [list, busy]);

  const send = async (msg = text) => {
    if (!msg.trim()) return;
    setList((l) => [...l, { role: 'user', content: msg }]);
    setText(''); setBusy(true);
    try {
      const r = await api<{ reply: string; actions: string[] }>('/api/chat', { body: { message: msg } });
      setList((l) => [...l, { role: 'assistant', content: r.reply, meta: { actions: r.actions } }]);
    } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };

  return (
    <div className="max-w-3xl mx-auto flex flex-col h-[calc(100dvh-180px)] md:h-[calc(100dvh-80px)]">
      <PageHead title="Chat com a LUMIN" sub="O teu diretor de marketing: cria, analisa, agenda e aprende as tuas regras.">
        <Button variant="ghost" onClick={() => api('/api/chat', { method: 'DELETE' }).then(() => setList([]))}>Limpar</Button>
      </PageHead>
      <div className="flex-1 overflow-y-auto space-y-3 pr-1">
        {!list.length && (
          <div className="grid sm:grid-cols-2 gap-2">
            {SUGGEST.map((s) => <button key={s} onClick={() => send(s)} className="text-left text-sm rounded-xl border border-line p-3 hover:border-lumin/40 text-mute hover:text-white">{s}</button>)}
          </div>
        )}
        {list.map((m, i) => (
          <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : ''}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap ${m.role === 'user' ? 'bg-lumin text-ink' : 'bg-panel border border-line'}`}>
              {m.content}
              {m.meta?.actions?.length ? <div className="mt-2 text-[11px] font-mono text-lumin">✓ {m.meta.actions.join(' · ')}</div> : null}
            </div>
          </div>
        ))}
        {busy && <div className="text-sm text-mute pulse-soft">a pensar…</div>}
        <div ref={end} />
      </div>
      <div className="pt-3 flex gap-2">
        <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Pede qualquer coisa…" onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <Button busy={busy} onClick={() => send()}>Enviar</Button>
      </div>
    </div>
  );
}
