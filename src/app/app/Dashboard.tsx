'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { api, Badge, Button, Card, PageHead, useAction, useFetch } from '@/components/ui';

export default function Dashboard({ brand, strategy, stats, report }: { brand: any; strategy: any; stats: Record<string, number>; report: any }) {
  const router = useRouter();
  const { busy, run } = useAction();
  const { data: jobs } = useFetch<{ active: number; brandStatus: string }>(brand.status === 'scanning' || !strategy ? '/api/jobs' : null, 5000);
  useEffect(() => { if (jobs && jobs.brandStatus !== brand.status) router.refresh(); }, [jobs, brand.status, router]);
  useEffect(() => { if (!strategy && jobs && jobs.active === 0 && brand.status === 'ready') router.refresh(); }, [jobs, strategy, brand.status, router]);

  if (brand.status === 'scanning' || brand.status === 'new') {
    return (
      <Card className="text-center py-16">
        <div className="w-14 h-14 mx-auto rounded-full border-2 border-lumin border-t-transparent animate-spin" />
        <h2 className="display text-2xl mt-6">A aprender a tua marca…</h2>
        <p className="text-mute mt-2 max-w-md mx-auto">Estamos a ler o site, as cores, o logo e os produtos, e a criar o teu Brand DNA. Demora 1 a 3 minutos.</p>
      </Card>
    );
  }
  if (brand.status === 'error') {
    return (
      <Card className="text-center py-12">
        <h2 className="display text-xl">Não conseguimos ler o site</h2>
        <p className="text-mute mt-2">Confirma o URL ou preenche o Brand DNA à mão.</p>
        <div className="mt-4 flex gap-2 justify-center"><Link href="/app/dna"><Button>Abrir Brand DNA</Button></Link>
          <Button variant="soft" busy={busy} onClick={() => run(() => api('/api/brands', { method: 'PATCH', body: { id: brand.id, rescan: true } }), 'A tentar de novo').then(() => router.refresh())}>Tentar de novo</Button></div>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <PageHead title={`Olá, ${brand.name}`} sub={brand.autopilot ? 'O piloto automático está ligado: todas as noites chegam ideias novas.' : 'Liga o piloto automático para receberes ideias todas as noites.'}>
        <Link href="/app/swipe"><Button>Fazer swipe ({stats.pending})</Button></Link>
        {!brand.autopilot && <Link href="/app/autopilot"><Button variant="soft">Ligar piloto automático</Button></Link>}
      </PageHead>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[['Por rever', stats.pending, '/app/swipe'], ['Aprovados', stats.approved, '/app/library'], ['Agendados', stats.scheduled, '/app/calendar'], ['Publicados', stats.published, '/app/analytics']].map(([l, v, h]) => (
          <Link key={l as string} href={h as string}><Card className="hover:border-lumin/40"><div className="text-xs font-mono text-mute uppercase">{l}</div><div className="display text-3xl mt-1">{v}</div></Card></Link>
        ))}
      </div>

      {report && (
        <Card>
          <div className="flex items-center justify-between"><Badge tone="ok">relatório {report.kind}</Badge><Link href="/app/analytics" className="text-xs text-lumin">ver tudo →</Link></div>
          <h3 className="display text-lg mt-2">{report.headline}</h3>
          <p className="text-mute text-sm mt-1">{report.summary}</p>
        </Card>
      )}

      {strategy ? (
        <div className="grid md:grid-cols-3 gap-3">
          <Card className="md:col-span-1">
            <div className="text-xs font-mono text-mute uppercase">Auditoria</div>
            <div className="display text-5xl text-lumin mt-2">{strategy.score}<span className="text-lg text-mute">/100</span></div>
            <p className="text-sm text-mute mt-2">{strategy.summary}</p>
            <div className="mt-3 space-y-1">{strategy.first_actions?.slice(0, 4).map((x: string, i: number) => <div key={i} className="text-sm">→ {x}</div>)}</div>
          </Card>
          <Card className="md:col-span-2">
            <div className="text-xs font-mono text-mute uppercase mb-2">O que falta</div>
            <div className="space-y-2">
              {strategy.gaps?.slice(0, 5).map((g: any, i: number) => (
                <div key={i} className="flex gap-3 items-start">
                  <Badge tone={g.impact === 'alto' ? 'bad' : g.impact === 'medio' ? 'warn' : 'mute'}>{g.impact}</Badge>
                  <div className="text-sm"><b>{g.area}:</b> {g.issue} <span className="text-lumin">{g.fix}</span></div>
                </div>
              ))}
            </div>
          </Card>
          <Card className="md:col-span-3">
            <div className="text-xs font-mono text-mute uppercase mb-3">Plano do mês</div>
            <div className="grid md:grid-cols-4 gap-3">
              {strategy.month_plan?.map((w: any) => (
                <div key={w.week} className="rounded-xl bg-ink border border-line p-3 text-sm space-y-1">
                  <div className="font-mono text-lumin">Semana {w.week}</div>
                  <div className="font-medium">{w.focus}</div>
                  <div className="text-mute">{w.posts} posts · Ads: {w.ads}</div>
                  <div className="text-mute">Email: {w.email}</div>
                  <div className="text-mute">Blog: {w.blog}</div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {strategy.channels?.map((c: any, i: number) => <Badge key={i}>{c.channel} · {c.frequency}</Badge>)}
            </div>
          </Card>
        </div>
      ) : (
        <Card className="text-sm text-mute pulse-soft">A preparar a auditoria e a estratégia…</Card>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[['Clonar anúncio', '/app/create?t=image&m=clone'], ['Criar reel', '/app/create?t=video'], ['Escrever email', '/app/create?t=email'], ['Artigo SEO', '/app/seo']].map(([l, h]) => (
          <Link key={l} href={h}><Card className="hover:border-lumin/40 text-sm font-medium">{l} →</Card></Link>
        ))}
      </div>
    </div>
  );
}
