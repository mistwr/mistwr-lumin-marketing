import { z } from 'zod';
import { askJSON, SMART_MODEL } from './ai';
import { db } from './supabase/admin';
import { mirror, upload, rid } from './storage';
import { scrapeSite } from './scrape';
import type { Brand } from './types';

const DNA = z.object({
  name: z.string(),
  niche: z.string().describe('uma palavra: geral, ecommerce, moda, restauracao, imobiliario, b2b, telecom, energia, beleza, fitness, pets, hotelaria, saude, educacao, automovel, servicos'),
  one_liner: z.string(),
  tone: z.string(),
  audience: z.string(),
  pains: z.array(z.string()).max(8),
  value_props: z.array(z.string()).max(8),
  usps: z.array(z.string()).max(6),
  dos: z.array(z.string()).max(6),
  donts: z.array(z.string()).max(6),
  keywords: z.array(z.string()).max(15),
  language: z.string(),
  content_pillars: z.array(z.string()).max(6),
  products: z.array(z.object({ name: z.string(), description: z.string().optional(), price: z.number().nullable().optional() })).max(15),
});
export type DnaJson = z.infer<typeof DNA>;

/** Contexto de marca usado em TODOS os prompts. */
export function brandContext(b: Brand, extra?: string) {
  const d = b.dna as Partial<DnaJson>;
  return [
    `MARCA: ${b.name}${b.url ? ` (${b.url})` : ''}`,
    d.one_liner ? `O QUE FAZ: ${d.one_liner}` : '',
    `NICHO: ${b.niche ?? 'geral'}`,
    `TOM DE VOZ: ${b.tone ?? 'próximo e profissional'}`,
    `PÚBLICO: ${b.audience ?? ''}`,
    b.pains?.length ? `DORES DO PÚBLICO: ${b.pains.join('; ')}` : '',
    b.value_props?.length ? `PROPOSTAS DE VALOR: ${b.value_props.join('; ')}` : '',
    b.usps?.length ? `DIFERENCIAIS: ${b.usps.join('; ')}` : '',
    b.dos?.length ? `FAZER: ${b.dos.join('; ')}` : '',
    b.donts?.length ? `NUNCA: ${b.donts.join('; ')}` : '',
    b.colors?.length ? `CORES DA MARCA (hex): ${b.colors.join(', ')}` : '',
    b.fonts?.length ? `TIPOGRAFIA: ${b.fonts.join(', ')}` : '',
    b.goal ? `OBJETIVO DE MARKETING: ${b.goal}` : '',
    extra ?? '',
  ].filter(Boolean).join('\n');
}

/** URL → scrape → Brand DNA guardado. Corre como job `scan`. */
export async function scanBrand(brandId: string) {
  const { data: brand } = await db().from('brands').select('*').eq('id', brandId).single();
  if (!brand?.url) throw new Error('Marca sem URL');
  await db().from('brands').update({ status: 'scanning' }).eq('id', brandId);

  const site = await scrapeSite(brand.url);

  // logo → storage
  let logoUrl: string | null = null;
  try {
    if (site.logo) logoUrl = await mirror(site.logo, `${brandId}/logo-${rid()}`);
    else if (site.logoSvg) logoUrl = await upload(`${brandId}/logo-${rid()}.svg`, Buffer.from(site.logoSvg), 'image/svg+xml');
  } catch { logoUrl = site.logo; }

  const dna = await askJSON({ skills: ['product-marketing', 'customer-research'],
    model: SMART_MODEL,
    schema: DNA,
    system: 'És um estratega de marca sénior. Analisas o site de um negócio e devolves o Brand DNA em JSON, escrito na língua do site. Sê específico: nada de frases genéricas.',
    user: [
      `URL: ${site.url}`,
      `TÍTULO: ${site.title}`,
      `DESCRIÇÃO: ${site.description}`,
      `PRODUTOS DETETADOS: ${site.products.map((p) => `${p.name}${p.price ? ` (${p.price} ${p.currency ?? ''})` : ''}`).join('; ') || 'nenhum'}`,
      `TEXTO DO SITE:\n${site.text}`,
      '',
      'Devolve: name, niche, one_liner, tone, audience, pains, value_props, usps, dos, donts, keywords, language (código BCP-47), content_pillars, products (se o site não tiver produtos explícitos, lista os serviços).',
    ].join('\n'),
  });

  await db().from('brands').update({
    name: dna.name || site.name,
    logo_url: logoUrl,
    colors: site.colors.length ? site.colors : ['#07070b', '#a0ffb8'],
    fonts: site.fonts,
    niche: dna.niche,
    tone: dna.tone,
    audience: dna.audience,
    pains: dna.pains,
    value_props: dna.value_props,
    usps: dna.usps,
    dos: dna.dos,
    donts: dna.donts,
    languages: [dna.language || 'pt-PT'],
    dna: { ...dna, socials: site.socials, scanned_pages: site.pages, description: site.description },
    status: 'ready',
  }).eq('id', brandId);

  // produtos: os do site (com imagem/preço) + os inferidos
  const { count } = await db().from('products').select('id', { count: 'exact', head: true }).eq('brand_id', brandId);
  if (!count) {
    const rows = site.products.length
      ? site.products.map((p) => ({ brand_id: brandId, name: p.name, description: p.description, price: p.price ?? null, currency: p.currency ?? 'EUR', url: p.url, image_url: p.image_url }))
      : dna.products.map((p) => ({ brand_id: brandId, name: p.name, description: p.description, price: p.price ?? null }));
    if (rows.length) await db().from('products').insert(rows);
  }

  // imagens do site → brand_assets
  const imgs = site.images.slice(0, 16).map((u) => ({ brand_id: brandId, kind: 'image', url: u }));
  if (logoUrl) imgs.unshift({ brand_id: brandId, kind: 'logo', url: logoUrl });
  if (imgs.length) await db().from('brand_assets').insert(imgs);

  return { name: dna.name, products: site.products.length || dna.products.length, colors: site.colors };
}

const AUDIT = z.object({
  score: z.number().min(0).max(100),
  summary: z.string(),
  strengths: z.array(z.string()),
  gaps: z.array(z.object({ area: z.string(), issue: z.string(), fix: z.string(), impact: z.enum(['alto', 'medio', 'baixo']) })),
  channels: z.array(z.object({ channel: z.string(), why: z.string(), frequency: z.string() })),
  pillars: z.array(z.object({ name: z.string(), share: z.number(), examples: z.array(z.string()) })),
  month_plan: z.array(z.object({ week: z.number(), focus: z.string(), posts: z.number(), ads: z.string(), email: z.string(), blog: z.string() })),
  first_actions: z.array(z.string()),
});
export type Audit = z.infer<typeof AUDIT>;

/** Auditoria + estratégia mensal (o passo "Review the audit and strategy"). */
export async function auditBrand(brandId: string) {
  const { data: b } = await db().from('brands').select('*').eq('id', brandId).single();
  const { data: comp } = await db().from('competitor_ads').select('page_name, body, days_running').eq('brand_id', brandId).order('days_running', { ascending: false }).limit(15);
  const { data: prods } = await db().from('products').select('name, price').eq('brand_id', brandId).limit(15);
  const audit = await askJSON({ skills: ['marketing-plan', 'offers', 'cro'],
    model: SMART_MODEL,
    schema: AUDIT,
    system: 'És diretor de marketing de uma agência. Fazes a auditoria e o plano mensal para um pequeno negócio sem equipa de marketing. Sê concreto, prático e na língua da marca.',
    user: [
      brandContext(b as Brand),
      `PRODUTOS: ${(prods ?? []).map((p) => p.name + (p.price ? ` ${p.price}€` : '')).join('; ')}`,
      comp?.length ? `ANÚNCIOS ATIVOS DE CONCORRENTES (mais antigos = funcionam):\n${comp.map((c) => `- ${c.page_name} (${c.days_running}d): ${(c.body ?? '').slice(0, 200)}`).join('\n')}` : 'Sem dados de concorrentes ainda.',
      'Devolve: score (0-100 da presença de marketing atual), summary, strengths, gaps (area, issue, fix, impact), channels, pillars (share em %), month_plan (4 semanas), first_actions.',
    ].join('\n\n'),
  });
  await db().from('reports').insert({ brand_id: brandId, kind: 'strategy', content: audit });
  return audit;
}
