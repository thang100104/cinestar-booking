import { z } from 'zod';

export const automationConfigSchema = z.object({
  horizonDays: z.number().int().min(1).max(30),
  leadMinutes: z.number().int().min(15).max(1440),
  roomIds: z
    .array(z.string().min(1).max(191))
    .max(100)
    .refine((v) => new Set(v).size === v.length),
  movieIds: z
    .array(z.string().min(1).max(191))
    .max(100)
    .refine((v) => new Set(v).size === v.length),
  slots: z
    .array(
      z.object({
        time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
        price: z.number().int().min(1000).max(2000000),
      }),
    )
    .min(1)
    .max(6)
    .refine((v) => new Set(v.map((s) => s.time)).size === v.length, 'Giờ chiếu không được trùng.'),
});
export type AutomationConfig = z.infer<typeof automationConfigSchema>;
export const defaultAutomationConfig: AutomationConfig = {
  horizonDays: 14,
  leadMinutes: 60,
  roomIds: [],
  movieIds: [],
  slots: [
    { time: '09:30', price: 75000 },
    { time: '14:00', price: 75000 },
    { time: '19:00', price: 95000 },
  ],
};
export const automationSettingsSchema = z.object({
  enabled: z.boolean(),
  config: automationConfigSchema,
});
export function vietnamDay(now: Date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
export function automationSlots(config: AutomationConfig, now: Date) {
  const midnight = new Date(vietnamDay(now) + 'T00:00:00+07:00');
  const result: { startsAt: Date; price: number; day: number; slot: number }[] = [];
  const slots = [...config.slots].sort((a, b) => a.time.localeCompare(b.time));
  for (let day = 0; day < config.horizonDays; day++) {
    for (let slot = 0; slot < slots.length; slot++) {
      const [hour, minute] = slots[slot].time.split(':').map(Number);
      const startsAt = new Date(+midnight + day * 86400000 + (hour * 60 + minute) * 60000);
      if (+startsAt > +now + config.leadMinutes * 60000)
        result.push({ startsAt, price: slots[slot].price, day, slot });
    }
  }
  return result;
}

export const proposalItemSchema = z
  .object({
    roomId: z.string().min(1).max(191),
    roomName: z.string().max(300),
    movieId: z.string().min(1).max(191),
    movieTitle: z.string().max(191),
    startsAt: z.iso.datetime(),
    basePrice: z.number().int().min(1000).max(2000000),
    reason: z.string().max(300),
  })
  .strict();
export const proposalItemsSchema = z.array(proposalItemSchema).min(1).max(60);
export type ProposalItem = z.infer<typeof proposalItemSchema>;
type PlanningRoom = { id: string; name: string; cleaningMinutes: number };
type PlanningMovie = { id: string; title: string; duration: number; releaseDate: Date };
type PlanningBlock = { roomId: string; startsAt: Date; endsAt: Date };
type Recommendation = {
  movieId: string;
  weekday: number;
  time: string;
  priority: number;
  reason: string;
};
export function planAiShowtimes(
  config: AutomationConfig,
  rooms: PlanningRoom[],
  movies: PlanningMovie[],
  occupied: PlanningBlock[],
  recommendations: Recommendation[],
  now: Date,
) {
  const items: ProposalItem[] = [],
    blocks = [...occupied],
    usage = new Map<string, number>();
  let skipped = 0;
  for (const slot of automationSlots(config, now)) {
    const day = vietnamDay(slot.startsAt);
    const weekday = new Date(+slot.startsAt + 7 * 3600000).getUTCDay() + 1;
    const time = new Date(+slot.startsAt + 7 * 3600000).toISOString().slice(11, 16);
    for (const room of [...rooms].sort((a, b) => a.id.localeCompare(b.id))) {
      const options = movies
        .filter((m) => m.releaseDate <= slot.startsAt)
        .flatMap((movie) => {
          const r = recommendations.find(
            (r) => r.movieId === movie.id && r.weekday === weekday && r.time === time,
          );
          return r ? [{ movie, r, score: r.priority - (usage.get(day + movie.id) || 0) * 8 }] : [];
        })
        .sort((a, b) => b.score - a.score || a.movie.id.localeCompare(b.movie.id));
      const selected = options.find(
        ({ movie }) =>
          !blocks.some(
            (b) =>
              b.roomId === room.id &&
              +b.startsAt < +slot.startsAt + (movie.duration + room.cleaningMinutes) * 60000 &&
              +b.endsAt > +slot.startsAt - room.cleaningMinutes * 60000,
          ),
      );
      if (!selected) {
        skipped++;
        continue;
      }
      const { movie, r } = selected;
      items.push({
        roomId: room.id,
        roomName: room.name,
        movieId: movie.id,
        movieTitle: movie.title,
        startsAt: slot.startsAt.toISOString(),
        basePrice: slot.price,
        reason: r.reason,
      });
      blocks.push({
        roomId: room.id,
        startsAt: slot.startsAt,
        endsAt: new Date(+slot.startsAt + movie.duration * 60000),
      });
      usage.set(day + movie.id, (usage.get(day + movie.id) || 0) + 1);
    }
  }
  return { items, skipped };
}
