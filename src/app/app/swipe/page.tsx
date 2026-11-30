'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { api, Button, Empty, PageHead, Textarea, useFetch, useToast } from '@/components/ui';
import { Media, type A } from '@/components/Asset';

export default function Swipe() {
  const { data, reload, setData } = useFetch<{ assets: A[] }>('/api/assets?swipe=pending&status=ready&limit=40');
  const { data: gen } = useFetch<{ assets: A[] }>('/api/assets?swipe=pending&status=generating&limit=40', 8000);
  const toast = useToast();
  const [drag, setDrag] = useState({ x: 0, y: 0, on: false });
  const [note, setNote] = useState('');
  const start = useRef({ x: 0, y: 0 });
  const list = data?.assets ?? [];
  const top = list[0];

  const act = async (action: 'approve' | 'reject' | 'save' | 'more') => {
    if (!top) return;
    setData({ assets: list.slice(1) });
    setDrag({ x: 0, y: 0, on: false });
    try {
      await api('/api/swipe', { body: { id: top.id, action, note: note || undefined } });
      setNote('');
      if (action === 'more') toast('A criar 3 parecidos com este');
      if (list.length <= 2) reload();
    } catch (e) { toast((e as Error).message, 'err'); }
  };

  const onDown = (e: React.PointerEvent) => { start.current = { x: e.clientX, y: e.clientY }; setDrag({ x: 0, y: 0, on: true }); (e.target as HTMLElement).setPointerCapture(e.pointerId); };
  const onMove = (e: React.PointerEvent) => drag.on && setDrag({ x: e.clientX - start.current.x, y: e.clientY - start.current.y, on: true });
  const onUp = () => {
    if (drag.x > 110) act('approve');
    else if (drag.x < -110) act('reject');
    else if (drag.y < -120) act('save');
    else setDrag({ x: 0, y: 0, on: false });
  };

  return (
    <div className="max-w-md mx-auto">
      <PageHead title="Swipe" sub="Direita aprova · esquerda descarta · cima guarda para depois" />
      {gen?.assets?.length ? <p className="text-xs font-mono text-lumin pulse-soft mb-3">+{gen.assets.length} a chegar…</p> : null}
      {!top ? (
        <Empty title="Baralho vazio" text="Gera mais ideias agora ou espera pelo lote desta noite.">
          <Button onClick={() => api('/api/actions', { body: { action: 'autopilot_now' } }).then(() => toast('A gerar um lote novo…'))}>Gerar lote agora</Button>
          <Link href="/app/create"><Button variant="soft">Criar à mão</Button></Link>
        </Empty>
      ) : (
        <>
          <div className="relative h-[min(70vh,640px)] select-none touch-none">
            {list.slice(1, 3).reverse().map((a, i) => (
              <div key={a.id} className="absolute inset-0 rounded-3xl bg-panel border border-line p-3" style={{ transform: `scale(${0.94 + i * 0.03}) translateY(${(1 - i) * 14}px)` }} />
            ))}
            <div onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
              className="absolute inset-0 rounded-3xl bg-panel border border-line p-3 flex flex-col cursor-grab active:cursor-grabbing"
              style={{ transform: `translate(${drag.x}px, ${drag.y}px) rotate(${drag.x / 18}deg)`, transition: drag.on ? 'none' : 'transform .25s' }}>
              <div className="flex-1 min-h-0 overflow-hidden rounded-2xl flex items-center"><div className="w-full max-h-full overflow-hidden"><Media a={top} /></div></div>
              <div className="pt-3 space-y-1">
                <div className="display font-bold">{top.title}</div>
                <p className="text-sm text-mute line-clamp-3">{top.caption}</p>
              </div>
              {drag.x > 40 && <div className="absolute top-6 left-6 text-lumin border-2 border-lumin rounded-xl px-3 py-1 display rotate-[-12deg]">APROVAR</div>}
              {drag.x < -40 && <div className="absolute top-6 right-6 text-bad border-2 border-bad rounded-xl px-3 py-1 display rotate-[12deg]">NÃO</div>}
              {drag.y < -60 && <div className="absolute top-6 inset-x-0 mx-auto w-fit text-warn border-2 border-warn rounded-xl px-3 py-1 display">GUARDAR</div>}
            </div>
          </div>
          <Textarea className="mt-3" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder='Feedback opcional: "menos texto", "mais divertido"… a IA aprende' />
          <div className="grid grid-cols-4 gap-2 mt-3">
            <Button variant="danger" onClick={() => act('reject')}>✕</Button>
            <Button variant="soft" onClick={() => act('save')}>★</Button>
            <Button variant="soft" onClick={() => act('more')}>+3</Button>
            <Button onClick={() => act('approve')}>✓</Button>
          </div>
          <p className="text-center text-xs text-mute mt-2">{list.length} por rever</p>
        </>
      )}
    </div>
  );
}
