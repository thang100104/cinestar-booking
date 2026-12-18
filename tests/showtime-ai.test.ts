import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  automationConfigSchema,
  automationSlots,
  defaultAutomationConfig,
  planAiShowtimes,
  vietnamDay,
} from '@/lib/showtime-automation';
import { analyzeScheduleDemand, type DemandInput } from '@/services/schedule-ai';
const config = {
  ...defaultAutomationConfig,
  horizonDays: 1,
  slots: [{ time: '19:00', price: 95000 }],
};
const now = new Date('2026-12-17T01:00:00Z');
const movie = { id: 'm', title: 'Movie', duration: 120, releaseDate: new Date('2026-01-01') };
const room = { id: 'r', name: 'Room', cleaningMinutes: 15 };
const rec = { movieId: 'm', weekday: 5, time: '19:00', priority: 90, reason: 'Dữ liệu ít' };
const input: DemandInput = {
  movies: [{ ...movie, releaseDate: movie.releaseDate.toISOString() }],
  times: ['19:00'],
  historyDays: 60,
  sampledShows: 0,
  demand: [],
};
const analysis = { summary: 'Chưa đủ dữ liệu dự báo', recommendations: [rec] };
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe('AI schedule constraints', () => {
  it('uses Vietnam day across UTC midnight and integer server prices', () => {
    expect(vietnamDay(new Date('2026-12-16T18:00:00Z'))).toBe('2026-12-17');
    expect(automationSlots(config, now)[0]).toMatchObject({
      startsAt: new Date('2026-12-17T12:00:00Z'),
      price: 95000,
    });
    expect(
      automationConfigSchema.safeParse({ ...config, slots: [{ time: '25:00', price: 1.5 }] })
        .success,
    ).toBe(false);
    expect(
      automationConfigSchema.safeParse({ ...config, slots: [config.slots[0], config.slots[0]] })
        .success,
    ).toBe(false);
  });
  it('does not propose past or lead-time slots', () => {
    expect(automationSlots(config, new Date('2026-12-17T11:30:00Z'))).toHaveLength(0);
  });
  it('only plans recommended, released movies', () => {
    expect(planAiShowtimes(config, [room], [movie], [], [], now).items).toHaveLength(0);
    expect(
      planAiShowtimes(
        config,
        [room],
        [{ ...movie, releaseDate: new Date('2027-01-01') }],
        [],
        [rec],
        now,
      ).items,
    ).toHaveLength(0);
    expect(planAiShowtimes(config, [room], [movie], [], [rec], now).items[0]).toMatchObject({
      basePrice: 95000,
      startsAt: '2026-12-17T12:00:00.000Z',
    });
  });
  it('blocks occupied rooms including cleaning time on both sides', () => {
    for (const [start, end] of [
      ['10:00', '11:50'],
      ['14:10', '16:00'],
    ]) {
      const occupied = [
        {
          roomId: 'r',
          startsAt: new Date(`2026-12-17T${start}:00Z`),
          endsAt: new Date(`2026-12-17T${end}:00Z`),
        },
      ];
      expect(planAiShowtimes(config, [room], [movie], occupied, [rec], now).items).toHaveLength(0);
    }
  });
  it('prevents overlaps among newly proposed slots', () => {
    const c = { ...config, slots: [...config.slots, { time: '20:00', price: 95000 }] };
    expect(
      planAiShowtimes(c, [room], [movie], [], [rec, { ...rec, time: '20:00' }], now).items,
    ).toHaveLength(1);
  });
});
function mockResponse(body: unknown, status = 200) {
  vi.stubEnv('OPENAI_API_KEY', 'unit-test-key');
  vi.stubEnv('OPENAI_SCHEDULE_MODEL', 'test-model');
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}
function completed(result: unknown) {
  return {
    status: 'completed',
    output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(result) }] }],
  };
}
describe('OpenAI structured analysis adapter', () => {
  it('uses Responses, strict schema, store false, aggregate data only', async () => {
    const fetcher = mockResponse(completed(analysis));
    expect(await analyzeScheduleDemand(input)).toEqual(analysis);
    const [url, request] = fetcher.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/responses');
    const body = JSON.parse(request.body);
    expect(body.store).toBe(false);
    expect(body.text.format.strict).toBe(true);
    expect(JSON.parse(body.input[1].content)).toEqual(input);
    expect(body.input[1].content).not.toMatch(/email|password|accountNumber/);
  });
  it.each([
    { status: 'incomplete', output: [] },
    { status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal' }] }] },
    completed({ ...analysis, recommendations: [{ ...rec, movieId: 'outside' }] }),
    completed({ ...analysis, recommendations: [rec, rec] }),
    completed({ ...analysis, recommendations: [{ ...rec, time: '20:00' }] }),
    completed({ summary: 'Invalid', recommendations: [] }),
  ])('rejects invalid/refused/incomplete/out-of-scope analysis %#', async (body) => {
    mockResponse(body);
    await expect(analyzeScheduleDemand(input)).rejects.toMatchObject({ status: 502 });
  });
  it('rejects rate limit without exposing provider response', async () => {
    mockResponse({ secret: 'provider-private-error' }, 429);
    await expect(analyzeScheduleDemand(input)).rejects.toThrow('giới hạn');
  });
  it('fails closed without credentials', async () => {
    vi.stubEnv('OPENAI_API_KEY', '');
    vi.stubEnv('OPENAI_SCHEDULE_MODEL', '');
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    await expect(analyzeScheduleDemand(input)).rejects.toMatchObject({ status: 503 });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
