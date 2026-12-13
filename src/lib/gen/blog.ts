import { z } from 'zod';
import { askJSON, generateImage, SMART_MODEL } from '../ai';
import { brandContext } from '../dna';
import { db } from '../supabase/admin';
import { upload, rid } from '../storage';
import { pageText } from '../scrape';
import { loadBrand } from './image';
import { decrypt } from '../crypto';

/** Sugestões reais de pesquisa do Google (grátis) para uma semente. */
async function googleSuggest(q: string, hl: string) {
  try {
    const r = await fetch(`https://suggestqueries.google.com/complete/search?client=firefox&hl=${hl}&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(8000) });
    const j = await r.json();
    return (j?.[1] ?? []) as string[];
  } catch { return []; }
}

/** Volume real via DataForSEO (opcional, se houver credenciais). */
async function dataForSeoVolumes(keywords: string[], lang: string) {
  const login = process.env.DATAFORSEO_LOGIN, pass = process.env.DATAFORSEO_PASSWORD;
  if (!login || !pass || !keywords.length) return new Map<string, number>();
  try {
    const r = await fetch('https://api.dataforseo.com/v3/keywords_data/google_ads/search_volume/live', {
      method: 'POST',
      headers: { authorization: 'Basic ' + Buffer.from(`${login}:${pass}`).toString('base64'), 'content-type': 'application/json' },
      body: JSON.stringify([{ keywords: keywords.slice(0, 700), language_code: lang.slice(0, 2), location_name: process.env.DATAFORSEO_LOCATION || 'Portugal' }]),
    });
    const j = await r.json();
    const m = new Map<string, number>();
    for (const it of j?.tasks?.[0]?.result ?? []) m.set(it.keyword, it.search_volume ?? 0);
    return m;
  } catch { return new Map<string, number>(); }
}

/** Pesquisa de keywords: sementes do Brand DNA → Google Suggest (+ alfabeto) → clusters pela IA. */
export async function researchKeywords(brandId: string) {
  const brand = await loadBrand(brandId);
  const lang = brand.languages?.[0] ?? 'pt-PT';
  const hl = lang.slice(0, 2);
  const seeds = ((brand.dna as any)?.keywords as string[] | undefined)?.slice(0, 6) ?? [brand.niche ?? brand.name];
  const all = new Set<string>();
  for (const s of seeds) {
    (await googleSuggest(s, hl)).forEach((k) => all.add(k));
    for (const ch of ['como', 'melhor', 'preço', 'onde']) (await googleSuggest(`${ch} ${s}`, hl)).forEach((k) => all.add(k));
  }
  const vols = await dataForSeoVolumes([...all], lang);
  const out = await askJSON({ skills: ['ai-seo', 'content-strategy'],
    schema: z.object({ keywords: z.array(z.object({ keyword: z.string(), cluster: z.string(), intent: z.enum(['informacional', 'comercial', 'transacional', 'local']), priority: z.number().min(1).max(3) })) }),
    system: 'És especialista em SEO para pequenos negócios. Escolhes keywords com intenção clara e hipótese real de ranking (cauda longa).',
    user: `${brandContext(brand)}\n\nKEYWORDS REAIS DO GOOGLE (com volume quando conhecido):\n${[...all].map((k) => `${k}${vols.get(k) ? ` [${vols.get(k)}/mês]` : ''}`).join('\n')}\n\nEscolhe as 30 melhores para esta marca, agrupa em clusters e dá prioridade 1 (alta) a 3. Podes acrescentar algumas óbvias que faltem. Devolve {"keywords":[{keyword, cluster, intent, priority}]}`,
  });
  const rows = out.keywords.map((k) => ({ brand_id: brandId, ...k }));
  if (rows.length) await db().from('seo_keywords').upsert(rows, { onConflict: 'brand_id,keyword', ignoreDuplicates: true });
  return rows.length;
}

const Post = z.object({
  title: z.string(),
  slug: z.string(),
  meta_title: z.string(),
  meta_description: z.string(),
  keyword: z.string(),
  excerpt: z.string(),
  markdown: z.string().describe('artigo completo em markdown, com H2/H3, listas, FAQ no fim e CTA para a marca'),
  faq: z.array(z.object({ q: z.string(), a: z.string() })).max(6),
  cover_prompt: z.string(),
  social_caption: z.string(),
});

export type BlogMethod = 'create' | 'from_post' | 'variation' | 'url' | 'translate';

export async function createBlogPost(opts: { brandId: string; method: BlogMethod; keyword?: string | null; topic?: string | null; sourceAssetId?: string | null; sourceUrl?: string | null; parentId?: string | null; language?: string; words?: number }) {
  const brand = await loadBrand(opts.brandId);
  let keyword = opts.keyword ?? null;
  if (!keyword && !opts.topic && opts.method === 'create') {
    const { data: k } = await db().from('seo_keywords').select('id, keyword').eq('brand_id', brand.id).eq('used', false).order('priority').limit(1).maybeSingle();
    if (k) { keyword = k.keyword; await db().from('seo_keywords').update({ used: true }).eq('id', k.id); }
  }
  const parent = opts.parentId ? (await db().from('assets').select('*').eq('id', opts.parentId).single()).data : null;
  const srcAsset = opts.sourceAssetId ? (await db().from('assets').select('title, caption, copy').eq('id', opts.sourceAssetId).single()).data : null;
  let source = '';
  if (opts.sourceUrl) { const p = await pageText(opts.sourceUrl); source = `${p.title}\n${p.text}`; }
  const lang = opts.language ?? parent?.language ?? brand.languages?.[0] ?? 'pt-PT';
  const p = await askJSON({ skills: ['copywriting', 'ai-seo'],
    model: SMART_MODEL,
    schema: Post,
    system: 'És redator SEO sénior. Escreves artigos úteis, originais, com experiência prática (E-E-A-T), escaneáveis, sem enchimento. A keyword aparece no título, no primeiro parágrafo, num H2 e na meta description.',
    user: [
      brandContext(brand),
      keyword ? `KEYWORD PRINCIPAL: ${keyword}` : '',
      opts.topic ? `TEMA: ${opts.topic}` : '',
      srcAsset ? `TRANSFORMA ESTE POST EM ARTIGO: ${srcAsset.title} — ${srcAsset.caption}` : '',
      source ? `REESCREVE/EXPANDE ESTE CONTEÚDO (sem copiar frases):\n${source.slice(0, 6000)}` : '',
      parent ? `ARTIGO ORIGINAL: ${parent.title}\n${(parent.markdown ?? '').slice(0, 6000)}\n${opts.method === 'translate' ? 'Traduz e localiza para o mercado da nova língua.' : 'Escreve uma variação com outro ângulo e outra estrutura.'}` : '',
      `Língua: ${lang}. Tamanho: ~${opts.words ?? 1200} palavras.`,
      'Devolve {title, slug, meta_title (≤60), meta_description (≤155), keyword, excerpt, markdown, faq, cover_prompt (inglês), social_caption}.',
    ].filter(Boolean).join('\n\n'),
  });
  const { data } = await db().from('assets').insert({
    brand_id: brand.id, kind: 'blog', status: 'generating', method: opts.method, title: p.title, caption: p.social_caption,
    copy: { slug: p.slug, meta_title: p.meta_title, meta_description: p.meta_description, keyword: p.keyword, excerpt: p.excerpt, faq: p.faq },
    prompt: p.cover_prompt, markdown: p.markdown, language: lang, aspect: 'landscape', parent_id: parent?.id ?? null,
  }).select('id').single();
  return data!.id as string;
}

export async function renderBlogCover(assetId: string) {
  const { data: a } = await db().from('assets').select('*').eq('id', assetId).single();
  if (!a) return;
  const brand = await loadBrand(a.brand_id);
  const buf = await generateImage({ prompt: `${a.prompt}\nBlog cover image, editorial photography style, brand colors ${brand.colors.join(', ')}, no text.`, aspect: 'landscape' });
  const url = await upload(`${brand.id}/blog-${rid()}.png`, buf, 'image/png');
  await db().from('assets').update({ media: [url], status: 'ready' }).eq('id', assetId);
}

/** Markdown → HTML simples (para WordPress/webhook). */
export function mdToHtml(md: string) {
  return md
    .replace(/^### (.*)$/gm, '<h3>$1</h3>').replace(/^## (.*)$/gm, '<h2>$1</h2>').replace(/^# (.*)$/gm, '<h1>$1</h1>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2">$1</a>')
    .replace(/^(?:- |\* )(.*)$/gm, '<li>$1</li>').replace(/(<li>.*<\/li>\n?)+/g, (m) => `<ul>${m}</ul>`)
    .split(/\n{2,}/).map((b) => (/^<(h\d|ul|ol|li)/.test(b.trim()) ? b : `<p>${b.replace(/\n/g, '<br/>')}</p>`)).join('\n');
}

/** Publica no site: WordPress (REST + application password) ou webhook genérico. */
export async function publishBlog(assetId: string, channelId: string) {
  const { data: a } = await db().from('assets').select('*').eq('id', assetId).single();
  const { data: ch } = await db().from('channels').select('*').eq('id', channelId).single();
  if (!a || !ch) throw new Error('Artigo ou canal não existe');
  const html = mdToHtml(a.markdown ?? '');
  if (ch.provider === 'wordpress') {
    const auth = 'Basic ' + Buffer.from(decrypt(ch.token_enc)).toString('base64'); // "utilizador:app-password"
    const base = String(ch.meta?.site_url ?? ch.account_id).replace(/\/$/, '');
    let featured: number | undefined;
    if (a.media?.[0]) {
      const img = await fetch(a.media[0]);
      const up = await fetch(`${base}/wp-json/wp/v2/media`, {
        method: 'POST', headers: { authorization: auth, 'content-disposition': `attachment; filename="${a.copy?.slug ?? 'capa'}.png"`, 'content-type': 'image/png' },
        body: Buffer.from(await img.arrayBuffer()),
      });
      if (up.ok) featured = (await up.json()).id;
    }
    const r = await fetch(`${base}/wp-json/wp/v2/posts`, {
      method: 'POST', headers: { authorization: auth, 'content-type': 'application/json' },
      body: JSON.stringify({ title: a.title, slug: a.copy?.slug, content: html, excerpt: a.copy?.excerpt, status: ch.meta?.draft ? 'draft' : 'publish', featured_media: featured }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error('WordPress: ' + JSON.stringify(j).slice(0, 300));
    return { id: String(j.id), url: j.link as string };
  }
  if (ch.provider === 'webhook') {
    const r = await fetch(ch.account_id, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-lumin-secret': decrypt(ch.token_enc) },
      body: JSON.stringify({ event: 'blog.published', title: a.title, slug: a.copy?.slug, html, markdown: a.markdown, meta_title: a.copy?.meta_title, meta_description: a.copy?.meta_description, cover: a.media?.[0], faq: a.copy?.faq, language: a.language }),
    });
    if (!r.ok) throw new Error('Webhook respondeu ' + r.status);
    return { id: a.id, url: (await r.json().catch(() => ({})))?.url ?? null };
  }
  throw new Error('Canal não serve para blog');
}
