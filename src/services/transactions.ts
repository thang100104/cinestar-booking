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
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        (e.code === 'P2034' || (e.code === 'P2010' && String(e.meta?.code) === '1213')) &&
        attempt < 3
      )
        continue;
      throw e;
    }
  }
  throw new Error('Transaction retry exhausted');
}
export async function lockShowtime(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM showtimes WHERE id = ${id} FOR UPDATE`;
}
// Call while holding the showtime lock; log each transition in the same transaction.
export async function closePendingPayments(
  tx: Prisma.TransactionClient,
  booking: Prisma.BookingWhereInput,
  status: 'FAILED' | 'EXPIRED',
) {
  const pending = await tx.payment.findMany({
    where: { status: 'PENDING', booking },
    select: { id: true, booking: { select: { userId: true } } },
  });
  if (!pending.length) return;
  await tx.payment.updateMany({
    where: { id: { in: pending.map((p) => p.id) } },
    data: { status },
  });
  await tx.auditLog.createMany({
    data: pending.map((p) => ({
      userId: p.booking.userId,
      entity: 'payments',
      entityId: p.id,
      action: `PAYMENT_${status}`,
    })),
  });
}
export async function expireHolds(tx: Prisma.TransactionClient, showtimeId: string) {
  const now = new Date();
  const holds = await tx.seatHold.findMany({
    where: { showtimeId, status: 'ACTIVE', expiresAt: { lte: now } },
    select: { id: true, userId: true },
  });
  const bookings = await tx.booking.findMany({
    where: { showtimeId, status: 'PENDING', expiresAt: { lte: now } },
    select: { id: true, userId: true },
  });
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
  await closePendingPayments(tx, { showtimeId, status: 'EXPIRED' }, 'EXPIRED');
  const events = [
    ...holds.map((h) => ({
      userId: h.userId,
      entity: 'seat_holds',
      entityId: h.id,
      action: 'HOLD_EXPIRED',
    })),
    ...bookings.map((b) => ({
      userId: b.userId,
      entity: 'bookings',
      entityId: b.id,
      action: 'BOOKING_EXPIRED',
    })),
  ];
  if (events.length) await tx.auditLog.createMany({ data: events });
}
