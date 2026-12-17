import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { assert } from '@/lib/errors';
import { bookingInclude, uniqueCode } from './booking';
import { closePendingPayments, expireHolds, lockShowtime, transaction } from './transactions';
import { bankSnapshot } from './bank-transfer';
export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function ticketPayload(code: string) {
  const secret = process.env.TICKET_SECRET;
  assert(secret && secret.length >= 32, 'TICKET_SECRET chưa được cấu hình.', 503);
  return `${code}.${createHmac('sha256', secret).update(code).digest('hex')}`;
}
export function verifyTicketPayload(payload: string) {
  const [code, signature] = payload.split('.');
  assert(code && signature && safeEqual(ticketPayload(code), payload), 'Mã QR không hợp lệ.', 400);
  return code;
}
export const mockEnabled = () =>
  process.env.NODE_ENV !== 'production' && process.env.MOCK_PAYMENT_ENABLED === 'true';
export async function startPayment(userId: string, bookingId: string, provider: string) {
  const pre = await db.booking.findUnique({ where: { id: bookingId } });
  assert(pre && pre.userId === userId, 'Không tìm thấy đơn đặt vé.', 404);
  assert(['mock', 'vnpay', 'momo', 'vietqr'].includes(provider), 'Phương thức không hợp lệ.');
  if (provider === 'mock')
    assert(mockEnabled(), 'Thanh toán giả lập chỉ dành cho môi trường phát triển.', 403);
  if (provider === 'vnpay')
    assert(
      process.env.VNPAY_TMN_CODE && process.env.VNPAY_HASH_SECRET,
      'VNPay Sandbox chưa được cấu hình.',
      503,
    );
  if (provider === 'momo')
    assert(
      process.env.MOMO_PARTNER_CODE && process.env.MOMO_ACCESS_KEY && process.env.MOMO_SECRET_KEY,
      'MoMo Sandbox chưa được cấu hình.',
      503,
    );
  const payment = await transaction(async (tx) => {
    await lockShowtime(tx, pre.showtimeId);
    await expireHolds(tx, pre.showtimeId);
    const b = await tx.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: { hold: true },
    });
    assert(
      b.status === 'PENDING' && b.hold.status === 'ACTIVE' && b.expiresAt > new Date(),
      'Đơn đặt vé đã hết hạn hoặc đã được xử lý.',
      409,
    );
    const active = await tx.payment.findFirst({ where: { bookingId, status: 'PENDING' } });
    if (active) {
      assert(
        active.provider === provider,
        'Đơn đã có giao dịch đang chờ. Hãy hoàn tất hoặc hủy đơn.',
        409,
      );
      return active;
    }
    const transactionId = uniqueCode('PAY');
    const snapshot =
      provider === 'vietqr' ? await bankSnapshot(tx, b.code, transactionId, b.total) : null;
    const created = await tx.payment.create({
      data: {
        bookingId,
        provider,
        transactionId,
        amount: b.total,
        ...(snapshot ? { bankTransfer: { create: snapshot } } : {}),
      },
    });
    await tx.auditLog.create({
      data: { userId, action: 'PAYMENT_CREATED', entity: 'payments', entityId: created.id },
    });
    return created;
  });
  const app = process.env.APP_URL || 'http://localhost:2006';
  if (provider === 'mock' || provider === 'vietqr')
    return { payment, url: `/payment/${payment.id}` };
  if (provider === 'vnpay') {
    const params = {
      vnp_Version: '2.1.0',
      vnp_Command: 'pay',
      vnp_TmnCode: process.env.VNPAY_TMN_CODE!,
      vnp_Amount: String(payment.amount * 100),
      vnp_CurrCode: 'VND',
      vnp_TxnRef: payment.transactionId,
      vnp_OrderInfo: `CineStar ${pre.code}`,
      vnp_OrderType: 'other',
      vnp_Locale: 'vn',
      vnp_ReturnUrl: `${app}/payment/return?bookingId=${bookingId}`,
      vnp_IpAddr: '127.0.0.1',
      vnp_CreateDate: vnpDate(new Date()),
      vnp_ExpireDate: vnpDate(pre.expiresAt),
    };
    const query = sortedQuery(params);
    const signature = createHmac('sha512', process.env.VNPAY_HASH_SECRET!)
      .update(query)
      .digest('hex');
    return {
      payment,
      url: `https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?${query}&vnp_SecureHash=${signature}`,
    };
  }
  const body = {
    partnerCode: process.env.MOMO_PARTNER_CODE!,
    requestId: payment.transactionId,
    amount: payment.amount,
    orderId: payment.transactionId,
    orderInfo: `CineStar ${pre.code}`,
    redirectUrl: `${app}/payment/return?bookingId=${bookingId}`,
    ipnUrl: `${app}/api/payments/momo/ipn`,
    requestType: 'captureWallet',
    extraData: '',
    lang: 'vi',
    autoCapture: true,
  };
  const raw = `accessKey=${process.env.MOMO_ACCESS_KEY}&amount=${body.amount}&extraData=&ipnUrl=${body.ipnUrl}&orderId=${body.orderId}&orderInfo=${body.orderInfo}&partnerCode=${body.partnerCode}&redirectUrl=${body.redirectUrl}&requestId=${body.requestId}&requestType=${body.requestType}`;
  const signature = createHmac('sha256', process.env.MOMO_SECRET_KEY!).update(raw).digest('hex');
  const res = await fetch('https://test-payment.momo.vn/v2/gateway/api/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, signature }),
    signal: AbortSignal.timeout(15000),
  });
  const result = await res.json();
  assert(
    result.resultCode === 0 &&
      typeof result.payUrl === 'string' &&
      new URL(result.payUrl).hostname === 'test-payment.momo.vn',
    'Không thể khởi tạo MoMo Sandbox.',
    502,
  );
  return { payment, url: result.payUrl as string };
}
export function sortedQuery(params: Record<string, string>) {
  return Object.keys(params)
    .sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(params[k]).replace(/%20/g, '+')}`)
    .join('&');
}
function vnpDate(date: Date) {
  const p = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const g = (k: string) => p.find((v) => v.type === k)!.value;
  return `${g('year')}${g('month')}${g('day')}${g('hour')}${g('minute')}${g('second')}`;
}
export function verifyVnpay(params: Record<string, string>) {
  assert(process.env.VNPAY_HASH_SECRET && process.env.VNPAY_TMN_CODE, 'VNPay chưa cấu hình.', 503);
  const { vnp_SecureHash: signature, vnp_SecureHashType: unused, ...signed } = params;
  void unused;
  assert(
    signature &&
      safeEqual(
        createHmac('sha512', process.env.VNPAY_HASH_SECRET)
          .update(sortedQuery(signed))
          .digest('hex'),
        signature,
      ),
    'Chữ ký VNPay không hợp lệ.',
    400,
  );
  assert(params.vnp_TmnCode === process.env.VNPAY_TMN_CODE, 'Merchant không hợp lệ.');
  return {
    transactionId: params.vnp_TxnRef,
    amount: Number(params.vnp_Amount) / 100,
    success: params.vnp_ResponseCode === '00' && params.vnp_TransactionStatus === '00',
    reference:
      params.vnp_ResponseCode === '00' && params.vnp_TransactionStatus === '00'
        ? `vnpay:${params.vnp_TransactionNo}`
        : `vnpay:failed:${params.vnp_TxnRef}`,
  };
}
export function verifyMomo(params: Record<string, string | number>) {
  assert(process.env.MOMO_SECRET_KEY && process.env.MOMO_ACCESS_KEY, 'MoMo chưa cấu hình.', 503);
  const keys = [
    'amount',
    'extraData',
    'message',
    'orderId',
    'orderInfo',
    'orderType',
    'partnerCode',
    'payType',
    'requestId',
    'responseTime',
    'resultCode',
    'transId',
  ];
  const raw =
    `accessKey=${process.env.MOMO_ACCESS_KEY}&` +
    keys.map((k) => `${k}=${params[k] ?? ''}`).join('&');
  const signature = createHmac('sha256', process.env.MOMO_SECRET_KEY).update(raw).digest('hex');
  assert(
    typeof params.signature === 'string' && safeEqual(signature, params.signature),
    'Chữ ký MoMo không hợp lệ.',
  );
  assert(params.partnerCode === process.env.MOMO_PARTNER_CODE, 'Merchant không hợp lệ.');
  return {
    transactionId: String(params.orderId),
    amount: Number(params.amount),
    success: Number(params.resultCode) === 0,
    reference:
      Number(params.resultCode) === 0 ? `momo:${params.transId}` : `momo:failed:${params.orderId}`,
  };
}
class TicketIssuanceError extends Error {}
export async function settlePayment(
  input: { transactionId: string; amount: number; success: boolean; reference: string },
  expectedProvider: string,
  review?: { adminId: string; note: string },
) {
  const pre = await db.payment.findUnique({
    where: { transactionId: input.transactionId },
    include: { booking: true },
  });
  assert(pre && pre.provider === expectedProvider, 'Không tìm thấy giao dịch.', 404);
  const apply = async (tx: Prisma.TransactionClient, ticketFailure = false) => {
    await lockShowtime(tx, pre.booking.showtimeId);
    await expireHolds(tx, pre.booking.showtimeId);
    const p = await tx.payment.findUniqueOrThrow({
      where: { id: pre.id },
      include: { booking: { include: { hold: true, items: true } } },
    });
    if (expectedProvider === 'vietqr') {
      const actor = review && (await tx.user.findUnique({ where: { id: review.adminId } }));
      assert(
        actor && actor.role === 'ADMIN' && actor.active && !actor.deletedAt,
        'Chuyển khoản cần Admin xác nhận.',
        403,
      );
      assert(review && review.note.trim().length >= 5, 'Cần ghi chú đối soát.');
      assert(
        input.success
          ? /^bank:\d{6}:[A-Z0-9-]{3,80}$/.test(input.reference)
          : input.reference === `bank:rejected:${p.id}`,
        'Mã giao dịch ngân hàng không hợp lệ.',
      );
      const bank = await tx.bankTransfer.findUniqueOrThrow({ where: { paymentId: p.id } });
      if (input.success)
        assert(input.reference.startsWith(`bank:${bank.bankBin}:`), 'Ngân hàng không khớp.');
    }
    assert(
      Number.isSafeInteger(input.amount) && p.amount === input.amount,
      'Số tiền giao dịch không khớp.',
      400,
    );
    if (p.status !== 'PENDING' && !(input.success && ['EXPIRED', 'FAILED'].includes(p.status)))
      return { payment: p, duplicate: true, bookingId: p.bookingId };
    if (expectedProvider === 'vietqr' && review) {
      await tx.bankTransfer.update({
        where: { paymentId: p.id },
        data: {
          reviewedAt: new Date(),
          reviewedBy: review.adminId,
          reviewNote: review.note,
          reconciliationSource: 'MANUAL',
        },
      });
      await tx.auditLog.create({
        data: {
          userId: review.adminId,
          action: input.success ? 'BANK_PAYMENT_CONFIRMED' : 'BANK_PAYMENT_REJECTED',
          entity: 'payments',
          entityId: p.id,
        },
      });
    }
    if (!input.success) {
      const payment = await tx.payment.update({
        where: { id: p.id },
        data: { status: 'FAILED', providerReference: input.reference },
      });
      await tx.auditLog.create({
        data: {
          userId: p.booking.userId,
          action: 'PAYMENT_FAILED',
          entity: 'payments',
          entityId: p.id,
        },
      });
      return { payment, duplicate: false, bookingId: p.bookingId };
    }
    const b = p.booking;
    const count = await tx.showtimeSeat.count({
      where: { bookingId: b.id, holdId: b.holdId, status: 'HELD', expiresAt: { gt: new Date() } },
    });
    if (
      ticketFailure ||
      b.status !== 'PENDING' ||
      b.expiresAt <= new Date() ||
      b.hold.status !== 'ACTIVE' ||
      count !== b.items.length
    ) {
      const payment = await tx.payment.update({
        where: { id: p.id },
        data: { status: 'REFUND_PENDING', paidAt: new Date(), providerReference: input.reference },
      });
      if (b.status !== 'PAID')
        await tx.booking.update({ where: { id: b.id }, data: { status: 'REFUND_PENDING' } });
      if (b.status !== 'PAID') {
        await tx.showtimeSeat.updateMany({
          where: { bookingId: b.id, status: 'HELD' },
          data: { status: 'AVAILABLE', bookingId: null, holdId: null, expiresAt: null },
        });
        await tx.seatHold.updateMany({
          where: { id: b.holdId, status: 'ACTIVE' },
          data: { status: 'RELEASED' },
        });
        await closePendingPayments(tx, { id: b.id }, 'FAILED');
      }
      await tx.refund.create({
        data: {
          paymentId: p.id,
          amount: p.amount,
          reason: ticketFailure
            ? 'Đã nhận xác nhận thanh toán nhưng không thể phát hành vé; cần đối soát hoàn tiền.'
            : 'Đơn không còn đủ điều kiện phát hành vé; cần đối soát hoàn tiền.',
        },
      });
      await tx.notification.create({
        data: {
          userId: b.userId,
          title: 'Giao dịch cần đối soát',
          content: ticketFailure
            ? 'Đã nhận xác nhận thanh toán nhưng phát hành vé gặp lỗi. Ghế đã giải phóng; vui lòng liên hệ hỗ trợ để đối soát hoàn tiền. Không thanh toán lại đơn này.'
            : 'Đơn không còn đủ điều kiện giữ ghế. Nhân viên sẽ xử lý hoàn tiền, không phát hành vé.',
        },
      });
      await tx.auditLog.createMany({
        data: [
          ...(ticketFailure
            ? [
                {
                  userId: b.userId,
                  action: 'TICKET_ISSUANCE_FAILED',
                  entity: 'payments',
                  entityId: p.id,
                },
              ]
            : []),
          {
            userId: b.userId,
            action: 'PAYMENT_REFUND_PENDING',
            entity: 'payments',
            entityId: p.id,
          },
        ],
      });
      return { payment, duplicate: false, bookingId: b.id };
    }
    const payment = await tx.payment.update({
      where: { id: p.id },
      data: { status: 'SUCCEEDED', paidAt: new Date(), providerReference: input.reference },
    });
    await tx.booking.update({ where: { id: b.id }, data: { status: 'PAID' } });
    // A previously rejected bank attempt may be verified after a retry was opened.
    // Close the retry; any later real funds for it still follow the refund branch.
    await closePendingPayments(tx, { id: b.id }, 'FAILED');
    await tx.seatHold.update({ where: { id: b.holdId }, data: { status: 'CONSUMED' } });
    await tx.showtimeSeat.updateMany({
      where: { bookingId: b.id, status: 'HELD' },
      data: { status: 'BOOKED', expiresAt: null },
    });
    try {
      const code = uniqueCode('TKT');
      ticketPayload(code); // Check signing configuration before committing a usable ticket.
      await tx.ticket.create({ data: { bookingId: b.id, code } });
    } catch {
      // Roll back every sale/loyalty/promotion write before recording the real funds for refund.
      throw new TicketIssuanceError('Không thể phát hành vé.');
    }
    if (b.promotionId)
      await tx.promotionUsage.create({
        data: { promotionId: b.promotionId, userId: b.userId, bookingId: b.id },
      });
    const points = Math.floor(b.total / 1000);
    await tx.user.update({ where: { id: b.userId }, data: { points: { increment: points } } });
    await tx.loyaltyTransaction.create({
      data: { userId: b.userId, bookingId: b.id, points, reason: 'Tích điểm mua vé' },
    });
    await tx.notification.create({
      data: {
        userId: b.userId,
        title: 'Vé của bạn đã sẵn sàng!',
        content: `Đặt vé ${b.code} thành công. Bạn nhận thêm ${points} điểm thành viên.`,
      },
    });
    await tx.auditLog.create({
      data: { userId: b.userId, action: 'PAYMENT_SUCCEEDED', entity: 'payments', entityId: p.id },
    });
    return { payment, duplicate: false, bookingId: b.id };
  };
  let result;
  try {
    result = await transaction((tx) => apply(tx));
  } catch (error) {
    if (!(error instanceof TicketIssuanceError)) throw error;
    // Do not acknowledge a gateway if this durable compensation also fails: its retry is safe.
    // Re-read under the same lock in case another callback has already completed the booking.
    result = await transaction((tx) => apply(tx, true));
  }
  if (!result.duplicate && result.payment.status === 'SUCCEEDED') {
    // Lỗi SMTP không làm đảo ngược giao dịch tài chính đã commit.
    try {
      const { sendTicketEmail } = await import('./ticket');
      await sendTicketEmail(result.bookingId);
    } catch {
      console.error('[SMTP] Gửi vé chưa thành công; khách vẫn có thể tải trong tài khoản.');
    }
  }
  return result;
}
export async function checkIn(actor: { id: string; role: string }, payload: string) {
  assert(['ADMIN', 'STAFF'].includes(actor.role), 'Bạn không có quyền check-in.', 403);
  const code = verifyTicketPayload(payload);
  const pre = await db.ticket.findUnique({
    where: { code },
    include: { booking: { include: { showtime: { include: { room: true } } } } },
  });
  assert(pre, 'Không tìm thấy vé.', 404);
  if (actor.role !== 'ADMIN') {
    const assigned = await db.cinemaStaff.findUnique({
      where: {
        cinemaId_userId: { cinemaId: pre.booking.showtime.room.cinemaId, userId: actor.id },
      },
    });
    assert(assigned, 'Vé không thuộc rạp được phân công.', 403);
  }
  return transaction(async (tx) => {
    await lockShowtime(tx, pre.booking.showtimeId);
    const ticket = await tx.ticket.findUniqueOrThrow({
      where: { code },
      include: { booking: { include: bookingInclude } },
    });
    assert(
      ticket.status === 'VALID' && ticket.booking.status === 'PAID',
      'Vé đã được sử dụng hoặc đã hủy.',
      409,
    );
    const start = ticket.booking.showtime.startsAt.getTime();
    assert(
      Date.now() >= start - 2 * 3600000 && Date.now() <= start + 30 * 60000,
      'Chỉ check-in từ 2 giờ trước đến 30 phút sau giờ chiếu.',
    );
    const update = await tx.ticket.updateMany({
      where: { id: ticket.id, status: 'VALID' },
      data: { status: 'USED', checkedInAt: new Date(), checkedInBy: actor.id },
    });
    assert(update.count === 1, 'Vé đã được sử dụng.', 409);
    await tx.auditLog.create({
      data: { userId: actor.id, action: 'CHECK_IN', entity: 'tickets', entityId: ticket.id },
    });
    return { ...ticket, status: 'USED' };
  });
}
