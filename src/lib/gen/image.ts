import { z } from 'zod';
import { askJSON, generateImage, SIZES } from '../ai';
import { brandContext } from '../dna';
import { db } from '../supabase/admin';
import { upload, rid } from '../storage';
import { pageText } from '../scrape';
import type { Asset, Brand, Product, Ref } from '../types';

type AspectKey = keyof typeof SIZES;

const ASPECT_TXT: Record<AspectKey, string> = {
  square: 'quadrado 1:1',
  feed: 'vertical 4:5 para feed (deixa margem segura em cima e em baixo)',
  story: 'vertical 9:16 para stories/reels (zona segura: nada importante nos 12% de cima e de baixo)',
  landscape: 'horizontal 16:9',
};

const Concept = z.object({
  concepts: z.array(z.object({
    angle: z.string(),
    headline: z.string(),
    subline: z.string().optional().default(''),
    cta: z.string(),
    caption: z.string(),
    hashtags: z.array(z.string()).max(12),
    image_prompt: z.string(),
  })),
});
export type ConceptT = z.infer<typeof Concept>['concepts'][number];

export async function loadBrand(brandId: string) {
  const { data: brand } = await db().from('brands').select('*').eq('id', brandId).single();
  if (!brand) throw new Error('Marca não encontrada');
  return brand as Brand;
}

async function recentFeedback(brandId: string) {
  const { data } = await db().from('feedback').select('action, note, assets(angle, copy)').eq('brand_id', brandId).order('created_at', { ascending: false }).limit(40);
  if (!data?.length) return '';
  const liked = data.filter((f) => f.action === 'approve' || f.action === 'save').map((f: any) => f.assets?.angle).filter(Boolean);
  const disliked = data.filter((f) => f.action === 'reject').map((f: any) => f.assets?.angle).filter(Boolean);
  const notes = data.filter((f) => f.note).map((f) => f.note).slice(0, 8);
  return [
    liked.length ? `O CLIENTE APROVA mais: ${[...new Set(liked)].join(', ')}` : '',
    disliked.length ? `O CLIENTE REJEITA mais: ${[...new Set(disliked)].join(', ')}` : '',
    notes.length ? `INSTRUÇÕES DO CLIENTE (seguir sempre): ${notes.join(' | ')}` : '',
  ].filter(Boolean).join('\n');
}

const SYSTEM = `És diretor criativo de uma agência de performance. Crias anúncios e posts que parecem feitos por uma agência de topo.
Regras:
- O texto que aparece NA imagem é curto: título até 7 palavras, subtítulo até 10, CTA até 3.
- Escreve na língua pedida, com acentuação correta.
- O image_prompt é em inglês, muito detalhado (composição, luz, câmara, materiais, hierarquia tipográfica, posição do logo), e inclui entre aspas EXATAMENTE o texto que deve aparecer escrito na imagem, na língua pedida.
- Usa as cores hex da marca no image_prompt.
- Se houver imagem de produto, o image_prompt diz para manter o produto idêntico (forma, rótulo, cor) ao da imagem de produto fornecida.
- Se houver logo, diz para colocar o logo fornecido de forma discreta e legível.
- Nunca copies marcas, logos ou textos de terceiros; recria apenas a estrutura.`;

/** Gera N conceitos (copy + prompt de imagem) a partir de uma referência. */
export async function concepts(opts: {
  brand: Brand;
  product?: Product | null;
  ref?: Ref | null;
  aspect: AspectKey;
  n: number;
  language: string;
  angle?: string | null;
  note?: string | null;
  source?: string | null; // texto de uma página (URL → imagem) ou de um post
}): Promise<ConceptT[]> {
  const fb = await recentFeedback(opts.brand.id);
  const parts: any[] = [{
    type: 'text',
    text: [
      brandContext(opts.brand, fb),
      opts.product ? `PRODUTO: ${opts.product.name}${opts.product.price ? ` — ${opts.product.price} ${opts.product.currency ?? '€'}` : ''}\n${opts.product.description ?? ''}${opts.product.image_url ? '\n(há imagem real do produto)' : ''}` : 'Sem produto específico: foca a marca/serviço.',
      opts.ref ? `REFERÊNCIA / ESTRUTURA A RECRIAR: "${opts.ref.name}" — ${opts.ref.blueprint}${opts.ref.image_url ? '\nA imagem de referência vai em anexo: analisa layout, hierarquia, enquadramento e estilo e recria a ESTRUTURA com a marca acima.' : ''}` : '',
      opts.angle ? `ÂNGULO: ${opts.angle}` : 'Varia os ângulos entre os conceitos (oferta, prova social, problema→solução, benefício, urgência...).',
      opts.source ? `CONTEÚDO DE ORIGEM:\n${opts.source.slice(0, 5000)}` : '',
      opts.note ? `PEDIDO DO CLIENTE: ${opts.note}` : '',
      `FORMATO: ${ASPECT_TXT[opts.aspect]}`,
      `LÍNGUA DO TEXTO: ${opts.language}`,
      `Cria ${opts.n} conceitos diferentes. Devolve {"concepts":[{angle, headline, subline, cta, caption (legenda para a rede social, 2-4 frases + CTA), hashtags, image_prompt}]}.`,
    ].filter(Boolean).join('\n\n'),
  }];
  if (opts.ref?.image_url) parts.push({ type: 'image_url', image_url: { url: opts.ref.image_url } });
  const out = await askJSON({ skills: ['ad-creative', 'copywriting', 'marketing-psychology'], system: SYSTEM, user: parts, schema: Concept });
  return out.concepts.slice(0, opts.n);
}

/** Cria as linhas `assets` (status generating) e devolve os ids para a fila. */
export async function createImageAssets(opts: {
  brandId: string;
  productId?: string | null;
  refId?: string | null;
  aspect: AspectKey;
  n: number;
  language?: string;
  angle?: string | null;
  note?: string | null;
  method: string;
  sourceUrl?: string | null;
  sourceText?: string | null;
  parentId?: string | null;
}) {
  const brand = await loadBrand(opts.brandId);
  const product = opts.productId ? (await db().from('products').select('*').eq('id', opts.productId).single()).data as Product : null;
  const ref = opts.refId ? (await db().from('refs').select('*').eq('id', opts.refId).single()).data as Ref : null;
  let source = opts.sourceText ?? null;
  if (opts.sourceUrl) {
    const p = await pageText(opts.sourceUrl);
    source = `${p.title}\n${p.text}`;
  }
  const list = await concepts({ brand, product, ref, aspect: opts.aspect, n: opts.n, language: opts.language ?? brand.languages?.[0] ?? 'pt-PT', angle: opts.angle, note: opts.note, source });
  const rows = list.map((c) => ({
    brand_id: brand.id,
    kind: 'image',
    status: 'generating',
    method: opts.method,
    title: c.headline,
    caption: c.caption,
    hashtags: c.hashtags.map((h) => h.replace(/^#?/, '#')),
    copy: { headline: c.headline, subline: c.subline, cta: c.cta },
    prompt: c.image_prompt,
    language: opts.language ?? brand.languages?.[0] ?? 'pt-PT',
    aspect: opts.aspect,
    angle: c.angle,
    product_id: product?.id ?? null,
    ref_id: ref?.id ?? null,
    parent_id: opts.parentId ?? null,
  }));
  const { data, error } = await db().from('assets').insert(rows).select('id');
  if (error) throw error;
  if (ref) await db().from('refs').update({ uses: (ref as any).uses + 1 }).eq('id', ref.id);
  return (data ?? []).map((r) => r.id as string);
}

/** Renderiza a imagem de um asset (job `render_image`). */
export async function renderImageAsset(assetId: string) {
  const { data: a } = await db().from('assets').select('*').eq('id', assetId).single();
  if (!a) throw new Error('Asset não existe');
  const asset = a as Asset;
  const brand = await loadBrand(asset.brand_id);
  const inputs: string[] = [];
  let prompt = asset.prompt ?? '';
  if ((asset.method === 'translate' || asset.method === 'edit') && asset.parent_id) {
    const { data: parent } = await db().from('assets').select('media').eq('id', asset.parent_id).single();
    if (!parent?.media?.[0]) throw new Error('O original ainda não tem imagem');
    const buf = await generateImage({ prompt, aspect: (asset.aspect as AspectKey) || 'square', images: [parent.media[0]] });
    const url = await upload(`${brand.id}/img-${rid()}.png`, buf, 'image/png');
    await db().from('assets').update({ media: [url], status: 'ready', error: null }).eq('id', assetId);
    return url;
  }
  if (asset.product_id) {
    const { data: p } = await db().from('products').select('image_url').eq('id', asset.product_id).single();
    if (p?.image_url) { inputs.push(p.image_url); prompt += '\nImage 1 is the real product photo: keep the product identical.'; }
  }
  if (brand.logo_url && !brand.logo_url.endsWith('.svg')) { inputs.push(brand.logo_url); prompt += `\nImage ${inputs.length} is the brand logo: place it small and legible, do not distort it.`; }
  if (asset.ref_id) {
    const { data: r } = await db().from('refs').select('image_url').eq('id', asset.ref_id).single();
    if (r?.image_url) { inputs.push(r.image_url); prompt += `\nImage ${inputs.length} is ONLY a layout reference: reuse its structure, never its brand, text, people or logo.`; }
  }
  const buf = await generateImage({ prompt, aspect: (asset.aspect as AspectKey) || 'square', images: inputs });
  const url = await upload(`${brand.id}/img-${rid()}.png`, buf, 'image/png');
  await db().from('assets').update({ media: [url], status: 'ready', error: null }).eq('id', assetId);
  return url;
}

/** Variações de um asset existente: mantém a ideia, muda composição/copy. */
export async function variations(assetId: string, n: number, note?: string) {
  const { data: a } = await db().from('assets').select('*').eq('id', assetId).single();
  if (!a) throw new Error('Asset não existe');
  return createImageAssets({
    brandId: a.brand_id, productId: a.product_id, refId: a.ref_id, aspect: a.aspect, n, language: a.language,
    angle: a.angle, method: 'variation', parentId: a.id,
    note: `Cria variações do conceito "${a.title}" (${a.copy?.headline ?? ''}). Mantém a ideia central mas muda composição, enquadramento, cor de fundo e redação. ${note ?? ''}`,
  });
}

/** Traduz um asset de imagem para outras línguas, mantendo o design. */
export async function translateImage(assetId: string, languages: string[]) {
  const { data: a } = await db().from('assets').select('*').eq('id', assetId).single();
  if (!a) throw new Error('Asset não existe');
  const T = z.object({ items: z.array(z.object({ language: z.string(), headline: z.string(), subline: z.string(), cta: z.string(), caption: z.string() })) });
  const t = await askJSON({
    schema: T,
    system: 'És tradutor de marketing. Adaptas (não traduzes à letra) mantendo o comprimento parecido.',
    user: `Traduz para ${languages.join(', ')}:\nheadline: ${a.copy?.headline}\nsubline: ${a.copy?.subline ?? ''}\ncta: ${a.copy?.cta}\ncaption: ${a.caption}\nDevolve {"items":[{language, headline, subline, cta, caption}]}`,
  });
  const rows = t.items.map((i) => ({
    brand_id: a.brand_id, kind: 'image', status: 'generating', method: 'translate', parent_id: a.id,
    title: i.headline, caption: i.caption, hashtags: a.hashtags, copy: { headline: i.headline, subline: i.subline, cta: i.cta },
    prompt: `Edit the first image: replace ALL written text with the following, keeping identical layout, fonts, colors, product and logo. Headline: "${i.headline}". Subline: "${i.subline}". Button/CTA: "${i.cta}". Language: ${i.language}.`,
    language: i.language, aspect: a.aspect, angle: a.angle, product_id: a.product_id,
  }));
  const { data } = await db().from('assets').insert(rows).select('id');
  return (data ?? []).map((r) => r.id as string);
}

/** Carrossel: um asset com N slides coerentes. */
export async function createCarousel(opts: { brandId: string; topic: string; slides: number; aspect: AspectKey; language?: string; productId?: string | null; refId?: string | null }) {
  const brand = await loadBrand(opts.brandId);
  const ref = opts.refId ? (await db().from('refs').select('*').eq('id', opts.refId).single()).data as Ref : null;
  const C = z.object({
    title: z.string(), caption: z.string(), hashtags: z.array(z.string()),
    style: z.string().describe('estilo visual comum a todos os slides, em inglês'),
    slides: z.array(z.object({ text: z.string(), image_prompt: z.string() })),
  });
  const lang = opts.language ?? brand.languages?.[0] ?? 'pt-PT';
  const c = await askJSON({ skills: ['ad-creative', 'copywriting'],
    schema: C,
    system: SYSTEM,
    user: `${brandContext(brand)}\n\nCria um carrossel de ${opts.slides} slides sobre: ${opts.topic}.\n${ref ? `Estrutura: ${ref.blueprint}` : 'Slide 1 = gancho forte; meio = valor; último = CTA.'}\nLíngua: ${lang}. Formato: ${ASPECT_TXT[opts.aspect]}.\nDevolve {title, caption, hashtags, style, slides:[{text (texto curto do slide), image_prompt (inglês, inclui o texto entre aspas e o estilo comum)}]}`,
  });
  const { data } = await db().from('assets').insert({
    brand_id: brand.id, kind: 'carousel', status: 'generating', method: 'create', title: c.title, caption: c.caption,
    hashtags: c.hashtags.map((h) => h.replace(/^#?/, '#')), copy: { slides: c.slides, style: c.style }, prompt: c.style,
    language: lang, aspect: opts.aspect, product_id: opts.productId ?? null, ref_id: ref?.id ?? null,
  }).select('id').single();
  return { id: data!.id as string, slides: c.slides.length };
}

/** Renderiza o slide i de um carrossel. O último slide marca o asset como pronto. */
export async function renderCarouselSlide(assetId: string, index: number) {
  const { data: a } = await db().from('assets').select('*').eq('id', assetId).single();
  if (!a) throw new Error('Asset não existe');
  const slides = (a.copy?.slides ?? []) as { text: string; image_prompt: string }[];
  const s = slides[index];
  if (!s) return;
  const brand = await loadBrand(a.brand_id);
  const inputs: string[] = [];
  if (a.media?.[0]) inputs.push(a.media[0]); // mantém consistência com o 1º slide
  if (brand.logo_url && !brand.logo_url.endsWith('.svg')) inputs.push(brand.logo_url);
  const prompt = `${s.image_prompt}\nVisual style shared by all slides: ${a.copy?.style}. Slide ${index + 1} of ${slides.length}.${inputs.length && a.media?.[0] ? ' Match the exact visual style of the first image.' : ''}`;
  const buf = await generateImage({ prompt, aspect: a.aspect, images: inputs });
  const url = await upload(`${brand.id}/car-${rid()}.png`, buf, 'image/png');
  const media = [...(a.media ?? [])];
  media[index] = url;
  const done = media.filter(Boolean).length >= slides.length;
  await db().from('assets').update({ media, status: done ? 'ready' : 'generating' }).eq('id', assetId);
}
