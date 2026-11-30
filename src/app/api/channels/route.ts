import { handle, body, need, requireBrand } from '@/lib/api';
import { db } from '@/lib/supabase/admin';
import { encrypt } from '@/lib/crypto';

export const GET = handle(async () => {
  const { brand } = await requireBrand();
  const { data } = await db().from('channels').select('id, provider, account_id, name, expires_at, meta, created_at').eq('brand_id', brand.id).order('provider');
  return { channels: data ?? [] };
});

/** Canais configurados à mão: WordPress, webhook (qualquer site), Resend (email). */
export const POST = handle(async (req: Request) => {
  const b = await body(req);
  const { brand } = await requireBrand();
  const row: Record<string, unknown> = { brand_id: brand.id, provider: b.provider };
  if (b.provider === 'wordpress') {
    row.account_id = need(b.site_url, 'URL do site').replace(/\/$/, '');
    row.name = b.name || row.account_id;
    row.token_enc = encrypt(`${need(b.username, 'Utilizador')}:${need(b.app_password, 'Application password')}`);
    row.meta = { site_url: row.account_id, draft: !!b.draft };
  } else if (b.provider === 'webhook') {
    row.account_id = need(b.url, 'URL do webhook');
    row.name = b.name || 'Webhook SEO';
    row.token_enc = encrypt(b.secret || crypto.randomUUID());
  } else if (b.provider === 'resend') {
    row.account_id = need(b.from, 'Remetente (ex.: Loja <ola@loja.pt>)');
    row.name = 'Email (Resend)';
    row.meta = { audience: b.audience ?? [] };
  } else if (b.provider === 'meta_ads' && b.id) {
    await db().from('channels').update({ meta: b.meta }).eq('id', b.id).eq('brand_id', brand.id);
    return { ok: true };
  } else {
    throw new Error('Para redes sociais usa o botão Ligar (OAuth).');
  }
  await db().from('channels').upsert(row, { onConflict: 'brand_id,provider,account_id' });
  return { ok: true };
});

export const DELETE = handle(async (req: Request) => {
  const { id } = await body(req);
  const { brand } = await requireBrand();
  await db().from('channels').delete().eq('id', id).eq('brand_id', brand.id);
  return { ok: true };
});
