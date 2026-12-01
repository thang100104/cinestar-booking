import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
export const dynamic = 'force-dynamic';
export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect('/login?next=/staff');
  if (!['STAFF', 'ADMIN'].includes(user.role)) redirect('/account');
  return children;
}
