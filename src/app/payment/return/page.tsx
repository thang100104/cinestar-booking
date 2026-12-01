import { Suspense } from 'react';
import { PaymentReturn } from '@/features/payment';
export default function Page() {
  return (
    <Suspense>
      <PaymentReturn />
    </Suspense>
  );
}
