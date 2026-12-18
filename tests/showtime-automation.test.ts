import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { db } from '@/lib/db';
import * as ai from '@/services/schedule-ai';
import {
  approveShowtimeProposal,
  generateShowtimeProposals,
  getShowtimeAutomation,
  rejectShowtimeProposal,
  saveShowtimeAutomation,
} from '@/services/showtime-automation';
import { defaultAutomationConfig, vietnamDay } from '@/lib/showtime-automation';
import { saveShowtime } from '@/services/schedule';
let admin: string, customer: string, roomId: string, movieId: string;
const suffix = randomUUID();
const config = {
  ...defaultAutomationConfig,
  horizonDays: 2,
  leadMinutes: 15,
  slots: [{ time: '23:00', price: 87000 }],
};
beforeAll(async () => {
  if (new URL(process.env.DATABASE_URL!).pathname !== '/cinestar_test')
    throw new Error('Test DB required');
  admin = (
    await db.user.create({
      data: {
        name: 'AI tester',
        email: `ai-admin-${suffix}@test.local`,
        passwordHash: 'test-only',
        role: 'ADMIN',
      },
    })
  ).id;
  customer = (
    await db.user.create({
      data: {
        name: 'AI customer',
        email: `ai-user-${suffix}@test.local`,
        passwordHash: 'test-only',
        role: 'CUSTOMER',
      },
    })
  ).id;
  const cinema = await db.cinema.create({
    data: { name: 'AI Test', city: 'Test', address: 'Test' },
  });
  roomId = (
    await db.room.create({
      data: { cinemaId: cinema.id, name: 'AI Test room', format: '2D', cleaningMinutes: 15 },
    })
  ).id;
  const seatType = await db.seatType.findFirstOrThrow();
  await db.seat.create({ data: { roomId, seatTypeId: seatType.id, row: 'A', number: 1 } });
  movieId = (
    await db.movie.create({
      data: {
        slug: `ai-${suffix}`,
        title: 'AI Test Movie',
        englishTitle: 'Test',
        description: 'Test',
        poster: '/posters/movie-0.svg',
        backdrop: '/assets/orbit.jpg',
        duration: 90,
        releaseDate: new Date('2020-01-01'),
        status: 'NOW_SHOWING',
      },
    })
  ).id;
  config.roomIds = [roomId];
  config.movieIds = [movieId];
});
beforeEach(async () => {
  vi.restoreAllMocks();
  vi.stubEnv('OPENAI_SCHEDULE_MODEL', 'test-fixture');
  await saveShowtimeAutomation(admin, { enabled: false, config });
});
afterAll(async () => {
  vi.restoreAllMocks();
  if (admin)
    await saveShowtimeAutomation(admin, { enabled: false, config: defaultAutomationConfig });
  vi.unstubAllEnvs();
  await db.$disconnect();
});
async function fixture(items = 1) {
  const settings = await db.showtimeAutomation.findUniqueOrThrow({ where: { id: 'default' } });
  const start = new Date(Date.now() + 5 * 86400000);
  start.setUTCHours(16, 0, 0, 0);
  // Fixture config permits this time; revision remains the reviewed config.
  return db.showtimeProposal.create({
    data: {
      automationId: 'default',
      configRevision: settings.revision,
      day: vietnamDay(start),
      model: 'test-fixture',
      analysis: 'Phân tích giả lập kiểm thử',
      demand: { sampledShows: 0 },
      items: Array.from({ length: items }, (_, i) => ({
        roomId,
        roomName: 'AI Test room',
        movieId,
        movieTitle: 'AI Test Movie',
        startsAt: new Date(+start + i * 86400000).toISOString(),
        basePrice: 87000,
        reason: 'Test fixture',
      })),
    },
  });
}
describe('MySQL AI proposal workflow', () => {
  it('enforces Admin permission at service boundary', async () => {
    for (const action of [
      () => getShowtimeAutomation(customer),
      () => saveShowtimeAutomation(customer, { enabled: false, config }),
      () => generateShowtimeProposals(customer, 0),
      () => approveShowtimeProposal(customer, 'missing'),
      () => rejectShowtimeProposal(customer, 'missing', 'Không phù hợp'),
    ])
      await expect(action()).rejects.toMatchObject({ status: 403 });
  });
  it('creates only proposals, blocks repeated generation and sends aggregate data', async () => {
    const spy = vi.spyOn(ai, 'analyzeScheduleDemand').mockImplementation(async () => ({
      summary: 'Dữ liệu chưa đủ',
      recommendations: Array.from({ length: 7 }, (_, i) => ({
        movieId,
        weekday: i + 1,
        time: '23:00',
        priority: 80,
        reason: 'Mẫu kiểm thử',
      })),
    }));
    const before = await db.showtime.count({ where: { roomId } });
    const revision = (await getShowtimeAutomation(admin)).settings.revision;
    const result = await generateShowtimeProposals(admin, revision);
    expect(result.status).toBe('proposed');
    expect(result.proposals).toBeGreaterThan(0);
    expect(await db.showtime.count({ where: { roomId } })).toBe(before);
    expect((await generateShowtimeProposals(admin, revision)).status).toBe(
      'busy_or_waiting_review',
    );
    expect(spy).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(spy.mock.calls[0])).not.toMatch(/email|passwordHash|accountNumber/);
  });
  it('approves once with seat inventory and repeat approval is idempotent', async () => {
    const proposal = await fixture();
    await Promise.all([
      approveShowtimeProposal(admin, proposal.id),
      approveShowtimeProposal(admin, proposal.id),
    ]);
    const result = await db.showtimeProposal.findUniqueOrThrow({ where: { id: proposal.id } });
    expect(result.status).toBe('APPROVED');
    const ids = result.approvedShowtimeIds as string[];
    expect(ids).toHaveLength(1);
    expect(await db.showtimeSeat.count({ where: { showtimeId: ids[0] } })).toBe(1);
  });
  it('rolls back the whole batch when a later item conflicts', async () => {
    const proposal = await fixture(2);
    const items = proposal.items as { startsAt: string }[];
    // Different dates from the preceding idempotency case.
    const shifted = items.map((item) => ({
      ...item,
      startsAt: new Date(+new Date(item.startsAt) + 10 * 86400000).toISOString(),
    }));
    await db.showtimeProposal.update({ where: { id: proposal.id }, data: { items: shifted } });
    await saveShowtime({
      roomId,
      movieId,
      startsAt: new Date(shifted[1].startsAt),
      basePrice: 87000,
    });
    const count = await db.showtime.count({ where: { roomId } });
    await expect(approveShowtimeProposal(admin, proposal.id)).rejects.toMatchObject({
      status: 409,
    });
    expect(await db.showtime.count({ where: { roomId } })).toBe(count);
    expect(
      (await db.showtimeProposal.findUniqueOrThrow({ where: { id: proposal.id } })).status,
    ).toBe('STALE');
  });
  it('invalidates pending proposals after config changes', async () => {
    const proposal = await fixture();
    await saveShowtimeAutomation(admin, { enabled: false, config });
    await expect(approveShowtimeProposal(admin, proposal.id)).rejects.toMatchObject({
      status: 409,
    });
  });
  it('rejects without publishing and retains review reason', async () => {
    const proposal = await fixture();
    const count = await db.showtime.count({ where: { roomId } });
    await rejectShowtimeProposal(admin, proposal.id, 'Không phù hợp nhu cầu');
    expect(await db.showtime.count({ where: { roomId } })).toBe(count);
    expect(
      (await db.showtimeProposal.findUniqueOrThrow({ where: { id: proposal.id } })).reviewNote,
    ).toBe('Không phù hợp nhu cầu');
  });
  it('releases lease after AI failure, with no published shows', async () => {
    vi.spyOn(ai, 'analyzeScheduleDemand').mockRejectedValue(new Error('private-provider-error'));
    const count = await db.showtime.count({ where: { roomId } });
    await expect(
      generateShowtimeProposals(admin, (await getShowtimeAutomation(admin)).settings.revision),
    ).rejects.toThrow();
    const settings = await db.showtimeAutomation.findUniqueOrThrow({ where: { id: 'default' } });
    expect(settings.leaseToken).toBeNull();
    expect(settings.lastError).not.toContain('private-provider-error');
    expect(await db.showtime.count({ where: { roomId } })).toBe(count);
    expect((await generateShowtimeProposals()).status).toBe('disabled');
  });
});

it('scheduled generation queues proposals only, and waits 24 hours before another run', async () => {
  vi.stubEnv('OPENAI_API_KEY', 'test-fixture-key');
  const spy = vi
    .spyOn(ai, 'analyzeScheduleDemand')
    .mockResolvedValue({
      summary: 'Scheduled test fixture',
      recommendations: Array.from({ length: 7 }, (_, i) => ({
        movieId,
        weekday: i + 1,
        time: '23:00',
        priority: 80,
        reason: 'Test',
      })),
    });
  await saveShowtimeAutomation(admin, { enabled: true, config });
  const before = await db.showtime.count({ where: { roomId } });
  const started = Date.now();
  expect((await generateShowtimeProposals()).status).toBe('proposed');
  const settings = await db.showtimeAutomation.findUniqueOrThrow({ where: { id: 'default' } });
  expect(+settings.nextRunAt!).toBeGreaterThanOrEqual(started + 86400000);
  expect((await generateShowtimeProposals()).status).toBe('busy_or_waiting_review');
  expect(spy).toHaveBeenCalledTimes(1);
  expect(await db.showtime.count({ where: { roomId } })).toBe(before);
});
it('a concurrent generator cannot acquire an existing AI lease', async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let entered!: () => void;
  const waiting = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const spy = vi.spyOn(ai, 'analyzeScheduleDemand').mockImplementation(async () => {
    entered();
    await gate;
    return {
      summary: 'Lease test',
      recommendations: Array.from({ length: 7 }, (_, i) => ({
        movieId,
        weekday: i + 1,
        time: '23:00',
        priority: 80,
        reason: 'Test',
      })),
    };
  });
  const revision = (await getShowtimeAutomation(admin)).settings.revision;
  const first = generateShowtimeProposals(admin, revision);
  try {
    await waiting;
    expect((await generateShowtimeProposals(admin, revision)).status).toBe(
      'busy_or_waiting_review',
    );
    expect(spy).toHaveBeenCalledTimes(1);
  } finally {
    release();
  }
  expect((await first).status).toBe('proposed');
});
it('configuration changes during AI analysis discard results and preserve the new schedule state', async () => {
  vi.spyOn(ai, 'analyzeScheduleDemand').mockImplementation(async () => {
    await saveShowtimeAutomation(admin, { enabled: false, config });
    return {
      summary: 'Stale analysis',
      recommendations: Array.from({ length: 7 }, (_, i) => ({
        movieId,
        weekday: i + 1,
        time: '23:00',
        priority: 80,
        reason: 'Test',
      })),
    };
  });
  const before = await db.showtime.count({ where: { roomId } });
  await expect(
    generateShowtimeProposals(admin, (await getShowtimeAutomation(admin)).settings.revision),
  ).rejects.toMatchObject({ status: 409 });
  const row = await db.showtimeAutomation.findUniqueOrThrow({ where: { id: 'default' } });
  expect(row.nextRunAt).toBeNull();
  expect(row.leaseToken).toBeNull();
  expect(row.lastError).toBeNull();
  expect(await db.showtime.count({ where: { roomId } })).toBe(before);
  expect(await db.showtimeProposal.count({ where: { status: 'PENDING' } })).toBe(0);
});
it('pending reviews remain visible even with more than 100 newer history rows', async () => {
  const pending = await fixture();
  await db.showtimeProposal.createMany({
    data: Array.from({ length: 101 }, (_, i) => ({
      automationId: 'default',
      configRevision: pending.configRevision,
      status: 'STALE',
      day: pending.day,
      items: pending.items!,
      analysis: 'Synthetic history',
      demand: { sampledShows: 0 },
      model: 'test-fixture',
      createdAt: new Date(Date.now() + 100000 + i),
    })),
  });
  const result = await getShowtimeAutomation(admin);
  expect(result.proposals.some((p) => p.id === pending.id)).toBe(true);
  expect(result.proposals.filter((p) => p.status !== 'PENDING')).toHaveLength(50);
});
