import { jsonError, requireBrand, HttpError } from './auth';
import { kick } from './jobs';

export { requireBrand, HttpError, kick };

/** Envolve um handler com tratamento de erros JSON. */
export function handle<T extends unknown[]>(fn: (...args: T) => Promise<Response | unknown>) {
  return async (...args: T) => {
    try {
      const out = await fn(...args);
      return out instanceof Response ? out : Response.json(out ?? { ok: true });
    } catch (e) {
      return jsonError(e);
    }
  };
}

export async function body<T = any>(req: Request): Promise<T> {
  try { return (await req.json()) as T; } catch { throw new HttpError(400, 'JSON inválido'); }
}

export function need<T>(v: T | null | undefined, msg: string): T {
  if (v === null || v === undefined || v === '') throw new HttpError(400, msg);
  return v;
}
