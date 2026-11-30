'use client';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, Button, Card, Field, Input, useAction } from '@/components/ui';

const GOALS = ['Mais vendas online', 'Mais leads / pedidos de contacto', 'Mais clientes na loja física', 'Mais seguidores e notoriedade', 'Lançar um produto novo', 'Reservas / marcações'];

function Onboarding() {
  const sp = useSearchParams();
  const router = useRouter();
  const [url, setUrl] = useState(sp.get('url') ?? '');
  const [goal, setGoal] = useState(GOALS[0]);
  const { busy, run } = useAction();
  return (
    <div className="max-w-xl mx-auto space-y-5 pt-4">
      <div>
        <p className="font-mono text-xs text-lumin">PASSO 1 DE 2</p>
        <h1 className="display text-3xl font-bold mt-2">Qual é o teu site?</h1>
        <p className="text-mute mt-1">Vamos ler o site e criar o Brand DNA: tom de voz, público, cores, logo e produtos.</p>
      </div>
      <Card className="space-y-4">
        <Field label="Site"><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="oteusite.pt" inputMode="url" /></Field>
        <Field label="Objetivo principal">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {GOALS.map((g) => (
              <button key={g} onClick={() => setGoal(g)} className={`text-left text-sm rounded-xl border px-3 py-2.5 ${goal === g ? 'border-lumin bg-lumin/10 text-lumin' : 'border-line text-mute'}`}>{g}</button>
            ))}
          </div>
        </Field>
        <Button className="w-full" busy={busy} disabled={!url} onClick={() => run(() => api('/api/brands', { body: { url, goal } })).then((r) => { if (r) { router.push('/app'); router.refresh(); } })}>Criar o meu Brand DNA</Button>
      </Card>
    </div>
  );
}
export default function Page() { return <Suspense><Onboarding /></Suspense>; }
