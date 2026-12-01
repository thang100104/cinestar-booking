import { test, expect, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import QRCode from 'qrcode';
const origin = 'http://localhost:2007';
const headers = { origin };
async function createOrder(request: APIRequestContext) {
  const shows = await (await request.get('/api/showtimes?movieId=movie-0')).json();
  for (const show of shows) {
    if (Date.parse(show.startsAt) < Date.now() + 3 * 3600000) continue;
    const map = await (await request.get(`/api/showtimes/${show.id}/seats`)).json();
    const seat = map.seats.find((s: { status: string }) => s.status === 'AVAILABLE');
    if (!seat) continue;
    const h = await request.post('/api/seat-holds', {
      headers,
      data: { showtimeId: show.id, seatIds: [seat.seatId || seat.id] },
    });
    expect(h.status()).toBe(201);
    const hold = await h.json();
    const b = await request.post('/api/bookings', {
      headers,
      data: { holdId: hold.id, combos: [] },
    });
    expect(b.status()).toBe(201);
    const booking = await b.json();
    const p = await request.post('/api/payments', {
      headers,
      data: { bookingId: booking.id, provider: 'vietqr', amount: 1 },
    });
    expect(p.status()).toBe(201);
    return (await p.json()).payment;
  }
  throw new Error('Không còn suất/ghế phù hợp cho kiểm thử.');
}
test('VietQR: cấu hình Admin, biên lai riêng tư, duyệt thủ công, QR tĩnh, thất bại và hết hạn', async ({
  page,
  browser,
  playwright,
}) => {
  // This flow includes three orders, two browser contexts and full-page QR screenshots.
  test.setTimeout(420000);
  const png = await QRCode.toBuffer('VietQR E2E fixture - not a real bank receipt', { width: 180 });
  const adminContext = await browser.newContext({ baseURL: origin });
  const admin = await adminContext.newPage();
  const other = await playwright.request.newContext({ baseURL: origin });
  const guest = await playwright.request.newContext({ baseURL: origin });
  const db = new PrismaClient();
  if (!process.env.DATABASE_URL?.includes('/cinestar_test'))
    throw new Error('E2E chỉ dùng cinestar_test');
  expect(
    (
      await adminContext.request.post('/api/auth/login', {
        headers,
        data: { email: 'admin@cinestar.local', password: process.env.SEED_PASSWORD },
      })
    ).status(),
  ).toBe(200);
  const original = await (await adminContext.request.get('/api/admin/payment-settings')).json();
  const config = {
    enabled: true,
    bankBin: '970436',
    bankName: 'Ngân hàng kiểm thử VietQR',
    accountNumber: '0000000000',
    accountName: 'TAI KHOAN KIEM THU',
    qrMode: 'DYNAMIC',
    staticQrUrl: null,
    instructions: 'Chỉ là cấu hình kiểm thử, không chuyển tiền thật.',
  };
  try {
    await admin.goto('/admin/payment-settings');
    await expect(
      admin.getByRole('heading', { name: 'Cài đặt thanh toán', exact: true }),
    ).toBeVisible();
    await admin.getByLabel('Bật chuyển khoản VietQR').check();
    await admin.getByLabel('Tên ngân hàng', { exact: true }).fill(config.bankName);
    await admin.getByLabel('Mã BIN ngân hàng (6 chữ số)').fill(config.bankBin);
    await admin.getByLabel('Chủ tài khoản', { exact: true }).fill(config.accountName);
    await admin.getByLabel('Số tài khoản', { exact: true }).fill(config.accountNumber);
    await admin.getByLabel('Hướng dẫn cho khách').fill(config.instructions);
    await admin.getByLabel('Loại mã QR').selectOption('DYNAMIC');
    await admin.getByRole('button', { name: 'Lưu cài đặt thanh toán' }).click();
    await expect(admin.getByText('Đã lưu cài đặt thanh toán', { exact: true })).toBeVisible();
    await admin.screenshot({ path: '.runtime/vietqr-settings.png', fullPage: true });
    expect((await guest.get('/api/admin/payment-settings')).status()).toBe(401);
    expect(
      (
        await page.request.post('/api/auth/register', {
          headers,
          data: {
            name: 'VietQR E2E',
            email: `vietqr-${randomUUID()}@test.local`,
            password: process.env.SEED_PASSWORD,
          },
        })
      ).status(),
    ).toBe(201);
    expect(
      (
        await other.post('/api/auth/register', {
          headers,
          data: {
            name: 'Other VietQR',
            email: `other-${randomUUID()}@test.local`,
            password: process.env.SEED_PASSWORD,
          },
        })
      ).status(),
    ).toBe(201);
    expect(
      (await page.request.patch('/api/admin/payment-settings', { headers, data: config })).status(),
    ).toBe(403);
    expect(
      (
        await page.request.post('/api/admin/payment-settings/qr', {
          headers,
          multipart: { file: { name: 'qr.png', mimeType: 'image/png', buffer: png } },
        })
      ).status(),
    ).toBe(403);
    // One complete booking through the existing seat/combo/payment interface.
    const shows = await (await page.request.get('/api/showtimes?movieId=movie-0')).json();
    const show = shows.find(
      (s: { startsAt: string }) => Date.parse(s.startsAt) > Date.now() + 3 * 3600000,
    );
    await page.goto('/booking/' + show.id);
    await page.locator('button.seat:not(:disabled)').first().click();
    await page.getByRole('button', { name: 'Giữ ghế & tiếp tục' }).click();
    await page.getByRole('button', { name: 'Tiếp tục thanh toán', exact: true }).click();
    await expect(page.getByRole('button', { name: /Chuyển khoản VietQR/ })).toBeEnabled();
    await page.getByRole('button', { name: /Chuyển khoản VietQR/ }).click();
    await page.getByRole('button', { name: /^Thanh toán / }).click();
    await expect(page).toHaveURL(/payment\//, { timeout: 60000 });
    const id = new URL(page.url()).pathname.split('/').pop()!;
    const payment = await (await page.request.get('/api/payments/' + id)).json();
    expect(payment.amount).toBeGreaterThan(1);
    await expect(page.getByAltText('Mã VietQR thanh toán đơn hàng')).toBeVisible();
    await expect(page.getByTestId('bank-countdown')).toHaveText(/^0[0-9]:[0-5][0-9]$/);
    await page.bringToFront();
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByRole('button', { name: 'Sao chép số tài khoản' }).click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(config.accountNumber);
    await page.getByRole('button', { name: 'Sao chép nội dung chuyển khoản' }).click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(payment.bankTransfer.transferContent);
    await page.getByRole('button', { name: 'Tôi đã chuyển khoản', exact: true }).click();
    await expect(page.getByText(/Đã gửi lúc/)).toBeVisible();
    expect((await (await page.request.get('/api/payments/' + id)).json()).status).toBe('PENDING');
    expect((await page.request.get('/api/tickets/' + payment.bookingId)).status()).toBe(404);
    expect(
      (
        await page.request.post(`/api/admin/bank-transfers/${id}/review`, {
          headers,
          data: {
            outcome: 'confirm',
            amount: payment.amount,
            bankReference: 'FAKE',
            verified: true,
            note: 'Giả danh Admin',
          },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await page.request.post(`/api/payments/${id}/simulate`, {
          headers,
          data: { outcome: 'success' },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await page.request.post(`/api/payments/${id}/receipts`, {
          headers,
          multipart: {
            file: { name: 'bad.svg', mimeType: 'image/png', buffer: Buffer.from('<svg/>') },
          },
        })
      ).status(),
    ).toBe(400);
    await page
      .getByLabel('Ảnh biên lai chuyển khoản')
      .setInputFiles({ name: 'receipt.png', mimeType: 'image/png', buffer: png });
    await expect(page.getByAltText('Biên lai đã gửi')).toHaveCount(1);
    const uploaded = await (await page.request.get('/api/payments/' + id)).json();
    expect(uploaded.status).toBe('PENDING');
    expect(uploaded.booking.expiresAt).toBe(payment.booking.expiresAt);
    const receiptUrl = '/api/payment-receipts/' + uploaded.receipts[0].id;
    expect((await page.request.get(receiptUrl)).status()).toBe(200);
    expect((await adminContext.request.get(receiptUrl)).status()).toBe(200);
    expect((await other.get(receiptUrl)).status()).toBe(404);
    expect((await guest.get(receiptUrl)).status()).toBe(401);
    expect((await other.get('/api/payments/' + id)).status()).toBe(404);
    expect((await other.post(`/api/payments/${id}/declare`, { headers })).status()).toBe(404);
    for (const width of [1440, 768, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await page.screenshot({ path: `.runtime/vietqr-${width}.png`, fullPage: true });
    }
    await admin.goto('/admin/bank-transfers');
    const row = admin.locator('tr').filter({ hasText: payment.booking.code });
    await row.getByRole('button', { name: 'Kiểm tra' }).click();
    await expect(admin.getByAltText('Biên lai khách gửi')).toBeVisible();
    const ref = 'E2E-' + randomUUID().toUpperCase();
    const reviewUrl = `/api/admin/bank-transfers/${id}/review`;
    expect(
      (
        await adminContext.request.post(reviewUrl, {
          headers,
          data: {
            outcome: 'confirm',
            amount: payment.amount + 1,
            bankReference: ref,
            note: 'Sai tiền kiểm thử',
            verified: true,
          },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await adminContext.request.post(reviewUrl, {
          headers,
          data: {
            outcome: 'confirm',
            amount: payment.amount,
            bankReference: ref,
            note: 'Chưa đối chiếu',
            verified: false,
          },
        })
      ).status(),
    ).toBe(422);
    await admin.getByLabel('Số tiền thực nhận', { exact: true }).fill(String(payment.amount));
    await admin.getByLabel('Mã giao dịch trên sao kê', { exact: true }).fill(ref);
    await admin
      .getByLabel('Ghi chú đối soát', { exact: true })
      .fill('Đã đối soát giao dịch kiểm thử.');
    await admin.getByLabel(/Tôi đã kiểm tra tiền thực nhận/).check();
    await admin.getByRole('button', { name: 'Xác nhận đã nhận tiền', exact: true }).click();
    await expect(admin.getByText('Đã xác nhận thanh toán', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Xem vé điện tử', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Xem vé điện tử', exact: true }).click();
    await expect(page).toHaveURL(/tickets\//, { timeout: 60000 });
    await expect(page.getByAltText('Mã QR xác thực vé')).toBeVisible();
    expect(
      (
        await adminContext.request.post(reviewUrl, {
          headers,
          data: {
            outcome: 'confirm',
            amount: payment.amount,
            bankReference: ref,
            note: 'Lặp đối soát',
            verified: true,
          },
        })
      ).status(),
    ).toBe(200);
    expect(await db.ticket.count({ where: { bookingId: payment.bookingId } })).toBe(1);
    // Static QR configured through the same Admin screen, then a new payment snapshots it.
    await admin.goto('/admin/payment-settings');
    // Synthetic JPEG with a .png filename covers MIME sniffing without personal bank data.
    const staticQr = Buffer.from(
      await admin.evaluate(async (source) => {
        const image = new Image();
        image.src = 'data:image/png;base64,' + source;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        canvas.getContext('2d')!.drawImage(image, 0, 0);
        return canvas.toDataURL('image/jpeg', 0.95).split(',')[1];
      }, png.toString('base64')),
      'base64',
    );
    await admin.getByLabel('Ảnh QR cá nhân (tùy chọn)').setInputFiles({
      name: 'fixture-qr.png',
      mimeType: 'image/png',
      buffer: staticQr,
    });
    await expect(admin.getByAltText('Ảnh QR cá nhân xem trước')).toBeVisible({ timeout: 60000 });
    await expect
      .poll(
        () =>
          admin
            .getByAltText('Ảnh QR cá nhân xem trước')
            .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0),
        { timeout: 60000 },
      )
      .toBe(true);
    await admin.getByLabel('Loại mã QR').selectOption('STATIC');
    await admin.getByRole('button', { name: 'Lưu cài đặt thanh toán' }).click();
    await expect(admin.getByText('Đã lưu cài đặt thanh toán', { exact: true })).toBeVisible();
    const second = await createOrder(page.request);
    await page.goto('/payment/' + second.id);
    await expect(page.getByAltText('Mã QR ngân hàng cá nhân')).toBeVisible();
    const staticPayment = await (await page.request.get('/api/payments/' + second.id)).json();
    await expect(page.getByTestId('bank-order-code')).toHaveText(staticPayment.booking.code);
    await expect(page.getByRole('link', { name: 'Mở ảnh QR đầy đủ', exact: true })).toHaveAttribute(
      'href',
      staticPayment.qrImage,
    );
    const servedQr = await page.request.get(staticPayment.qrImage);
    expect(servedQr.status()).toBe(200);
    expect((await servedQr.body()).equals(staticQr)).toBe(true);
    expect(servedQr.headers()['content-type']).toContain('image/jpeg');
    await expect(page.getByText(/Bạn cần tự nhập chính xác/)).toBeVisible();
    await expect
      .poll(() =>
        page
          .getByAltText('Mã QR ngân hàng cá nhân')
          .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0),
      )
      .toBe(true);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await page.screenshot({ path: `.runtime/static-qr-${width}.png`, fullPage: true });
    }
    expect(
      (
        await adminContext.request.post(`/api/admin/bank-transfers/${second.id}/review`, {
          headers,
          data: {
            outcome: 'confirm',
            amount: second.amount,
            bankReference: ref,
            note: 'Không dùng lại mã',
            verified: true,
          },
        })
      ).status(),
    ).toBe(409);
    expect(
      (
        await adminContext.request.post(`/api/admin/bank-transfers/${second.id}/review`, {
          headers,
          data: { outcome: 'reject', note: 'Không tìm thấy tiền trong sao kê kiểm thử' },
        })
      ).status(),
    ).toBe(200);
    await expect(page.locator('.bank-heading .status')).toHaveText('Thất bại');
    expect((await page.request.get('/api/tickets/' + second.bookingId)).status()).toBe(404);
    // Expired hold and late funds: refund only, no check-in QR.
    const late = await createOrder(page.request);
    const b = await db.booking.findUniqueOrThrow({ where: { id: late.bookingId } });
    const expired = new Date(Date.now() - 1000);
    await db.$transaction([
      db.booking.update({ where: { id: b.id }, data: { expiresAt: expired } }),
      db.seatHold.update({ where: { id: b.holdId }, data: { expiresAt: expired } }),
      db.showtimeSeat.updateMany({ where: { holdId: b.holdId }, data: { expiresAt: expired } }),
    ]);
    await page.goto('/payment/' + late.id);
    await expect(page.locator('.bank-heading .status')).toHaveText('Hết hạn');
    await expect(
      page.getByRole('button', { name: 'Tôi đã chuyển khoản', exact: true }),
    ).toBeDisabled();
    await expect(page.getByAltText('Mã QR ngân hàng cá nhân')).toHaveCount(0);
    const settled = await adminContext.request.post(`/api/admin/bank-transfers/${late.id}/review`, {
      headers,
      data: {
        outcome: 'confirm',
        amount: late.amount,
        bankReference: 'LATE-' + randomUUID().toUpperCase(),
        note: 'Tiền sau hạn kiểm thử',
        verified: true,
      },
    });
    expect(settled.status()).toBe(200);
    expect((await settled.json()).payment.status).toBe('REFUND_PENDING');
    expect((await page.request.get('/api/tickets/' + late.bookingId)).status()).toBe(404);
    expect(await db.refund.count({ where: { paymentId: late.id } })).toBe(1);
  } finally {
    const restored = original
      ? Object.fromEntries(Object.keys(config).map((k) => [k, original[k]]))
      : { ...config, enabled: false };
    await db.paymentSettings.upsert({
      where: { id: 'bank_transfer' },
      create: { id: 'bank_transfer', ...(restored as typeof config) },
      update: restored,
    });
    await db.$disconnect();
    await adminContext.close();
    await other.dispose();
    await guest.dispose();
  }
});
