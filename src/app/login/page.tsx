'use client';
import { useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';

function Login() {
  const sp = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'login' | 'signup' | 'magic'>('login');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const next = sp.get('url') ? `/app/onboarding?url=${encodeURIComponent(sp.get('url')!)}` : '/app';

  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const sb = supabaseBrowser();
    const redirect = `${location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
    try {
      if (mode === 'magic') {
        const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } });
        if (error) throw error;
        setMsg('Enviámos um link para o teu email.');
      } else if (mode === 'signup') {
        const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirect } });
        if (error) throw error;
        if (data.session) location.href = next; else setMsg('Confirma o email para entrar.');
      } else {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        location.href = next;
      }
    } catch (err) { setMsg((err as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="min-h-dvh grid place-items-center px-5">
      <form onSubmit={go} className="w-full max-w-sm rounded-3xl bg-panel border border-line p-6 space-y-4">
        <div className="display text-2xl font-bold">LUMIN <span className="text-lumin">Marketing</span></div>
        <p className="text-mute text-sm">{mode === 'signup' ? 'Cria a tua conta' : 'Entra na tua conta'}</p>
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email" className="w-full rounded-xl bg-ink border border-line px-4 py-3 outline-none focus:border-lumin/60" />
        {mode !== 'magic' && <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="palavra-passe" className="w-full rounded-xl bg-ink border border-line px-4 py-3 outline-none focus:border-lumin/60" />}
        <button disabled={busy} className="w-full rounded-xl bg-lumin text-ink font-semibold py-3 disabled:opacity-50">{busy ? '…' : mode === 'signup' ? 'Criar conta' : mode === 'magic' ? 'Enviar link' : 'Entrar'}</button>
        {msg && <p className="text-sm text-warn">{msg}</p>}
        <div className="flex justify-between text-xs text-mute">
          <button type="button" onClick={() => setMode(mode === 'signup' ? 'login' : 'signup')}>{mode === 'signup' ? 'Já tenho conta' : 'Criar conta'}</button>
          <button type="button" onClick={() => setMode(mode === 'magic' ? 'login' : 'magic')}>{mode === 'magic' ? 'Usar palavra-passe' : 'Entrar com link'}</button>
        </div>
      </form>
    </div>
  );
}
export default function Page() { return <Suspense><Login /></Suspense>; }
