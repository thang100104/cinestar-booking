import { Suspense } from 'react';
import { Catalog } from '@/features/catalog';
export default function Page() {
  return (
    <Suspense>
      <Catalog />
    </Suspense>
  );
}
