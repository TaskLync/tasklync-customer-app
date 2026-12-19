/**
 * Crash-loop detector for the native Google MapView (pure logic, injectable storage → unit-testable).
 *
 * A native Android crash inside the Maps SDK kills the process: no JS error boundary, `try/catch`
 * or `componentDidCatch` can observe it. The only reliable signal is *absence*: we persist
 * "a MapView mount started" right before mounting and clear it when the SDK reports `onMapReady`.
 * If, on the NEXT mount attempt, the "started" marker is still there, the previous attempt never
 * reached a ready map — i.e. the process died (or was killed) during map initialisation.
 *
 * What this does and does NOT do:
 *  - It does not hide or fix the native crash, and it never swallows an error. It records the
 *    suspected crash (telemetry) and lets the screen offer search / "Use my location" plus an
 *    explicit "Try map again" instead of crashing the customer on every single tap.
 *  - The root cause must still come from the Android logcat of the failing build
 *    (see scripts/capture-android-crash.ps1).
 */

export interface GuardStore {
  getString(key: string): string | undefined;
  set(key: string, value: string): void;
  remove(key: string): void;
}

const STARTED_AT_KEY = 'map_mount_started_at';
const SUSPECTED_KEY = 'map_suspected_native_crashes';
/** A marker older than this is a stale leftover (e.g. app killed from recents), not a crash. */
export const STALE_MARKER_MS = 10 * 60 * 1000;

export interface BeginResult {
  /** true → do NOT mount the MapView this time (previous attempt died natively). */
  safeMode: boolean;
  /** How many suspected native crashes are recorded (for telemetry). */
  suspectedCrashes: number;
}

export function createMapCrashGuard(store: GuardStore, now: () => number = Date.now) {
  const readCount = (): number => {
    const n = Number(store.getString(SUSPECTED_KEY) ?? '0');
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  };

  return {
    /** Call once, right before the first MapView mount of a screen visit. */
    begin(): BeginResult {
      const startedRaw = store.getString(STARTED_AT_KEY);
      const startedAt = startedRaw ? Number(startedRaw) : NaN;
      const hadUnfinishedMount = Number.isFinite(startedAt) && now() - startedAt < STALE_MARKER_MS;

      if (hadUnfinishedMount) {
        const count = readCount() + 1;
        store.set(SUSPECTED_KEY, String(count));
        store.remove(STARTED_AT_KEY);
        return { safeMode: true, suspectedCrashes: count };
      }

      store.set(STARTED_AT_KEY, String(now()));
      return { safeMode: false, suspectedCrashes: readCount() };
    },

    /** The Maps SDK reported a ready map: the mount survived. */
    markReady(): void {
      store.remove(STARTED_AT_KEY);
      store.remove(SUSPECTED_KEY);
    },

    /** Customer explicitly pressed "Try map again". */
    retry(): void {
      store.remove(SUSPECTED_KEY);
      store.set(STARTED_AT_KEY, String(now()));
    },
  };
}
