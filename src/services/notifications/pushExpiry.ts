/**
 * Foreground guard for late pushes. The server stamps every push with `expires_at` (and gives the push
 * network the same TTL), so an old event is normally dropped before it reaches the phone. If one still
 * arrives after its expiry (clock drift, a provider that ignored the TTL), the app does not present it.
 * Pushes without the field (older servers) are always shown. Pure: no React, no Expo imports.
 */
const CLOCK_SKEW_GRACE_MS = 2 * 60 * 1000;

export function isPushExpired(data: Record<string, unknown> | null | undefined, now: number = Date.now()): boolean {
  const raw = data?.expires_at ?? data?.expiresAt;
  if (typeof raw !== 'string' || !raw) return false;
  const t = Date.parse(raw);
  if (!Number.isFinite(t)) return false;
  return now > t + CLOCK_SKEW_GRACE_MS;
}

/** Presentation for a push that must not be shown (expired). */
export const SUPPRESSED_PRESENTATION = {
  shouldShowBanner: false,
  shouldShowList: false,
  shouldPlaySound: false,
  shouldSetBadge: false,
  shouldShowAlert: false,
} as const;
