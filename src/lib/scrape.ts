import * as cheerio from 'cheerio';

const UA = 'Mozilla/5.0 (compatible; LUMINMarketingBot/1.0; +https://luminai.pt)';

export interface ScrapedProduct {
  name: string;
  description?: string;
  price?: number;
  currency?: string;
  url?: string;
  image_url?: string;
}

export interface ScrapeResult {
  url: string;
  name: string;
  title: string;
  description: string;
  logo: string | null;
  logoSvg: string | null;
  icons: string[];
  images: string[];
  colors: string[];
  fonts: string[];
  socials: string[];
  text: string; // texto das páginas principais (limitado)
  products: ScrapedProduct[];
  pages: string[];
}

async function get(url: string, ms = 15000): Promise<string | null> {
  try {
    const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,application/json,*/*' }, redirect: 'follow', signal: AbortSignal.timeout(ms) });
    if (!r.ok) return null;
    return await r.text();
  } catch {
    return null;
  }
}

/** Para sites em JS puro (React/Wix) usa Firecrawl se houver chave. */
async function getRendered(url: string): Promise<string | null> {
  const key = process.env.FIRECRAWL_API_KEY;
  if (!key) return null;
  try {
    const r = await fetch('https://api.firecrawl.dev/v2/scrape', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ url, formats: ['html'], onlyMainContent: false }),
      signal: AbortSignal.timeout(60000),
    });
    const j = await r.json();
    return j?.data?.html ?? j?.data?.rawHtml ?? null;
  } catch {
    return null;
  }
}

const abs = (u: string | undefined, base: string) => {
  if (!u) return null;
  try { return new URL(u.trim(), base).toString(); } catch { return null; }
};

function normHex(h: string): string | null {
  let x = h.toLowerCase().replace('#', '');
  if (x.length === 3) x = x.split('').map((c) => c + c).join('');
  if (x.length === 8) x = x.slice(0, 6);
  if (!/^[0-9a-f]{6}$/.test(x)) return null;
  return '#' + x;
}

function rgbToHex(r: number, g: number, b: number) {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

function saturation(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { s: 0, l };
  const d = max - min;
  return { s: l > 0.5 ? d / (2 - max - min) : d / (max + min), l };
}

/** Conta cores no CSS; as cores de marca são as mais frequentes e saturadas. */
function extractColors(css: string, themeColor: string | null): string[] {
  const counts = new Map<string, number>();
  const add = (hex: string | null, w = 1) => { if (hex) counts.set(hex, (counts.get(hex) ?? 0) + w); };
  for (const m of css.matchAll(/#([0-9a-fA-F]{3,8})\b/g)) add(normHex(m[0]));
  for (const m of css.matchAll(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/g)) add(rgbToHex(+m[1], +m[2], +m[3]));
  for (const m of css.matchAll(/--[\w-]*(?:primary|brand|accent|main)[\w-]*\s*:\s*(#[0-9a-fA-F]{3,8})/gi)) add(normHex(m[1]), 25);
  add(themeColor ? normHex(themeColor) : null, 40);
  const scored = [...counts.entries()].map(([hex, c]) => {
    const { s, l } = saturation(hex);
    const neutral = s < 0.12;
    return { hex, score: c * (neutral ? 0.25 : 1 + s), neutral, l };
  });
  scored.sort((a, b) => b.score - a.score);
  const brand = scored.filter((x) => !x.neutral).slice(0, 4).map((x) => x.hex);
  const dark = scored.filter((x) => x.neutral && x.l < 0.25)[0]?.hex;
  const light = scored.filter((x) => x.neutral && x.l > 0.9)[0]?.hex;
  return [...brand, dark, light].filter(Boolean) as string[];
}

function extractFonts(css: string, $: cheerio.CheerioAPI): string[] {
  const set = new Map<string, number>();
  for (const m of css.matchAll(/font-family\s*:\s*([^;}{]+)/gi)) {
    const first = m[1].split(',')[0].replace(/['"]/g, '').trim();
    if (first && !/^(inherit|initial|var\(|-apple|system-ui|sans-serif|serif|monospace|arial|helvetica)/i.test(first)) set.set(first, (set.get(first) ?? 0) + 1);
  }
  $('link[href*="fonts.googleapis.com"]').each((_, el) => {
    const href = $(el).attr('href') || '';
    for (const m of href.matchAll(/family=([^&:]+)/g)) set.set(decodeURIComponent(m[1]).replace(/\+/g, ' '), 50);
  });
  return [...set.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([f]) => f);
}

function findLogo($: cheerio.CheerioAPI, base: string): { url: string | null; svg: string | null } {
  const candidates: string[] = [];
  $('header img, nav img, [class*="logo"] img, img[class*="logo"], img[id*="logo"], img[alt*="logo" i], a[href="/"] img').each((_, el) => {
    const src = $(el).attr('src') || $(el).attr('data-src') || $(el).attr('srcset')?.split(' ')[0];
    const u = abs(src, base);
    if (u && !u.startsWith('data:')) candidates.push(u);
  });
  if (candidates[0]) return { url: candidates[0], svg: null };
  const svg = $('header svg, [class*="logo"] svg, a[href="/"] svg').first();
  if (svg.length) {
    if (!svg.attr('xmlns')) svg.attr('xmlns', 'http://www.w3.org/2000/svg');
    return { url: null, svg: $.html(svg) };
  }
  const icon = $('link[rel="apple-touch-icon"]').attr('href') || $('link[rel*="icon"]').attr('href');
  return { url: abs(icon, base), svg: null };
}

function jsonLdProducts($: cheerio.CheerioAPI, base: string): ScrapedProduct[] {
  const out: ScrapedProduct[] = [];
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(visit); return; }
    const n = node as Record<string, unknown>;
    const t = n['@type'];
    const isProduct = t === 'Product' || (Array.isArray(t) && t.includes('Product'));
    if (isProduct && typeof n.name === 'string') {
      const offers = (Array.isArray(n.offers) ? n.offers[0] : n.offers) as Record<string, unknown> | undefined;
      const img = Array.isArray(n.image) ? n.image[0] : n.image;
      out.push({
        name: n.name,
        description: typeof n.description === 'string' ? n.description.slice(0, 400) : undefined,
        price: offers?.price ? Number(offers.price) : undefined,
        currency: (offers?.priceCurrency as string) || undefined,
        url: abs(n.url as string, base) ?? undefined,
        image_url: abs(typeof img === 'string' ? img : (img as Record<string, string>)?.url, base) ?? undefined,
      });
    }
    Object.values(n).forEach((v) => typeof v === 'object' && visit(v));
  };
  $('script[type="application/ld+json"]').each((_, el) => {
    try { visit(JSON.parse($(el).contents().text())); } catch { /* ignora */ }
  });
  return out;
}

/** Lojas Shopify e WooCommerce expõem os produtos em JSON. */
async function storeProducts(origin: string): Promise<ScrapedProduct[]> {
  const shop = await get(`${origin}/products.json?limit=30`, 10000);
  if (shop?.startsWith('{')) {
    try {
      const j = JSON.parse(shop);
      return (j.products ?? []).map((p: Record<string, any>) => ({
        name: p.title,
        description: String(p.body_html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400),
        price: p.variants?.[0]?.price ? Number(p.variants[0].price) : undefined,
        url: `${origin}/products/${p.handle}`,
        image_url: p.images?.[0]?.src,
      }));
    } catch { /* ignora */ }
  }
  const woo = await get(`${origin}/wp-json/wc/store/products?per_page=30`, 10000);
  if (woo?.startsWith('[')) {
    try {
      return JSON.parse(woo).map((p: Record<string, any>) => ({
        name: p.name,
        description: String(p.short_description ?? '').replace(/<[^>]+>/g, ' ').trim().slice(0, 400),
        price: p.prices?.price ? Number(p.prices.price) / 10 ** (p.prices.currency_minor_unit ?? 2) : undefined,
        currency: p.prices?.currency_code,
        url: p.permalink,
        image_url: p.images?.[0]?.src,
      }));
    } catch { /* ignora */ }
  }
  return [];
}

export async function scrapeSite(input: string): Promise<ScrapeResult> {
  const url = /^https?:\/\//.test(input) ? input : `https://${input}`;
  const origin = new URL(url).origin;
  let html = await get(url);
  if (!html || html.length < 2000 || /<div id="(root|__next|app)">\s*<\/div>/.test(html)) html = (await getRendered(url)) ?? html;
  if (!html) throw new Error('Não consegui abrir o site. Confirma o endereço.');
  const $ = cheerio.load(html);

  // CSS: inline + até 4 folhas de estilo
  let css = $('style').map((_, el) => $(el).text()).get().join('\n');
  $('[style]').each((_, el) => { css += '\n' + ($(el).attr('style') ?? ''); });
  const sheets = $('link[rel="stylesheet"]').map((_, el) => abs($(el).attr('href'), url)).get().filter(Boolean).slice(0, 4) as string[];
  for (const s of await Promise.all(sheets.map((s) => get(s, 8000)))) css += '\n' + (s ?? '');

  const themeColor = $('meta[name="theme-color"]').attr('content') ?? null;
  const logo = findLogo($, url);
  const og = abs($('meta[property="og:image"]').attr('content'), url);

  const images = new Set<string>();
  if (og) images.add(og);
  $('img').each((_, el) => {
    const src = $(el).attr('src') || $(el).attr('data-src');
    const u = abs(src, url);
    const w = Number($(el).attr('width') || 0);
    if (u && !u.startsWith('data:') && !/sprite|icon|logo|pixel|tracking|\.svg/i.test(u) && (w === 0 || w >= 200)) images.add(u);
  });

  // páginas internas relevantes
  const links = new Set<string>();
  $('a[href]').each((_, el) => {
    const u = abs($(el).attr('href'), url);
    if (u && u.startsWith(origin) && /(sobre|about|quem-somos|servic|produt|product|shop|loja|precos|pricing|menu|contact|contacto)/i.test(u)) links.add(u.split('#')[0]);
  });
  const pages = [...links].slice(0, 4);
  const sub = await Promise.all(pages.map((p) => get(p, 10000)));

  const textOf = (h: string) => {
    const c = cheerio.load(h);
    c('script,style,noscript,svg,iframe').remove();
    return c('body').text().replace(/\s+/g, ' ').trim();
  };
  const text = [textOf(html), ...sub.filter(Boolean).map((h) => textOf(h!))].join('\n---\n').slice(0, 14000);

  let products = jsonLdProducts($, url);
  for (const h of sub) if (h) products.push(...jsonLdProducts(cheerio.load(h), url));
  if (products.length < 3) products.push(...(await storeProducts(origin)));
  const seen = new Set<string>();
  products = products.filter((p) => p.name && !seen.has(p.name) && seen.add(p.name)).slice(0, 30);

  const socials = $('a[href]').map((_, el) => $(el).attr('href')).get()
    .filter((h) => /(instagram|facebook|tiktok|linkedin|youtube|x\.com|twitter)\.com/i.test(h)).slice(0, 8);

  const name = $('meta[property="og:site_name"]').attr('content') || $('title').text().split(/[|\-–—]/)[0].trim() || new URL(url).hostname.replace('www.', '');

  return {
    url,
    name,
    title: $('title').text().trim(),
    description: $('meta[name="description"]').attr('content') || $('meta[property="og:description"]').attr('content') || '',
    logo: logo.url,
    logoSvg: logo.svg,
    icons: [$('link[rel="apple-touch-icon"]').attr('href'), $('link[rel*="icon"]').attr('href')].map((h) => abs(h, url)).filter(Boolean) as string[],
    images: [...images].slice(0, 24),
    colors: extractColors(css, themeColor),
    fonts: extractFonts(css, $),
    socials: [...new Set(socials)],
    text,
    products,
    pages,
  };
}

/** Texto limpo de uma página qualquer (URL → post, URL → blog, URL → email). */
export async function pageText(url: string) {
  const html = (await get(url)) ?? (await getRendered(url));
  if (!html) throw new Error('Não consegui abrir ' + url);
  const $ = cheerio.load(html);
  const image = abs($('meta[property="og:image"]').attr('content'), url);
  const title = $('meta[property="og:title"]').attr('content') || $('title').text().trim();
  $('script,style,noscript,svg,iframe,nav,footer').remove();
  return { title, image, text: $('body').text().replace(/\s+/g, ' ').trim().slice(0, 12000) };
}
