import { NextResponse } from 'next/server';
import { requireBrand } from '@/lib/auth';
import { sign } from '@/lib/crypto';
import { metaAuthUrl, metaConnect } from '@/lib/publish/meta';
import { linkedinAuthUrl, linkedinConnect, tiktokAuthUrl, tiktokConnect } from '@/lib/publish/others';

const origin = (req: Request) => process.env.SITE_URL || new URL(req.url).origin;

export async function GET(req: Request, { params }: { params: Promise<{ provider: string; step: string }> }) {
  const { provider, step } = await params;
  const redirect = `${origin(req)}/api/oauth/${provider}/callback`;
  try {
    if (step === 'start') {
      const { brand } = await requireBrand();
      const state = `${brand.id}.${sign(brand.id)}`;
      const url = provider === 'meta' ? metaAuthUrl(state, redirect) : provider === 'linkedin' ? linkedinAuthUrl(state, redirect) : provider === 'tiktok' ? tiktokAuthUrl(state, redirect) : null;
      if (!url) return new Response('Fornecedor desconhecido', { status: 400 });
      return NextResponse.redirect(url);
    }
    const sp = new URL(req.url).searchParams;
    const [brandId, sig] = (sp.get('state') ?? '').split('.');
    if (!brandId || sig !== sign(brandId)) return new Response('Estado inválido', { status: 400 });
    const code = sp.get('code');
    if (!code) return NextResponse.redirect(`${origin(req)}/app/settings?erro=${encodeURIComponent(sp.get('error_description') ?? 'cancelado')}`);
    if (provider === 'meta') await metaConnect(brandId, code, redirect);
    if (provider === 'linkedin') await linkedinConnect(brandId, code, redirect);
    if (provider === 'tiktok') await tiktokConnect(brandId, code, redirect);
    return NextResponse.redirect(`${origin(req)}/app/settings?ligado=${provider}`);
  } catch (e) {
    return NextResponse.redirect(`${origin(req)}/app/settings?erro=${encodeURIComponent((e as Error).message)}`);
  }
}
