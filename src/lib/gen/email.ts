import { z } from 'zod';
import { askJSON, generateImage } from '../ai';
import { brandContext } from '../dna';
import { db } from '../supabase/admin';
import { upload, rid } from '../storage';
import { pageText } from '../scrape';
import { loadBrand } from './image';
import type { Brand } from '../types';

export const EmailJ = z.object({
  subject: z.string(),
  preheader: z.string(),
  headline: z.string(),
  intro: z.string(),
  hero_prompt: z.string().describe('inglês: imagem hero do email'),
  sections: z.array(z.object({ title: z.string(), body: z.string(), cta_label: z.string().optional().default('') })).max(4),
  cta_label: z.string(),
  cta_url: z.string().optional().default(''),
  code: z.string().optional().default('').describe('código de desconto se fizer sentido'),
  ps: z.string().optional().default(''),
});
export type EmailT = z.infer<typeof EmailJ> & { hero?: string; products?: { name: string; price?: number | null; image_url?: string | null; url?: string | null }[] };

export const LAYOUTS = ['hero', 'editorial', 'founder', 'grid', 'minimal', 'announcement'] as const;
export const THEMES = ['light', 'dark', 'brand'] as const;
export type Layout = (typeof LAYOUTS)[number];
export type Theme = (typeof THEMES)[number];

const esc = (s = '') => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br/>');

/** HTML compatível com clientes de email (tabelas + estilos inline). 6 layouts × 3 temas = 18 combinações. */
export function renderEmail(e: EmailT, b: Pick<Brand, 'name' | 'logo_url' | 'colors' | 'url'>, layout: Layout = 'hero', theme: Theme = 'light') {
  const primary = b.colors?.find((c) => c) ?? '#a0ffb8';
  const dark = '#0b0b10';
  const bg = theme === 'dark' ? dark : theme === 'brand' ? primary : '#f4f4f6';
  const card = theme === 'dark' ? '#15151c' : '#ffffff';
  const ink = theme === 'dark' ? '#f2f2f5' : '#16161d';
  const muted = theme === 'dark' ? '#a6a6b3' : '#5b5b68';
  const btnBg = theme === 'brand' ? dark : primary;
  const btnInk = theme === 'brand' ? '#ffffff' : (parseInt(primary.slice(1), 16) > 0x888888 ? dark : '#ffffff');
  const url = e.cta_url || b.url || '#';
  const btn = (label: string, href = url) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px auto"><tr><td style="background:${btnBg};border-radius:10px"><a href="${href}" style="display:inline-block;padding:14px 28px;font:600 16px Arial,sans-serif;color:${btnInk};text-decoration:none">${esc(label)}</a></td></tr></table>`;
  const logo = b.logo_url ? `<img src="${b.logo_url}" alt="${esc(b.name)}" height="40" style="height:40px;max-width:180px;display:block;margin:0 auto"/>` : `<div style="font:700 22px Arial;color:${ink};text-align:center">${esc(b.name)}</div>`;
  const hero = e.hero ? `<img src="${e.hero}" alt="" width="600" style="width:100%;max-width:600px;display:block;border-radius:${layout === 'minimal' ? 0 : 12}px"/>` : '';
  const p = (t: string) => `<p style="font:16px/1.6 Arial,sans-serif;color:${muted};margin:0 0 16px">${esc(t)}</p>`;
  const h = (t: string, size = 28) => `<h1 style="font:700 ${size}px/1.25 Arial,sans-serif;color:${ink};margin:0 0 16px">${esc(t)}</h1>`;
  const code = e.code ? `<div style="border:2px dashed ${primary};border-radius:12px;padding:16px;text-align:center;font:700 22px monospace;color:${ink};margin:16px 0">${esc(e.code)}</div>` : '';
  const sections = (style: 'stack' | 'side') => e.sections.map((s) => style === 'side'
    ? `<tr><td style="padding:12px 0"><table role="presentation" width="100%"><tr><td width="8" style="background:${primary};border-radius:4px"></td><td style="padding-left:16px">${h(s.title, 18)}${p(s.body)}</td></tr></table></td></tr>`
    : `<tr><td style="padding:12px 0">${h(s.title, 20)}${p(s.body)}${s.cta_label ? btn(s.cta_label) : ''}</td></tr>`).join('');
  const grid = (e.products ?? []).slice(0, 4).map((pr) => `<td width="50%" style="padding:8px;vertical-align:top;text-align:center">${pr.image_url ? `<img src="${pr.image_url}" width="260" style="width:100%;border-radius:10px"/>` : ''}<div style="font:600 15px Arial;color:${ink};margin-top:8px">${esc(pr.name)}</div>${pr.price ? `<div style="font:14px Arial;color:${muted}">${pr.price} €</div>` : ''}</td>`);
  const gridRows = [];
  for (let i = 0; i < grid.length; i += 2) gridRows.push(`<tr>${grid.slice(i, i + 2).join('')}</tr>`);

  let body = '';
  switch (layout) {
    case 'editorial':
      body = `${h(e.headline)}${p(e.intro)}${hero}<table role="presentation" width="100%">${sections('side')}</table>${btn(e.cta_label)}`; break;
    case 'founder':
      body = `${p(e.intro)}${h(e.headline, 24)}<table role="presentation" width="100%">${sections('stack')}</table>${code}${btn(e.cta_label)}${e.ps ? p('P.S. ' + e.ps) : ''}`; break;
    case 'grid':
      body = `${hero}<div style="height:20px"></div>${h(e.headline)}${p(e.intro)}<table role="presentation" width="100%">${gridRows.join('')}</table>${btn(e.cta_label)}`; break;
    case 'minimal':
      body = `${h(e.headline, 32)}${p(e.intro)}${btn(e.cta_label)}${e.sections.map((s) => p(s.body)).join('')}`; break;
    case 'announcement':
      body = `<div style="font:700 12px Arial;letter-spacing:2px;color:${primary};text-align:center;margin-bottom:8px">NOVIDADE</div><div style="text-align:center">${h(e.headline, 34)}${p(e.intro)}</div>${hero}${code}${btn(e.cta_label)}`; break;
    default:
      body = `${hero}<div style="height:24px"></div>${h(e.headline)}${p(e.intro)}${code}${btn(e.cta_label)}<table role="presentation" width="100%">${sections('stack')}</table>${e.ps ? p('P.S. ' + e.ps) : ''}`;
  }

  return `<!doctype html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width"/><title>${esc(e.subject)}</title></head>
<body style="margin:0;padding:0;background:${bg}"><div style="display:none;max-height:0;overflow:hidden">${esc(e.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${bg}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${card};border-radius:16px">
<tr><td style="padding:28px 32px 8px">${logo}</td></tr>
<tr><td style="padding:16px 32px 32px">${body}</td></tr>
<tr><td style="padding:20px 32px;border-top:1px solid ${theme === 'dark' ? '#26262f' : '#ececf0'};font:12px Arial;color:${muted};text-align:center">${esc(b.name)}${b.url ? ` · <a href="${b.url}" style="color:${muted}">${b.url.replace(/^https?:\/\//, '')}</a>` : ''}<br/>Recebeste este email porque és cliente ou subscreveste. <a href="{{unsubscribe}}" style="color:${muted}">Cancelar subscrição</a></td></tr>
</table></td></tr></table></body></html>`;
}

export type EmailMethod = 'create' | 'swipe' | 'variation' | 'clone' | 'url' | 'translate';

export async function createEmails(opts: {
  brandId: string; method: EmailMethod; n?: number; topic?: string | null; refId?: string | null; sourceUrl?: string | null;
  screenshotUrl?: string | null; parentId?: string | null; language?: string; layout?: Layout; theme?: Theme; withHero?: boolean;
}) {
  const brand = await loadBrand(opts.brandId);
  const n = Math.min(opts.n ?? 1, 6);
  const parent = opts.parentId ? (await db().from('assets').select('*').eq('id', opts.parentId).single()).data : null;
  const ref = opts.refId ? (await db().from('refs').select('*').eq('id', opts.refId).single()).data : null;
  const lang = opts.language ?? parent?.language ?? brand.languages?.[0] ?? 'pt-PT';
  let source = '';
  if (opts.sourceUrl) { const pg = await pageText(opts.sourceUrl); source = `${pg.title}\n${pg.text}`; }
  const { data: prods } = await db().from('products').select('name, price, image_url, url').eq('brand_id', brand.id).eq('active', true).limit(4);

  const content: any[] = [{
    type: 'text',
    text: [
      brandContext(brand),
      opts.topic ? `TEMA/CAMPANHA: ${opts.topic}` : '',
      ref ? `ESTRUTURA DE REFERÊNCIA: ${ref.blueprint}` : '',
      opts.screenshotUrl ? 'Em anexo, um email de referência: recria a estrutura e o tipo de argumento, nunca o texto ou a marca.' : '',
      source ? `CONTEÚDO DE ORIGEM (transforma em email):\n${source.slice(0, 5000)}` : '',
      parent ? `EMAIL ORIGINAL: ${JSON.stringify(parent.copy).slice(0, 3000)}\n${opts.method === 'translate' ? 'Traduz/adapta mantendo a estrutura.' : 'Cria variações com outro assunto, outro gancho e outra ordem de argumentos.'}` : '',
      `Produtos: ${(prods ?? []).map((p) => p.name).join(', ')}`,
      `Língua: ${lang}. Cria ${n} email(s) diferentes. Assuntos curtos (até 45 caracteres), sem spam words. Devolve {"emails":[{subject, preheader, headline, intro, hero_prompt, sections, cta_label, cta_url, code, ps}]}`,
    ].filter(Boolean).join('\n\n'),
  }];
  if (opts.screenshotUrl) content.push({ type: 'image_url', image_url: { url: opts.screenshotUrl } });
  const out = await askJSON({ skills: ['emails', 'copywriting'], schema: z.object({ emails: z.array(EmailJ) }), system: 'És especialista em email marketing para pequenos negócios: taxas de abertura altas, texto claro, um único objetivo por email.', user: content });

  const rows = out.emails.slice(0, n).map((e, i) => {
    const layout = opts.layout ?? LAYOUTS[(i + (opts.method === 'swipe' ? i : 0)) % LAYOUTS.length];
    const theme = opts.theme ?? THEMES[i % THEMES.length];
    const data: EmailT = { ...e, products: prods ?? [] };
    return {
      brand_id: brand.id, kind: 'email', status: opts.withHero === false ? 'ready' : 'generating', method: opts.method,
      title: e.subject, caption: e.preheader, copy: { ...data, layout, theme }, prompt: e.hero_prompt,
      html: renderEmail(data, brand, layout, theme), language: lang, aspect: 'landscape', parent_id: parent?.id ?? null, ref_id: ref?.id ?? null,
    };
  });
  const { data } = await db().from('assets').insert(rows).select('id');
  return (data ?? []).map((r) => r.id as string);
}

/** Gera a imagem hero e volta a montar o HTML. */
export async function renderEmailHero(assetId: string) {
  const { data: a } = await db().from('assets').select('*').eq('id', assetId).single();
  if (!a) return;
  const brand = await loadBrand(a.brand_id);
  const buf = await generateImage({ prompt: `${a.prompt}\nEmail hero banner, clean, brand colors ${brand.colors.join(', ')}, no small text.`, aspect: 'landscape', quality: 'medium' });
  const hero = await upload(`${brand.id}/email-${rid()}.png`, buf, 'image/png');
  const copy = { ...(a.copy as EmailT & { layout: Layout; theme: Theme }), hero };
  await db().from('assets').update({ copy, media: [hero], html: renderEmail(copy, brand, copy.layout, copy.theme), status: 'ready' }).eq('id', assetId);
}

/** Muda layout/tema sem gastar IA. */
export async function relayoutEmail(assetId: string, layout: Layout, theme: Theme) {
  const { data: a } = await db().from('assets').select('*').eq('id', assetId).single();
  if (!a) throw new Error('Email não existe');
  const brand = await loadBrand(a.brand_id);
  const copy = { ...(a.copy as EmailT), layout, theme };
  await db().from('assets').update({ copy, html: renderEmail(copy, brand, layout, theme) }).eq('id', assetId);
}

/** Envio via Resend (opcional). */
export async function sendEmail(assetId: string, to: string[], from: string) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error('Falta RESEND_API_KEY');
  const { data: a } = await db().from('assets').select('title, html').eq('id', assetId).single();
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from, to, subject: a?.title, html: a?.html?.replace('{{unsubscribe}}', '#') }),
  });
  if (!r.ok) throw new Error('Resend: ' + (await r.text()));
  return r.json();
}
