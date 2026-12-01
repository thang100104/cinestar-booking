import { Suspense } from 'react';
import { Cinemas } from '@/features/catalog';
export default function Page() {
  return (
    <Suspense>
      <Cinemas />
    </Suspense>
  );
}
