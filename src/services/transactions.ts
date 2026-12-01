import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
export async function transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await db.$transaction(fn, {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        maxWait: 15000,
        timeout: 20000,
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2034' && attempt < 3)
        continue;
      throw e;
    }
  }
  throw new Error('Transaction retry exhausted');
}
export async function lockShowtime(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM showtimes WHERE id = ${id} FOR UPDATE`;
}
export async function expireHolds(tx: Prisma.TransactionClient, showtimeId: string) {
  const now = new Date();
  await tx.showtimeSeat.updateMany({
    where: { showtimeId, status: 'HELD', expiresAt: { lte: now } },
    data: { status: 'AVAILABLE', holdId: null, expiresAt: null, bookingId: null },
  });
  await tx.seatHold.updateMany({
    where: { showtimeId, status: 'ACTIVE', expiresAt: { lte: now } },
    data: { status: 'EXPIRED' },
  });
  await tx.booking.updateMany({
    where: { showtimeId, status: 'PENDING', expiresAt: { lte: now } },
    data: { status: 'EXPIRED' },
  });
  await tx.payment.updateMany({
    where: { status: 'PENDING', booking: { showtimeId, status: 'EXPIRED' } },
    data: { status: 'EXPIRED' },
  });
}
