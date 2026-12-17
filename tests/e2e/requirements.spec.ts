import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { failTicketInsert } from '../helpers/ticket-failure';
const origin = 'http://localhost:2007',
  headers = { origin };
const db = new PrismaClient({ log: [] });
test.beforeAll(() => {
  if (new URL(process.env.DATABASE_URL!).pathname !== '/cinestar_test')
    throw new Error('Only cinestar_test is allowed.');
});
test.afterAll(() => db.$disconnect());
async function login(request: APIRequestContext, email = 'customer@cinestar.local') {
  const response = await request.post('/api/auth/login', {
    headers,
    data: { email, password: process.env.SEED_PASSWORD },
  });
  expect(response.status()).toBe(200);
  return response.json();
}
async function fixture(hours = 4) {
  const marker = randomUUID().slice(0, 8);
  const movie = await db.movie.create({
    data: {
      title: 'FR fixture ' + marker,
      englishTitle: 'Test',
      slug: 'fr-' + marker,
      description: 'Synthetic functional requirement fixture.',
      poster: '/posters/movie-0.svg',
      backdrop: '/assets/orbit.jpg',
      duration: 120,
      releaseDate: new Date(),
    },
  });
  const cinema = await db.cinema.create({
    data: { name: 'FR cinema ' + marker, city: 'Test', address: 'Test fixture address' },
  });
  const room = await db.room.create({ data: { cinemaId: cinema.id, name: 'FR room ' + marker } });
  const type = await db.seatType.upsert({
    where: { name: 'FR E2E type' },
    create: { name: 'FR E2E type', surcharge: 25000 },
    update: {},
  });
  const seat = await db.seat.create({
    data: { roomId: room.id, seatTypeId: type.id, row: 'A', number: 1 },
  });
  const startsAt = new Date(Date.now() + hours * 3600000);
  const show = await db.showtime.create({
    data: {
      movieId: movie.id,
      roomId: room.id,
      startsAt,
      endsAt: new Date(+startsAt + 7200000),
      basePrice: 75000,
      seats: { create: { seatId: seat.id } },
    },
  });
  return { movie, cinema, room, seat, show };
}
async function order(
  request: APIRequestContext,
  f: Awaited<ReturnType<typeof fixture>>,
  provider = 'mock',
  holdId?: string,
) {
  let hold: { id: string; expiresAt: string };
  if (holdId)
    hold = {
      id: holdId,
      expiresAt: (
        await db.seatHold.findUniqueOrThrow({ where: { id: holdId } })
      ).expiresAt.toISOString(),
    };
  else {
    const response = await request.post('/api/seat-holds', {
      headers,
      data: { showtimeId: f.show.id, seatIds: [f.seat.id] },
    });
    expect(response.status()).toBe(201);
    hold = await response.json();
  }
  const b = await request.post('/api/bookings', {
    headers,
    data: { holdId: hold.id, combos: [], total: 1 },
  });
  expect(b.status()).toBe(201);
  const booking = await b.json();
  const p = await request.post('/api/payments', {
    headers,
    data: { bookingId: booking.id, provider, amount: 1 },
  });
  expect(p.status()).toBe(201);
  const { payment } = await p.json();
  expect(payment.amount).toBe(100000);
  return { hold, booking, payment };
}
async function saveForm(page: Page, apiPath: string) {
  const response = page.waitForResponse(
    (r) => new URL(r.url()).pathname === apiPath && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Lưu dữ liệu', exact: true }).click();
  const r = await response;
  expect(r.status()).toBe(201);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  return r.json();
}

test('FR01 FR02 FR03 FR04 FR05 FR06 FR07: cấu hình phòng/ghế/suất bằng UI và truy vấn danh mục thật', async ({
  page,
}) => {
  test.setTimeout(420000);
  await login(page.request, 'admin@cinestar.local');
  const marker = randomUUID().slice(0, 8),
    roomName = 'FR UI ' + marker;
  const c = await page.request.post('/api/admin/cinemas', {
    headers,
    data: {
      name: 'FR UI Cinema ' + marker,
      city: 'Test',
      address: 'Synthetic test address',
      active: true,
    },
  });
  expect(c.status()).toBe(201);
  const cinema = await c.json();
  const m = await page.request.post('/api/admin/movies', {
    headers,
    data: {
      title: 'FR UI Movie ' + marker,
      englishTitle: 'Test',
      slug: 'fr-ui-' + marker,
      description: 'Synthetic functional requirement movie.',
      poster: '/posters/movie-0.svg',
      backdrop: '/assets/orbit.jpg',
      duration: 120,
      ageRating: 'T13',
      country: 'VN',
      releaseDate: new Date().toISOString(),
      status: 'NOW_SHOWING',
      featured: false,
    },
  });
  expect(m.status()).toBe(201);
  const movie = await m.json();
  await page.goto('/admin/rooms');
  await page.getByRole('button', { name: 'Thêm mới', exact: true }).click();
  await page.getByLabel('Tên *', { exact: true }).fill(roomName);
  await page.getByLabel('Rạp *', { exact: true }).selectOption(cinema.id);
  await page.getByLabel('Định dạng *', { exact: true }).fill('2D');
  const room = await saveForm(page, '/api/admin/rooms');
  expect((await db.room.findUniqueOrThrow({ where: { id: room.id } })).cinemaId).toBe(cinema.id);
  await page
    .getByTestId('admin-row-' + room.id)
    .getByLabel('Chỉnh sửa', { exact: true })
    .click();
  await page.getByLabel('Tên *', { exact: true }).fill(roomName + ' Edited');
  await page.getByRole('button', { name: 'Lưu dữ liệu', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('admin-row-' + room.id)).toContainText('Edited');
  await page.goto('/admin/seats');
  await page.getByRole('button', { name: 'Thêm mới', exact: true }).click();
  await page.getByLabel('Phòng *', { exact: true }).selectOption(room.id);
  const types = await (await page.request.get('/api/admin/seat-types?limit=100')).json();
  await page.getByLabel('Loại ghế *', { exact: true }).selectOption(types.items[0].id);
  await page.getByLabel('Hàng ghế *', { exact: true }).fill('A');
  await page.getByLabel('Số ghế *', { exact: true }).fill('1');
  const seat = await saveForm(page, '/api/admin/seats');
  await page.goto('/admin/showtimes');
  await page.getByRole('button', { name: 'Thêm mới', exact: true }).click();
  await page.getByLabel('Phim *', { exact: true }).selectOption(movie.id);
  await page.getByLabel('Phòng *', { exact: true }).selectOption(room.id);
  const time = new Date(Date.now() + 24 * 3600000 + 7 * 3600000).toISOString().slice(0, 16);
  await page.getByLabel('Bắt đầu (giờ Việt Nam) *', { exact: true }).fill(time);
  await page.getByLabel('Giá ghế thường (VNĐ) *', { exact: true }).fill('85000');
  const show = await saveForm(page, '/api/admin/showtimes');
  expect(
    await db.showtimeSeat.count({
      where: { showtimeId: show.id, seatId: seat.id, status: 'AVAILABLE' },
    }),
  ).toBe(1);
  await page.goto('/movies');
  await page.getByLabel('Tìm tên phim').fill(movie.title);
  await page.getByRole('button', { name: 'Tìm kiếm', exact: true }).click();
  await expect(page.locator('.movie-card')).toHaveCount(1);
  await page.goto('/showtimes');
  await page.getByLabel('Chọn rạp', { exact: true }).selectOption(cinema.id);
  await page.getByLabel('Chọn phim', { exact: true }).selectOption(movie.id);
  await page.locator('.date-button').nth(1).click();
  const chip = page.locator('a.time-chip[href="/booking/' + show.id + '"]');
  await expect(chip).toBeVisible();
  await chip.click();
  await expect(page.getByRole('button', { name: /Ghế A1,/ })).toBeEnabled();
  await page.screenshot({ path: '.runtime/fr01-fr07.png', fullPage: true });
});

test('FR08 FR09 FR10 FR11 FR12 FR13 FR15 FR16: hai khách tranh ghế, giải phóng, tiền muộn không chiếm ghế người mới', async ({
  page,
  playwright,
}) => {
  test.setTimeout(300000);
  const first = await playwright.request.newContext({ baseURL: origin });
  const f = await fixture(),
    firstUser = await login(first);
  const base = await db.user.findUniqueOrThrow({ where: { id: firstUser.id } });
  const secondUser = await db.user.create({
    data: {
      name: 'FR second customer',
      email: 'fr-race-' + randomUUID() + '@test.local',
      passwordHash: base.passwordHash,
    },
  });
  const other = await playwright.request.newContext({ baseURL: origin });
  try {
    await login(other, secondUser.email);
    const responses = await Promise.all(
      [first, other].map((r) =>
        r.post('/api/seat-holds', {
          headers,
          data: { showtimeId: f.show.id, seatIds: [f.seat.id] },
        }),
      ),
    );
    expect(responses.map((r) => r.status()).sort()).toEqual([201, 409]);
    const winner = responses[0].status() === 201 ? first : other;
    const loser = winner === first ? other : first;
    const hold = await responses.find((r) => r.status() === 201)!.json();
    await page.context().addCookies((await winner.storageState()).cookies);
    const o = await order(winner, f, 'mock', hold.id);
    await page.goto('/payment/' + o.payment.id);
    await expect(page.getByTestId('payment-countdown')).toHaveText(/0[0-9]:[0-5][0-9]/);
    await expect(page.getByTestId('payment-countdown')).not.toHaveText('00:00');
    await expect(page.getByRole('region', { name: 'Lịch sử giao dịch' })).toContainText(
      'Đã tạo giao dịch thanh toán',
    );
    // Move only this fixture's deadline, avoiding a ten-minute wall-clock wait.
    const expiresAt = new Date(Date.now() - 1000);
    await db.$transaction([
      db.seatHold.update({ where: { id: hold.id }, data: { expiresAt } }),
      db.booking.update({ where: { id: o.booking.id }, data: { expiresAt } }),
      db.showtimeSeat.updateMany({ where: { holdId: hold.id }, data: { expiresAt } }),
    ]);
    await expect(page.locator('.status.EXPIRED')).toBeVisible({ timeout: 30000 });
    await expect(page.getByTestId('payment-countdown')).toHaveText('00:00');
    expect(
      (
        await db.showtimeSeat.findUniqueOrThrow({
          where: { showtimeId_seatId: { showtimeId: f.show.id, seatId: f.seat.id } },
        })
      ).status,
    ).toBe('AVAILABLE');
    const newer = await loser.post('/api/seat-holds', {
      headers,
      data: { showtimeId: f.show.id, seatIds: [f.seat.id] },
    });
    expect(newer.status()).toBe(201);
    const newHold = await newer.json();
    const late = await winner.post('/api/payments/' + o.payment.id + '/simulate', {
      headers,
      data: { outcome: 'success' },
    });
    expect(late.status()).toBe(200);
    expect((await late.json()).payment.status).toBe('REFUND_PENDING');
    expect((await winner.get('/api/tickets/' + o.booking.id)).status()).toBe(404);
    expect(
      (
        await db.showtimeSeat.findUniqueOrThrow({
          where: { showtimeId_seatId: { showtimeId: f.show.id, seatId: f.seat.id } },
        })
      ).holdId,
    ).toBe(newHold.id);
    const current = await order(loser, f, 'mock', newHold.id);
    expect(
      (
        await loser.post('/api/payments/' + current.payment.id + '/simulate', {
          headers,
          data: { outcome: 'success' },
        })
      ).status(),
    ).toBe(200);
    expect(await db.ticket.count({ where: { booking: { showtimeId: f.show.id } } })).toBe(1);
    expect(
      (
        await db.showtimeSeat.findUniqueOrThrow({
          where: { showtimeId_seatId: { showtimeId: f.show.id, seatId: f.seat.id } },
        })
      ).status,
    ).toBe('BOOKED');
    await page.reload();
    await expect(page.locator('.status.REFUND_PENDING')).toBeVisible();
    await expect(page.getByAltText('Mã QR xác thực vé')).toHaveCount(0);
    await page.screenshot({ path: '.runtime/fr-race-late-payment.png', fullPage: true });
  } finally {
    await other.dispose();
    await first.dispose();
  }
});

test('FR18 FR19 FR20 FR21 FR22 FR23: Admin VietQR đã xác nhận tiền nhưng INSERT vé lỗi, đối soát hoàn tiền và lịch sử UI', async ({
  page,
  playwright,
  browser,
}) => {
  test.setTimeout(420000);
  const admin = await playwright.request.newContext({ baseURL: origin });
  await login(admin, 'admin@cinestar.local');
  const original = await (await admin.get('/api/admin/payment-settings')).json();
  const config = {
    enabled: true,
    bankBin: '970436',
    bankName: 'Synthetic FR bank',
    accountNumber: '0000000000',
    accountName: 'TEST ONLY',
    qrMode: 'DYNAMIC',
    staticQrUrl: null,
    instructions: 'Synthetic tests only. Do not transfer money.',
  };
  try {
    expect(
      (await admin.patch('/api/admin/payment-settings', { headers, data: config })).status(),
    ).toBe(200);
    const user = await login(page.request),
      f = await fixture(),
      o = await order(page.request, f, 'vietqr');
    await page.goto('/payment/' + o.payment.id);
    await page.getByRole('button', { name: 'Tôi đã chuyển khoản', exact: true }).click();
    await expect(
      page.getByText('Đã gửi yêu cầu kiểm tra. Vui lòng chờ Admin xác nhận.', { exact: true }),
    ).toBeVisible();
    expect(await db.ticket.count({ where: { bookingId: o.booking.id } })).toBe(0);
    const points = (await db.user.findUniqueOrThrow({ where: { id: user.id } })).points;
    const cleanup = await failTicketInsert(db, o.booking.id);
    const review = {
      outcome: 'confirm',
      amount: 100000,
      bankReference: 'FR19-' + randomUUID().toUpperCase(),
      note: 'Verified synthetic test funds only.',
      verified: true,
    };
    try {
      const result = await admin.post('/api/admin/bank-transfers/' + o.payment.id + '/review', {
        headers,
        data: review,
      });
      expect(result.status()).toBe(200);
      expect((await result.json()).payment.status).toBe('REFUND_PENDING');
    } finally {
      await cleanup();
    }
    expect(
      (
        await admin.post('/api/admin/bank-transfers/' + o.payment.id + '/review', {
          headers,
          data: review,
        })
      ).status(),
    ).toBe(200);
    await expect(page.locator('.status.REFUND_PENDING')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Lịch sử giao dịch' })).toContainText(
      'Không thể phát hành vé, đã chuyển đối soát hoàn tiền',
    );
    await expect(page.getByAltText('Mã VietQR thanh toán đơn hàng')).toHaveCount(0);
    expect((await page.request.get('/api/tickets/' + o.booking.id)).status()).toBe(404);
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).points).toBe(points);
    expect(await db.ticket.count({ where: { bookingId: o.booking.id } })).toBe(0);
    expect(
      await db.showtimeSeat.count({ where: { bookingId: o.booking.id, status: 'BOOKED' } }),
    ).toBe(0);
    const refunds = await db.refund.findMany({ where: { paymentId: o.payment.id } });
    expect(refunds).toHaveLength(1);
    await page.goto('/account?tab=bookings');
    const card = page.locator('.booking-list-card').filter({ hasText: o.booking.code });
    await expect(card).toContainText('Chờ hoàn tiền');
    await expect(card.getByRole('link', { name: 'Xem vé', exact: true })).toHaveCount(0);
    await card.getByRole('link', { name: /Thông tin chuyển khoản/ }).click();
    await expect(page).toHaveURL(new RegExp('/payment/' + o.payment.id), { timeout: 60000 });
    const adminContext = await browser.newContext({ baseURL: origin });
    try {
      await adminContext.addCookies((await admin.storageState()).cookies);
      const ap = await adminContext.newPage();
      await ap.goto('/admin/refunds');
      await ap
        .getByTestId('admin-row-' + refunds[0].id)
        .getByTitle('Xác nhận đối soát', { exact: true })
        .click();
      await ap.getByLabel('Mã đối soát', { exact: true }).fill('SYNTHETIC-REFUND-' + randomUUID());
      await ap.getByRole('button', { name: 'Xác nhận đã hoàn tiền', exact: true }).click();
      await expect(ap.getByRole('dialog')).toHaveCount(0);
      await expect
        .poll(
          async () => (await db.refund.findUniqueOrThrow({ where: { id: refunds[0].id } })).status,
        )
        .toBe('COMPLETED');
      const again = await admin.post('/api/admin/refunds/' + refunds[0].id + '/reconcile', {
        headers,
        data: { reference: 'SYNTHETIC-DUPLICATE' },
      });
      expect(again.status()).toBe(409);
    } finally {
      await adminContext.close();
    }
    await page.reload();
    await expect(page.locator('.status.REFUNDED')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Lịch sử giao dịch' })).toContainText(
      'Admin đã xác nhận hoàn tiền',
    );
    await page.screenshot({ path: '.runtime/fr19-refund-history.png', fullPage: true });
  } finally {
    const data = original
      ? Object.fromEntries(Object.keys(config).map((k) => [k, original[k]]))
      : { ...config, enabled: false };
    await db.paymentSettings.upsert({
      where: { id: 'bank_transfer' },
      create: { id: 'bank_transfer', ...(data as typeof config) },
      update: data,
    });
    await admin.dispose();
  }
});

test('FR13 FR18 FR20: khách hủy đơn đã trả tiền qua UI, thu hồi vé/điểm và giữ lịch sử', async ({
  page,
}) => {
  test.setTimeout(240000);
  await login(page.request);
  const f = await fixture(),
    o = await order(page.request, f);
  expect(
    (
      await page.request.post('/api/payments/' + o.payment.id + '/simulate', {
        headers,
        data: { outcome: 'success' },
      })
    ).status(),
  ).toBe(200);
  await page.goto('/account?tab=bookings');
  const card = page.locator('.booking-list-card').filter({ hasText: o.booking.code });
  await expect(card.getByRole('link', { name: 'Xem vé', exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Yêu cầu hủy', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận hủy', exact: true }).click();
  await expect(card).toContainText('Chờ hoàn tiền');
  expect((await db.ticket.findUniqueOrThrow({ where: { bookingId: o.booking.id } })).status).toBe(
    'CANCELLED',
  );
  expect(
    (
      await db.showtimeSeat.findUniqueOrThrow({
        where: { showtimeId_seatId: { showtimeId: f.show.id, seatId: f.seat.id } },
      })
    ).status,
  ).toBe('AVAILABLE');
  const points = await db.loyaltyTransaction.findMany({ where: { bookingId: o.booking.id } });
  expect(points.reduce((sum, v) => sum + v.points, 0)).toBe(0);
  expect(await db.refund.count({ where: { paymentId: o.payment.id } })).toBe(1);
  const payload = await (await page.request.get('/api/tickets/' + o.booking.id)).json();
  expect(payload.ticket.status).toBe('CANCELLED');
  expect(
    (await page.request.post('/api/bookings/' + o.booking.id + '/cancel', { headers })).status(),
  ).toBe(400);
});

test('EXT: QR hợp lệ check-in bằng UI đúng một lần, trạng thái USED lưu MySQL', async ({
  page,
  playwright,
}) => {
  test.setTimeout(240000);
  await login(page.request);
  const f = await fixture(1),
    o = await order(page.request, f);
  expect(
    (
      await page.request.post('/api/payments/' + o.payment.id + '/simulate', {
        headers,
        data: { outcome: 'success' },
      })
    ).status(),
  ).toBe(200);
  const t = await (await page.request.get('/api/tickets/' + o.booking.id)).json();
  await page.request.post('/api/auth/logout', { headers });
  await login(page.request, 'admin@cinestar.local');
  await page.goto('/staff');
  await page.getByLabel('Nội dung QR', { exact: true }).fill(t.qrPayload);
  await page.getByRole('button', { name: 'Xác thực & check-in', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Check-in thành công' })).toBeVisible();
  expect((await db.ticket.findUniqueOrThrow({ where: { bookingId: o.booking.id } })).status).toBe(
    'USED',
  );
  const again = await page.request.post('/api/staff/check-in', {
    headers,
    data: { payload: t.qrPayload },
  });
  expect(again.status()).toBe(409);
  expect(await db.auditLog.count({ where: { entityId: t.ticket.id, action: 'CHECK_IN' } })).toBe(1);
  const guest = await playwright.request.newContext({ baseURL: origin });
  try {
    expect((await guest.get('/api/tickets/' + o.booking.id)).status()).toBe(401);
  } finally {
    await guest.dispose();
  }
});

test('EXT: CRUD rạp/người dùng/nhân viên/khuyến mãi/combo, quyền và doanh thu DB', async ({
  page,
  playwright,
}) => {
  test.setTimeout(300000);
  await login(page.request, 'admin@cinestar.local');
  const marker = randomUUID().slice(0, 8);
  const c = await page.request.post('/api/admin/cinemas', {
    headers,
    data: { name: 'EXT cinema ' + marker, city: 'Test', address: 'Test address', active: true },
  });
  expect(c.status()).toBe(201);
  const cinema = await c.json();
  const email = 'ext-staff-' + marker + '@test.local';
  const input = {
    name: 'EXT staff ' + marker,
    email,
    role: 'STAFF',
    active: true,
    password: process.env.SEED_PASSWORD,
    cinemaId: cinema.id,
  };
  const u = await page.request.post('/api/admin/users', { headers, data: input });
  expect(u.status()).toBe(201);
  const user = await u.json();
  expect(user.passwordHash).toBeUndefined();
  const staff = await playwright.request.newContext({ baseURL: origin });
  try {
    await login(staff, email);
    expect((await staff.get('/api/admin/users')).status()).toBe(403);
    expect(
      (await (await staff.get('/api/staff/cinemas')).json()).map((r: { id: string }) => r.id),
    ).toEqual([cinema.id]);
  } finally {
    await staff.dispose();
  }
  const combo = await page.request.post('/api/admin/combos', {
    headers,
    data: {
      name: 'EXT combo ' + marker,
      description: 'Synthetic combo',
      price: 45000,
      active: true,
    },
  });
  expect(combo.status()).toBe(201);
  const promo = await page.request.post('/api/admin/promotions', {
    headers,
    data: {
      name: 'EXT promo ' + marker,
      code: 'EXT' + marker.toUpperCase(),
      type: 'FIXED',
      value: 10000,
      minSpend: 50000,
      maxDiscount: 10000,
      usageLimit: 10,
      perUserLimit: 1,
      startsAt: new Date(Date.now() - 60000).toISOString(),
      endsAt: new Date(Date.now() + 86400000).toISOString(),
      active: true,
    },
  });
  expect(promo.status()).toBe(201);
  for (const [module, text] of [
    ['cinemas', cinema.name],
    ['users', email],
    ['staff', email],
    ['combos', 'EXT combo ' + marker],
    ['promotions', 'EXT promo ' + marker],
  ]) {
    await page.goto('/admin/' + module);
    await expect(page.locator('tbody')).toContainText(text);
  }
  expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).role).toBe('STAFF');
  expect(await db.cinemaStaff.count({ where: { userId: user.id, cinemaId: cinema.id } })).toBe(1);
  const report = await (await page.request.get('/api/admin/dashboard')).json();
  const actual = await db.payment.aggregate({
    where: { status: 'SUCCEEDED' },
    _sum: { amount: true },
  });
  expect(report.revenue).toBe(actual._sum.amount || 0);
});

test('FR20: lịch sử có nhiều trang, lọc trạng thái ở server và không mất đơn cũ', async ({
  page,
}) => {
  test.setTimeout(240000);
  const base = await db.user.findUniqueOrThrow({ where: { email: 'customer@cinestar.local' } });
  const user = await db.user.create({
    data: {
      name: 'FR20 history customer',
      email: 'fr20-' + randomUUID() + '@test.local',
      passwordHash: base.passwordHash,
    },
  });
  await login(page.request, user.email);
  const f = await fixture();
  for (let i = 0; i < 11; i++) await order(page.request, f);
  await page.goto('/account?tab=bookings');
  await expect(page.locator('.booking-list-card')).toHaveCount(10);
  await expect(page.getByTestId('booking-pagination')).toContainText('11 đơn');
  await page.getByRole('button', { name: 'Trang đơn sau', exact: true }).click();
  await expect(page.locator('.booking-list-card')).toHaveCount(1);
  await expect(page.getByTestId('booking-pagination')).toContainText('Trang 2 / 2');
  await page.screenshot({ path: '.runtime/fr20-history-page2.png', fullPage: true });
  await page.getByRole('button', { name: 'Chờ thanh toán', exact: true }).click();
  await expect(page.locator('.booking-list-card')).toHaveCount(1);
  await expect(page.getByTestId('booking-pagination')).toContainText('1 đơn');
  const list = await (
    await page.request.get('/api/bookings?page=1&limit=10&filter=pending&userId=seed-user-0')
  ).json();
  expect(list.total).toBe(1);
  expect(list.items.every((b: { userId: string }) => b.userId === user.id)).toBe(true);
  expect(await db.booking.count({ where: { userId: user.id } })).toBe(11);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: '.runtime/fr20-history-mobile.png', fullPage: true });
});
