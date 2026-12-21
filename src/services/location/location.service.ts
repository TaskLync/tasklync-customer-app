import { Platform } from 'react-native';
import { openAppSettings } from '../../utils/openAppSettings';
import * as Location from 'expo-location';
import Constants from 'expo-constants';
import {
  Coordinates,
  VerifiedLocation,
  FreshLocationOptions,
  FreshLocationResult,
  LocationPrecision,
} from '../../types/location.types';
import { resolveAddress, isResolvedAddress } from '../maps/addressResolver';
import {
  classifyPermissionPrecision,
  classifyFix,
  canSettleImmediately,
  pickBestConsistentSample,
  LOCATION_THRESHOLDS,
  type FixSample,
} from '../../utils/locationConfidence';

export interface LocationPermissionState {
  status: Location.PermissionStatus;
  granted: boolean;
  canAskAgain: boolean;
  servicesEnabled: boolean;
  /** precise / approximate (Android "Approximate", iOS "Precise: off") / unknown */
  precision: LocationPrecision;
  /**
   * Order of this reading among all permission readings of the session (higher = newer). OS reads
   * resolve out of order — a read started before the permission dialog can land after the grant —
   * so the store applies a reading only if nothing newer was applied (see isNewerPermissionReading).
   */
  seq: number;
}

export interface GeocodedAddressResult {
  cityName: string;
  addressLine: string;
  country: string;
  formattedAddress: string;
  /** false when no provider could produce a readable address (fields are then empty) */
  resolved: boolean;
}

export interface GetPositionOptions {
  enableHighAccuracy?: boolean;
  timeoutMs?: number;
  useCacheFirst?: boolean;
  targetAccuracyMeters?: number;
  maxAcceptableAccuracyMeters?: number;
  maxAgeMs?: number;
  allowMock?: boolean;
}

// In-flight acquisitions, keyed by their options: identical requests share one hardware session,
// a request with different requirements (threshold, dialog policy) is not silently given another's.
const activeFreshPositionPromises = new Map<string, Promise<FreshLocationResult>>();
let activeLegacyPositionPromise: Promise<Coordinates | null> | null = null;
// Concurrent permission reads (several hooks mounting / foregrounding at once) share one OS call.
let activeStateCheck: Promise<LocationPermissionState> | null = null;
// Monotonic order of permission readings: a read takes its number when it STARTS (what the OS held
// then), a permission dialog when it CLOSES (what the customer just decided).
let permissionReadSeq = 0;
const nextPermissionSeq = () => ++permissionReadSeq;

const DEFAULT_TARGET_ACCURACY_METERS = LOCATION_THRESHOLDS.pin.targetAccuracyM; // 20 m
const DEFAULT_MAX_ACCEPTABLE_ACCURACY_METERS = LOCATION_THRESHOLDS.pin.maxAccuracyM; // 35 m
const DEFAULT_TIMEOUT_MS = 7500;
const DEFAULT_MAX_AGE_MS = LOCATION_THRESHOLDS.pin.maxAgeMs; // 10 s
/** Reuse a very recent, accurate Fused Location Provider fix immediately without cold-starting GPS. */
const FAST_CACHE_MAX_AGE_MS = 45_000;
/** Progressive Stage-1 ceiling: show a recent cached fix right away while Stage 2 refines accuracy. */
const PROGRESSIVE_CACHE_MAX_ACCURACY_M = 100;
/** After this wait, accept a consistent fix within maxAcceptableAccuracyMeters instead of holding until timeoutMs. */
const EARLY_ACCEPT_MS = 1000;
/** With approximate permission, waiting for a street-level fix is pointless: give up quickly. */
const APPROXIMATE_PERMISSION_TIMEOUT_MS = 4000;

declare const __DEV__: boolean | undefined;
function devPerf(event: string, data: Record<string, unknown>): void {
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.info(`[LocationPerf] ${event}`, data);
  }
}

const toVerified = (loc: Location.LocationObject): VerifiedLocation => ({
  lat: loc.coords.latitude,
  lng: loc.coords.longitude,
  accuracy: Math.round((loc.coords.accuracy ?? Number.POSITIVE_INFINITY) * 10) / 10,
  timestamp: loc.timestamp || Date.now(),
  altitude: loc.coords.altitude ?? null,
  altitudeAccuracy: loc.coords.altitudeAccuracy ?? null,
  heading: loc.coords.heading ?? null,
  speed: loc.coords.speed ?? null,
  isMocked: loc.mocked ?? false,
});

export const locationService = {
  /**
   * Check both device hardware location services and app foreground permission status.
   */
  checkLocationState(): Promise<LocationPermissionState> {
    // Referenced explicitly (not `this`): hooks hand this method out unbound.
    if (activeStateCheck) return activeStateCheck;
    const check: Promise<LocationPermissionState> = locationService.readLocationState().finally(() => {
      // Only clear our own entry: a permission dialog may already have retired this read.
      if (activeStateCheck === check) activeStateCheck = null;
    });
    activeStateCheck = check;
    return check;
  },

  async readLocationState(): Promise<LocationPermissionState> {
    const seq = nextPermissionSeq();
    try {
      const [servicesEnabled, permission] = await Promise.all([
        Location.hasServicesEnabledAsync().catch(() => false),
        Location.getForegroundPermissionsAsync().catch(
          () =>
            ({
              status: Location.PermissionStatus.UNDETERMINED,
              granted: false,
              canAskAgain: true,
            }) as Location.LocationPermissionResponse
        ),
      ]);

      return {
        status: permission.status,
        granted: permission.granted,
        canAskAgain: permission.canAskAgain,
        servicesEnabled,
        precision: classifyPermissionPrecision(permission),
        seq,
      };
    } catch {
      return {
        status: Location.PermissionStatus.UNDETERMINED,
        granted: false,
        canAskAgain: true,
        servicesEnabled: false,
        precision: 'unknown',
        seq,
      };
    }
  },

  /**
   * Request foreground location permission. On Android 12+ calling this again while only
   * "Approximate" is granted shows the system dialog that lets the user upgrade to precise.
   */
  async requestPermission(): Promise<LocationPermissionState> {
    try {
      const servicesEnabled = await Location.hasServicesEnabledAsync().catch(() => false);
      const permission = await Location.requestForegroundPermissionsAsync();
      // The customer's answer outranks every read that started before it, and a read already in
      // flight must not be handed to later callers (it may still say "not granted").
      const seq = nextPermissionSeq();
      activeStateCheck = null;

      return {
        status: permission.status,
        granted: permission.granted,
        canAskAgain: permission.canAskAgain,
        servicesEnabled,
        precision: classifyPermissionPrecision(permission),
        seq,
      };
    } catch {
      // A failed dialog call is not a denial: report what the OS actually holds.
      return locationService.readLocationState();
    }
  },

  /**
   * Device GPS is off. On Android shows the system "turn on location" dialog and resolves true if
   * the user enabled it. Elsewhere (iOS / web) there is no in-app dialog: resolves false so the
   * caller can open Settings instead.
   */
  async promptEnableServices(): Promise<boolean> {
    if (Platform.OS !== 'android') return false;
    try {
      await Location.enableNetworkProviderAsync();
    } catch {
      // user dismissed the dialog
    }
    return Location.hasServicesEnabledAsync().catch(() => false);
  },

  /**
   * Cross-platform settings redirection when permissions are permanently denied.
   */
  openSettings(): void {
    openAppSettings("Allow location for this site in your browser's site settings, then try again.");
  },

  /**
   * Cheap, battery-free hint for where to CENTRE a map: the OS last-known fix if it is recent and
   * no worse than the centring threshold (or any recent fix under approximate permission).
   * Never use the result as an address or a "you are here" claim.
   */
  async getMapCentreHint(): Promise<VerifiedLocation | null> {
    try {
      const state = await this.checkLocationState();
      if (!state.granted) return null;
      const approximate = state.precision === 'approximate';
      const t = approximate ? LOCATION_THRESHOLDS.centreApproximate : LOCATION_THRESHOLDS.centre;
      const last = await Location.getLastKnownPositionAsync({ maxAge: t.maxAgeMs, requiredAccuracy: t.maxAccuracyM });
      if (!last?.coords) return null;
      const v = toVerified(last);
      const tier = classifyFix(v, Date.now(), { precision: state.precision });
      return tier === 'rejected' ? null : v;
    } catch {
      return null;
    }
  },

  /**
   * Production-grade, high-confidence GPS position acquisition:
   * 1. De-duplication per option set (one hardware session per identical request)
   * 2. Permission, precision (approximate vs precise) & provider validation
   * 3. Android high-accuracy dialog (only when the caller allows it)
   * 4. Multi-sample convergence via watchPositionAsync + one-shot racer
   * 5. Accuracy radius validation (target ≤ 20 m, cut-off ≤ 35 m by default)
   * 6. Timestamp freshness validation (rejects stale provider fixes)
   * 7. Mock location rejection
   * 8. Jump filter: a lone outlier never settles the acquisition on its own
   * 9. Guaranteed subscription cleanup
   * 10. Never reports a low-confidence fix as verified — it is returned separately as
   *     `error.approximateLocation` so callers may centre the map with it, nothing more.
   */
  async acquireFreshGPSPosition(options?: FreshLocationOptions): Promise<FreshLocationResult> {
    const {
      timeoutMs = DEFAULT_TIMEOUT_MS,
      targetAccuracyMeters = DEFAULT_TARGET_ACCURACY_METERS,
      maxAcceptableAccuracyMeters = DEFAULT_MAX_ACCEPTABLE_ACCURACY_METERS,
      maxAgeMs = DEFAULT_MAX_AGE_MS,
      allowMock = false,
      mayShowUserSettingsDialog = true,
      onInitialLocation,
    } = options || {};

    const key = JSON.stringify([timeoutMs, targetAccuracyMeters, maxAcceptableAccuracyMeters, maxAgeMs, allowMock, mayShowUserSettingsDialog]);
    const existing = activeFreshPositionPromises.get(key);
    if (existing) {
      if (onInitialLocation) {
        // Still offer an instant cached Stage-1 hint to a concurrent caller joining the active session.
        void Location.getLastKnownPositionAsync({
          maxAge: FAST_CACHE_MAX_AGE_MS,
          requiredAccuracy: PROGRESSIVE_CACHE_MAX_ACCURACY_M,
        })
          .then((last) => {
            if (!last?.coords) return;
            const candidate = toVerified(last);
            if (
              Number.isFinite(candidate.lat) &&
              Number.isFinite(candidate.lng) &&
              !(candidate.lat === 0 && candidate.lng === 0) &&
              candidate.accuracy <= PROGRESSIVE_CACHE_MAX_ACCURACY_M &&
              Date.now() - candidate.timestamp <= FAST_CACHE_MAX_AGE_MS &&
              (allowMock || !candidate.isMocked)
            ) {
              onInitialLocation(candidate);
            }
          })
          .catch(() => {});
      }
      return existing;
    }

    const acquisition = (async (): Promise<FreshLocationResult> => {
      const startedAt = Date.now();
      let watcherSubscription: Location.LocationSubscription | null = null;
      let timeoutTimer: ReturnType<typeof setTimeout> | null = null;
      let earlyAcceptTimer: ReturnType<typeof setTimeout> | null = null;

      devPerf('LOCATION_REQUEST_STARTED', { targetM: targetAccuracyMeters, maxM: maxAcceptableAccuracyMeters, timeoutMs });

      try {
        // Step 1: Validate permissions & hardware providers
        const state = await this.checkLocationState();
        devPerf('LOCATION_PERMISSION_RESOLVED', {
          durationMs: Date.now() - startedAt,
          granted: state.granted,
          servicesEnabled: state.servicesEnabled,
          precision: state.precision,
        });

        if (!state.servicesEnabled) {
          const disabled: FreshLocationResult = {
            success: false,
            error: {
              code: 'SERVICES_DISABLED',
              message: 'Location services are disabled on this device.',
              userMessage:
                'Device location services (GPS) are turned off. Please enable GPS in your device settings.',
            },
          };
          // On Android, prompt the user with the Google Play Services high accuracy dialog
          if (Platform.OS === 'android' && mayShowUserSettingsDialog) {
            try {
              await Location.enableNetworkProviderAsync();
              const recheck = await Location.hasServicesEnabledAsync().catch(() => false);
              if (!recheck) return disabled;
            } catch {
              return disabled;
            }
          } else {
            return disabled;
          }
        }

        if (!state.granted) {
          return {
            success: false,
            error: {
              code: state.canAskAgain ? 'PERMISSION_DENIED' : 'PERMISSION_BLOCKED',
              message: 'Location permission was not granted.',
              userMessage: state.canAskAgain
                ? 'Location permission is required to detect your current position.'
                : 'Location permission is permanently disabled. Please enable it in Settings.',
              canAskAgain: state.canAskAgain,
            },
          };
        }

        const approximateOnly = state.precision === 'approximate';
        const effectiveTimeoutMs = approximateOnly ? Math.min(timeoutMs, APPROXIMATE_PERMISSION_TIMEOUT_MS) : timeoutMs;

        // Step 1b: Instant fast-path using OS last-known fix when it is fresh AND accurate.
        // Avoids a 3–8 s GNSS cold start when the Fused Location Provider already has a good fix.
        // If only moderately accurate (≤ 100 m), emit it immediately as Stage 1 while Stage 2 refines.
        if (!approximateOnly) {
          const cacheStart = Date.now();
          try {
            const last = await Location.getLastKnownPositionAsync({
              maxAge: FAST_CACHE_MAX_AGE_MS,
              requiredAccuracy: PROGRESSIVE_CACHE_MAX_ACCURACY_M,
            });
            if (last?.coords) {
              const candidate = toVerified(last);
              const ageMs = Date.now() - candidate.timestamp;
              const structurallyValid =
                Number.isFinite(candidate.lat) &&
                Number.isFinite(candidate.lng) &&
                !(candidate.lat === 0 && candidate.lng === 0) &&
                ageMs <= FAST_CACHE_MAX_AGE_MS &&
                (allowMock || !candidate.isMocked);
              const usable = structurallyValid && candidate.accuracy <= maxAcceptableAccuracyMeters;
              devPerf('LAST_KNOWN_LOCATION_RECEIVED', {
                durationMs: Date.now() - cacheStart,
                ageMs,
                accuracyM: candidate.accuracy,
                accepted: usable,
                progressive: structurallyValid && !usable && candidate.accuracy <= PROGRESSIVE_CACHE_MAX_ACCURACY_M,
              });
              if (usable) {
                return { success: true, location: candidate, precision: state.precision };
              }
              if (structurallyValid && candidate.accuracy <= PROGRESSIVE_CACHE_MAX_ACCURACY_M && onInitialLocation) {
                onInitialLocation(candidate);
              }
            } else {
              devPerf('LAST_KNOWN_LOCATION_RECEIVED', { durationMs: Date.now() - cacheStart, accepted: false });
            }
          } catch {
            // Fall through to fresh acquisition
          }
        }

        // Step 2: Progressive GPS convergence acquisition
        return await new Promise<FreshLocationResult>((resolve) => {
          let hasSettled = false;
          const samples: FixSample[] = [];
          let lastSample: FixSample | null = null;
          let mockDetected = false;

          const cleanup = () => {
            if (timeoutTimer) {
              clearTimeout(timeoutTimer);
              timeoutTimer = null;
            }
            if (earlyAcceptTimer) {
              clearTimeout(earlyAcceptTimer);
              earlyAcceptTimer = null;
            }
            if (watcherSubscription) {
              watcherSubscription.remove();
              watcherSubscription = null;
            }
          };

          const settle = (result: FreshLocationResult) => {
            if (hasSettled) return;
            hasSettled = true;
            cleanup();
            resolve(result);
          };

          const evaluateSample = (loc: Location.LocationObject, origin: 'watcher' | 'oneshot') => {
            if (hasSettled || !loc || !loc.coords) return;
            const { latitude, longitude, accuracy } = loc.coords;

            // Reject invalid numerical coordinates / accuracy
            if (typeof latitude !== 'number' || isNaN(latitude) || typeof longitude !== 'number' || isNaN(longitude)) {
              return;
            }
            if (typeof accuracy !== 'number' || isNaN(accuracy) || accuracy < 0) return;

            // Mock location rejection
            if (loc.mocked) {
              mockDetected = true;
              if (!allowMock) return;
            }

            // Freshness validation (reject old cached fixes delivered by the OS provider).
            // A fix without a timestamp cannot be proven fresh.
            if (!loc.timestamp || Date.now() - loc.timestamp > maxAgeMs) return;

            const candidate = toVerified(loc);
            samples.push(candidate);
            const previous = lastSample;
            lastSample = candidate;

            // Immediate resolution for a precise-permission fix at target accuracy that is
            // not an outlier relative to the previous sample in this acquisition.
            if (!approximateOnly && canSettleImmediately(candidate, previous, targetAccuracyMeters)) {
              devPerf('FRESH_LOCATION_RECEIVED', {
                durationMs: Date.now() - startedAt,
                accuracyM: candidate.accuracy,
                source: origin,
              });
              settle({ success: true, location: candidate, precision: state.precision });
              return;
            }

            // Early-accept indoor/urban fixes within maxAcceptableAccuracyMeters after EARLY_ACCEPT_MS
            // instead of forcing the user to wait the full 9 s timeout when a usable fix is already in hand.
            if (!approximateOnly && candidate.accuracy <= maxAcceptableAccuracyMeters && !earlyAcceptTimer) {
              const remaining = Math.max(0, EARLY_ACCEPT_MS - (Date.now() - startedAt));
              earlyAcceptTimer = setTimeout(() => {
                if (hasSettled) return;
                const best = pickBestConsistentSample(samples) as VerifiedLocation | null;
                if (best && best.accuracy <= maxAcceptableAccuracyMeters) {
                  devPerf('FRESH_LOCATION_RECEIVED', {
                    durationMs: Date.now() - startedAt,
                    accuracyM: best.accuracy,
                    source: 'early_accept',
                  });
                  settle({ success: true, location: best, precision: state.precision });
                }
              }, remaining);
            }
          };

          // Step 3: Start hardware watcher (use High on Android for faster Fused Location lock)
          const accuracyMode = approximateOnly
            ? Location.Accuracy.Balanced
            : Platform.OS === 'ios'
            ? Location.Accuracy.BestForNavigation
            : Location.Accuracy.High;

          Location.watchPositionAsync(
            {
              accuracy: accuracyMode,
              timeInterval: 500,
              distanceInterval: 0,
              mayShowUserSettingsDialog,
            },
            (location) => evaluateSample(location, 'watcher')
          )
            .then((subscription) => {
              if (hasSettled) {
                subscription.remove();
              } else {
                watcherSubscription = subscription;
              }
            })
            .catch((err) => {
              console.warn('[LocationService] watchPositionAsync error:', err?.message || err);
            });

          // Step 4: Parallel one-shot racer in case watchPositionAsync is delayed
          Location.getCurrentPositionAsync({ accuracy: accuracyMode })
            .then((oneShot) => evaluateSample(oneShot, 'oneshot'))
            .catch(() => {
              // Ignore one-shot failure; watcher continues
            });

          // Step 5: Timeout — decide with everything collected
          timeoutTimer = setTimeout(() => {
            if (hasSettled) return;
            const best = pickBestConsistentSample(samples) as VerifiedLocation | null;
            const now = Date.now();

            if (approximateOnly) {
              const approx = best && classifyFix(best, now, { precision: 'approximate', allowMock }) !== 'rejected' ? best : undefined;
              settle({
                success: false,
                error: {
                  code: 'APPROXIMATE_PERMISSION',
                  message: 'Only approximate location permission is granted.',
                  userMessage:
                    'Tasklync only has your approximate location. Allow "Precise location" so we can place the pin at your door, or move the map to your address.',
                  accuracy: best?.accuracy ?? null,
                  approximateLocation: approx,
                },
              });
              return;
            }

            if (best && best.accuracy <= maxAcceptableAccuracyMeters) {
              settle({ success: true, location: best, precision: state.precision });
              return;
            }

            if (best) {
              const approx = classifyFix(best, now, { allowMock }) === 'approximate' ? best : undefined;
              settle({
                success: false,
                error: {
                  code: 'LOW_ACCURACY',
                  message: `GPS accuracy radius of ${Math.round(best.accuracy)}m exceeds acceptable threshold (${maxAcceptableAccuracyMeters}m).`,
                  userMessage: approx
                    ? `We could only find your approximate location (±${Math.round(best.accuracy)} m). Move the map so the pin sits on your door.`
                    : `Weak GPS signal (accuracy ±${Math.round(best.accuracy)}m). Please move near a window or outdoors and try again, or place the pin on the map.`,
                  accuracy: best.accuracy,
                  approximateLocation: approx,
                },
              });
              return;
            }

            if (mockDetected && !allowMock) {
              settle({
                success: false,
                error: {
                  code: 'MOCK_DETECTED',
                  message: 'Mock location detected and rejected.',
                  userMessage:
                    'Mock GPS coordinates detected. Please turn off location spoofing in your device settings.',
                },
              });
              return;
            }

            settle({
              success: false,
              error: {
                code: 'TIMEOUT',
                message: 'GPS satellite lock timed out before acquiring position.',
                userMessage:
                  "Couldn't get your location. Check your signal and try again, or place the pin on the map.",
              },
            });
          }, effectiveTimeoutMs);
        });
      } catch (err: any) {
        console.warn('[LocationService] Unexpected acquisition error:', err?.message || err);
        return {
          success: false,
          error: {
            code: 'UNKNOWN',
            message: err?.message || 'Failed to acquire location.',
            userMessage: 'An unexpected error occurred while obtaining your location.',
          },
        };
      } finally {
        if (watcherSubscription) {
          (watcherSubscription as Location.LocationSubscription).remove();
        }
        if (timeoutTimer) {
          clearTimeout(timeoutTimer);
        }
        activeFreshPositionPromises.delete(key);
      }
    })();

    activeFreshPositionPromises.set(key, acquisition);
    return acquisition;
  },

  /**
   * Backward-compatible position getter.
   * If useCacheFirst is true, attempts last known position first (e.g. for instant background map preview).
   * Otherwise, delegates to the verified high-accuracy fresh GPS engine.
   * NEVER silently returns degraded cell-tower/inaccurate coordinates.
   */
  async getCurrentPosition(options?: GetPositionOptions): Promise<Coordinates | null> {
    const {
      timeoutMs = DEFAULT_TIMEOUT_MS,
      useCacheFirst = false,
      targetAccuracyMeters = DEFAULT_TARGET_ACCURACY_METERS,
      maxAcceptableAccuracyMeters = DEFAULT_MAX_ACCEPTABLE_ACCURACY_METERS,
      maxAgeMs = DEFAULT_MAX_AGE_MS,
      allowMock = false,
    } = options || {};

    if (activeLegacyPositionPromise && useCacheFirst) {
      return activeLegacyPositionPromise;
    }

    const legacyPromise = (async (): Promise<Coordinates | null> => {
      // If cached location explicitly allowed, try last known position first
      if (useCacheFirst) {
        try {
          const lastKnown = await Location.getLastKnownPositionAsync({
            maxAge: 60000, // 1 minute max age
            requiredAccuracy: maxAcceptableAccuracyMeters,
          });
          if (
            lastKnown?.coords &&
            typeof lastKnown.coords.latitude === 'number' &&
            typeof lastKnown.coords.longitude === 'number' &&
            (allowMock || !lastKnown.mocked)
          ) {
            return {
              lat: lastKnown.coords.latitude,
              lng: lastKnown.coords.longitude,
            };
          }
        } catch {
          // Continue to fresh GPS lock
        }
      }

      const freshResult = await this.acquireFreshGPSPosition({
        timeoutMs,
        targetAccuracyMeters,
        maxAcceptableAccuracyMeters,
        maxAgeMs,
        allowMock,
      });

      if (freshResult.success) {
        return {
          lat: freshResult.location.lat,
          lng: freshResult.location.lng,
        };
      }

      // Deliberately NO fallback to the persisted last-location cache: it can be days old and
      // callers treat this method's result as a live GPS fix.
      return null;
    })();

    activeLegacyPositionPromise = legacyPromise;
    try {
      return await legacyPromise;
    } finally {
      activeLegacyPositionPromise = null;
    }
  },

  /**
   * Reverse geocodes coordinates to a human-readable city & address line.
   */
  async reverseGeocode(coords: Coordinates): Promise<GeocodedAddressResult> {
    // Delegates to the shared resolver. Unknown parts are '' — never invented.
    const res = await resolveAddress(coords.lat, coords.lng);
    const resolved = isResolvedAddress(res);
    return {
      cityName: resolved ? res.city || '' : '',
      addressLine: resolved ? res.address_line : '',
      country: resolved ? res.country || '' : '',
      formattedAddress: res.formatted_address,
      resolved,
    };
  },

  /**
   * Google Maps key for the native Maps SDK only (config / env). Web-service calls go through the
   * backend geo proxy; see services/maps/geoProxy.ts.
   */
  getGoogleMapsApiKey(): string {
    const configKey = Constants.expoConfig?.extra?.googleMapsKey;
    const envKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_KEY || process.env.GOOGLE_MAPS_KEY;
    return configKey || envKey || '';
  },
};
