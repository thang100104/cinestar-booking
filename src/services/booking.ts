import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { assert } from '@/lib/errors';
import { bookingHistoryQuerySchema, bookingSchema, holdSchema } from '@/validators';
import { discountFor, seatPrice } from './pricing';
import { closePendingPayments, expireHolds, lockShowtime, transaction } from './transactions';
export const bookingInclude = {
  showtime: { include: { movie: true, room: { include: { cinema: true } } } },
  items: { include: { seat: { include: { seatType: true } } } },
  combos: { include: { combo: true } },
  ticket: true,
  payments: true,
} satisfies Prisma.BookingInclude;
export const uniqueCode = (prefix: string) =>
  `${prefix}-${randomBytes(8).toString('hex').toUpperCase()}`;
export async function synchronizeExpiredBookings(userId: string, id?: string) {
  const expired = await db.booking.findMany({
    where: { userId, ...(id ? { id } : {}), status: 'PENDING', expiresAt: { lte: new Date() } },
    select: { showtimeId: true },
    distinct: ['showtimeId'],
    orderBy: { showtimeId: 'asc' },
  });
  for (const { showtimeId } of expired) {
    await transaction(async (tx) => {
      await lockShowtime(tx, showtimeId);
      await expireHolds(tx, showtimeId);
    });
  }
}
export async function listBookingHistory(userId: string, params: URLSearchParams) {
  const { page, limit, filter } = bookingHistoryQuerySchema.parse(Object.fromEntries(params));
  await synchronizeExpiredBookings(userId);
  const where: Prisma.BookingWhereInput = {
    userId,
    ...(filter === 'upcoming'
      ? { status: 'PAID', ticket: { status: 'VALID' }, showtime: { startsAt: { gt: new Date() } } }
      : {}),
    ...(filter === 'used' ? { ticket: { status: 'USED' } } : {}),
    ...(filter === 'cancelled' ? { status: { in: ['CANCELLED', 'REFUND_PENDING'] } } : {}),
    ...(filter === 'pending' ? { status: 'PENDING' } : {}),
  };
  const [items, total] = await Promise.all([
    db.booking.findMany({
      where,
      include: bookingInclude,
      take: limit,
      skip: (page - 1) * limit,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
    db.booking.count({ where }),
  ]);
  return { items, total, page, limit };
}
export async function getSeats(showtimeId: string, userId?: string) {
  return transaction(async (tx) => {
    await lockShowtime(tx, showtimeId);
    await expireHolds(tx, showtimeId);
    const showtime = await tx.showtime.findUnique({
      where: { id: showtimeId },
      include: { movie: true, room: { include: { cinema: true } } },
    });
    assert(showtime?.active, 'Suất chiếu không tồn tại.', 404);
    const seats = await tx.showtimeSeat.findMany({
      where: { showtimeId },
      include: { seat: { include: { seatType: true } }, hold: { select: { userId: true } } },
      orderBy: [{ seat: { row: 'asc' } }, { seat: { number: 'asc' } }],
    });
    return {
      showtime,
      seats: seats.map(({ hold, ...s }) => ({
        ...s,
        owned: hold?.userId === userId,
        price: seatPrice(showtime.basePrice, s.seat.seatType.surcharge),
      })),
    };
  });
}
export async function createHold(userId: string, input: z.infer<typeof holdSchema>) {
  return transaction(async (tx) => {
    await lockShowtime(tx, input.showtimeId);
    await expireHolds(tx, input.showtimeId);
    const show = await tx.showtime.findUnique({
      where: { id: input.showtimeId },
      include: { movie: true, room: { include: { cinema: true } } },
    });
    assert(
      show?.active &&
        show.room.active &&
        show.room.cinema.active &&
        !show.room.cinema.deletedAt &&
        !show.movie.deletedAt &&
        show.movie.status !== 'ARCHIVED' &&
        show.startsAt > new Date(Date.now() + 5 * 60000),
      'Suất chiếu đã đóng đặt vé.',
    );
    const inventory = await tx.showtimeSeat.findMany({
      where: { showtimeId: input.showtimeId, seatId: { in: input.seatIds } },
      include: { seat: true, hold: true },
    });
    assert(inventory.length === input.seatIds.length, 'Ghế không thuộc phòng chiếu.');
    assert(
      inventory.every(
        (s) =>
          s.seat.active &&
          (s.status === 'AVAILABLE' || (s.status === 'HELD' && s.hold?.userId === userId)),
      ),
      'Một hoặc nhiều ghế vừa được người khác giữ. Vui lòng chọn lại.',
      409,
    );
    const old = await tx.seatHold.findMany({
      where: { userId, showtimeId: input.showtimeId, status: 'ACTIVE' },
      select: { id: true },
    });
    const oldIds = old.map((h) => h.id);
    await tx.showtimeSeat.updateMany({
      where: { holdId: { in: oldIds }, status: 'HELD' },
      data: { status: 'AVAILABLE', holdId: null, bookingId: null, expiresAt: null },
    });
    await tx.seatHold.updateMany({ where: { id: { in: oldIds } }, data: { status: 'RELEASED' } });
    await tx.booking.updateMany({
      where: { holdId: { in: oldIds }, status: 'PENDING' },
      data: { status: 'EXPIRED' },
    });
    await closePendingPayments(tx, { holdId: { in: oldIds } }, 'EXPIRED');
    if (oldIds.length)
      await tx.auditLog.createMany({
        data: oldIds.map((id) => ({
          userId,
          action: 'HOLD_RELEASED',
          entity: 'seat_holds',
          entityId: id,
        })),
      });
    const hold = await tx.seatHold.create({
      data: { userId, showtimeId: show.id, expiresAt: new Date(Date.now() + 10 * 60_000) },
    });
    await tx.showtimeSeat.updateMany({
      where: { showtimeId: show.id, seatId: { in: input.seatIds }, status: 'AVAILABLE' },
      data: { status: 'HELD', holdId: hold.id, expiresAt: hold.expiresAt },
    });
    await tx.auditLog.create({
      data: { userId, action: 'HOLD_CREATED', entity: 'seat_holds', entityId: hold.id },
    });
    return hold;
  });
}
export async function releaseHold(userId: string, holdId: string) {
  const hold = await db.seatHold.findUnique({ where: { id: holdId } });
  assert(hold && hold.userId === userId, 'Không tìm thấy lượt giữ ghế.', 404);
  return transaction(async (tx) => {
    await lockShowtime(tx, hold.showtimeId);
    await expireHolds(tx, hold.showtimeId);
    await tx.showtimeSeat.updateMany({
      where: { holdId, status: 'HELD' },
      data: { status: 'AVAILABLE', holdId: null, bookingId: null, expiresAt: null },
    });
    const released = await tx.seatHold.updateMany({
      where: { id: holdId, status: 'ACTIVE' },
      data: { status: 'RELEASED' },
    });
    await tx.booking.updateMany({
      where: { holdId, status: 'PENDING' },
      data: { status: 'EXPIRED' },
    });
    await closePendingPayments(tx, { holdId, status: 'EXPIRED' }, 'EXPIRED');
    if (released.count)
      await tx.auditLog.create({
        data: { userId, action: 'HOLD_RELEASED', entity: 'seat_holds', entityId: holdId },
      });
    return { released: true };
  });
}
export async function createBooking(userId: string, input: z.infer<typeof bookingSchema>) {
  const pre = await db.seatHold.findUnique({ where: { id: input.holdId } });
  assert(pre && pre.userId === userId, 'Không tìm thấy lượt giữ ghế.', 404);
  return transaction(async (tx) => {
    await lockShowtime(tx, pre.showtimeId);
    await expireHolds(tx, pre.showtimeId);
    const hold = await tx.seatHold.findUnique({
      where: { id: pre.id },
      include: { showtime: true, seats: { include: { seat: { include: { seatType: true } } } } },
    });
    assert(
      hold && hold.status === 'ACTIVE' && hold.expiresAt > new Date(Date.now() + 5000),
      'Lượt giữ ghế đã hết hạn.',
      409,
    );
    assert(
      hold.seats.length > 0 && hold.seats.every((s) => s.status === 'HELD'),
      'Ghế không còn khả dụng.',
      409,
    );
    const existing = await tx.booking.findFirst({ where: { holdId: hold.id, status: 'PENDING' } });
    if (existing)
      return tx.booking.findUniqueOrThrow({ where: { id: existing.id }, include: bookingInclude });
    const combos = await tx.combo.findMany({
      where: { id: { in: input.combos.map((c) => c.comboId) }, active: true },
    });
    assert(combos.length === input.combos.length, 'Combo không còn khả dụng.');
    const comboItems = input.combos.map((c) => ({
      ...c,
      price: combos.find((x) => x.id === c.comboId)!.price,
    }));
    const items = hold.seats.map((s) => ({
      seatId: s.seatId,
      price: seatPrice(hold.showtime.basePrice, s.seat.seatType.surcharge),
    }));
    const subtotal =
      items.reduce((sum, s) => sum + s.price, 0) +
      comboItems.reduce((sum, c) => sum + c.price * c.quantity, 0);
    let discount = 0;
    let promotionId: string | undefined;
    if (input.promotionCode) {
      await tx.$queryRaw`SELECT id FROM promotions WHERE code = ${input.promotionCode} FOR UPDATE`;
      const promo = await tx.promotion.findUnique({ where: { code: input.promotionCode } });
      assert(promo, 'Mã khuyến mãi không tồn tại.');
      const reservations = await tx.booking.count({
        where: {
          promotionId: promo.id,
          OR: [{ status: 'PAID' }, { status: 'PENDING', expiresAt: { gt: new Date() } }],
        },
      });
      const own = await tx.booking.count({
        where: {
          promotionId: promo.id,
          userId,
          OR: [{ status: 'PAID' }, { status: 'PENDING', expiresAt: { gt: new Date() } }],
        },
      });
      assert(
        reservations < promo.usageLimit && own < promo.perUserLimit,
        'Mã đã hết lượt dùng hoặc bạn đã sử dụng.',
      );
      discount = discountFor(subtotal, promo);
      promotionId = promo.id;
    }
    const booking = await tx.booking.create({
      data: {
        code: uniqueCode('CS'),
        userId,
        showtimeId: hold.showtimeId,
        holdId: hold.id,
        subtotal,
        discount,
        total: subtotal - discount,
        promotionId,
        expiresAt: hold.expiresAt,
        items: { create: items },
        combos: { create: comboItems },
      },
      include: bookingInclude,
    });
    await tx.showtimeSeat.updateMany({
      where: { holdId: hold.id, status: 'HELD' },
      data: { bookingId: booking.id },
    });
    await tx.auditLog.create({
      data: { userId, action: 'BOOKING_CREATED', entity: 'bookings', entityId: booking.id },
    });
    return booking;
  });
}
export async function cancelBooking(userId: string, id: string) {
  const pre = await db.booking.findUnique({ where: { id } });
  assert(pre && pre.userId === userId, 'Không tìm thấy đơn đặt vé.', 404);
  return transaction(async (tx) => {
    await lockShowtime(tx, pre.showtimeId);
    const booking = await tx.booking.findUniqueOrThrow({
      where: { id },
      include: { showtime: true, payments: true, ticket: true },
    });
    assert(['PENDING', 'PAID'].includes(booking.status), 'Đơn hàng không thể hủy.');
    assert(
      booking.showtime.startsAt > new Date(Date.now() + 2 * 3600000),
      'Chỉ được hủy trước giờ chiếu ít nhất 2 tiếng.',
    );
    assert(booking.ticket?.status !== 'USED', 'Vé đã sử dụng không thể hủy.');
    const paid = booking.status === 'PAID';
    await tx.booking.update({
      where: { id },
      data: { status: paid ? 'REFUND_PENDING' : 'CANCELLED' },
    });
    await tx.showtimeSeat.updateMany({
      where: { bookingId: id },
      data: { status: 'AVAILABLE', bookingId: null, holdId: null, expiresAt: null },
    });
    await tx.seatHold.update({ where: { id: booking.holdId }, data: { status: 'RELEASED' } });
    await tx.ticket.updateMany({ where: { bookingId: id }, data: { status: 'CANCELLED' } });
    await closePendingPayments(tx, { id }, 'FAILED');
    for (const p of booking.payments.filter((p) => p.status === 'SUCCEEDED')) {
      await tx.refund.create({
        data: { paymentId: p.id, amount: p.amount, reason: 'Khách hàng hủy vé theo chính sách' },
      });
      await tx.payment.update({ where: { id: p.id }, data: { status: 'REFUND_PENDING' } });
    }
    if (paid) {
      const points = Math.floor(booking.total / 1000);
      await tx.user.update({ where: { id: userId }, data: { points: { decrement: points } } });
      await tx.loyaltyTransaction.create({
        data: { userId, bookingId: id, points: -points, reason: 'Thu hồi điểm do hủy vé' },
      });
    }
    await tx.notification.create({
      data: {
        userId,
        title: 'Đã tiếp nhận hủy vé',
        content: paid
          ? 'Yêu cầu hoàn tiền đã được chuyển đến nhân viên đối soát.'
          : 'Đơn đặt vé đã được hủy.',
      },
    });
    await tx.auditLog.create({
      data: {
        userId,
        action: paid ? 'BOOKING_REFUND_REQUESTED' : 'BOOKING_CANCELLED',
        entity: 'bookings',
        entityId: id,
      },
    });
    return { status: paid ? 'REFUND_PENDING' : 'CANCELLED' };
  });
}
