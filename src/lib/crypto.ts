import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

const key = () => createHash('sha256').update(process.env.TOKEN_SECRET || 'troca-isto').digest();

/** AES-256-GCM para tokens das redes sociais. */
export function encrypt(text: string) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}

export function decrypt(payload: string | null | undefined) {
  if (!payload) return '';
  const [iv, tag, enc] = payload.split('.').map((s) => Buffer.from(s, 'base64'));
  const d = createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}

export const sign = (v: string) => createHash('sha256').update(v + (process.env.TOKEN_SECRET || '')).digest('hex').slice(0, 24);
