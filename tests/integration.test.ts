import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { db } from '@/lib/db';
import { rateLimit } from '@/lib/auth';
import {
  createHold,
  getSeats,
  createBooking,
  cancelBooking,
  releaseHold,
  synchronizeExpiredBookings,
  listBookingHistory,
} from '@/services/booking';
import { settlePayment, startPayment, ticketPayload, checkIn } from '@/services/payment';
import { saveShowtime } from '@/services/schedule';
import { saveAdmin, deleteAdmin, dashboard } from '@/services/admin';
import { getPayment, savePaymentSettings, submitTransfer } from '@/services/bank-transfer';
import type { PaymentSettings } from '@prisma/client';
import { movieDetail, movies, showtimes } from '@/services/catalog';
import { ticketData } from '@/services/ticket';
import { failTicketInsert } from './helpers/ticket-failure';
const suffix = randomUUID().slice(0, 8);
let user1: string,
  user2: string,
  adminId: string,
  staffId: string,
  movieId: string,
  cinemaId: string,
  otherCinemaId: string,
  typeId: string;
beforeAll(async () => {
  if (new URL(process.env.DATABASE_URL!).pathname !== '/cinestar_test')
    throw new Error(
      'Integration tests chỉ chạy trên cinestar_test. Chạy npm run db:test:prepare trước.',
    );
  for (const code of ['CUSTOMER', 'STAFF', 'ADMIN'] as const)
    await db.role.upsert({ where: { code }, create: { code, name: code }, update: {} });
  const users = await Promise.all(
    ['CUSTOMER', 'CUSTOMER', 'ADMIN', 'STAFF'].map((role, i) =>
      db.user.create({
        data: {
          name: `Integration ${i}`,
          email: `integration-${suffix}-${i}@test.local`,
          passwordHash: 'not-a-login-hash',
          role: role as 'CUSTOMER' | 'ADMIN' | 'STAFF',
        },
      }),
    ),
  );
  [user1, user2, adminId, staffId] = users.map((u) => u.id);
  movieId = (
    await db.movie.create({
      data: {
        slug: 'test-' + suffix,
        title: 'Phim kiểm thử ' + suffix,
        englishTitle: 'Test Movie',
        description: 'Phim kiểm tra giao dịch và quyền truy cập.',
        poster: '/posters/movie-0.svg',
        backdrop: '/assets/orbit.jpg',
        duration: 120,
        releaseDate: new Date(),
        status: 'NOW_SHOWING',
      },
    })
  ).id;
  cinemaId = (
    await db.cinema.create({
      data: { name: 'Test Cinema ' + suffix, city: 'Test', address: 'Test address' },
    })
  ).id;
  otherCinemaId = (
    await db.cinema.create({
      data: { name: 'Other Cinema ' + suffix, city: 'Test', address: 'Test address' },
    })
  ).id;
  typeId = (
    await db.seatType.upsert({
      where: { name: 'Integration VIP' },
      create: { name: 'Integration VIP', surcharge: 25000 },
      update: {},
    })
  ).id;
  await db.cinemaStaff.create({ data: { cinemaId, userId: staffId } });
});
afterAll(() => db.$disconnect());
async function fixture(hours = 4, cinema = cinemaId) {
  const room = await db.room.create({
    data: { cinemaId: cinema, name: 'Room ' + randomUUID(), format: '2D', cleaningMinutes: 20 },
  });
  const seats = await Promise.all(
    [1, 2, 3, 4].map((number) =>
      db.seat.create({ data: { roomId: room.id, seatTypeId: typeId, row: 'A', number } }),
    ),
  );
  const show = await saveShowtime({
    movieId,
    roomId: room.id,
    startsAt: new Date(Date.now() + hours * 3600000),
    basePrice: 75000,
  });
  return { show, room, seats };
}
async function order(hours = 4) {
  const f = await fixture(hours);
  const hold = await createHold(user1, { showtimeId: f.show.id, seatIds: [f.seats[0].id] });
  const booking = await createBooking(user1, { holdId: hold.id, combos: [] });
  const { payment } = await startPayment(user1, booking.id, 'mock');
  return { ...f, hold, booking, payment };
}
const success = (p: { transactionId: string; amount: number }) => ({
  transactionId: p.transactionId,
  amount: p.amount,
  success: true,
  reference: 'mock:' + p.transactionId,
});
async function expire(id: string) {
  const h = await db.seatHold.update({
    where: { id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await db.showtimeSeat.updateMany({ where: { holdId: id }, data: { expiresAt: h.expiresAt } });
  await db.booking.updateMany({ where: { holdId: id }, data: { expiresAt: h.expiresAt } });
}
describe('Giữ ghế MySQL', () => {
  it('Hai khách tranh cùng ghế: chỉ một người thành công', async () => {
    const f = await fixture();
    const results = await Promise.allSettled([
      createHold(user1, { showtimeId: f.show.id, seatIds: [f.seats[0].id] }),
      createHold(user2, { showtimeId: f.show.id, seatIds: [f.seats[0].id] }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await db.showtimeSeat.count({ where: { showtimeId: f.show.id, status: 'HELD' } })).toBe(
      1,
    );
  });
  it('Tự giải phóng sau hết hạn', async () => {
    const f = await fixture();
    const h = await createHold(user1, { showtimeId: f.show.id, seatIds: [f.seats[0].id] });
    await expire(h.id);
    const state = await getSeats(f.show.id, user2);
    expect(state.seats[0].status).toBe('AVAILABLE');
    const h2 = await createHold(user2, { showtimeId: f.show.id, seatIds: [f.seats[0].id] });
    expect(h2.userId).toBe(user2);
  });
  it('Không cho khách khác dùng hoặc giải phóng lượt giữ', async () => {
    const f = await fixture();
    const h = await createHold(user1, { showtimeId: f.show.id, seatIds: [f.seats[0].id] });
    await expect(createBooking(user2, { holdId: h.id, combos: [] })).rejects.toThrow();
    await expect(releaseHold(user2, h.id)).rejects.toThrow();
  });
  it('Từ chối ghế ngoài phòng và ghế không khả dụng', async () => {
    const a = await fixture(),
      b = await fixture();
    await expect(
      createHold(user1, { showtimeId: a.show.id, seatIds: [b.seats[0].id] }),
    ).rejects.toThrow();
    await db.seat.update({ where: { id: a.seats[0].id }, data: { active: false } });
    await expect(
      createHold(user1, { showtimeId: a.show.id, seatIds: [a.seats[0].id] }),
    ).rejects.toThrow();
  });
  it('Giải phóng khi chủ sở hữu hủy giữ', async () => {
    const f = await fixture();
    const h = await createHold(user1, { showtimeId: f.show.id, seatIds: [f.seats[0].id] });
    await releaseHold(user1, h.id);
    expect((await getSeats(f.show.id)).seats[0].status).toBe('AVAILABLE');
  });
});
describe('Giá, khuyến mãi và thanh toán', () => {
  it('Tính giá ghế, combo và khuyến mãi tại server', async () => {
    const f = await fixture();
    const combo = await db.combo.create({
      data: { name: 'Test combo', description: 'Test', price: 50000 },
    });
    const promo = await db.promotion.create({
      data: {
        code: 'TEST' + suffix.toUpperCase(),
        name: 'Test',
        type: 'PERCENT',
        value: 20,
        minSpend: 0,
        maxDiscount: 100000,
        usageLimit: 10,
        perUserLimit: 1,
        startsAt: new Date(Date.now() - 10000),
        endsAt: new Date(Date.now() + 86400000),
      },
    });
    const h = await createHold(user1, {
      showtimeId: f.show.id,
      seatIds: f.seats.slice(0, 2).map((s) => s.id),
    });
    const b = await createBooking(user1, {
      holdId: h.id,
      combos: [{ comboId: combo.id, quantity: 2 }],
      promotionCode: promo.code,
    });
    expect(b.subtotal).toBe(300000);
    expect(b.discount).toBe(60000);
    expect(b.total).toBe(240000);
  });
  it('Giới hạn khuyến mãi an toàn khi hai đơn cạnh tranh', async () => {
    const promo = await db.promotion.create({
      data: {
        code: 'ONE' + suffix.toUpperCase(),
        name: 'One',
        type: 'FIXED',
        value: 10000,
        minSpend: 0,
        maxDiscount: 10000,
        usageLimit: 1,
        perUserLimit: 1,
        startsAt: new Date(Date.now() - 10000),
        endsAt: new Date(Date.now() + 86400000),
      },
    });
    const a = await fixture(),
      b = await fixture();
    const h1 = await createHold(user1, { showtimeId: a.show.id, seatIds: [a.seats[0].id] }),
      h2 = await createHold(user2, { showtimeId: b.show.id, seatIds: [b.seats[0].id] });
    const r = await Promise.allSettled([
      createBooking(user1, { holdId: h1.id, combos: [], promotionCode: promo.code }),
      createBooking(user2, { holdId: h2.id, combos: [], promotionCode: promo.code }),
    ]);
    expect(r.filter((v) => v.status === 'fulfilled')).toHaveLength(1);
  });
  it('Thanh toán thành công và callback lặp không phát hành vé / cộng điểm trùng', async () => {
    const o = await order();
    const before = (await db.user.findUniqueOrThrow({ where: { id: user1 } })).points;
    const r = await Promise.all([
      settlePayment(success(o.payment), 'mock'),
      settlePayment(success(o.payment), 'mock'),
    ]);
    expect(r.filter((v) => v.duplicate)).toHaveLength(1);
    expect(await db.ticket.count({ where: { bookingId: o.booking.id } })).toBe(1);
    expect((await db.user.findUniqueOrThrow({ where: { id: user1 } })).points - before).toBe(100);
    expect((await getSeats(o.show.id)).seats[0].status).toBe('BOOKED');
  });
  it('Sai số tiền không xác nhận đơn', async () => {
    const o = await order();
    await expect(settlePayment({ ...success(o.payment), amount: 1 }, 'mock')).rejects.toThrow();
    expect((await db.booking.findUniqueOrThrow({ where: { id: o.booking.id } })).status).toBe(
      'PENDING',
    );
  });
  it('Thanh toán thất bại không tạo vé và có thể thử lại', async () => {
    const o = await order();
    await settlePayment({ ...success(o.payment), success: false }, 'mock');
    expect(await db.ticket.count({ where: { bookingId: o.booking.id } })).toBe(0);
    const { payment } = await startPayment(user1, o.booking.id, 'mock');
    expect(payment.id).not.toBe(o.payment.id);
  });
  it('Thanh toán đến sau hết hạn chuyển đối soát, không bán lại ghế', async () => {
    const o = await order();
    await expire(o.hold.id);
    await createHold(user2, { showtimeId: o.show.id, seatIds: [o.seats[0].id] });
    const r = await settlePayment(success(o.payment), 'mock');
    expect(r.payment.status).toBe('REFUND_PENDING');
    expect(await db.refund.count({ where: { paymentId: o.payment.id } })).toBe(1);
    expect(await db.ticket.count({ where: { bookingId: o.booking.id } })).toBe(0);
  });
  it('Hủy vé trả ghế và chuyển hoàn tiền; chặn hủy lần hai', async () => {
    const o = await order();
    await settlePayment(success(o.payment), 'mock');
    expect((await cancelBooking(user1, o.booking.id)).status).toBe('REFUND_PENDING');
    expect((await getSeats(o.show.id)).seats[0].status).toBe('AVAILABLE');
    await expect(cancelBooking(user1, o.booking.id)).rejects.toThrow();
  });
});
describe('QR và phân công rạp', () => {
  it('Chỉ check-in một lần kể cả hai yêu cầu đồng thời', async () => {
    const o = await order(1);
    await settlePayment(success(o.payment), 'mock');
    const t = await db.ticket.findUniqueOrThrow({ where: { bookingId: o.booking.id } });
    const qr = ticketPayload(t.code);
    const r = await Promise.allSettled([
      checkIn({ id: staffId, role: 'STAFF' }, qr),
      checkIn({ id: staffId, role: 'STAFF' }, qr),
    ]);
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect((await db.ticket.findUniqueOrThrow({ where: { id: t.id } })).status).toBe('USED');
  });
  it('Chặn nhân viên rạp khác và QR bị sửa', async () => {
    const f = await fixture(1, otherCinemaId);
    const h = await createHold(user1, { showtimeId: f.show.id, seatIds: [f.seats[0].id] });
    const b = await createBooking(user1, { holdId: h.id, combos: [] });
    const { payment } = await startPayment(user1, b.id, 'mock');
    await settlePayment(success(payment), 'mock');
    const t = await db.ticket.findUniqueOrThrow({ where: { bookingId: b.id } });
    await expect(checkIn({ id: staffId, role: 'STAFF' }, ticketPayload(t.code))).rejects.toThrow();
    await expect(
      checkIn({ id: adminId, role: 'ADMIN' }, ticketPayload(t.code) + 'a'),
    ).rejects.toThrow();
  });
});
describe('Quản trị và lịch chiếu', () => {
  it('Không tạo suất trùng cả thời gian dọn phòng', async () => {
    const f = await fixture();
    await expect(
      saveShowtime({
        movieId,
        roomId: f.room.id,
        startsAt: new Date(+f.show.endsAt + 19 * 60000),
        basePrice: 75000,
      }),
    ).rejects.toThrow();
    const s = await saveShowtime({
      movieId,
      roomId: f.room.id,
      startsAt: new Date(+f.show.endsAt + 20 * 60000),
      basePrice: 75000,
    });
    expect(s.id).toBeTruthy();
  });
  it('Hai admin tạo suất cùng lúc: chỉ một suất được tạo', async () => {
    const f = await fixture();
    const input = {
      movieId,
      roomId: f.room.id,
      startsAt: new Date(+f.show.endsAt + 3600000),
      basePrice: 75000,
    };
    const r = await Promise.allSettled([saveShowtime(input), saveShowtime(input)]);
    expect(r.filter((v) => v.status === 'fulfilled')).toHaveLength(1);
  });
  it('CRUD phim và audit có dữ liệu thật', async () => {
    const input = {
      title: 'CRUD ' + suffix,
      englishTitle: 'CRUD',
      slug: 'crud-' + suffix,
      description: 'Kiểm thử CRUD phim có validation.',
      poster: '/posters/movie-1.svg',
      backdrop: '/assets/ocean.jpg',
      duration: 100,
      ageRating: 'T13',
      country: 'Việt Nam',
      releaseDate: new Date(),
      status: 'NOW_SHOWING',
      featured: false,
    };
    const m = await saveAdmin('movies', input, adminId);
    await saveAdmin('movies', { ...input, title: 'Updated ' + suffix }, adminId, m.id);
    expect((await db.movie.findUniqueOrThrow({ where: { id: m.id } })).title).toContain('Updated');
    await deleteAdmin('movies', m.id, adminId);
    expect((await db.movie.findUniqueOrThrow({ where: { id: m.id } })).deletedAt).not.toBeNull();
    expect(await db.auditLog.count({ where: { entityId: m.id } })).toBe(3);
  });
  it('Dashboard tổng hợp từ DB', async () => {
    const d = await dashboard();
    expect(d.revenue).toBeGreaterThan(0);
    expect(d.tickets).toBeGreaterThan(0);
    expect(d.series.length).toBeGreaterThan(0);
  });
});

describe('Bảo toàn cấu hình phim và thanh toán hết hạn', () => {
  it('Không đổi thời lượng phim khi đã có suất chiếu tương lai', async () => {
    await fixture();
    const movie = await db.movie.findUniqueOrThrow({ where: { id: movieId } });
    await expect(
      saveAdmin('movies', { ...movie, duration: movie.duration + 20 }, adminId, movieId),
    ).rejects.toThrow('thời lượng');
  });
  it('Payment hết hạn vẫn tiếp nhận tiền muộn vào đối soát một lần', async () => {
    const o = await order();
    await expire(o.hold.id);
    await getSeats(o.show.id);
    expect((await db.payment.findUniqueOrThrow({ where: { id: o.payment.id } })).status).toBe(
      'EXPIRED',
    );
    const r = await settlePayment(success(o.payment), 'mock');
    expect(r.payment.status).toBe('REFUND_PENDING');
    const duplicate = await settlePayment(success(o.payment), 'mock');
    expect(duplicate.duplicate).toBe(true);
    expect(await db.refund.count({ where: { paymentId: o.payment.id } })).toBe(1);
  });
});

describe('Rate limit đồng thời', () => {
  it('Không vượt giới hạn khi reset cửa sổ và nhiều yêu cầu cùng đến', async () => {
    const key = 'integration-rate-' + suffix;
    await db.rateLimit.create({ data: { key, count: 50, resetAt: new Date(Date.now() - 1000) } });
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => rateLimit(key, 3, 60000)),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
    expect((await db.rateLimit.findUniqueOrThrow({ where: { key } })).count).toBe(10);
  });
});

describe('Chuyển khoản ngân hàng VietQR trên MySQL', () => {
  let original: PaymentSettings | null;
  const config = {
    enabled: true,
    bankBin: '970436',
    bankName: 'Ngân hàng kiểm thử',
    accountNumber: '0000000000',
    accountName: 'TAI KHOAN KIEM THU',
    qrMode: 'DYNAMIC',
    staticQrUrl: null,
    instructions: 'Dữ liệu chỉ dùng kiểm thử.',
  };
  beforeAll(async () => {
    original = await db.paymentSettings.findUnique({ where: { id: 'bank_transfer' } });
    await savePaymentSettings(adminId, config);
  });
  afterAll(async () => {
    if (original) await db.paymentSettings.update({ where: { id: original.id }, data: original });
    else await db.paymentSettings.deleteMany({ where: { id: 'bank_transfer' } });
  });
  async function bankOrder() {
    const f = await fixture();
    const hold = await createHold(user1, { showtimeId: f.show.id, seatIds: [f.seats[0].id] });
    const booking = await createBooking(user1, { holdId: hold.id, combos: [] });
    const { payment } = await startPayment(user1, booking.id, 'vietqr');
    return { ...f, hold, booking, payment };
  }
  const verified = (
    p: { transactionId: string; amount: number },
    reference = randomUUID().toUpperCase(),
  ) => ({ ...success(p), reference: 'bank:970436:' + reference });
  const review = () => ({ adminId, note: 'Đã kiểm tra sao kê kiểm thử.' });
  it('Lưu snapshot ngân hàng/số tiền server, tham chiếu riêng và không kéo dài thời gian giữ', async () => {
    const o = await bankOrder();
    const p = await getPayment(user1, o.payment.id);
    expect(p.amount).toBe(o.booking.total);
    expect(p.qrImage).toMatch(/^data:image\/png;base64,/);
    expect(p.bankTransfer?.transferContent).toContain(o.booking.code.replaceAll('-', ''));
    expect(p.booking.expiresAt.getTime()).toBe(o.hold.expiresAt.getTime());
    await savePaymentSettings(adminId, { ...config, accountNumber: '1111111111' });
    expect((await getPayment(user1, p.id)).bankTransfer?.accountNumber).toBe('0000000000');
    expect((await startPayment(user1, o.booking.id, 'vietqr')).payment.id).toBe(p.id);
    await savePaymentSettings(adminId, config);
  });
  it('Khách không được cấu hình/nghiệm thu hoặc xem/gửi yêu cầu cho đơn người khác', async () => {
    const o = await bankOrder();
    await expect(savePaymentSettings(user1, config)).rejects.toThrow();
    await expect(getPayment(user2, o.payment.id)).rejects.toThrow();
    await expect(submitTransfer(user2, o.payment.id)).rejects.toThrow();
    await expect(settlePayment(verified(o.payment), 'vietqr')).rejects.toThrow();
    await expect(
      settlePayment(verified(o.payment), 'vietqr', {
        adminId: user1,
        note: 'Giả danh quản trị viên',
      }),
    ).rejects.toThrow();
  });
  it('Báo đã chuyển/biên lai vẫn PENDING, không có vé, ghế chưa BOOKED', async () => {
    const o = await bankOrder();
    expect((await submitTransfer(user1, o.payment.id)).status).toBe('PENDING');
    await submitTransfer(user1, o.payment.id, {
      filename: randomUUID() + '.png',
      mimeType: 'image/png',
      size: 100,
    });
    const p = await getPayment(user1, o.payment.id);
    expect(p.status).toBe('PENDING');
    expect(p.bankTransfer?.submittedAt).toBeTruthy();
    expect(p.receipts).toHaveLength(1);
    expect(await db.ticket.count({ where: { bookingId: o.booking.id } })).toBe(0);
    expect(
      await db.showtimeSeat.count({ where: { bookingId: o.booking.id, status: 'BOOKED' } }),
    ).toBe(0);
  });
  it('Admin xác nhận đúng tiền tạo đúng một vé khi hai yêu cầu cạnh tranh', async () => {
    const o = await bankOrder(),
      input = verified(o.payment);
    await expect(
      settlePayment({ ...input, amount: input.amount + 1 }, 'vietqr', review()),
    ).rejects.toThrow();
    const results = await Promise.all([
      settlePayment(input, 'vietqr', review()),
      settlePayment(input, 'vietqr', review()),
    ]);
    expect(results.filter((r) => !r.duplicate)).toHaveLength(1);
    expect(results[0].payment.status).toBe('SUCCEEDED');
    expect(await db.ticket.count({ where: { bookingId: o.booking.id } })).toBe(1);
    expect((await db.booking.findUniqueOrThrow({ where: { id: o.booking.id } })).status).toBe(
      'PAID',
    );
    expect(
      await db.auditLog.count({
        where: { entityId: o.payment.id, action: 'BANK_PAYMENT_CONFIRMED', userId: adminId },
      }),
    ).toBe(1);
  });
  it('Không tái sử dụng mã giao dịch ngân hàng để xác nhận đơn khác', async () => {
    const a = await bankOrder(),
      b = await bankOrder(),
      ref = randomUUID().toUpperCase();
    await settlePayment(verified(a.payment, ref), 'vietqr', review());
    await expect(settlePayment(verified(b.payment, ref), 'vietqr', review())).rejects.toThrow();
    expect((await getPayment(user1, b.payment.id)).status).toBe('PENDING');
    expect(await db.ticket.count({ where: { bookingId: b.booking.id } })).toBe(0);
    expect(
      await db.auditLog.count({
        where: { entityId: b.payment.id, action: 'BANK_PAYMENT_CONFIRMED' },
      }),
    ).toBe(0);
  });
  it('Hết 10 phút khi polling giải phóng ghế; Admin xác nhận tiền muộn chỉ tạo hoàn tiền', async () => {
    const o = await bankOrder();
    await expire(o.hold.id);
    expect((await getPayment(user1, o.payment.id)).status).toBe('EXPIRED');
    await submitTransfer(user1, o.payment.id);
    const settled = await settlePayment(verified(o.payment), 'vietqr', review());
    expect(settled.payment.status).toBe('REFUND_PENDING');
    expect(await db.ticket.count({ where: { bookingId: o.booking.id } })).toBe(0);
    expect(await db.refund.count({ where: { paymentId: o.payment.id } })).toBe(1);
    expect((await getSeats(o.show.id, user2)).seats[0].status).toBe('AVAILABLE');
  });
  it('Admin từ chối -> FAILED không tạo vé; thử lại có tham chiếu mới', async () => {
    const o = await bankOrder();
    const result = await settlePayment(
      { ...verified(o.payment), success: false, reference: `bank:rejected:${o.payment.id}` },
      'vietqr',
      review(),
    );
    expect(result.payment.status).toBe('FAILED');
    expect(await db.ticket.count({ where: { bookingId: o.booking.id } })).toBe(0);
    const next = await startPayment(user1, o.booking.id, 'vietqr');
    expect(next.payment.id).not.toBe(o.payment.id);
    expect((await getPayment(user1, next.payment.id)).bankTransfer?.transferContent).not.toBe(
      (await getPayment(user1, o.payment.id)).bankTransfer?.transferContent,
    );
    await settlePayment(verified(o.payment), 'vietqr', review());
    expect((await getPayment(user1, next.payment.id)).status).toBe('FAILED');
    const extra = await settlePayment(verified(next.payment), 'vietqr', review());
    expect(extra.payment.status).toBe('REFUND_PENDING');
    expect(await db.ticket.count({ where: { bookingId: o.booking.id } })).toBe(1);
    expect((await db.booking.findUniqueOrThrow({ where: { id: o.booking.id } })).status).toBe(
      'PAID',
    );
  });
  it('Hủy đơn đang chờ đóng thanh toán; tiền xác nhận sau hủy chỉ hoàn, không cấp vé', async () => {
    const o = await bankOrder();
    await cancelBooking(user1, o.booking.id);
    expect((await getPayment(user1, o.payment.id)).status).toBe('FAILED');
    const result = await settlePayment(verified(o.payment), 'vietqr', review());
    expect(result.payment.status).toBe('REFUND_PENDING');
    expect(await db.ticket.count({ where: { bookingId: o.booking.id } })).toBe(0);
    expect(await db.refund.count({ where: { paymentId: o.payment.id } })).toBe(1);
  });
  it('Không tạo giao dịch mới khi VietQR bị tắt', async () => {
    await savePaymentSettings(adminId, { ...config, enabled: false });
    const f = await fixture();
    const h = await createHold(user1, { showtimeId: f.show.id, seatIds: [f.seats[0].id] });
    const b = await createBooking(user1, { holdId: h.id, combos: [] });
    await expect(startPayment(user1, b.id, 'vietqr')).rejects.toThrow();
    expect(await db.payment.count({ where: { bookingId: b.id } })).toBe(0);
    await savePaymentSettings(adminId, config);
  });
});

describe('FR01–FR23: bằng chứng bổ sung trên MySQL thật', () => {
  it('FR20: phân trang toàn bộ lịch sử, lọc ở server và không lẫn đơn khách khác', async () => {
    const owner = await db.user.create({
      data: {
        email: 'fr20-' + suffix + '@test.local',
        name: 'History fixture',
        passwordHash: 'not-a-login-hash',
      },
    });
    const f = await fixture();
    for (let i = 0; i < 11; i++) {
      const hold = await createHold(owner.id, { showtimeId: f.show.id, seatIds: [f.seats[0].id] });
      await createBooking(owner.id, { holdId: hold.id, combos: [] });
    }
    const first = await listBookingHistory(
      owner.id,
      new URLSearchParams({ page: '1', limit: '10' }),
    );
    const second = await listBookingHistory(
      owner.id,
      new URLSearchParams({ page: '2', limit: '10' }),
    );
    expect(first.total).toBe(11);
    expect(first.items).toHaveLength(10);
    expect(second.items).toHaveLength(1);
    expect(new Set([...first.items, ...second.items].map((b) => b.id)).size).toBe(11);
    expect(first.items.every((b) => b.userId === owner.id)).toBe(true);
    expect(
      (await listBookingHistory(owner.id, new URLSearchParams({ filter: 'pending' }))).total,
    ).toBe(1);
    expect(
      (await listBookingHistory(owner.id, new URLSearchParams({ filter: 'used' }))).total,
    ).toBe(0);
    const other = await listBookingHistory(user2, new URLSearchParams());
    expect(other.items.some((b) => b.userId === owner.id)).toBe(false);
    await expect(
      listBookingHistory(owner.id, new URLSearchParams({ filter: 'PAID OR 1=1' })),
    ).rejects.toThrow();
  });
  it('FR02: CRUD phòng, không sửa/xóa phòng có suất tương lai', async () => {
    const input = {
      cinemaId,
      name: 'FR02 ' + suffix,
      format: '2D',
      cleaningMinutes: 20,
      active: true,
    };
    const room = await saveAdmin('rooms', input, adminId);
    await saveAdmin('rooms', { ...input, name: input.name + ' edited' }, adminId, room.id);
    expect((await db.room.findUniqueOrThrow({ where: { id: room.id } })).name).toContain('edited');
    await deleteAdmin('rooms', room.id, adminId);
    expect((await db.room.findUniqueOrThrow({ where: { id: room.id } })).active).toBe(false);
    const f = await fixture();
    await expect(
      saveAdmin('rooms', { ...input, name: 'Blocked' }, adminId, f.room.id),
    ).rejects.toThrow('suất chiếu');
    await expect(deleteAdmin('rooms', f.room.id, adminId)).rejects.toThrow('suất chiếu');
  });
  it('FR03: sửa suất tạo lại inventory; không sửa/xóa khi ghế đang giữ', async () => {
    const f = await fixture();
    const changed = await saveShowtime(
      {
        movieId,
        roomId: f.room.id,
        startsAt: new Date(+f.show.startsAt + 3600000),
        basePrice: 90000,
      },
      f.show.id,
    );
    expect(changed.basePrice).toBe(90000);
    expect(await db.showtimeSeat.count({ where: { showtimeId: f.show.id } })).toBe(f.seats.length);
    const hold = await createHold(user1, { showtimeId: f.show.id, seatIds: [f.seats[0].id] });
    await expect(
      saveShowtime(
        {
          movieId,
          roomId: f.room.id,
          startsAt: new Date(+changed.startsAt + 3600000),
          basePrice: 90000,
        },
        f.show.id,
      ),
    ).rejects.toThrow();
    await expect(deleteAdmin('showtimes', f.show.id, adminId)).rejects.toThrow();
    await releaseHold(user1, hold.id);
    await deleteAdmin('showtimes', f.show.id, adminId);
    expect((await db.showtime.findUniqueOrThrow({ where: { id: f.show.id } })).active).toBe(false);
  });
  it('FR04 FR07: thêm/sửa/tắt ghế đồng bộ inventory, chống trùng tọa độ', async () => {
    const f = await fixture(),
      input = { roomId: f.room.id, seatTypeId: typeId, row: 'B', number: 1, active: true };
    const seat = await saveAdmin('seats', input, adminId);
    expect((await getSeats(f.show.id)).seats.find((s) => s.seatId === seat.id)?.status).toBe(
      'AVAILABLE',
    );
    await expect(saveAdmin('seats', input, adminId)).rejects.toThrow();
    await saveAdmin('seats', { ...input, number: 2 }, adminId, seat.id);
    await deleteAdmin('seats', seat.id, adminId);
    expect((await getSeats(f.show.id)).seats.find((s) => s.seatId === seat.id)?.status).toBe(
      'DISABLED',
    );
    const h = await createHold(user1, { showtimeId: f.show.id, seatIds: [f.seats[0].id] });
    await expect(deleteAdmin('seats', f.seats[0].id, adminId)).rejects.toThrow();
    await releaseHold(user1, h.id);
  });
  it('FR05 FR06: danh sách/chi tiết/lịch chiếu dùng đúng phim, rạp, ngày từ DB', async () => {
    const f = await fixture();
    const result = await movies(new URLSearchParams({ q: suffix, status: 'NOW_SHOWING' }));
    expect(result.items.some((m) => m.id === movieId)).toBe(true);
    expect((await movieDetail(movieId)).id).toBe(movieId);
    const date = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(f.show.startsAt);
    const rows = await showtimes(new URLSearchParams({ movieId, cinemaId, date }));
    expect(rows.some((s) => s.id === f.show.id)).toBe(true);
    expect(rows.every((s) => s.movieId === movieId && s.room.cinemaId === cinemaId)).toBe(true);
    await expect(showtimes(new URLSearchParams({ date: 'invalid' }))).rejects.toThrow();
  });
  it('FR09 FR10 FR11: giữ đúng 10 phút, tạo đơn/payment lặp không kéo dài hạn', async () => {
    const before = Date.now(),
      o = await order();
    expect(+o.hold.expiresAt - before).toBeGreaterThanOrEqual(600000);
    expect(+o.hold.expiresAt - Date.now()).toBeLessThanOrEqual(600000);
    const duplicate = await createBooking(user1, { holdId: o.hold.id, combos: [] });
    expect(duplicate.id).toBe(o.booking.id);
    expect((await startPayment(user1, o.booking.id, 'mock')).payment.id).toBe(o.payment.id);
    expect(+(await db.seatHold.findUniqueOrThrow({ where: { id: o.hold.id } })).expiresAt).toBe(
      +o.hold.expiresAt,
    );
    expect(+o.booking.expiresAt).toBe(+o.hold.expiresAt);
  });
  it('FR12 FR13 FR20 FR22 FR23: xem lịch sử cũng đồng bộ hết hạn, audit chỉ một lần', async () => {
    const o = await order();
    await expire(o.hold.id);
    await synchronizeExpiredBookings(user1, o.booking.id);
    await synchronizeExpiredBookings(user1, o.booking.id);
    expect((await db.booking.findUniqueOrThrow({ where: { id: o.booking.id } })).status).toBe(
      'EXPIRED',
    );
    expect((await getPayment(user1, o.payment.id)).status).toBe('EXPIRED');
    expect((await getSeats(o.show.id)).seats[0].status).toBe('AVAILABLE');
    for (const [entityId, action] of [
      [o.hold.id, 'HOLD_EXPIRED'],
      [o.booking.id, 'BOOKING_EXPIRED'],
      [o.payment.id, 'PAYMENT_EXPIRED'],
    ])
      expect(await db.auditLog.count({ where: { entityId, action } })).toBe(1);
  });
  it('FR13 FR18: giải phóng/đổi ghế đóng payment cũ, tiền đến sau chỉ hoàn', async () => {
    const o = await order();
    await releaseHold(user1, o.hold.id);
    expect((await getPayment(user1, o.payment.id)).status).toBe('EXPIRED');
    const second = await createHold(user2, { showtimeId: o.show.id, seatIds: [o.seats[0].id] });
    expect((await settlePayment(success(o.payment), 'mock')).payment.status).toBe('REFUND_PENDING');
    expect(
      (
        await db.showtimeSeat.findUniqueOrThrow({
          where: { showtimeId_seatId: { showtimeId: o.show.id, seatId: o.seats[0].id } },
        })
      ).holdId,
    ).toBe(second.id);
    const another = await order();
    await createHold(user1, { showtimeId: another.show.id, seatIds: [another.seats[1].id] });
    expect((await getPayment(user1, another.payment.id)).status).toBe('EXPIRED');
  });
  it('FR18: lỗi tạo đơn rollback toàn bộ chi tiết, giữ nguyên hold cho lần thử lại', async () => {
    const f = await fixture(),
      hold = await createHold(user1, { showtimeId: f.show.id, seatIds: [f.seats[0].id] });
    await expect(
      createBooking(user1, { holdId: hold.id, combos: [], promotionCode: 'INVALID' + suffix }),
    ).rejects.toThrow();
    expect(await db.booking.count({ where: { holdId: hold.id } })).toBe(0);
    expect(
      (
        await db.showtimeSeat.findUniqueOrThrow({
          where: { showtimeId_seatId: { showtimeId: f.show.id, seatId: f.seats[0].id } },
        })
      ).bookingId,
    ).toBeNull();
    const b = await createBooking(user1, { holdId: hold.id, combos: [] });
    expect(b.total).toBe(100000);
  });
  it('FR17 FR21: chỉ chủ sở hữu/Admin xem vé; QR và dữ liệu khớp DB', async () => {
    const o = await order();
    await expect(ticketData(o.booking.id, user1, 'CUSTOMER')).rejects.toThrow(
      'chưa được phát hành',
    );
    await settlePayment(success(o.payment), 'mock');
    const t = await ticketData(o.booking.id, user1, 'CUSTOMER');
    expect(t.qr).toMatch(/^data:image\/png;base64,/);
    expect(t.qrPayload).toBe(ticketPayload(t.ticket!.code));
    await expect(ticketData(o.booking.id, user2, 'CUSTOMER')).rejects.toThrow();
    expect((await ticketData(o.booking.id, adminId, 'ADMIN')).id).toBe(o.booking.id);
    await expect(deleteAdmin('seats', o.seats[0].id, adminId)).rejects.toThrow();
  });
  it('FR18 FR19: MySQL từ chối INSERT vé sau xác nhận tiền -> rollback bán ghế/điểm, ghi hoàn tiền đúng một lần', async () => {
    const o = await order(),
      points = (await db.user.findUniqueOrThrow({ where: { id: user1 } })).points;
    const cleanup = await failTicketInsert(db, o.booking.id);
    try {
      const result = await settlePayment(success(o.payment), 'mock');
      expect(result.payment.status).toBe('REFUND_PENDING');
      expect(result.payment.paidAt).not.toBeNull();
      expect(result.payment.providerReference).toBe(success(o.payment).reference);
    } finally {
      await cleanup();
    }
    expect(await db.ticket.count({ where: { bookingId: o.booking.id } })).toBe(0);
    expect(await db.loyaltyTransaction.count({ where: { bookingId: o.booking.id } })).toBe(0);
    expect(await db.promotionUsage.count({ where: { bookingId: o.booking.id } })).toBe(0);
    expect((await db.user.findUniqueOrThrow({ where: { id: user1 } })).points).toBe(points);
    expect((await getSeats(o.show.id)).seats[0].status).toBe('AVAILABLE');
    expect((await db.booking.findUniqueOrThrow({ where: { id: o.booking.id } })).status).toBe(
      'REFUND_PENDING',
    );
    expect((await db.seatHold.findUniqueOrThrow({ where: { id: o.hold.id } })).status).toBe(
      'RELEASED',
    );
    expect((await settlePayment(success(o.payment), 'mock')).duplicate).toBe(true);
    expect(await db.refund.count({ where: { paymentId: o.payment.id } })).toBe(1);
    expect(
      await db.auditLog.count({
        where: { entityId: o.payment.id, action: 'TICKET_ISSUANCE_FAILED' },
      }),
    ).toBe(1);
    expect(
      await db.auditLog.count({ where: { entityId: o.payment.id, action: 'PAYMENT_SUCCEEDED' } }),
    ).toBe(0);
    await expect(startPayment(user1, o.booking.id, 'mock')).rejects.toThrow();
  });
  it('FR19: cấu hình ký QR không hợp lệ không commit vé không thể sử dụng', async () => {
    const o = await order(),
      saved = process.env.TICKET_SECRET;
    try {
      process.env.TICKET_SECRET = '';
      expect((await settlePayment(success(o.payment), 'mock')).payment.status).toBe(
        'REFUND_PENDING',
      );
    } finally {
      process.env.TICKET_SECRET = saved;
    }
    expect(await db.ticket.count({ where: { bookingId: o.booking.id } })).toBe(0);
    expect(await db.refund.count({ where: { paymentId: o.payment.id } })).toBe(1);
  });
  it('FR15 FR18: thành công đến sau hủy mock cũng ghi nhận tiền và đối soát', async () => {
    const o = await order();
    await cancelBooking(user1, o.booking.id);
    expect((await getPayment(user1, o.payment.id)).status).toBe('FAILED');
    expect((await settlePayment(success(o.payment), 'mock')).payment.status).toBe('REFUND_PENDING');
    expect(await db.ticket.count({ where: { bookingId: o.booking.id } })).toBe(0);
  });
  it('FR22 FR23: timeline ghi sự kiện bền vững, không trả actor/metadata riêng tư', async () => {
    const o = await order();
    await settlePayment(success(o.payment), 'mock');
    const p = await getPayment(user1, o.payment.id);
    expect(p.history.map((e) => e.action)).toEqual(
      expect.arrayContaining(['BOOKING_CREATED', 'PAYMENT_CREATED', 'PAYMENT_SUCCEEDED']),
    );
    expect(p.history.every((e) => Object.keys(e).sort().join(',') === 'action,createdAt,id')).toBe(
      true,
    );
    await expect(getPayment(user2, o.payment.id)).rejects.toThrow();
    expect((await getPayment(user1, o.payment.id)).history).toEqual(p.history);
  });
});
