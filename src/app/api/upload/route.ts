import { handle, requireBrand, HttpError } from '@/lib/api';
import { upload, rid } from '@/lib/storage';
import { db } from '@/lib/supabase/admin';

/** Upload de imagem/vídeo (multipart, campo `file`). kind=asset guarda também em brand_assets. */
export const POST = handle(async (req: Request) => {
  const { brand } = await requireBrand();
  const form = await req.formData();
  const file = form.get('file');
  if (!(file instanceof File)) throw new HttpError(400, 'Sem ficheiro');
  if (file.size > 50 * 1024 * 1024) throw new HttpError(400, 'Máximo 50 MB');
  const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
  const url = await upload(`${brand.id}/up-${rid()}.${ext}`, Buffer.from(await file.arrayBuffer()), file.type || 'application/octet-stream');
  if (form.get('kind') === 'asset') await db().from('brand_assets').insert({ brand_id: brand.id, kind: 'upload', url });
  return { url };
});
