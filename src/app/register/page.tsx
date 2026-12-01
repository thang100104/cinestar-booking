import { Suspense } from 'react';
import { AuthForm } from '@/features/auth';
export default function Page() {
  return (
    <Suspense>
      <AuthForm register />
    </Suspense>
  );
}
