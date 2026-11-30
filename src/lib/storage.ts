import { db } from './supabase/admin';

/** Guarda um ficheiro no bucket público `media` e devolve o URL público. */
export async function upload(path: string, data: Buffer | ArrayBuffer, contentType: string) {
  const { error } = await db().storage.from('media').upload(path, data, { contentType, upsert: true });
  if (error) throw new Error('Upload falhou: ' + error.message);
  return db().storage.from('media').getPublicUrl(path).data.publicUrl;
}

/** Copia um URL externo para o nosso storage (as APIs sociais precisam de URLs estáveis). */
export async function mirror(url: string, path: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('Download falhou: ' + url);
  const type = r.headers.get('content-type') || 'application/octet-stream';
  return upload(path, Buffer.from(await r.arrayBuffer()), type);
}

export const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
