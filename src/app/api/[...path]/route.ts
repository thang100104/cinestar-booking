import { NextResponse } from 'next/server';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import QRCode from 'qrcode';
import { db } from '@/lib/db';
import { AppError, assert, handleError } from '@/lib/errors';
import {
  audit,
  checkOrigin,
  createSession,
  currentUser,
  hashToken,
  logout,
  rateLimit,
  requestKey,
  requireUser,
  safeUser,
} from '@/lib/auth';
import {
  bookingSchema,
  holdSchema,
  jsonBody,
  loginSchema,
  password,
  profileSchema,
  querySchema,
  registerSchema,
  reviewSchema,
} from '@/validators';
import { homeData, movieDetail, movies, showtimes } from '@/services/catalog';
import {
  bookingInclude,
  cancelBooking,
  createBooking,
  createHold,
  getSeats,
  releaseHold,
  synchronizeExpiredBookings,
  listBookingHistory,
} from '@/services/booking';
import {
  checkIn,
  mockEnabled,
  settlePayment,
  startPayment,
  verifyMomo,
  verifyVnpay,
} from '@/services/payment';
import { ticketData } from '@/services/ticket';
import { adminMeta, dashboard, deleteAdmin, listAdmin, saveAdmin } from '@/services/admin';
import { transaction, expireHolds, lockShowtime } from '@/services/transactions';
import {
  bankInclude,
  bankTransferEnabled,
  getPayment,
  reviewBankSchema,
  savePaymentSettings,
  submitTransfer,
} from '@/services/bank-transfer';
import { receiptDirectory, storePaymentImage } from '@/lib/payment-images';
import {
  getShowtimeAutomation,
  saveShowtimeAutomation,
  generateShowtimeProposals,
  approveShowtimeProposal,
  rejectShowtimeProposal,
} from '@/services/showtime-automation';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const ok = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
async function handler(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  try {
    const segments = (await ctx.params).path;
    const p = segments.join('/');
    const method = req.method;
    const url = new URL(req.url);
    const query = url.searchParams;
    const webhook = p === 'payments/vnpay/ipn' || p === 'payments/momo/ipn';
    if (p !== 'health' && !webhook) await rateLimit(`request:${requestKey(req)}`, 600, 60000);
    if (!['GET', 'HEAD'].includes(method) && !webhook) checkOrigin(req);
    if (p === 'health' && method === 'GET') {
      await db.$queryRaw`SELECT 1`;
      return ok({ status: 'ok', database: 'connected', timezone: 'Asia/Ho_Chi_Minh' });
    }
    if (p === 'auth/register' && method === 'POST') {
      const data = registerSchema.parse(await jsonBody(req));
      await rateLimit(`register:${requestKey(req)}`, 10, 3600000);
      const user = await db.user.create({
        data: {
          name: data.name,
          email: data.email,
          passwordHash: await bcrypt.hash(data.password, 12),
        },
        select: safeUser,
      });
      await createSession(user.id);
      await audit(user.id, 'REGISTER', 'users', user.id);
      return ok(user, 201);
    }
    if (p === 'auth/login' && method === 'POST') {
      const data = loginSchema.parse(await jsonBody(req));
      await rateLimit(`login:${hashToken(data.email)}`, 12, 600000);
      const user = await db.user.findUnique({ where: { email: data.email } });
      const valid = await bcrypt.compare(
        data.password,
        user?.passwordHash || '$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW',
      );
      assert(user?.active && !user.deletedAt && valid, 'Email hoặc mật khẩu chưa đúng.', 401);
      await createSession(user.id);
      await audit(user.id, 'LOGIN', 'users', user.id);
      return ok(await db.user.findUnique({ where: { id: user.id }, select: safeUser }));
    }
    if (p === 'auth/me' && method === 'GET') return ok(await currentUser());
    if (p === 'auth/logout' && method === 'POST') {
      await logout();
      return ok({ success: true });
    }
    if (p === 'home' && method === 'GET') return ok(await homeData());
    if (p === 'movies' && method === 'GET') return ok(await movies(query));
    if (segments[0] === 'movies' && segments.length === 2 && method === 'GET')
      return ok(await movieDetail(segments[1]));
    if (p === 'genres' && method === 'GET')
      return ok(await db.genre.findMany({ orderBy: { name: 'asc' } }));
    if (p === 'cinemas' && method === 'GET')
      return ok(
        await db.cinema.findMany({
          where: { active: true, deletedAt: null },
          include: {
            rooms: { where: { active: true }, include: { _count: { select: { seats: true } } } },
          },
        }),
      );
    if (p === 'showtimes' && method === 'GET') return ok(await showtimes(query));
    if (segments[0] === 'showtimes' && segments[2] === 'seats' && method === 'GET')
      return ok(await getSeats(segments[1], (await currentUser())?.id));
    if (p === 'combos' && method === 'GET')
      return ok(await db.combo.findMany({ where: { active: true }, orderBy: { price: 'asc' } }));
    if (p === 'promotions' && method === 'GET')
      return ok(
        await db.promotion.findMany({
          where: { active: true, startsAt: { lte: new Date() }, endsAt: { gt: new Date() } },
        }),
      );
    if (p === 'settings' && method === 'GET')
      return ok(
        await db.setting.findMany({
          where: {
            key: {
              in: [
                'site_name',
                'support_email',
                'support_phone',
                'footer_address',
                'news_1',
                'news_2',
                'news_3',
              ],
            },
          },
        }),
      );
    if (p === 'payment-methods' && method === 'GET')
      return ok({
        mock: mockEnabled(),
        vietqr: await bankTransferEnabled(),
        vnpay: !!(process.env.VNPAY_TMN_CODE && process.env.VNPAY_HASH_SECRET),
        momo: !!(
          process.env.MOMO_PARTNER_CODE &&
          process.env.MOMO_ACCESS_KEY &&
          process.env.MOMO_SECRET_KEY
        ),
      });
    if (p === 'payments/vnpay/ipn' && method === 'GET') {
      await settlePayment(verifyVnpay(Object.fromEntries(query)), 'vnpay');
      return ok({ RspCode: '00', Message: 'Confirm Success' });
    }
    if (p === 'payments/momo/ipn' && method === 'POST') {
      await settlePayment(verifyMomo(await jsonBody(req)), 'momo');
      return ok({ resultCode: 0, message: 'OK' });
    }
    const user = await requireUser();
    await rateLimit(`api:${user.id}`, 240, 60000);
    if (p === 'account' && method === 'GET') {
      await synchronizeExpiredBookings(user.id);
      const [bookings, favorites, notifications, loyalty] = await Promise.all([
        db.booking.findMany({
          where: { userId: user.id },
          include: bookingInclude,
          orderBy: { createdAt: 'desc' },
          take: 100,
        }),
        db.favorite.findMany({
          where: { userId: user.id },
          include: {
            movie: {
              include: {
                genres: { include: { genre: true } },
                reviews: { where: { visible: true }, select: { rating: true } },
                _count: { select: { favorites: true } },
              },
            },
          },
        }),
        db.notification.findMany({
          where: { userId: user.id },
          take: 50,
          orderBy: { createdAt: 'desc' },
        }),
        db.loyaltyTransaction.findMany({
          where: { userId: user.id },
          take: 50,
          orderBy: { createdAt: 'desc' },
        }),
      ]);
      return ok({ user, bookings, favorites, notifications, loyalty });
    }
    if (p === 'account' && method === 'PATCH')
      return ok(
        await db.user.update({
          where: { id: user.id },
          data: profileSchema.parse(await jsonBody(req)),
          select: safeUser,
        }),
      );
    if (p === 'account/password' && method === 'POST') {
      const data = z
        .object({ currentPassword: z.string().min(1).max(72), password })
        .parse(await jsonBody(req));
      await rateLimit(`password:${user.id}`, 5, 600000);
      const account = await db.user.findUniqueOrThrow({ where: { id: user.id } });
      assert(
        await bcrypt.compare(data.currentPassword, account.passwordHash),
        'Mật khẩu hiện tại chưa đúng.',
      );
      await transaction(async (tx) => {
        await tx.user.update({
          where: { id: user.id },
          data: { passwordHash: await bcrypt.hash(data.password, 12) },
        });
        await tx.session.deleteMany({ where: { userId: user.id } });
      });
      await logout();
      return ok({ success: true });
    }
    if (p === 'notifications/read' && method === 'POST') {
      await db.notification.updateMany({
        where: { userId: user.id, readAt: null },
        data: { readAt: new Date() },
      });
      return ok({ success: true });
    }
    if (p === 'favorites' && method === 'GET')
      return ok(
        await db.favorite.findMany({ where: { userId: user.id }, select: { movieId: true } }),
      );
    if (
      segments[0] === 'favorites' &&
      segments.length === 2 &&
      ['POST', 'DELETE'].includes(method)
    ) {
      const movieId = segments[1];
      assert(
        await db.movie.findFirst({ where: { id: movieId, deletedAt: null } }),
        'Phim không tồn tại.',
        404,
      );
      if (method === 'POST')
        await db.favorite.upsert({
          where: { userId_movieId: { userId: user.id, movieId } },
          create: { userId: user.id, movieId },
          update: {},
        });
      else await db.favorite.deleteMany({ where: { userId: user.id, movieId } });
      return ok({ favorite: method === 'POST' });
    }
    if (segments[0] === 'movies' && segments[2] === 'reviews' && method === 'POST') {
      const data = reviewSchema.parse(await jsonBody(req));
      const movieId = segments[1];
      assert(
        (await db.booking.count({
          where: {
            userId: user.id,
            status: 'PAID',
            showtime: { movieId, startsAt: { lt: new Date() } },
          },
        })) > 0,
        'Bạn cần có vé đã thanh toán của phim đã chiếu để đánh giá.',
        403,
      );
      return ok(
        await db.review.upsert({
          where: { movieId_userId: { movieId, userId: user.id } },
          create: { ...data, movieId, userId: user.id },
          update: { ...data, visible: true },
        }),
        201,
      );
    }
    if (p === 'seat-holds' && method === 'POST') {
      await rateLimit(`holds:${user.id}`, 20, 60000);
      return ok(await createHold(user.id, holdSchema.parse(await jsonBody(req))), 201);
    }
    if (segments[0] === 'seat-holds' && segments.length === 2 && method === 'DELETE')
      return ok(await releaseHold(user.id, segments[1]));
    if (p === 'bookings' && method === 'POST')
      return ok(await createBooking(user.id, bookingSchema.parse(await jsonBody(req))), 201);
    if (p === 'bookings' && method === 'GET') {
      return ok(await listBookingHistory(user.id, query));
    }
    if (segments[0] === 'bookings' && segments.length === 2 && method === 'GET') {
      await synchronizeExpiredBookings(user.id, segments[1]);
      const booking = await db.booking.findFirst({
        where: { id: segments[1], userId: user.id },
        include: bookingInclude,
      });
      assert(booking, 'Không tìm thấy đơn đặt vé.', 404);
      return ok(booking);
    }
    if (segments[0] === 'bookings' && segments[2] === 'cancel' && method === 'POST')
      return ok(await cancelBooking(user.id, segments[1]));
    if (p === 'payments' && method === 'POST') {
      const data = z
        .object({ bookingId: z.string(), provider: z.enum(['mock', 'vnpay', 'momo', 'vietqr']) })
        .parse(await jsonBody(req));
      return ok(await startPayment(user.id, data.bookingId, data.provider), 201);
    }
    if (segments[0] === 'payments' && segments[2] === 'simulate' && method === 'POST') {
      assert(mockEnabled(), 'Giả lập thanh toán bị tắt.', 403);
      const data = z.object({ outcome: z.enum(['success', 'failure']) }).parse(await jsonBody(req));
      const payment = await db.payment.findUnique({
        where: { id: segments[1] },
        include: { booking: true },
      });
      assert(
        payment && payment.provider === 'mock' && payment.booking.userId === user.id,
        'Không tìm thấy giao dịch.',
        404,
      );
      return ok(
        await settlePayment(
          {
            transactionId: payment.transactionId,
            amount: payment.amount,
            success: data.outcome === 'success',
            reference: `mock:${payment.transactionId}`,
          },
          'mock',
        ),
      );
    }
    if (segments[0] === 'payments' && segments.length === 2 && method === 'GET') {
      return ok(await getPayment(user.id, segments[1]));
    }
    if (
      segments[0] === 'payments' &&
      segments.length === 3 &&
      method === 'POST' &&
      ['declare', 'receipts'].includes(segments[2])
    ) {
      await rateLimit(`bank-submit:${user.id}`, 20, 60000);
      if (segments[2] === 'declare') return ok(await submitTransfer(user.id, segments[1]));
      // Check ownership before reading/storing an upload.
      assert(
        await db.payment.findFirst({
          where: { id: segments[1], provider: 'vietqr', booking: { userId: user.id } },
        }),
        'Không tìm thấy giao dịch.',
        404,
      );
      const image = await storePaymentImage(req, true);
      try {
        return ok(
          await submitTransfer(user.id, segments[1], {
            filename: image.filename,
            mimeType: image.mimeType,
            size: image.size,
          }),
          201,
        );
      } catch (e) {
        await image.cleanup();
        throw e;
      }
    }
    if (segments[0] === 'payment-receipts' && segments.length === 2 && method === 'GET') {
      const receipt = await db.paymentReceipt.findFirst({
        where: {
          id: segments[1],
          ...(user.role === 'ADMIN' ? {} : { payment: { booking: { userId: user.id } } }),
        },
      });
      assert(receipt, 'Không tìm thấy biên lai.', 404);
      const bytes = await readFile(path.join(receiptDirectory(), receipt.filename)).catch(
        () => null,
      );
      assert(bytes, 'Không tìm thấy ảnh biên lai.', 404);
      return new NextResponse(bytes, {
        headers: {
          'Content-Type': receipt.mimeType,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; sandbox",
        },
      });
    }
    if (segments[0] === 'tickets' && segments.length >= 2 && method === 'GET') {
      const ticket = await ticketData(segments[1], user.id, user.role);
      if (segments[2] === 'download') {
        const qr = await QRCode.toString(ticket.qrPayload, { type: 'svg', margin: 2, width: 300 });
        const esc = (v: string) =>
          v.replace(
            /[<>&"']/g,
            (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!,
          );
        const lines = [
          ticket.showtime.movie.title,
          ticket.showtime.room.cinema.name + ' • ' + ticket.showtime.room.name,
          ticket.showtime.startsAt.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
          'Ghế: ' + ticket.items.map((v) => v.seat.row + v.seat.number).join(', '),
          'Combo: ' +
            (ticket.combos.map((v) => v.combo.name + ' × ' + v.quantity).join(', ') || 'Không có'),
          'Tổng: ' + ticket.total.toLocaleString('vi-VN') + ' VNĐ',
          'Trạng thái: ' + ticket.ticket!.status,
          ticket.ticket!.code,
        ];
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="880"><rect width="760" height="880" fill="#fff"/><text x="50" y="70" fill="#E50914" font-size="36" font-family="Arial" font-weight="bold">CINESTAR · VÉ ĐIỆN TỬ</text>${lines.map((line, i) => `<text x="50" y="${130 + i * 44}" font-size="${i === 0 ? 25 : 18}" font-family="Arial">${esc(line)}</text>`).join('')}<image x="230" y="490" width="300" height="300" href="data:image/svg+xml;base64,${Buffer.from(qr).toString('base64')}"/><text x="110" y="840" font-size="16" font-family="Arial">Xuất trình mã QR tại rạp. Mỗi vé chỉ được check-in một lần.</text></svg>`;
        return new NextResponse(svg, {
          headers: {
            'Content-Type': 'image/svg+xml; charset=utf-8',
            'Content-Disposition': `attachment; filename="${ticket.code}.svg"`,
            'Cache-Control': 'private, no-store',
          },
        });
      }
      return ok(ticket);
    }
    if (p === 'uploads' && method === 'POST') {
      assert(
        Number(req.headers.get('content-length') || 0) <= 4 * 1024 * 1024,
        'Ảnh tối đa 3 MB.',
        413,
      );
      const form = await req.formData();
      const file = form.get('file');
      assert(
        file instanceof File && file.size > 0 && file.size <= 3 * 1024 * 1024,
        'Ảnh tối đa 3 MB.',
      );
      const bytes = Buffer.from(await file.arrayBuffer());
      let ext = '';
      if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ext = 'png';
      else if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) ext = 'jpg';
      else if (
        bytes.toString('ascii', 0, 4) === 'RIFF' &&
        bytes.toString('ascii', 8, 12) === 'WEBP'
      )
        ext = 'webp';
      assert(ext, 'Chỉ hỗ trợ ảnh PNG, JPEG hoặc WebP.');
      const dir = path.resolve(process.env.UPLOAD_DIR || 'storage/uploads');
      await mkdir(dir, { recursive: true });
      const name = `${randomUUID()}.${ext}`;
      await writeFile(path.join(dir, name), bytes, { flag: 'wx' });
      return ok({ url: `/uploads/${name}` }, 201);
    }
    if (segments[0] === 'staff') {
      assert(['STAFF', 'ADMIN'].includes(user.role), 'Bạn không có quyền nhân viên.', 403);
      if (p === 'staff/check-in' && method === 'POST') {
        await rateLimit(`checkin:${user.id}`, 40, 60000);
        const data = z.object({ payload: z.string().min(20).max(300) }).parse(await jsonBody(req));
        return ok(await checkIn(user, data.payload));
      }
      if (p === 'staff/bookings' && method === 'GET') {
        const { q, page, limit } = querySchema.parse(Object.fromEntries(query));
        const assignments = await db.cinemaStaff.findMany({ where: { userId: user.id } });
        const where = {
          ...(user.role === 'STAFF'
            ? { showtime: { room: { cinemaId: { in: assignments.map((a) => a.cinemaId) } } } }
            : {}),
          ...(q
            ? {
                OR: [
                  { code: { contains: q } },
                  { ticket: { code: { contains: q } } },
                  { user: { email: { contains: q } } },
                ],
              }
            : {}),
        };
        return ok({
          items: await db.booking.findMany({
            where,
            include: {
              ...bookingInclude,
              user: { select: { name: true, email: true, phone: true } },
            },
            orderBy: { createdAt: 'desc' },
            skip: (page - 1) * limit,
            take: limit,
          }),
          total: await db.booking.count({ where }),
          page,
          limit,
        });
      }
      if (p === 'staff/cinemas' && method === 'GET')
        return ok(
          await db.cinema.findMany({
            where: user.role === 'ADMIN' ? {} : { staff: { some: { userId: user.id } } },
            include: {
              rooms: { include: { _count: { select: { seats: true, showtimes: true } } } },
            },
          }),
        );
      if (p === 'staff/support' && method === 'POST') {
        const data = z
          .object({ bookingId: z.string(), message: z.string().trim().min(5).max(2000) })
          .parse(await jsonBody(req));
        const booking = await db.booking.findUnique({
          where: { id: data.bookingId },
          include: { showtime: { include: { room: true } } },
        });
        assert(booking, 'Không tìm thấy đơn.', 404);
        if (user.role === 'STAFF')
          assert(
            await db.cinemaStaff.findUnique({
              where: {
                cinemaId_userId: { cinemaId: booking.showtime.room.cinemaId, userId: user.id },
              },
            }),
            'Không thuộc rạp được phân công.',
            403,
          );
        await db.notification.create({
          data: {
            userId: booking.userId,
            title: `Hỗ trợ đơn ${booking.code}`,
            content: data.message,
          },
        });
        await audit(user.id, 'SUPPORT', 'bookings', booking.id);
        return ok({ success: true });
      }
    }
    if (segments[0] === 'admin') {
      assert(user.role === 'ADMIN', 'Bạn không có quyền quản trị.', 403);
      if (p === 'admin/showtime-automation' && method === 'GET')
        return ok(await getShowtimeAutomation(user.id));
      if (p === 'admin/showtime-automation' && method === 'PATCH')
        return ok(await saveShowtimeAutomation(user.id, await jsonBody(req)));
      if (p === 'admin/showtime-automation/generate' && method === 'POST') {
        await rateLimit(`ai-schedule:${user.id}`, 3, 3600000);
        const data = z.object({ revision: z.number().int().min(0) }).parse(await jsonBody(req));
        return ok(await generateShowtimeProposals(user.id, data.revision));
      }
      if (segments[1] === 'showtime-proposals' && segments.length === 4 && method === 'POST') {
        if (segments[3] === 'approve')
          return ok(await approveShowtimeProposal(user.id, segments[2]));
        if (segments[3] === 'reject') {
          const data = z
            .object({ note: z.string().trim().min(5).max(500) })
            .parse(await jsonBody(req));
          return ok(await rejectShowtimeProposal(user.id, segments[2], data.note));
        }
      }
      if (p === 'admin/payment-settings' && method === 'GET')
        return ok(await db.paymentSettings.findUnique({ where: { id: 'bank_transfer' } }));
      if (p === 'admin/payment-settings' && method === 'PATCH')
        return ok(await savePaymentSettings(user.id, await jsonBody(req)));
      if (p === 'admin/payment-settings/qr' && method === 'POST') {
        const image = await storePaymentImage(req, false);
        return ok({ url: `/uploads/${image.filename}` }, 201);
      }
      if (p === 'admin/bank-transfers' && method === 'GET') {
        const expired = await db.payment.findMany({
          where: {
            provider: 'vietqr',
            status: 'PENDING',
            booking: { expiresAt: { lte: new Date() } },
          },
          select: { booking: { select: { showtimeId: true } } },
          take: 100,
        });
        for (const showtimeId of new Set(expired.map((p) => p.booking.showtimeId))) {
          await transaction(async (tx) => {
            await lockShowtime(tx, showtimeId);
            await expireHolds(tx, showtimeId);
          });
        }
        const { q, page, limit } = querySchema.parse(Object.fromEntries(query));
        const status = z
          .enum(['PENDING', 'SUCCEEDED', 'FAILED', 'EXPIRED', 'REFUND_PENDING', 'REFUNDED', 'ALL'])
          .parse(query.get('status') || 'PENDING');
        const where = {
          provider: 'vietqr',
          ...(status === 'ALL' ? {} : { status }),
          ...(q
            ? { OR: [{ transactionId: { contains: q } }, { booking: { code: { contains: q } } }] }
            : {}),
        };
        return ok({
          items: await db.payment.findMany({
            where,
            include: {
              ...bankInclude,
              booking: {
                include: { ...bookingInclude, user: { select: { name: true, email: true } } },
              },
            },
            orderBy: { createdAt: 'desc' },
            take: limit,
            skip: (page - 1) * limit,
          }),
          total: await db.payment.count({ where }),
          page,
          limit,
        });
      }
      if (
        segments[1] === 'bank-transfers' &&
        segments[3] === 'review' &&
        segments.length === 4 &&
        method === 'POST'
      ) {
        const data = reviewBankSchema.parse(await jsonBody(req));
        const p = await db.payment.findFirst({
          where: { id: segments[2], provider: 'vietqr' },
          include: { bankTransfer: true },
        });
        assert(p?.bankTransfer, 'Không tìm thấy giao dịch.', 404);
        return ok(
          await settlePayment(
            {
              transactionId: p.transactionId,
              amount: data.outcome === 'confirm' ? data.amount : p.amount,
              success: data.outcome === 'confirm',
              reference:
                data.outcome === 'confirm'
                  ? `bank:${p.bankTransfer.bankBin}:${data.bankReference}`
                  : `bank:rejected:${p.id}`,
            },
            'vietqr',
            { adminId: user.id, note: data.note },
          ),
        );
      }
      if (p === 'admin/meta' && method === 'GET') return ok(adminMeta());
      if (p === 'admin/dashboard' && method === 'GET') return ok(await dashboard());
      if (p === 'admin/reports' && method === 'GET') {
        const from = query.get('from'),
          to = query.get('to');
        assert(
          (!from || /^\d{4}-\d{2}-\d{2}$/.test(from)) && (!to || /^\d{4}-\d{2}-\d{2}$/.test(to)),
          'Ngày không hợp lệ.',
        );
        const rows = await db.payment.findMany({
          where: {
            ...(from || to
              ? {
                  createdAt: {
                    ...(from ? { gte: new Date(from + 'T00:00:00+07:00') } : {}),
                    ...(to ? { lte: new Date(to + 'T23:59:59+07:00') } : {}),
                  },
                }
              : {}),
          },
          include: {
            booking: {
              include: {
                user: { select: { email: true } },
                showtime: { include: { movie: true, room: { include: { cinema: true } } } },
              },
            },
          },
          take: 10000,
          orderBy: { createdAt: 'desc' },
        });
        const cell = (v: unknown) =>
          '"' +
          String(v ?? '')
            .replace(/^[=+@-]/, "'")
            .replace(/"/g, '""') +
          '"';
        const csv =
          '\uFEFF' +
          [
            [
              'Mã giao dịch',
              'Mã đơn',
              'Khách hàng',
              'Phim',
              'Rạp',
              'Số tiền VNĐ',
              'Trạng thái',
              'Thời gian',
            ],
            ...rows.map((p) => [
              p.transactionId,
              p.booking.code,
              p.booking.user.email,
              p.booking.showtime.movie.title,
              p.booking.showtime.room.cinema.name,
              p.amount,
              p.status,
              p.createdAt.toISOString(),
            ]),
          ]
            .map((r) => r.map(cell).join(','))
            .join('\r\n');
        await audit(user.id, 'EXPORT_CSV', 'payments');
        return new NextResponse(csv, {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="cinestar-doanh-thu.csv"',
            'Cache-Control': 'private, no-store',
          },
        });
      }
      if (segments[1] === 'refunds' && segments[3] === 'reconcile' && method === 'POST') {
        const data = z.object({ reference: z.string().min(5).max(100) }).parse(await jsonBody(req));
        const refund = await transaction(async (tx) => {
          const r = await tx.refund.findUnique({
            where: { id: segments[2] },
            include: { payment: true },
          });
          assert(r, 'Không tìm thấy yêu cầu hoàn tiền.', 404);
          await tx.$queryRaw`SELECT id FROM payments WHERE id = ${r.paymentId} FOR UPDATE`;
          const fresh = await tx.refund.findUniqueOrThrow({ where: { id: r.id } });
          assert(fresh.status === 'PENDING', 'Yêu cầu đã được đối soát.', 409);
          await tx.payment.update({ where: { id: r.paymentId }, data: { status: 'REFUNDED' } });
          await tx.auditLog.createMany({
            data: [
              { userId: user.id, action: 'REFUND_RECONCILED', entity: 'refunds', entityId: r.id },
              {
                userId: user.id,
                action: 'PAYMENT_REFUNDED',
                entity: 'payments',
                entityId: r.paymentId,
              },
            ],
          });
          return tx.refund.update({
            where: { id: r.id },
            data: { status: 'COMPLETED', reason: r.reason + ` | Đối soát: ${data.reference}` },
          });
        });
        return ok(refund);
      }
      const key = segments[1],
        id = segments[2];
      if (method === 'GET') return ok(await listAdmin(key, query, id));
      if (method === 'POST' && !id)
        return ok(await saveAdmin(key, await jsonBody(req), user.id), 201);
      if (method === 'PATCH' && id)
        return ok(await saveAdmin(key, await jsonBody(req), user.id, id));
      if (method === 'DELETE' && id) return ok(await deleteAdmin(key, id, user.id));
    }
    throw new AppError(404, 'API không tồn tại.');
  } catch (error) {
    return handleError(error);
  }
}
export { handler as GET, handler as POST, handler as PATCH, handler as DELETE };
