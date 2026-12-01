import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
const db = new PrismaClient();
async function main() {
  const [movies, users, rooms, seats, shows, duplicates] = await Promise.all([
    db.movie.count(),
    db.user.count(),
    db.room.count(),
    db.seat.count(),
    db.showtime.count(),
    db.$queryRaw<
      Array<{ n: bigint }>
    >`SELECT COUNT(*) n FROM (SELECT roomId, startsAt FROM showtimes WHERE active=1 GROUP BY roomId, startsAt HAVING COUNT(*) > 1) t`,
  ]);
  console.log({
    movies,
    users,
    rooms,
    seats,
    shows,
    duplicateStartGroups: Number(duplicates[0].n),
  });
  await db.$disconnect();
}
main().catch(() => (process.exitCode = 1));
