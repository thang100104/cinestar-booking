import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { AppError, assert } from '@/lib/errors';
import {
  automationSettingsSchema,
  automationConfigSchema,
  defaultAutomationConfig,
  planAiShowtimes,
  proposalItemsSchema,
  vietnamDay,
  type AutomationConfig,
} from '@/lib/showtime-automation';
import { analyzeScheduleDemand, scheduleAiStatus, type DemandInput } from './schedule-ai';
import { saveShowtimeInTransaction } from './schedule';
import { transaction } from './transactions';
const id = 'default';
async function admin(actorId: string, tx: Prisma.TransactionClient = db) {
  const user = await tx.user.findUnique({ where: { id: actorId } });
  assert(
    user?.role === 'ADMIN' && user.active && !user.deletedAt,
    'Chỉ Admin được quản lý đề xuất lịch.',
    403,
  );
}
async function lockConfig(tx: Prisma.TransactionClient) {
  if (!(await tx.showtimeAutomation.findUnique({ where: { id }, select: { id: true } })))
    await tx.showtimeAutomation.createMany({
      data: [{ id, config: defaultAutomationConfig }],
      skipDuplicates: true,
    });
  await tx.$queryRaw`SELECT id FROM showtime_automation WHERE id = ${id} FOR UPDATE`;
  return tx.showtimeAutomation.findUniqueOrThrow({ where: { id } });
}
async function resources(config: AutomationConfig) {
  const [rooms, movies] = await Promise.all([
    db.room.findMany({
      where: {
        active: true,
        cinema: { active: true, deletedAt: null },
        seats: { some: { active: true } },
        ...(config.roomIds.length ? { id: { in: config.roomIds } } : {}),
      },
      include: { cinema: { select: { name: true } } },
      orderBy: { id: 'asc' },
      take: 100,
    }),
    db.movie.findMany({
      where: {
        deletedAt: null,
        status: { in: ['NOW_SHOWING', 'SPECIAL'] },
        ...(config.movieIds.length ? { id: { in: config.movieIds } } : {}),
      },
      select: { id: true, title: true, duration: true, releaseDate: true },
      orderBy: { id: 'asc' },
      take: 100,
    }),
  ]);
  return { rooms, movies };
}
export async function getShowtimeAutomation(actorId: string) {
  await admin(actorId);
  const [row, options, pending, recent] = await Promise.all([
    db.showtimeAutomation.findUnique({ where: { id } }),
    resources(defaultAutomationConfig),
    db.showtimeProposal.findMany({
      where: { automationId: id, status: 'PENDING' },
      orderBy: [{ createdAt: 'desc' }, { day: 'asc' }],
      take: 500,
    }),
    db.showtimeProposal.findMany({
      where: { automationId: id, status: { not: 'PENDING' } },
      orderBy: [{ createdAt: 'desc' }, { day: 'asc' }],
      take: 50,
    }),
  ]);
  return {
    settings: {
      enabled: row?.enabled || false,
      config: row ? automationConfigSchema.parse(row.config) : defaultAutomationConfig,
      revision: row?.revision || 0,
      nextRunAt: row?.nextRunAt || null,
      lastRunAt: row?.lastRunAt || null,
      lastFinishedAt: row?.lastFinishedAt || null,
      lastCreated: row?.lastCreated || 0,
      lastSkipped: row?.lastSkipped || 0,
      lastError: row?.lastError || null,
      running: Boolean(row?.leaseUntil && row.leaseUntil > new Date()),
    },
    ai: scheduleAiStatus(),
    rooms: options.rooms.map((r) => ({ id: r.id, name: `${r.cinema.name} / ${r.name}` })),
    movies: options.movies,
    proposals: [...pending, ...recent],
  };
}
export async function saveShowtimeAutomation(actorId: string, body: unknown) {
  const data = automationSettingsSchema.parse(body);
  await admin(actorId);
  if (data.enabled) {
    assert(
      scheduleAiStatus().configured,
      'Cần cấu hình OpenAI trên server trước khi bật tác vụ tự động.',
      503,
    );
    const available = await resources(data.config);
    assert(
      available.rooms.length && available.movies.length,
      'Cần ít nhất một phòng có ghế và một phim đang chiếu.',
    );
    assert(
      !data.config.roomIds.length || available.rooms.length === data.config.roomIds.length,
      'Có phòng không khả dụng.',
    );
    assert(
      !data.config.movieIds.length || available.movies.length === data.config.movieIds.length,
      'Có phim không khả dụng.',
    );
  }
  return transaction(async (tx) => {
    await admin(actorId, tx);
    await lockConfig(tx);
    const row = await tx.showtimeAutomation.update({
      where: { id },
      data: {
        enabled: data.enabled,
        config: data.config,
        revision: { increment: 1 },
        nextRunAt: data.enabled ? new Date() : null,
        lastError: null,
      },
    });
    await tx.showtimeProposal.updateMany({
      where: { automationId: id, status: 'PENDING' },
      data: { status: 'STALE' },
    });
    await tx.auditLog.create({
      data: {
        userId: actorId,
        action: 'AI_SCHEDULE_CONFIGURED',
        entity: 'showtime_automation',
        entityId: id,
      },
    });
    return { revision: row.revision };
  });
}
async function demandInput(
  config: AutomationConfig,
  movies: Awaited<ReturnType<typeof resources>>['movies'],
  now: Date,
): Promise<DemandInput> {
  const shows = await db.showtime.findMany({
    where: {
      active: true,
      movieId: { in: movies.map((m) => m.id) },
      startsAt: { gte: new Date(+now - 60 * 86400000), lt: now },
    },
    select: {
      movieId: true,
      startsAt: true,
      _count: { select: { seats: true } },
      bookings: { where: { status: 'PAID' }, select: { _count: { select: { items: true } } } },
    },
    orderBy: { startsAt: 'desc' },
    take: 2000,
  });
  const totals = new Map<string, DemandInput['demand'][number]>();
  for (const show of shows) {
    const local = new Date(+show.startsAt + 7 * 3600000),
      weekday = local.getUTCDay() + 1,
      hour = local.getUTCHours();
    const key = `${show.movieId}/${weekday}/${hour}`,
      item = totals.get(key) || {
        movieId: show.movieId,
        weekday,
        hour,
        shows: 0,
        capacity: 0,
        paidSeats: 0,
      };
    item.shows++;
    item.capacity += show._count.seats;
    item.paidSeats += show.bookings.reduce((n, b) => n + b._count.items, 0);
    totals.set(key, item);
  }
  return {
    movies: movies.map((m) => ({ ...m, releaseDate: m.releaseDate.toISOString() })),
    times: config.slots.map((s) => s.time),
    historyDays: 60,
    sampledShows: shows.length,
    demand: [...totals.values()],
  };
}
export async function generateShowtimeProposals(actorId?: string, expectedRevision?: number) {
  const manual = Boolean(actorId);
  if (actorId) await admin(actorId);
  const current = await db.showtimeAutomation.findUnique({ where: { id } });
  if (!current || (!manual && !current.enabled))
    return { status: 'disabled', proposals: 0, planned: 0 };
  const token = randomUUID(),
    now = new Date();
  const claim = await transaction(async (tx) => {
    const row = await lockConfig(tx);
    if (actorId) await admin(actorId, tx);
    if (manual)
      assert(row.revision === expectedRevision, 'Cấu hình đã thay đổi. Vui lòng tải lại.', 409);
    if (!manual && (!row.enabled || (row.nextRunAt && row.nextRunAt > now))) return null;
    if (row.leaseUntil && row.leaseUntil > now) return null;
    if (await tx.showtimeProposal.count({ where: { automationId: id, status: 'PENDING' } })) {
      if (!manual)
        await tx.showtimeAutomation.update({
          where: { id },
          data: { nextRunAt: new Date(+now + 86400000) },
        });
      return null;
    }
    await tx.showtimeAutomation.update({
      where: { id },
      data: {
        leaseToken: token,
        leaseUntil: new Date(+now + 300000),
        lastRunAt: now,
        lastError: null,
      },
    });
    return row;
  });
  if (!claim) return { status: 'busy_or_waiting_review', proposals: 0, planned: 0 };
  try {
    const config = automationConfigSchema.parse(claim.config);
    const { rooms, movies } = await resources(config);
    assert(rooms.length && movies.length, 'Không có phòng/phim khả dụng để đề xuất.');
    const input = await demandInput(config, movies, now);
    const analysis = await analyzeScheduleDemand(input);
    const occupied = await db.showtime.findMany({
      where: {
        roomId: { in: rooms.map((r) => r.id) },
        endsAt: { gt: now },
        startsAt: {
          lt: new Date(
            +new Date(vietnamDay(now) + 'T00:00:00+07:00') + config.horizonDays * 86400000,
          ),
        },
      },
      select: { roomId: true, startsAt: true, endsAt: true },
    });
    const plan = planAiShowtimes(
      config,
      rooms.map((r) => ({ ...r, name: `${r.cinema.name} / ${r.name}`.slice(0, 300) })),
      movies,
      occupied,
      analysis.recommendations,
      now,
    );
    const groups: (typeof plan.items)[] = [];
    for (const item of plan.items) {
      const last = groups.at(-1);
      if (
        !last ||
        last.length >= 60 ||
        vietnamDay(new Date(last[0].startsAt)) !== vietnamDay(new Date(item.startsAt))
      )
        groups.push([item]);
      else last.push(item);
    }
    return await transaction(async (tx) => {
      const row = await lockConfig(tx);
      assert(
        row.leaseToken === token &&
          row.revision === claim.revision &&
          row.leaseUntil &&
          row.leaseUntil > new Date(),
        'Cấu hình hoặc lượt phân tích đã thay đổi. Hãy tạo lại đề xuất.',
        409,
      );
      for (const items of groups)
        await tx.showtimeProposal.create({
          data: {
            automationId: id,
            configRevision: row.revision,
            day: vietnamDay(new Date(items[0].startsAt)),
            items,
            analysis: analysis.summary,
            demand: input,
            model: scheduleAiStatus().model!,
            createdBy: actorId || null,
          },
        });
      await tx.showtimeAutomation.update({
        where: { id },
        data: {
          leaseToken: null,
          leaseUntil: null,
          nextRunAt: new Date(Date.now() + 86400000),
          lastFinishedAt: new Date(),
          lastCreated: plan.items.length,
          lastSkipped: plan.skipped,
          lastError: null,
        },
      });
      await tx.auditLog.create({
        data: {
          userId: actorId || null,
          action: 'AI_SCHEDULE_PROPOSED',
          entity: 'showtime_automation',
          entityId: id,
          detail: JSON.stringify({
            proposals: groups.length,
            planned: plan.items.length,
            sampledShows: input.sampledShows,
          }),
        },
      });
      return { status: 'proposed', proposals: groups.length, planned: plan.items.length };
    });
  } catch (error) {
    const message =
      error instanceof AppError
        ? error.message.slice(0, 191)
        : 'Phân tích chưa hoàn tất. Không có suất chiếu nào được công bố.';
    await transaction(async (tx) => {
      const row = await lockConfig(tx);
      if (row.leaseToken !== token) return;
      await tx.showtimeAutomation.update({
        where: { id },
        data: {
          leaseToken: null,
          leaseUntil: null,
          ...(row.revision === claim.revision
            ? {
                nextRunAt: new Date(Date.now() + 3600000),
                lastError: message,
              }
            : {}),
          lastFinishedAt: new Date(),
        },
      });
    });
    throw error;
  }
}
export async function approveShowtimeProposal(actorId: string, proposalId: string) {
  try {
    return await transaction(async (tx) => {
      await admin(actorId, tx);
      const settings = await lockConfig(tx);
      await tx.$queryRaw`SELECT id FROM showtime_proposals WHERE id = ${proposalId} FOR UPDATE`;
      const proposal = await tx.showtimeProposal.findUnique({ where: { id: proposalId } });
      assert(proposal, 'Không tìm thấy đề xuất.', 404);
      if (proposal.status === 'APPROVED')
        return { status: 'APPROVED', duplicate: true, showtimeIds: proposal.approvedShowtimeIds };
      assert(
        proposal.status === 'PENDING' && proposal.configRevision === settings.revision,
        'Đề xuất đã hết hiệu lực hoặc đã được xử lý.',
        409,
      );
      const config = automationConfigSchema.parse(settings.config),
        items = proposalItemsSchema.parse(proposal.items),
        showtimeIds: string[] = [];
      for (const item of [...items].sort(
        (a, b) => a.roomId.localeCompare(b.roomId) || a.startsAt.localeCompare(b.startsAt),
      )) {
        const startsAt = new Date(item.startsAt);
        assert(
          +startsAt > Date.now() + config.leadMinutes * 60000,
          'Đề xuất đã quá gần giờ chiếu. Hãy tạo lại.',
          409,
        );
        assert(
          !config.roomIds.length || config.roomIds.includes(item.roomId),
          'Phòng nằm ngoài cấu hình.',
          409,
        );
        assert(
          !config.movieIds.length || config.movieIds.includes(item.movieId),
          'Phim nằm ngoài cấu hình.',
          409,
        );
        const localTime = new Date(+startsAt + 7 * 3600000).toISOString().slice(11, 16);
        assert(
          config.slots.some((s) => s.time === localTime && s.price === item.basePrice),
          'Khung giờ hoặc giá đã thay đổi.',
          409,
        );
        await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${item.roomId} FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM movies WHERE id = ${item.movieId} FOR UPDATE`;
        const [room, movie] = await Promise.all([
          tx.room.findUnique({ where: { id: item.roomId } }),
          tx.movie.findUnique({ where: { id: item.movieId } }),
        ]);
        assert(
          room &&
            movie &&
            !movie.deletedAt &&
            ['NOW_SHOWING', 'SPECIAL'].includes(movie.status) &&
            movie.releaseDate <= startsAt,
          'Phòng/phim đã thay đổi. Hãy tạo lại đề xuất.',
          409,
        );
        const conflict = await tx.showtime.findFirst({
          where: {
            roomId: item.roomId,
            startsAt: { lt: new Date(+startsAt + (movie.duration + room.cleaningMinutes) * 60000) },
            endsAt: { gt: new Date(+startsAt - room.cleaningMinutes * 60000) },
          },
        });
        assert(
          !conflict,
          'Lịch phòng đã thay đổi hoặc khung giờ đã bị tắt. Hãy tạo lại đề xuất.',
          409,
        );
        const show = await saveShowtimeInTransaction(tx, {
          roomId: item.roomId,
          movieId: item.movieId,
          startsAt,
          basePrice: item.basePrice,
        });
        showtimeIds.push(show.id);
        await tx.auditLog.create({
          data: {
            userId: actorId,
            action: 'AI_SHOWTIME_APPROVED',
            entity: 'showtimes',
            entityId: show.id,
            detail: JSON.stringify({ proposalId }),
          },
        });
      }
      await tx.showtimeProposal.update({
        where: { id: proposalId },
        data: {
          status: 'APPROVED',
          reviewedBy: actorId,
          reviewedAt: new Date(),
          approvedShowtimeIds: showtimeIds,
        },
      });
      return { status: 'APPROVED', duplicate: false, showtimeIds };
    });
  } catch (error) {
    if (error instanceof AppError && [400, 409].includes(error.status))
      await db.showtimeProposal.updateMany({
        where: { id: proposalId, status: 'PENDING' },
        data: { status: 'STALE' },
      });
    throw error;
  }
}
export async function rejectShowtimeProposal(actorId: string, proposalId: string, note: string) {
  assert(note.trim().length >= 5 && note.length <= 500, 'Ghi chú từ 5 đến 500 ký tự.');
  return transaction(async (tx) => {
    await admin(actorId, tx);
    await lockConfig(tx);
    await tx.$queryRaw`SELECT id FROM showtime_proposals WHERE id = ${proposalId} FOR UPDATE`;
    const p = await tx.showtimeProposal.findUnique({ where: { id: proposalId } });
    assert(p?.status === 'PENDING', 'Đề xuất không còn chờ duyệt.', 409);
    await tx.showtimeProposal.update({
      where: { id: proposalId },
      data: {
        status: 'REJECTED',
        reviewedBy: actorId,
        reviewedAt: new Date(),
        reviewNote: note.trim(),
      },
    });
    await tx.auditLog.create({
      data: {
        userId: actorId,
        action: 'AI_SCHEDULE_REJECTED',
        entity: 'showtime_proposals',
        entityId: proposalId,
      },
    });
    return { status: 'REJECTED' };
  });
}
