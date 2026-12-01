import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
export const movieInclude = {
  genres: { include: { genre: true } },
  actors: { include: { actor: true } },
  directors: { include: { director: true } },
  reviews: { where: { visible: true }, select: { rating: true } },
  _count: { select: { favorites: true } },
} satisfies Prisma.MovieInclude;
export async function movieList(
  where: Prisma.MovieWhereInput,
  skip: number,
  take: number,
  orderBy: Prisma.MovieOrderByWithRelationInput,
) {
  const [items, total] = await Promise.all([
    db.movie.findMany({ where, include: movieInclude, skip, take, orderBy }),
    db.movie.count({ where }),
  ]);
  return { items, total };
}
export function movieByIdOrSlug(id: string) {
  return db.movie.findFirst({
    where: { OR: [{ id }, { slug: id }], deletedAt: null, status: { not: 'ARCHIVED' } },
    include: {
      ...movieInclude,
      reviews: {
        where: { visible: true },
        include: { user: { select: { id: true, name: true, avatar: true } } },
        orderBy: { createdAt: 'desc' },
      },
    },
  });
}
export function showtimeList(where: Prisma.ShowtimeWhereInput) {
  return db.showtime.findMany({
    where,
    include: {
      movie: true,
      room: { include: { cinema: true } },
      _count: { select: { seats: true } },
    },
    orderBy: { startsAt: 'asc' },
    take: 200,
  });
}
export async function homeExtras() {
  const [banners, cinemas, promotions, genres] = await Promise.all([
    db.banner.findMany({
      where: { active: true, movie: { deletedAt: null, status: { not: 'ARCHIVED' } } },
      include: { movie: true },
      orderBy: { sortOrder: 'asc' },
    }),
    db.cinema.findMany({
      where: { active: true, deletedAt: null },
      include: { _count: { select: { rooms: true } } },
    }),
    db.promotion.findMany({
      where: { active: true, startsAt: { lte: new Date() }, endsAt: { gt: new Date() } },
    }),
    db.genre.findMany(),
  ]);
  return { banners, cinemas, promotions, genres };
}
