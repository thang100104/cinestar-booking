import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { Account } from '@/features/account';
export const dynamic = 'force-dynamic';
export default async function Page() {
  if (!(await currentUser())) redirect('/login?next=/account');
  return (
    <Suspense>
      <Account />
    </Suspense>
  );
}
