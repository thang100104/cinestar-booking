import { describe, it, expect, vi } from 'vitest';
import { discountFor, seatPrice } from '@/services/pricing';
import { bookingSchema, holdSchema, registerSchema } from '@/validators';
import {
  safeEqual,
  ticketPayload,
  verifyTicketPayload,
  verifyVnpay,
  sortedQuery,
  verifyMomo,
  mockEnabled,
} from '@/services/payment';
import { createHmac } from 'node:crypto';
const promo = {
  type: 'PERCENT',
  value: 20,
  maxDiscount: 50000,
  minSpend: 100000,
  startsAt: new Date('2020-01-01'),
  endsAt: new Date('2099-01-01'),
  active: true,
};
describe('Giá và validation', () => {
  it('Tính phụ thu ghế bằng số nguyên VNĐ', () => {
    expect(seatPrice(95000, 25000)).toBe(120000);
  });
  it('Giảm phần trăm có trần', () => {
    expect(discountFor(150000, promo)).toBe(30000);
    expect(discountFor(500000, promo)).toBe(50000);
  });
  it('Không giảm vượt giá trị đơn', () => {
    expect(
      discountFor(100000, { ...promo, type: 'FIXED', value: 300000, maxDiscount: 400000 }),
    ).toBe(100000);
  });
  it('Từ chối đơn dưới tối thiểu, mã tắt và hết hạn', () => {
    expect(() => discountFor(50000, promo)).toThrow();
    expect(() => discountFor(150000, { ...promo, active: false })).toThrow();
    expect(() => discountFor(150000, { ...promo, endsAt: new Date('2020-01-02') })).toThrow();
  });
  it('Từ chối ghế hoặc combo trùng lặp', () => {
    expect(holdSchema.safeParse({ showtimeId: 'a', seatIds: ['x', 'x'] }).success).toBe(false);
    expect(
      bookingSchema.safeParse({
        holdId: 'a',
        combos: [
          { comboId: 'x', quantity: 1 },
          { comboId: 'x', quantity: 1 },
        ],
      }).success,
    ).toBe(false);
  });
  it('Đăng ký bắt buộc mật khẩu đủ dài', () => {
    expect(
      registerSchema.safeParse({ email: 'x@example.com', name: 'Test', password: 'short' }).success,
    ).toBe(false);
  });
});
describe('Chữ ký', () => {
  it('QR được ký và chống sửa đổi', () => {
    const p = ticketPayload('TKT-TEST');
    expect(verifyTicketPayload(p)).toBe('TKT-TEST');
    expect(() => verifyTicketPayload(p + 'a')).toThrow();
    expect(safeEqual('a', 'bb')).toBe(false);
  });
  it('VNPay kiểm tra checksum, merchant và số tiền', () => {
    process.env.VNPAY_HASH_SECRET = 'unit-test-secret';
    process.env.VNPAY_TMN_CODE = 'UNIT';
    const p = {
      vnp_TmnCode: 'UNIT',
      vnp_Amount: '25000000',
      vnp_TxnRef: 'PAY-TEST',
      vnp_ResponseCode: '00',
      vnp_TransactionStatus: '00',
      vnp_TransactionNo: '123',
    };
    const s = createHmac('sha512', process.env.VNPAY_HASH_SECRET)
      .update(sortedQuery(p))
      .digest('hex');
    expect(verifyVnpay({ ...p, vnp_SecureHash: s }).amount).toBe(250000);
    expect(() => verifyVnpay({ ...p, vnp_Amount: '1', vnp_SecureHash: s })).toThrow();
    delete process.env.VNPAY_HASH_SECRET;
    delete process.env.VNPAY_TMN_CODE;
  });
  it('MoMo từ chối chữ ký giả', () => {
    process.env.MOMO_SECRET_KEY = 'unit';
    process.env.MOMO_ACCESS_KEY = 'unit';
    expect(() => verifyMomo({ signature: 'invalid', amount: 1 })).toThrow();
    delete process.env.MOMO_SECRET_KEY;
    delete process.env.MOMO_ACCESS_KEY;
  });
});

describe('Cách ly thanh toán phát triển', () => {
  it('Production luôn vô hiệu hóa mock', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(mockEnabled()).toBe(false);
    vi.unstubAllEnvs();
  });
});

describe('Giới hạn bcrypt theo byte', () => {
  it('Không nhận mật khẩu Unicode vượt 72 byte để tránh cắt ngầm', () => {
    expect(
      registerSchema.safeParse({
        name: 'Test',
        email: 'unicode@test.local',
        password: '😀'.repeat(20),
      }).success,
    ).toBe(false);
  });
});
