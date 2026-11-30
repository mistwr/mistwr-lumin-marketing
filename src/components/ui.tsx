'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

// ───────────── API ─────────────
export async function api<T = any>(url: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const r = await fetch(url, {
    method: opts.method ?? (opts.body || opts.form ? 'POST' : 'GET'),
    headers: opts.form ? undefined : { 'content-type': 'application/json' },
    body: opts.form ?? (opts.body ? JSON.stringify(opts.body) : undefined),
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { window.location.href = '/login'; throw new Error('Sessão expirada'); }
  if (!r.ok) throw new Error(j.error || `Erro ${r.status}`);
  return j as T;
}

export function useFetch<T = any>(url: string | null, poll?: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!url);
  const reload = useCallback(async () => {
    if (!url) return;
    try { setData(await api<T>(url)); setError(null); } catch (e) { setError((e as Error).message); } finally { setLoading(false); }
  }, [url]);
  useEffect(() => { reload(); if (!poll) return; const t = setInterval(reload, poll); return () => clearInterval(t); }, [reload, poll]);
  return { data, error, loading, reload, setData };
}

export async function uploadFile(file: File, kind?: string) {
  const form = new FormData();
  form.append('file', file);
  if (kind) form.append('kind', kind);
  return (await api<{ url: string }>('/api/upload', { form })).url;
}

// ───────────── Toast ─────────────
type Toast = { id: number; text: string; kind: 'ok' | 'err' };
const ToastCtx = createContext<(text: string, kind?: 'ok' | 'err') => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const push = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random();
    setList((l) => [...l, { id, text, kind }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed z-[100] left-1/2 -translate-x-1/2 bottom-24 md:bottom-6 flex flex-col gap-2 w-[min(92vw,420px)]">
        {list.map((t) => (
          <div key={t.id} className={`rounded-xl px-4 py-3 text-sm shadow-xl border ${t.kind === 'ok' ? 'bg-panel2 border-lumin/40 text-lumin' : 'bg-panel2 border-bad/40 text-bad'}`}>{t.text}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/** Executa uma ação com loading + toast. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async <T,>(fn: () => Promise<T>, ok?: string): Promise<T | undefined> => {
    setBusy(true);
    try { const r = await fn(); if (ok) toast(ok); return r; }
    catch (e) { toast((e as Error).message, 'err'); return undefined; }
    finally { setBusy(false); }
  }, [toast]);
  return { busy, run };
}

// ───────────── Peças visuais ─────────────
export function Button({ variant = 'primary', busy, className = '', children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' | 'soft'; busy?: boolean }) {
  const v = {
    primary: 'bg-lumin text-ink hover:bg-lumin2 font-semibold',
    soft: 'bg-panel2 border border-line hover:border-lumin/50 text-white',
    ghost: 'text-mute hover:text-white hover:bg-panel2',
    danger: 'bg-bad/10 text-bad border border-bad/30 hover:bg-bad/20',
  }[variant];
  return (
    <button {...p} disabled={busy || p.disabled} className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm transition disabled:opacity-50 ${v} ${className}`}>
      {busy && <span className="w-3.5 h-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" />}
      {children}
    </button>
  );
}

export function Card({ className = '', children, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div {...p} className={`rounded-2xl bg-panel border border-line p-4 md:p-5 ${className}`}>{children}</div>;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs uppercase tracking-wider text-mute font-mono">{label}</span>
      {children}
      {hint && <span className="block text-xs text-mute">{hint}</span>}
    </label>
  );
}

const inputCls = 'w-full rounded-xl bg-ink border border-line px-3.5 py-2.5 text-sm outline-none focus:border-lumin/60 placeholder:text-mute/60';
export const Input = (p: React.InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`${inputCls} ${p.className ?? ''}`} />;
export const Textarea = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} {...p} className={`${inputCls} ${p.className ?? ''}`} />;
export function Select({ options, ...p }: React.SelectHTMLAttributes<HTMLSelectElement> & { options: { value: string; label: string }[] }) {
  return <select {...p} className={`${inputCls} ${p.className ?? ''}`}>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
}

export function Badge({ children, tone = 'mute' }: { children: React.ReactNode; tone?: 'mute' | 'ok' | 'warn' | 'bad' }) {
  const c = { mute: 'bg-panel2 text-mute', ok: 'bg-lumin/15 text-lumin', warn: 'bg-warn/15 text-warn', bad: 'bg-bad/15 text-bad' }[tone];
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-mono ${c}`}>{children}</span>;
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: string }[] }) {
  return (
    <div className="flex gap-1 scroll-x bg-panel border border-line rounded-xl p-1">
      {items.map((i) => (
        <button key={i.value} onClick={() => onChange(i.value)} className={`shrink-0 px-3 py-1.5 rounded-lg text-sm ${value === i.value ? 'bg-lumin text-ink font-semibold' : 'text-mute hover:text-white'}`}>{i.label}</button>
      ))}
    </div>
  );
}

export function Empty({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) {
  return (
    <div className="text-center py-14 px-6 border border-dashed border-line rounded-2xl">
      <div className="display text-lg">{title}</div>
      {text && <p className="text-mute text-sm mt-1 max-w-md mx-auto">{text}</p>}
      {children && <div className="mt-4 flex justify-center gap-2 flex-wrap">{children}</div>}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title?: string; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end md:items-center justify-center" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`bg-panel border border-line w-full ${wide ? 'md:max-w-4xl' : 'md:max-w-lg'} max-h-[92vh] overflow-y-auto rounded-t-3xl md:rounded-3xl p-5`}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="display text-lg">{title}</h3>
          <button onClick={onClose} className="text-mute hover:text-white text-2xl leading-none">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 mb-5">
      <div>
        <h1 className="display text-2xl md:text-3xl font-bold">{title}</h1>
        {sub && <p className="text-mute text-sm mt-1">{sub}</p>}
      </div>
      {children && <div className="flex gap-2 flex-wrap">{children}</div>}
    </div>
  );
}

export function Chips({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [t, setT] = useState('');
  return (
    <div className="flex flex-wrap gap-1.5 rounded-xl bg-ink border border-line p-2">
      {value.map((v, i) => (
        <span key={i} className="inline-flex items-center gap-1 bg-panel2 rounded-lg px-2 py-1 text-xs">
          {v}<button className="text-mute hover:text-bad" onClick={() => onChange(value.filter((_, j) => j !== i))}>×</button>
        </span>
      ))}
      <input value={t} onChange={(e) => setT(e.target.value)} placeholder={placeholder ?? 'Adicionar…'} className="flex-1 min-w-[120px] bg-transparent text-sm outline-none px-1"
        onKeyDown={(e) => { if (e.key === 'Enter' && t.trim()) { e.preventDefault(); onChange([...value, t.trim()]); setT(''); } }} />
    </div>
  );
}

export const fmtDate = (d: string | Date) => new Date(d).toLocaleString('pt-PT', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
