import { Suspense } from 'react';
import { Schedule } from '@/features/showtimes';
export default function Page() {
  return (
    <Suspense>
      <Schedule />
    </Suspense>
  );
}
