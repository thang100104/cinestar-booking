import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { movieDetail } from '@/services/catalog';
import { MoviePage } from '@/features/movie-detail';
import type { MovieDetail } from '@/types/api';
import { AppError } from '@/lib/errors';
export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  let data;
  try {
    data = await movieDetail((await params).slug);
  } catch (e) {
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  }
  return (
    <Suspense>
      <MoviePage movie={JSON.parse(JSON.stringify(data)) as MovieDetail} />
    </Suspense>
  );
}
