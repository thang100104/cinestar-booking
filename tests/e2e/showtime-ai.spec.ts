import { test, expect } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
const db = new PrismaClient({ log: [] });
const headers = { origin: 'http://localhost:2007' };
test.afterAll(() => db.$disconnect());
test('Admin reviews AI fixture before publishing, rejects another group and mobile fits', async ({
  page,
  request,
}) => {
  test.setTimeout(180000);
  if (new URL(process.env.DATABASE_URL!).pathname !== '/cinestar_test')
    throw new Error('Test DB required');
  expect((await request.get('/api/admin/showtime-automation')).status()).toBe(401);
  expect(
    (
      await request.post('/api/auth/login', {
        headers,
        data: { email: 'admin@cinestar.local', password: process.env.SEED_PASSWORD },
      })
    ).status(),
  ).toBe(200);
  const marker = randomUUID();
  const cinema = await db.cinema.create({
    data: { name: 'AI E2E', city: 'Test', address: 'Test' },
  });
  const room = await db.room.create({ data: { cinemaId: cinema.id, name: 'AI E2E room' } });
  const seatType = await db.seatType.findFirstOrThrow();
  await db.seat.create({ data: { roomId: room.id, seatTypeId: seatType.id, row: 'A', number: 1 } });
  const movie = await db.movie.create({
    data: {
      slug: 'ai-e2e-' + marker,
      title: 'AI E2E Movie',
      englishTitle: 'Test',
      description: 'Synthetic AI fixture, no real model call',
      poster: '/posters/movie-0.svg',
      backdrop: '/assets/orbit.jpg',
      duration: 90,
      releaseDate: new Date('2020-01-01'),
      status: 'NOW_SHOWING',
    },
  });
  const config = {
    horizonDays: 14,
    leadMinutes: 15,
    roomIds: [room.id],
    movieIds: [movie.id],
    slots: [{ time: '19:00', price: 89000 }],
  };
  expect(
    (
      await request.patch('/api/admin/showtime-automation', {
        headers,
        data: { enabled: false, config },
      })
    ).status(),
  ).toBe(200);
  const settings = await db.showtimeAutomation.findUniqueOrThrow({ where: { id: 'default' } });
  const start = new Date(Date.now() + 3 * 86400000);
  start.setUTCHours(12, 0, 0, 0);
  const proposal = await db.showtimeProposal.create({
    data: {
      automationId: 'default',
      configRevision: settings.revision,
      day: start.toISOString().slice(0, 10),
      model: 'e2e-fixture',
      analysis: 'Phân tích giả lập E2E để kiểm thử Admin duyệt',
      demand: { sampledShows: 0 },
      items: [
        {
          roomId: room.id,
          roomName: room.name,
          movieId: movie.id,
          movieTitle: movie.title,
          startsAt: start.toISOString(),
          basePrice: 89000,
          reason: 'Dữ liệu giả lập',
        },
      ],
    },
  });
  expect(await db.showtime.count({ where: { roomId: room.id } })).toBe(0);
  await page.context().addCookies((await request.storageState()).cookies);
  await page.goto('/admin/showtime-automation');
  await expect(page.getByRole('heading', { name: 'AI đề xuất lịch chiếu' })).toBeVisible();
  // One pending group was created in the dedicated test database.
  await page
    .getByTestId('proposal-' + proposal.id)
    .getByRole('button', { name: 'Duyệt nhóm lịch', exact: true })
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await db.showtime.count({ where: { roomId: room.id } })).toBe(0);
  await page.getByRole('button', { name: 'Xác nhận duyệt lịch', exact: true }).click();
  await expect
    .poll(
      async () =>
        (await db.showtimeProposal.findUniqueOrThrow({ where: { id: proposal.id } })).status,
    )
    .toBe('APPROVED');
  const shows = await db.showtime.findMany({
    where: { roomId: room.id },
    include: { _count: { select: { seats: true } } },
  });
  expect(shows).toHaveLength(1);
  expect(shows[0]._count.seats).toBe(1);
  expect(shows[0].basePrice).toBe(89000);
  expect(
    (
      await request.post(`/api/admin/showtime-proposals/${proposal.id}/approve`, {
        headers,
        data: {},
      })
    ).status(),
  ).toBe(200);
  expect(await db.showtime.count({ where: { roomId: room.id } })).toBe(1);
  const rejected = await db.showtimeProposal.create({
    data: {
      automationId: 'default',
      configRevision: settings.revision,
      day: start.toISOString().slice(0, 10),
      model: 'e2e-fixture',
      analysis: 'Đề xuất giả lập cần từ chối',
      demand: { sampledShows: 0 },
      items: proposal.items!,
    },
  });
  await page.reload();
  await page
    .getByTestId('proposal-' + rejected.id)
    .getByRole('button', { name: 'Từ chối nhóm lịch', exact: true })
    .click();
  await page.getByRole('dialog').locator('textarea').fill('Chưa phù hợp nhu cầu thực tế');
  await page.getByRole('button', { name: 'Xác nhận từ chối lịch', exact: true }).click();
  await expect
    .poll(
      async () =>
        (await db.showtimeProposal.findUniqueOrThrow({ where: { id: rejected.id } })).status,
    )
    .toBe('REJECTED');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: '.runtime/ai-admin-mobile.png', fullPage: true });
  await request.post('/api/auth/logout', { headers });
  await request.post('/api/auth/login', {
    headers,
    data: { email: 'customer@cinestar.local', password: process.env.SEED_PASSWORD },
  });
  expect((await request.get('/api/admin/showtime-automation')).status()).toBe(403);
  expect(
    (
      await request.post(`/api/admin/showtime-proposals/${proposal.id}/approve`, {
        headers,
        data: {},
      })
    ).status(),
  ).toBe(403);
});
