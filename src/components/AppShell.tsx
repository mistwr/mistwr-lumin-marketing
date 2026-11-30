'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, ToastProvider, useFetch } from './ui';

const NAV = [
  { href: '/app', label: 'Início', icon: '◎' },
  { href: '/app/swipe', label: 'Swipe', icon: '⇆', mobile: true },
  { href: '/app/create', label: 'Criar', icon: '+', mobile: true },
  { href: '/app/library', label: 'Biblioteca', icon: '▦', mobile: true },
  { href: '/app/calendar', label: 'Calendário', icon: '▤', mobile: true },
  { href: '/app/chat', label: 'Chat', icon: '✦' },
  { href: '/app/ads', label: 'Anúncios', icon: '◆' },
  { href: '/app/seo', label: 'SEO & Blog', icon: '¶' },
  { href: '/app/competitors', label: 'Concorrentes', icon: '◐' },
  { href: '/app/references', label: 'Referências', icon: '❖' },
  { href: '/app/analytics', label: 'Resultados', icon: '↗' },
  { href: '/app/autopilot', label: 'Piloto automático', icon: '⟳' },
  { href: '/app/dna', label: 'Brand DNA', icon: '◈' },
  { href: '/app/settings', label: 'Canais & conta', icon: '⚙' },
];

type B = { id: string; name: string; logo_url: string | null; status: string };

function JobsPill() {
  const { data } = useFetch<{ active: number; brandStatus: string }>('/api/jobs', 6000);
  if (!data?.active) return null;
  return <span className="text-[11px] font-mono text-lumin pulse-soft">● a gerar {data.active}</span>;
}

export default function AppShell({ brands, brandId, children }: { brands: B[]; brandId: string | null; children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const active = (h: string) => (h === '/app' ? path === '/app' : path.startsWith(h));
  const current = brands.find((b) => b.id === brandId);

  const switchBrand = async (id: string) => {
    if (id === 'new') { router.push('/app/onboarding'); return; }
    await api('/api/brands', { method: 'PUT', body: { id } });
    router.refresh();
  };

  return (
    <ToastProvider>
      <div className="min-h-dvh md:flex">
        {/* barra lateral (desktop) / gaveta (mobile) */}
        <aside className={`fixed md:sticky top-0 z-40 h-dvh w-72 shrink-0 bg-panel border-r border-line p-4 flex flex-col transition-transform ${open ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0`}>
          <Link href="/app" className="flex items-center gap-2 mb-5" onClick={() => setOpen(false)}>
            <span className="w-8 h-8 rounded-lg bg-ink border border-lumin/40 grid place-items-center text-lumin">◎</span>
            <span className="display font-bold text-lg">LUMIN <span className="text-lumin">Marketing</span></span>
          </Link>
          <select value={brandId ?? ''} onChange={(e) => switchBrand(e.target.value)} className="mb-4 w-full rounded-xl bg-ink border border-line px-3 py-2 text-sm">
            {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            <option value="new">+ Nova marca</option>
          </select>
          <nav className="flex-1 overflow-y-auto space-y-0.5">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} onClick={() => setOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm ${active(n.href) ? 'bg-lumin/10 text-lumin' : 'text-mute hover:text-white hover:bg-panel2'}`}>
                <span className="w-5 text-center font-mono">{n.icon}</span>{n.label}
              </Link>
            ))}
          </nav>
          <div className="pt-3 border-t border-line flex items-center justify-between">
            <JobsPill />
            <form action="/logout" method="post"><button className="text-xs text-mute hover:text-white">Sair</button></form>
          </div>
        </aside>
        {open && <div className="fixed inset-0 z-30 bg-black/60 md:hidden" onClick={() => setOpen(false)} />}

        <div className="flex-1 min-w-0">
          {/* topo mobile */}
          <header className="md:hidden sticky top-0 z-20 bg-ink/90 backdrop-blur border-b border-line px-4 py-3 flex items-center justify-between">
            <button onClick={() => setOpen(true)} className="text-xl">☰</button>
            <span className="display font-bold truncate px-3">{current?.name ?? 'LUMIN'}</span>
            <JobsPill />
          </header>
          <main className="px-4 md:px-8 py-5 md:py-8 pb-28 md:pb-10 max-w-6xl mx-auto">{children}</main>
          {/* barra inferior mobile */}
          <nav className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-panel/95 backdrop-blur border-t border-line grid grid-cols-5 pb-[env(safe-area-inset-bottom)]">
            {[NAV[0], ...NAV.filter((n) => n.mobile)].map((n) => (
              <Link key={n.href} href={n.href} className={`flex flex-col items-center py-2.5 text-[11px] ${active(n.href) ? 'text-lumin' : 'text-mute'}`}>
                <span className={`text-lg leading-none ${n.href === '/app/create' ? 'w-9 h-9 -mt-1 rounded-full bg-lumin text-ink grid place-items-center' : ''}`}>{n.icon}</span>
                {n.href !== '/app/create' && <span className="mt-1">{n.label}</span>}
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </ToastProvider>
  );
}
