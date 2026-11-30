import { redirect } from 'next/navigation';
import { pageContext } from '@/lib/auth';
import { db } from '@/lib/supabase/admin';
import Dashboard from './Dashboard';

export default async function Page() {
  const { brand } = await pageContext();
  if (!brand) redirect('/app/onboarding');
  const [{ data: strategy }, { count: pending }, { count: approved }, { count: scheduled }, { count: published }, { data: last }] = await Promise.all([
    db().from('reports').select('content, created_at').eq('brand_id', brand.id).eq('kind', 'strategy').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    db().from('assets').select('id', { count: 'exact', head: true }).eq('brand_id', brand.id).eq('swipe', 'pending').eq('status', 'ready'),
    db().from('assets').select('id', { count: 'exact', head: true }).eq('brand_id', brand.id).eq('swipe', 'approved'),
    db().from('calendar').select('id', { count: 'exact', head: true }).eq('brand_id', brand.id).eq('status', 'scheduled'),
    db().from('calendar').select('id', { count: 'exact', head: true }).eq('brand_id', brand.id).eq('status', 'published'),
    db().from('reports').select('kind, content, created_at').eq('brand_id', brand.id).in('kind', ['daily', 'weekly', 'monthly']).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  return (
    <Dashboard
      brand={{ id: brand.id, name: brand.name, status: brand.status, logo: brand.logo_url, colors: brand.colors, autopilot: brand.autopilot.enabled }}
      strategy={strategy?.content ?? null}
      stats={{ pending: pending ?? 0, approved: approved ?? 0, scheduled: scheduled ?? 0, published: published ?? 0 }}
      report={last ? { kind: last.kind, ...(last.content as any) } : null}
    />
  );
}
