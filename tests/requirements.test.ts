import { describe, expect, it } from 'vitest';
import { modules } from '@/services/admin';
import {
  bookingHistoryQuerySchema,
  bookingSchema,
  holdSchema,
  movieSchema,
  querySchema,
  showtimeSchema,
} from '@/validators';
import { canSelectSeat, remainingHoldSeconds } from '@/lib/booking-state';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PaymentHistory } from '@/features/payment-history';

describe('FR01–FR06: validation cấu hình và truy vấn', () => {
  it('FR01: phim không nhận thời lượng, độ tuổi hoặc trailer sai', () => {
    const movie = {
      title: 'Test movie',
      englishTitle: 'Test',
      slug: 'test',
      description: 'Test description',
      poster: '/posters/movie-0.svg',
      backdrop: '/assets/orbit.jpg',
      duration: 120,
      ageRating: 'T13',
      country: 'VN',
      releaseDate: '2026-12-01',
      status: 'NOW_SHOWING',
    };
    expect(movieSchema.safeParse(movie).success).toBe(true);
    for (const invalid of [
      { duration: 0 },
      { ageRating: 'INVALID' },
      { trailer: 'https://evil.test' },
    ])
      expect(movieSchema.safeParse({ ...movie, ...invalid }).success).toBe(false);
  });
  it('FR02: giới hạn thời gian dọn phòng và bắt buộc rạp', () => {
    const room = {
      name: 'Room',
      cinemaId: 'cinema',
      format: '2D',
      cleaningMinutes: 20,
      active: true,
    };
    expect(modules.rooms.schema!.safeParse(room).success).toBe(true);
    expect(modules.rooms.schema!.safeParse({ ...room, cleaningMinutes: 0 }).success).toBe(false);
    expect(modules.rooms.schema!.safeParse({ ...room, cinemaId: '' }).success).toBe(false);
  });
  it('FR03: suất chiếu từ chối ngày và giá không hợp lệ', () => {
    const show = {
      movieId: 'movie',
      roomId: 'room',
      startsAt: '2026-12-02T12:00:00+07:00',
      basePrice: 75000,
    };
    expect(showtimeSchema.safeParse(show).success).toBe(true);
    expect(showtimeSchema.safeParse({ ...show, startsAt: 'invalid' }).success).toBe(false);
    expect(showtimeSchema.safeParse({ ...show, basePrice: 75000.5 }).success).toBe(false);
  });
  it('FR04: tọa độ sơ đồ ghế phải hợp lệ', () => {
    const seat = { roomId: 'room', seatTypeId: 'type', row: 'A', number: 1, active: true };
    expect(modules.seats.schema!.safeParse(seat).success).toBe(true);
    expect(modules.seats.schema!.safeParse({ ...seat, row: '<script>' }).success).toBe(false);
    expect(modules.seats.schema!.safeParse({ ...seat, number: 0 }).success).toBe(false);
  });
  it('FR05 FR06: chặn phân trang và chuỗi tìm kiếm quá giới hạn', () => {
    expect(querySchema.parse({ page: '2', limit: '10', q: 'Phim' }).page).toBe(2);
    for (const input of [{ page: 0 }, { limit: 10001 }, { q: 'a'.repeat(101) }])
      expect(querySchema.safeParse(input).success).toBe(false);
    expect(bookingHistoryQuerySchema.parse({ filter: 'pending' }).filter).toBe('pending');
    expect(bookingHistoryQuerySchema.safeParse({ filter: 'PAID OR 1=1' }).success).toBe(false);
  });
});
describe('FR07–FR13 FR16: lựa chọn và đồng hồ giữ ghế', () => {
  it.each([
    ['AVAILABLE', false, true],
    ['HELD', true, true],
    ['HELD', false, false],
    ['BOOKED', true, false],
    ['DISABLED', true, false],
    ['UNKNOWN', true, false],
  ])('FR07 FR08 FR16: ghế %s, owned=%s có thể chọn=%s', (status, owned, expected) => {
    expect(canSelectSeat(status as string, owned as boolean)).toBe(expected);
  });
  it('FR08 FR09: chỉ 1–8 ghế khác nhau', () => {
    expect(holdSchema.safeParse({ showtimeId: 'show', seatIds: ['one'] }).success).toBe(true);
    for (const seatIds of [[], ['one', 'one'], Array.from({ length: 9 }, (_, i) => String(i))])
      expect(holdSchema.safeParse({ showtimeId: 'show', seatIds }).success).toBe(false);
  });
  it('FR10: combo không thể âm hoặc lặp để làm sai số tiền server', () => {
    expect(
      bookingSchema.safeParse({ holdId: 'hold', combos: [{ comboId: 'combo', quantity: -1 }] })
        .success,
    ).toBe(false);
    expect(
      bookingSchema.safeParse({
        holdId: 'hold',
        combos: [
          { comboId: 'combo', quantity: 1 },
          { comboId: 'combo', quantity: 1 },
        ],
      }).success,
    ).toBe(false);
  });
  it('FR09 FR11 FR12 FR13: countdown đúng 10 phút, về 0 ở hạn và không âm', () => {
    const now = Date.parse('2026-12-01T00:00:00Z'),
      deadline = new Date(now + 600000).toISOString();
    expect(remainingHoldSeconds(deadline, now)).toBe(600);
    expect(remainingHoldSeconds(deadline, now + 599001)).toBe(1);
    expect(remainingHoldSeconds(deadline, now + 600000)).toBe(0);
    expect(remainingHoldSeconds(deadline, now + 900000)).toBe(0);
    expect(remainingHoldSeconds('invalid', now)).toBe(0);
  });
});
describe('FR18 FR19 FR22 FR23: thông điệp đối soát', () => {
  it('Timeline hiển thị lỗi phát hành vé, không đưa metadata hoặc mã sự kiện lạ vào HTML', () => {
    const entries = [
      {
        id: 'one',
        action: 'TICKET_ISSUANCE_FAILED',
        createdAt: '2026-12-01T00:00:00Z',
        detail: 'PRIVATE-TEST-METADATA',
      },
      {
        id: 'two',
        action: '<script>alert(1)</script>',
        createdAt: '2026-12-01T00:00:01Z',
        detail: 'PRIVATE-TEST-METADATA',
      },
    ];
    const html = renderToStaticMarkup(createElement(PaymentHistory, { entries }));
    expect(html).toContain('Không thể phát hành vé, đã chuyển đối soát hoàn tiền');
    expect(html).not.toContain('PRIVATE-TEST-METADATA');
    expect(html).not.toContain('<script>');
    expect(html).toContain('Đã cập nhật giao dịch');
  });
});
