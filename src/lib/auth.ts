import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { supabaseServer } from './supabase/server';
import { db } from './supabase/admin';
import type { Brand } from './types';

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Utilizador autenticado + org. Lança 401 se não houver sessão. */
export async function requireUser() {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) throw new HttpError(401, 'Sessão expirada');
  const { data: m } = await db().from('members').select('org_id, role').eq('user_id', user.id).limit(1).maybeSingle();
  let orgId = m?.org_id as string | undefined;
  if (!orgId) {
    // fallback se o trigger não correu
    const { data: o } = await db().from('orgs').insert({ name: user.email?.split('@')[0] ?? 'Workspace' }).select('id').single();
    orgId = o!.id;
    await db().from('members').insert({ org_id: orgId, user_id: user.id, role: 'owner' });
  }
  return { user, orgId: orgId!, role: (m?.role as string) ?? 'owner' };
}

/** Marca ativa (cookie `brand`), validada contra a org do utilizador. */
export async function requireBrand(explicitId?: string | null): Promise<{ orgId: string; brand: Brand; userId: string }> {
  const { user, orgId } = await requireUser();
  const store = await cookies();
  const id = explicitId || store.get('brand')?.value;
  let q = db().from('brands').select('*').eq('org_id', orgId);
  q = id ? q.eq('id', id) : q.order('created_at', { ascending: true });
  const { data } = await q.limit(1).maybeSingle();
  if (!data) throw new HttpError(404, 'Sem marca — faz o onboarding primeiro');
  return { orgId, brand: data as Brand, userId: user.id };
}

/** Para páginas: redireciona em vez de lançar. */
export async function pageContext() {
  try {
    const { user, orgId } = await requireUser();
    const store = await cookies();
    const id = store.get('brand')?.value;
    const { data: brands } = await db().from('brands').select('id, name, logo_url, status').eq('org_id', orgId).order('created_at');
    const brand = (brands ?? []).find((b) => b.id === id) ?? (brands ?? [])[0] ?? null;
    let full: Brand | null = null;
    if (brand) {
      const { data } = await db().from('brands').select('*').eq('id', brand.id).single();
      full = data as Brand;
    }
    return { user, orgId, brands: brands ?? [], brand: full };
  } catch (e) {
    if (e instanceof HttpError && e.status === 401) redirect('/login');
    throw e;
  }
}

export function jsonError(e: unknown) {
  const status = e instanceof HttpError ? e.status : 500;
  const message = e instanceof Error ? e.message : 'Erro inesperado';
  if (status === 500) console.error(e);
  return Response.json({ error: message }, { status });
}
