import { z } from 'zod';
import { assert } from '@/lib/errors';
import { showtimeSchema } from '@/validators';
import { transaction, lockShowtime, expireHolds } from './transactions';
import type { Prisma } from '@prisma/client';
export async function saveShowtime(input: z.infer<typeof showtimeSchema>, id?: string) {
  return transaction((tx) => saveShowtimeInTransaction(tx, input, id));
}
export async function saveShowtimeInTransaction(
  tx: Prisma.TransactionClient,
  input: z.infer<typeof showtimeSchema>,
  id?: string,
) {
  await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${input.roomId} FOR UPDATE`;
  if (id) {
    await lockShowtime(tx, id);
    await expireHolds(tx, id);
    assert(
      (await tx.booking.count({ where: { showtimeId: id } })) === 0,
      'Suất chiếu có lịch sử đặt vé, không thể sửa.',
    );
    assert(
      (await tx.showtimeSeat.count({
        where: { showtimeId: id, status: { in: ['HELD', 'BOOKED'] } },
      })) === 0,
      'Có ghế đang được giữ hoặc đã đặt.',
    );
  }
  const room = await tx.room.findUnique({
    where: { id: input.roomId },
    include: { cinema: true, seats: { where: { active: true } } },
  });
  await tx.$queryRaw`SELECT id FROM movies WHERE id = ${input.movieId} FOR UPDATE`;
  const movie = await tx.movie.findUnique({ where: { id: input.movieId } });
  assert(
    room?.active &&
      room.cinema.active &&
      !room.cinema.deletedAt &&
      movie &&
      !movie.deletedAt &&
      movie.status !== 'ARCHIVED',
    'Phòng chiếu hoặc phim không khả dụng.',
  );
  assert(input.startsAt > new Date(), 'Suất chiếu phải nằm trong tương lai.');
  assert(room.seats.length > 0, 'Phòng chiếu chưa có sơ đồ ghế.');
  const endsAt = new Date(+input.startsAt + movie.duration * 60000);
  const overlap = await tx.showtime.findFirst({
    where: {
      roomId: room.id,
      active: true,
      ...(id ? { id: { not: id } } : {}),
      startsAt: { lt: new Date(+endsAt + room.cleaningMinutes * 60000) },
      endsAt: { gt: new Date(+input.startsAt - room.cleaningMinutes * 60000) },
    },
  });
  assert(!overlap, 'Suất chiếu trùng thời gian hoặc chưa đủ thời gian dọn phòng.', 409);
  if (id) await tx.showtimeSeat.deleteMany({ where: { showtimeId: id } });
  const show = id
    ? await tx.showtime.update({ where: { id }, data: { ...input, endsAt } })
    : await tx.showtime.create({ data: { ...input, endsAt } });
  await tx.showtimeSeat.createMany({
    data: room.seats.map((s) => ({ showtimeId: show.id, seatId: s.id })),
  });
  return show;
}
