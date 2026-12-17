import { z } from 'zod';
import QRCode from 'qrcode';
import { access } from 'node:fs/promises';
import path from 'node:path';
import type { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { assert } from '@/lib/errors';
import { vietQrPayload } from '@/lib/vietqr';
import { transaction, lockShowtime, expireHolds } from './transactions';
import { bookingInclude } from './booking';

export const paymentSettingsSchema = z
  .object({
    enabled: z.boolean(),
    bankBin: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'BIN gồm 6 chữ số.'),
    bankName: z.string().trim().min(2).max(150),
    accountNumber: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{1,19}$/, 'Tài khoản có 1–19 chữ hoặc số.'),
    accountName: z.string().trim().min(2).max(150),
    qrMode: z.enum(['DYNAMIC', 'STATIC']),
    staticQrUrl: z
      .string()
      .regex(/^\/uploads\/[a-f0-9-]{36}\.(png|jpg|webp)$/)
      .nullable(),
    instructions: z.string().trim().max(1000),
  })
  .strict()
  .refine((v) => v.qrMode !== 'STATIC' || !!v.staticQrUrl, 'Vui lòng tải ảnh QR cố định.');
export const reviewBankSchema = z.discriminatedUnion('outcome', [
  z
    .object({
      outcome: z.literal('confirm'),
      amount: z.number().int().positive(),
      bankReference: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z0-9-]{3,80}$/),
      note: z.string().trim().min(5).max(1000),
      verified: z.literal(true),
    })
    .strict(),
  z.object({ outcome: z.literal('reject'), note: z.string().trim().min(5).max(1000) }).strict(),
]);
export async function bankTransferEnabled() {
  return !!(await db.paymentSettings.findUnique({ where: { id: 'bank_transfer' } }))?.enabled;
}
export async function savePaymentSettings(adminId: string, input: unknown) {
  const data = paymentSettingsSchema.parse(input);
  if (data.staticQrUrl) {
    const exists = await access(
      path.join(
        path.resolve(process.env.UPLOAD_DIR || 'storage/uploads'),
        path.basename(data.staticQrUrl),
      ),
    )
      .then(() => true)
      .catch(() => false);
    assert(exists, 'Ảnh QR không tồn tại. Vui lòng tải lại.');
  }
  return transaction(async (tx) => {
    const actor = await tx.user.findUnique({ where: { id: adminId } });
    assert(
      actor?.role === 'ADMIN' && actor.active && !actor.deletedAt,
      'Bạn không có quyền quản trị.',
      403,
    );
    const settings = await tx.paymentSettings.upsert({
      where: { id: 'bank_transfer' },
      create: { id: 'bank_transfer', ...data },
      update: data,
    });
    // Do not copy beneficiary details or images into audit logs.
    await tx.auditLog.create({
      data: {
        userId: adminId,
        action: 'PAYMENT_SETTINGS_UPDATED',
        entity: 'payment_settings',
        entityId: settings.id,
      },
    });
    return settings;
  });
}
export const bankInclude = {
  bankTransfer: true,
  receipts: {
    select: { id: true, createdAt: true, size: true },
    orderBy: { createdAt: 'desc' as const },
  },
  booking: { include: bookingInclude },
};
export async function getPayment(userId: string, paymentId: string) {
  const pre = await db.payment.findFirst({
    where: { id: paymentId, booking: { userId } },
    include: { booking: true },
  });
  assert(pre, 'Không tìm thấy giao dịch.', 404);
  const p = await transaction(async (tx) => {
    await lockShowtime(tx, pre.booking.showtimeId);
    await expireHolds(tx, pre.booking.showtimeId);
    return tx.payment.findUniqueOrThrow({ where: { id: paymentId }, include: bankInclude });
  });
  const history = await db.auditLog.findMany({
    where: {
      OR: [
        { entity: 'payments', entityId: p.id },
        { entity: 'bookings', entityId: p.bookingId },
      ],
    },
    select: { id: true, action: true, createdAt: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  return {
    ...p,
    history,
    serverTime: new Date().toISOString(),
    qrImage: p.bankTransfer
      ? p.bankTransfer.qrMode === 'STATIC'
        ? p.bankTransfer.staticQrUrl
        : await QRCode.toDataURL(p.bankTransfer.qrPayload, {
            width: 360,
            margin: 4,
            errorCorrectionLevel: 'M',
          })
      : null,
  };
}
export async function submitTransfer(
  userId: string,
  paymentId: string,
  receipt?: { filename: string; mimeType: string; size: number },
) {
  const pre = await db.payment.findFirst({
    where: { id: paymentId, provider: 'vietqr', booking: { userId } },
    include: { booking: true },
  });
  assert(pre, 'Không tìm thấy giao dịch.', 404);
  return transaction(async (tx) => {
    await lockShowtime(tx, pre.booking.showtimeId);
    await expireHolds(tx, pre.booking.showtimeId);
    const p = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    assert(
      ['PENDING', 'EXPIRED', 'FAILED', 'REFUND_PENDING'].includes(p.status),
      'Giao dịch đã được xử lý.',
      409,
    );
    if (receipt) {
      assert(
        (await tx.paymentReceipt.count({ where: { paymentId } })) < 5,
        'Tối đa 5 ảnh biên lai cho mỗi giao dịch.',
        409,
      );
      await tx.paymentReceipt.create({ data: { paymentId, ...receipt } });
    }
    const b = await tx.bankTransfer.update({
      where: { paymentId },
      data: { submittedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        userId,
        action: receipt ? 'BANK_RECEIPT_SUBMITTED' : 'BANK_TRANSFER_DECLARED',
        entity: 'payments',
        entityId: paymentId,
      },
    });
    // A customer declaration is never a settlement. Keep financial status unchanged.
    return { status: p.status, submittedAt: b.submittedAt };
  });
}
export async function bankSnapshot(
  tx: Prisma.TransactionClient,
  bookingCode: string,
  transactionId: string,
  amount: number,
) {
  const settings = await tx.paymentSettings.findUnique({ where: { id: 'bank_transfer' } });
  assert(settings?.enabled, 'Chuyển khoản VietQR chưa được bật.', 503);
  const valid = paymentSettingsSchema.parse(
    settings && {
      enabled: settings.enabled,
      bankBin: settings.bankBin,
      bankName: settings.bankName,
      accountNumber: settings.accountNumber,
      accountName: settings.accountName,
      qrMode: settings.qrMode,
      staticQrUrl: settings.staticQrUrl,
      instructions: settings.instructions,
    },
  );
  // Attempt-specific reference includes order code; an old receipt cannot settle a retry.
  const content = (bookingCode + ' ' + transactionId).replace(/[^A-Za-z0-9 ]/g, '').toUpperCase();
  assert(content.length <= 50, 'Mã tham chiếu quá dài.');
  return {
    bankBin: valid.bankBin,
    bankName: valid.bankName,
    accountNumber: valid.accountNumber,
    accountName: valid.accountName,
    qrMode: valid.qrMode,
    staticQrUrl: valid.staticQrUrl,
    instructions: valid.instructions,
    transferContent: content,
    qrPayload: vietQrPayload(valid.bankBin, valid.accountNumber, amount, content),
  };
}

// Future server-only adapters must authenticate the raw webhook before producing this event.
// No SePay/payOS HTTP settlement endpoint is enabled until an adapter is configured/tested.
export interface VerifiedBankEvent {
  source: 'SEPAY' | 'PAYOS';
  externalId: string;
  bankBin: string;
  accountNumber: string;
  amount: number;
  transferContent: string;
  direction: 'IN';
}
export interface BankReconciliationAdapter {
  verify(request: Request): Promise<VerifiedBankEvent>;
}
