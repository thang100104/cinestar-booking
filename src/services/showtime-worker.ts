import { generateShowtimeProposals } from './showtime-automation';
type WorkerGlobal = typeof globalThis & { cinestarShowtimeWorker?: boolean };
export function startShowtimeWorker() {
  const state = globalThis as WorkerGlobal;
  if (state.cinestarShowtimeWorker) return;
  state.cinestarShowtimeWorker = true;
  const tick = async () => {
    try {
      await generateShowtimeProposals();
    } catch {
      console.error('[AI_SCHEDULE] Phân tích chưa hoàn tất; xem trạng thái trong Admin.');
    } finally {
      setTimeout(tick, 60000).unref();
    }
  };
  setTimeout(tick, 10000).unref();
}
