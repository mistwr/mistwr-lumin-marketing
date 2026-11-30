import { handle, body, need, requireBrand } from '@/lib/api';
import { chat } from '@/lib/chat';
import { db } from '@/lib/supabase/admin';

export const maxDuration = 60;

export const GET = handle(async () => {
  const { brand } = await requireBrand();
  const { data } = await db().from('chat_messages').select('id, role, content, meta, created_at').eq('brand_id', brand.id).order('created_at').limit(100);
  return { messages: data ?? [] };
});

export const POST = handle(async (req: Request) => {
  const { message } = await body(req);
  const { brand } = await requireBrand();
  return chat(brand.id, need(message, 'Mensagem vazia'));
});

export const DELETE = handle(async () => {
  const { brand } = await requireBrand();
  await db().from('chat_messages').delete().eq('brand_id', brand.id);
  return { ok: true };
});
