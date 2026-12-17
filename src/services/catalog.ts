import { Prisma } from '@prisma/client';
import { assert } from '@/lib/errors';
import { querySchema } from '@/validators';
import { homeExtras, movieByIdOrSlug, movieList, showtimeList } from '@/repositories/catalog';
export { movieInclude } from '@/repositories/catalog';
export async function movies(params: URLSearchParams) {
  const { page, limit, q, sort } = querySchema.parse(Object.fromEntries(params));
  const status = params.get('status'),
    genre = params.get('genre');
  const where: Prisma.MovieWhereInput = {
    deletedAt: null,
    status:
      status && ['NOW_SHOWING', 'COMING_SOON', 'SPECIAL'].includes(status)
        ? (status as 'NOW_SHOWING')
        : { not: 'ARCHIVED' },
    ...(q ? { OR: [{ title: { contains: q } }, { englishTitle: { contains: q } }] } : {}),
    ...(genre ? { genres: { some: { genreId: genre } } } : {}),
  };
  return {
    ...(await movieList(
      where,
      (page - 1) * limit,
      limit,
      sort === 'title' ? { title: 'asc' } : { releaseDate: sort === 'oldest' ? 'asc' : 'desc' },
    )),
    page,
    limit,
  };
}
export async function movieDetail(id: string) {
  const movie = await movieByIdOrSlug(id);
  assert(movie, 'Không tìm thấy phim.', 404);
  return movie;
}
export async function showtimes(params: URLSearchParams) {
  const movieId = params.get('movieId'),
    cinemaId = params.get('cinemaId'),
    day = params.get('date');
  assert(!day || /^\d{4}-\d{2}-\d{2}$/.test(day), 'Ngày không hợp lệ.');
  const start = day ? new Date(`${day}T00:00:00+07:00`) : new Date();
  assert(!Number.isNaN(+start), 'Ngày không hợp lệ.');
  const end = day ? new Date(+start + 86400000) : new Date(Date.now() + 14 * 86400000);
  return showtimeList({
    active: true,
    startsAt: { gte: start > new Date() ? start : new Date(), lt: end },
    movie: { deletedAt: null, status: { not: 'ARCHIVED' } },
    room: {
      active: true,
      cinema: { active: true, deletedAt: null, ...(cinemaId ? { id: cinemaId } : {}) },
    },
    ...(movieId ? { movieId } : {}),
  });
}
export async function homeData() {
  const [list, extras] = await Promise.all([
    movies(new URLSearchParams({ limit: '100' })),
    homeExtras(),
  ]);
  return { movies: list.items, ...extras };
}
