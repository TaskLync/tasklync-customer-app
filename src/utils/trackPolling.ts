/** Pacing of the live worker-tracking poll. Pure (no imports) so it is unit-testable and shared by the hook. */

/** Backend limiter is 30 req/min/user; 15 s is 4/min. */
export const TRACK_POLL_MS = 15_000;
/** After a failure (e.g. 429) back off instead of hammering. */
export const TRACK_ERROR_POLL_MS = 45_000;

/** How long to wait before the next poll (false = stop polling). */
export function nextTrackPollMs(opts: { enabled: boolean; focused: boolean; failed: boolean }): number | false {
  if (!opts.enabled || !opts.focused) return false;
  return opts.failed ? TRACK_ERROR_POLL_MS : TRACK_POLL_MS;
}

/** Human distance for the customer: rounded to 50 m below 1 km, one decimal above. Never exact-looking. */
export function formatWorkerDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '';
  if (meters < 1000) return `${Math.max(50, Math.round(meters / 50) * 50)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}
