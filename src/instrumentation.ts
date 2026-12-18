export async function register() {
  if (
    process.env.NEXT_RUNTIME === 'nodejs' &&
    process.env.NEXT_PHASE !== 'phase-production-build' &&
    process.env.SHOWTIME_WORKER_DISABLED !== 'true'
  ) {
    const { startShowtimeWorker } = await import('./services/showtime-worker');
    startShowtimeWorker();
  }
}
