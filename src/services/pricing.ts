import { assert } from '@/lib/errors';
export function discountFor(
  subtotal: number,
  promo: {
    type: string;
    value: number;
    maxDiscount: number;
    minSpend: number;
    startsAt: Date;
    endsAt: Date;
    active: boolean;
  },
  now = new Date(),
) {
  assert(
    promo.active && promo.startsAt <= now && promo.endsAt > now,
    'Mã khuyến mãi đã hết hạn hoặc chưa bắt đầu.',
  );
  assert(
    subtotal >= promo.minSpend,
    `Đơn hàng chưa đạt mức tối thiểu ${promo.minSpend.toLocaleString('vi-VN')}đ.`,
  );
  return Math.max(
    0,
    Math.min(
      subtotal,
      promo.maxDiscount,
      promo.type === 'PERCENT' ? Math.floor((subtotal * promo.value) / 100) : promo.value,
    ),
  );
}
export function seatPrice(base: number, surcharge: number) {
  return base + surcharge;
}
