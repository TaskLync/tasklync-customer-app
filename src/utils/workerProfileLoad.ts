/**
 * Why a worker profile (or one of its sections) failed to load, and whether to retry. Pure, unit tested.
 *
 * The rule that matters: ONLY a confirmed 404/410 from the server means "this worker does not exist".
 * A slow, dropped or failed request (timeout, offline, 5xx, 429, unknown) is never "not found".
 * Errors arrive normalized by api/client.ts: { status?, category?, isNetworkError?, isTimeout? }.
 */
export type ProfileLoadFailure = 'NOT_FOUND' | 'OFFLINE' | 'TIMEOUT' | 'SERVER' | 'AUTH' | 'UNKNOWN';

const statusOf = (e: any): number | undefined =>
  typeof e?.status === 'number' ? e.status : typeof e?.response?.status === 'number' ? e.response.status : undefined;

export function classifyProfileLoadError(error: unknown): ProfileLoadFailure {
  const e = error as any;
  const status = statusOf(e);
  if (status === 404 || status === 410) return 'NOT_FOUND';
  if (status === 401 || status === 403) return 'AUTH';
  if (e?.isNetworkError || e?.category === 'NETWORK_ERROR') return 'OFFLINE';
  if (e?.isTimeout || e?.category === 'REQUEST_TIMEOUT') return 'TIMEOUT';
  if ((status !== undefined && status >= 500) || status === 429 || e?.category === 'SERVER_ERROR') return 'SERVER';
  return 'UNKNOWN';
}

/** Transient failures get up to 3 retries (with the client's exponential backoff); definite answers get none. */
export const PROFILE_MAX_RETRIES = 3;

export function shouldRetryProfileLoad(failureCount: number, error: unknown): boolean {
  const kind = classifyProfileLoadError(error);
  if (kind === 'NOT_FOUND' || kind === 'AUTH') return false;
  const status = statusOf(error);
  // Other 4xx (bad id, validation) will not fix themselves.
  if (status !== undefined && status >= 400 && status < 500 && status !== 408 && status !== 429) return false;
  return failureCount < PROFILE_MAX_RETRIES;
}

/** Exponential backoff: 1 s, 2 s, 4 s ... capped at 8 s. */
export const profileRetryDelay = (attempt: number) => Math.min(1000 * 2 ** attempt, 8000);

/** Copy for the full-page failure state. */
export function profileLoadMessage(kind: ProfileLoadFailure): { title: string; description: string } {
  switch (kind) {
    case 'NOT_FOUND':
      return { title: 'Worker not found', description: 'This profile is no longer on TaskLync.' };
    case 'OFFLINE':
      return { title: "You're offline", description: 'Check your internet connection and try again.' };
    case 'TIMEOUT':
      return { title: 'Taking too long', description: 'Your connection is slow. Please try again.' };
    case 'AUTH':
      return { title: 'Please sign in again', description: 'Your session has ended. Sign in to view this profile.' };
    case 'SERVER':
    default:
      return { title: "Couldn't load this profile", description: 'Something went wrong on our side. Please try again.' };
  }
}
