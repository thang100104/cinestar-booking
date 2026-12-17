import { test, expect, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';
const origin = 'http://localhost:2007';
async function login(request: APIRequestContext, email = 'customer@cinestar.local') {
  const r = await request.post('/api/auth/login', {
    headers: { origin },
    data: { email, password: process.env.SEED_PASSWORD },
  });
  expect(r.status()).toBe(200);
  return r.json();
}
test('Trang chủ desktop, tìm kiếm, lịch chiếu và mobile responsive', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toContainText(/VƯỢT QUA|Đại Dương|Sài Gòn/i);
  await expect(page.getByRole('button', { name: 'Đang chiếu', exact: true })).toBeVisible();
  await page
    .locator('img[loading=lazy]')
    .evaluateAll((imgs) => imgs.forEach((img) => ((img as HTMLImageElement).loading = 'eager')));
  await expect
    .poll(() =>
      page
        .locator('img')
        .evaluateAll((imgs) =>
          imgs.every(
            (img) =>
              (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0,
          ),
        ),
    )
    .toBe(true);
  await page.screenshot({ path: '.runtime/home-desktop.png', fullPage: true });
  await page.goto('/movies');
  await page.getByLabel('Tìm tên phim').fill('Vượt Qua');
  await page.getByRole('button', { name: 'Tìm kiếm', exact: true }).click();
  await expect(page.locator('.movie-card')).toHaveCount(1);
  await page.locator('.movie-card h3 a').click();
  await expect(page).toHaveURL(/\/movies\/.+/, { timeout: 60000 });
  await expect(page.locator('h1')).toContainText('Vượt Qua Tinh Hà', { timeout: 60000 });
  await expect(page.locator('#showtimes')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('body')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: '.runtime/home-mobile.png', fullPage: true });
  await page.getByLabel('Mở menu').click();
  await expect(page.getByRole('link', { name: 'Lịch chiếu', exact: true })).toBeVisible();
});
test('Đăng ký, đăng nhập, RBAC, CSRF và IDOR', async ({ request }) => {
  const email = 'e2e-' + randomUUID() + '@test.local';
  const r = await request.post('/api/auth/register', {
    headers: { origin },
    data: { name: 'E2E Customer', email, password: 'TestPassword-2026!' },
  });
  expect(r.status()).toBe(201);
  expect((await r.json()).passwordHash).toBeUndefined();
  expect((await request.get('/api/admin/dashboard')).status()).toBe(403);
  expect((await request.get('/api/staff/bookings')).status()).toBe(403);
  expect(
    (
      await request.post('/api/seat-holds', {
        headers: { origin: 'https://evil.example' },
        data: { showtimeId: 'x', seatIds: ['x'] },
      })
    ).status(),
  ).toBe(403);
  expect((await request.get('/api/bookings/seed-booking-1')).status()).toBe(404);
  await request.post('/api/auth/logout', { headers: { origin } });
  expect((await request.get('/api/account')).status()).toBe(401);
  expect(
    (
      await request.post('/api/auth/login', {
        headers: { origin },
        data: { email, password: 'wrong' },
      })
    ).status(),
  ).toBe(401);
  expect(
    (
      await request.post('/api/auth/login', {
        headers: { origin },
        data: { email, password: 'TestPassword-2026!' },
      })
    ).status(),
  ).toBe(200);
});
test('Đặt ghế, combo, khuyến mãi, thanh toán và vé QR qua giao diện', async ({ page, request }) => {
  test.setTimeout(300000);
  const customerEmail = 'booking-' + randomUUID() + '@test.local';
  expect(
    (
      await request.post('/api/auth/register', {
        headers: { origin },
        data: {
          name: 'Khách kiểm thử đặt vé',
          email: customerEmail,
          password: process.env.SEED_PASSWORD,
        },
      })
    ).status(),
  ).toBe(201);
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email').fill(customerEmail);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(process.env.SEED_PASSWORD!);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/account/);
  const shows = await (await request.get('/api/showtimes?movieId=movie-0')).json();
  expect(shows.length).toBeGreaterThan(0);
  const show =
    shows.find(
      (s: { startsAt: string }) => new Date(s.startsAt).getTime() > Date.now() + 3 * 3600000,
    ) || shows[0];
  await page.goto('/booking/' + show.id);
  const available = page.locator('button.seat:not(:disabled)');
  await expect(available.first()).toBeVisible();
  await available.nth(1).click();
  await available.nth(2).click();
  await page.getByRole('button', { name: 'Giữ ghế & tiếp tục' }).click();
  await expect(page.getByRole('heading', { name: 'Thêm chút ngon cho buổi phim.' })).toBeVisible();
  await page.getByLabel('Thêm Solo Cinema', { exact: true }).click();
  await page.getByRole('button', { name: 'Tiếp tục thanh toán', exact: true }).click();
  await page.getByLabel('Mã khuyến mãi').fill('CINE20');
  await page.getByRole('button', { name: 'Áp dụng', exact: true }).click();
  await expect(page.getByText(/đã được xác nhận/)).toBeVisible();
  await page.getByRole('button', { name: /Giả lập thanh toán/ }).click();
  await page.getByRole('button', { name: /^Thanh toán / }).click();
  await expect(page).toHaveURL(/payment\//, { timeout: 60000 });
  await expect(page.getByTestId('payment-countdown')).toHaveText(/0[0-9]:[0-5][0-9]/);
  const paymentId = new URL(page.url()).pathname.split('/').pop()!;
  const settlement = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/simulate') &&
      response.request().method() === 'POST',
    { timeout: 90000 },
  );
  await page.getByRole('button', { name: 'Giả lập thành công', exact: true }).click();
  const settled = await settlement;
  expect(settled.status()).toBe(200);
  await expect(page).toHaveURL(/tickets\//, { timeout: 60000 });
  // The document navigation discards the browser's old response body; read durable API state.
  expect((await (await request.get('/api/payments/' + paymentId)).json()).status).toBe('SUCCEEDED');
  await expect(page.getByAltText('Mã QR xác thực vé')).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Tải vé điện tử' }).click(),
  ]);
  expect(download.suggestedFilename()).toContain('.svg');
  await page.screenshot({ path: '.runtime/ticket-desktop.png', fullPage: true });
});
test('Admin dashboard, CRUD phim, phân trang và CSV', async ({ page, request }) => {
  await login(request, 'admin@cinestar.local');
  await page.context().addCookies(await request.storageState().then((s) => s.cookies));
  await page.goto('/admin');
  await expect(page.locator('h1')).toContainText('Mọi câu chuyện');
  await expect(page.getByText('Tổng doanh thu', { exact: true })).toBeVisible();
  await page.screenshot({ path: '.runtime/admin-desktop.png', fullPage: true });
  const input = {
    title: 'API Movie ' + randomUUID().slice(0, 8),
    englishTitle: 'E2E',
    slug: 'e2e-' + randomUUID(),
    description: 'Phim tạo bởi E2E kiểm tra quản trị.',
    poster: '/posters/movie-0.svg',
    backdrop: '/assets/orbit.jpg',
    duration: 105,
    ageRating: 'T13',
    country: 'Việt Nam',
    releaseDate: new Date().toISOString(),
    status: 'NOW_SHOWING',
    featured: false,
  };
  const created = await request.post('/api/admin/movies', { headers: { origin }, data: input });
  expect(created.status()).toBe(201);
  const movie = await created.json();
  await page.goto('/admin/movies');
  await page.getByLabel('Tìm kiếm dữ liệu').fill(input.title);
  await page
    .getByRole('button')
    .filter({ has: page.locator('svg.lucide-search') })
    .click();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.getByLabel('Chỉnh sửa', { exact: true }).click();
  await page.getByLabel('Tên phim *', { exact: true }).fill(input.title + ' Updated');
  await page.getByRole('button', { name: 'Lưu dữ liệu', exact: true }).click();
  await expect(page.getByText(input.title + ' Updated', { exact: true })).toBeVisible();
  expect(
    (await request.delete('/api/admin/movies/' + movie.id, { headers: { origin } })).status(),
  ).toBe(200);
  const csv = await request.get('/api/admin/reports');
  expect(csv.status()).toBe(200);
  expect(csv.headers()['content-type']).toContain('text/csv');
  expect((await csv.text()).includes('Mã giao dịch')).toBe(true);
});
test('Staff chỉ thấy rạp phân công, QR giả bị từ chối', async ({ page, request }) => {
  await login(request, 'staff@cinestar.local');
  await page.context().addCookies(await request.storageState().then((s) => s.cookies));
  await page.goto('/staff');
  await expect(page.getByRole('heading', { name: 'Chào đón những người yêu phim.' })).toBeVisible();
  const cinemas = await (await request.get('/api/staff/cinemas')).json();
  expect(cinemas).toHaveLength(1);
  expect(cinemas[0].id).toBe('cinema-0');
  expect(
    (
      await request.post('/api/staff/check-in', {
        headers: { origin },
        data: { payload: 'TKT-FAKE.invalid-signature' },
      })
    ).status(),
  ).toBe(400);
  expect((await request.get('/api/admin/users')).status()).toBe(403);
});

test('Website localhost:2006 và bố cục desktop/tablet/mobile', async ({ page }) => {
  for (const [name, width, height] of [
    ['desktop', 1440, 1000],
    ['tablet', 768, 1024],
    ['mobile', 390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('http://localhost:2006/');
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('.news-card')).toHaveCount(3);
    await page
      .locator('img[loading=lazy]')
      .evaluateAll((imgs) => imgs.forEach((img) => ((img as HTMLImageElement).loading = 'eager')));
    await expect
      .poll(() =>
        page
          .locator('img')
          .evaluateAll((imgs) =>
            imgs.every(
              (img) =>
                (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0,
            ),
          ),
      )
      .toBe(true);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.screenshot({
      path: '.runtime/website-' + name + '.png',
      fullPage: true,
      animations: 'disabled',
    });
  }
});
