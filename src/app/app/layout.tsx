import AppShell from '@/components/AppShell';
import { pageContext } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function Layout({ children }: { children: React.ReactNode }) {
  const { brands, brand } = await pageContext();
  return <AppShell brands={brands} brandId={brand?.id ?? null}>{children}</AppShell>;
}
