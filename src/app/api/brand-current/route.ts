import { handle, requireBrand } from '@/lib/api';
import { db } from '@/lib/supabase/admin';

/** Dados da marca ativa para o cliente (sem tokens). part=products|refs|competitors|keywords|reports|tasks|metrics */
export const GET = handle(async (req: Request) => {
  const { brand } = await requireBrand();
  const part = new URL(req.url).searchParams.get('part');
  switch (part) {
    case 'products': return { products: (await db().from('products').select('*').eq('brand_id', brand.id).order('created_at')).data ?? [] };
    case 'refs': return { refs: (await db().from('refs').select('*').or(`org_id.is.null,org_id.eq.${brand.org_id}`).order('score', { ascending: false })).data ?? [] };
    case 'competitors': {
      const { data: c } = await db().from('competitors').select('*').eq('brand_id', brand.id).order('created_at');
      const { data: ads } = await db().from('competitor_ads').select('*').eq('brand_id', brand.id).order('days_running', { ascending: false, nullsFirst: false }).limit(200);
      return { competitors: c ?? [], ads: ads ?? [] };
    }
    case 'keywords': return { keywords: (await db().from('seo_keywords').select('*').eq('brand_id', brand.id).order('priority').order('cluster')).data ?? [] };
    case 'reports': return { reports: (await db().from('reports').select('*').eq('brand_id', brand.id).order('created_at', { ascending: false }).limit(30)).data ?? [] };
    case 'decisions': return { decisions: (await db().from('ad_decisions').select('*, ad_campaigns(name)').eq('brand_id', brand.id).order('created_at', { ascending: false }).limit(40)).data ?? [] };
    case 'skills': return { skills: (await import('@/lib/skills')).listSkills() };
    case 'tasks': return { tasks: (await db().from('scheduled_tasks').select('*').eq('brand_id', brand.id).order('created_at')).data ?? [] };
    case 'metrics': {
      const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
      return { metrics: (await db().from('metrics').select('*, assets(title, media, kind, angle)').eq('brand_id', brand.id).gte('day', since).order('day')).data ?? [] };
    }
    case 'angles': return { angles: (await db().from('angles').select('*').order('score', { ascending: false })).data ?? [] };
    default: return { brand };
  }
});
