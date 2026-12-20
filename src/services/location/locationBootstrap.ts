import { useLocationStore, type LocationErrorCode } from '../../store/location.store';
import { locationService } from './location.service';
import { resolveCurrentAddress } from './currentAddress';
import { trackLocationEvent, startTimer } from './locationTelemetry';
import { isValidCoordinate } from '../../utils/locationUtils';
import { LOCATION_THRESHOLDS } from '../../utils/locationConfidence';
import type { VerifiedLocation } from '../../types/location.types';

/**
 * Non-blocking device-location pipeline shared by onboarding, the home screen and the live map.
 *
 *  1. OS last-known fix (no GPS session, typically < 100 ms) → `currentLocation`, flagged
 *     `device-cache`, so the home screen can show nearby workers immediately.
 *  2. Fresh GPS acquisition (bounded by its own timeout) → `setLiveLocation`, flagged `gps`.
 *     With approximate permission / weak signal the real low-confidence fix is applied honestly
 *     as `approximate`. Never a hardcoded or invented position.
 *  3. Reverse geocoding runs after each applied fix and never blocks anything.
 *
 * One run at a time: concurrent callers share the in-flight promise, so onboarding + HomeHeader +
 * live map never start parallel hardware sessions. Nothing here navigates or shows a blocking
 * loader; failures leave the UI on its honest "Select location" state. The promise never rejects.
 *
 * Each run first records the OS permission/services state and, when no position results, WHY
 * (`locationError`), so the UI can tell permission denied / GPS off / temporary failure apart
 * (see utils/locationAvailability). Coordinates reach the backend through the Nearby Workers query
 * that the new position re-keys — there is no separate customer-location endpoint.
 */

const HINT_TIMEOUT_MS = 1500;

let inflight: Promise<void> | null = null;
/** The running run found no permission and will end without a position. */
let inflightWithoutAccess = false;
const freshFixListeners = new Set<(fix: VerifiedLocation) => void>();

const withTimeout = <T,>(p: Promise<T>, ms: number, fallback: T): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p,
    new Promise<T>((resolve) => {
      timer = setTimeout(() => resolve(fallback), ms);
    }),
  ]).finally(() => clearTimeout(timer));
};

/** A fix only replaces what we have if nothing newer was recorded meanwhile (stale results lose). */
function isNewerThanStored(fix: VerifiedLocation): boolean {
  const stored = useLocationStore.getState().locationFix;
  return !stored || fix.timestamp >= stored.timestamp;
}

function applyLowConfidence(fix: VerifiedLocation, source: 'device-cache' | 'approximate'): boolean {
  const store = useLocationStore.getState();
  // A verified GPS fix from this session always beats a cached / approximate one.
  if (store.locationFix?.source === 'gps') return false;
  if (!isValidCoordinate(fix) || !isNewerThanStored(fix)) return false;
  store.setCurrentLocation({ lat: fix.lat, lng: fix.lng });
  store.setLocationFix({ source, accuracy: fix.accuracy, timestamp: fix.timestamp });
  return true;
}

/** Street-level text for a ±km fix would mislead; only geocode reasonably tight fixes. */
function maybeResolveAddress(fix: VerifiedLocation) {
  if (fix.accuracy <= LOCATION_THRESHOLDS.autoGeocodeMaxAccuracyM) void resolveCurrentAddress(fix, fix.accuracy);
}

export interface LocationBootstrapOptions {
  /** Called if this run (or the run it joins) lands a fresh GPS fix. */
  onFreshFix?: (fix: VerifiedLocation) => void;
  /**
   * Allow Android's "improve location accuracy" system dialog during acquisition. Only for runs the
   * customer just started deliberately (onboarding "Allow"); automatic runs never pop dialogs.
   */
  allowSettingsDialog?: boolean;
}

export function startLocationBootstrap(options: LocationBootstrapOptions = {}): Promise<void> {
  if (inflight) {
    // A run that began before the customer granted access ends empty-handed: run again after it
    // instead of sharing its result.
    if (inflightWithoutAccess && useLocationStore.getState().permissionStatus === 'granted') {
      return inflight.then(() => startLocationBootstrap(options));
    }
    if (options.onFreshFix) freshFixListeners.add(options.onFreshFix);
    return inflight;
  }
  if (options.onFreshFix) freshFixListeners.add(options.onFreshFix);
  inflightWithoutAccess = false;

  const run = (async () => {
    const elapsed = startTimer();
    const store = useLocationStore.getState();
    store.setLocationError(null);
    // Only show the subtle "Locating..." label when there is nothing at all to show yet.
    if (!store.currentLocation) store.setIsLocating(true);

    try {
      // Step 0 — permission & device services (cheap, deduplicated OS read). Not granted: nothing
      // to acquire; the UI shows permission guidance from the store, never a GPS error.
      // Decide from the STORE, not from this reading: the reading may be older than the customer's
      // answer to the permission dialog (then the store ignored it and holds the newer state).
      useLocationStore.getState().applyPermissionState(await locationService.checkLocationState());
      const access = useLocationStore.getState();
      if (access.permissionStatus !== 'granted') {
        inflightWithoutAccess = true;
        return;
      }
      const servicesEnabled = access.isServicesEnabled;

      // Step 1 — instant: OS cached fix (bounded; never marked live / "you are here").
      const hint = await withTimeout(locationService.getMapCentreHint(), HINT_TIMEOUT_MS, null);
      if (hint && applyLowConfidence(hint, 'device-cache')) {
        useLocationStore.getState().setIsLocating(false);
        trackLocationEvent('location_acquire', { outcome: 'cached', ms: elapsed(), accuracy_m: Math.round(hint.accuracy) });
        maybeResolveAddress(hint);
      }

      // GPS switched off: report it instead of starting a hardware session (and never pop the
      // Android "turn on location" dialog unasked — the guidance button does that).
      if (!servicesEnabled) {
        useLocationStore.getState().setLocationError('SERVICES_DISABLED');
        trackLocationEvent('location_acquire', { outcome: 'SERVICES_DISABLED', ms: elapsed() });
        return;
      }

      // Step 2 — fresh GPS (bounded by acquireFreshGPSPosition's own timeout).
      const result = await locationService.acquireFreshGPSPosition({
        mayShowUserSettingsDialog: options.allowSettingsDialog === true,
      });
      if (result.success) {
        const fix = result.location;
        if (isValidCoordinate(fix) && isNewerThanStored(fix)) {
          const s = useLocationStore.getState();
          s.setLiveLocation({ lat: fix.lat, lng: fix.lng }, { accuracy: fix.accuracy, timestamp: fix.timestamp });
          maybeResolveAddress(fix);
          freshFixListeners.forEach((l) => {
            try {
              l(fix);
            } catch {
              /* a listener must never break the pipeline */
            }
          });
        }
        trackLocationEvent('location_acquire', { outcome: 'fresh', ms: elapsed(), accuracy_m: Math.round(fix.accuracy) });
        return;
      }

      // Approximate permission / weak signal: use the real fix honestly; a later refresh refines it.
      const approx = result.error.approximateLocation;
      if (approx && applyLowConfidence(approx, 'approximate')) maybeResolveAddress(approx);
      trackLocationEvent('location_acquire', { outcome: result.error.code, ms: elapsed() });

      const code = result.error.code;
      if (code === 'PERMISSION_DENIED' || code === 'PERMISSION_BLOCKED') {
        // Revoked mid-run: record the real permission state, not a GPS failure.
        useLocationStore.getState().applyPermissionState(await locationService.checkLocationState());
      } else {
        useLocationStore.getState().setLocationError(toStoreErrorCode(code));
      }
    } catch {
      // Never throw into UI code; the home screen stays usable with whatever it already has.
      useLocationStore.getState().setLocationError('UNKNOWN');
    } finally {
      freshFixListeners.clear();
      useLocationStore.getState().setIsLocating(false);
    }
  })();

  inflight = run.finally(() => {
    inflight = null;
  });
  return inflight;
}

const KNOWN_ERROR_CODES: readonly LocationErrorCode[] = [
  'SERVICES_DISABLED',
  'TIMEOUT',
  'LOW_ACCURACY',
  'APPROXIMATE_PERMISSION',
  'MOCK_DETECTED',
  'UNKNOWN',
];
function toStoreErrorCode(code: string): LocationErrorCode {
  return (KNOWN_ERROR_CODES as readonly string[]).includes(code) ? (code as LocationErrorCode) : 'UNKNOWN';
}

/** A device fix older than this is refreshed when the app returns to the foreground. */
export const LOCATION_REFRESH_AFTER_MS = 5 * 60 * 1000;

/**
 * Foreground / resume entry point. Re-reads permission & services (detects changes made in
 * Settings, revocation, GPS toggled), then starts the pipeline only when it is useful: no position
 * yet, access/GPS just recovered, or the last fix is old (the customer may have moved).
 * Cheap when nothing changed: one OS permission read, no GPS session.
 */
export async function refreshLocationIfNeeded(): Promise<void> {
  try {
    const before = useLocationStore.getState();
    const wasUsable = before.permissionChecked && before.permissionStatus === 'granted' && before.isServicesEnabled;

    useLocationStore.getState().applyPermissionState(await locationService.checkLocationState());
    const s = useLocationStore.getState();
    const granted = s.permissionStatus === 'granted';
    if (!granted || !s.isServicesEnabled || s.locationMode !== 'gps') {
      if (granted && !s.isServicesEnabled) s.setLocationError('SERVICES_DISABLED');
      return;
    }

    const fixAge = s.locationFix ? Date.now() - s.locationFix.timestamp : Number.POSITIVE_INFINITY;
    if (!s.currentLocation || !wasUsable || s.locationError || fixAge > LOCATION_REFRESH_AFTER_MS) {
      await startLocationBootstrap();
    }
  } catch {
    // never throws into UI code
  }
}
