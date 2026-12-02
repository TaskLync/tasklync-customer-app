/**
 * One answer to "what should location-dependent UI show right now?", derived from raw store facts.
 * Pure so it can be unit-tested and shared by every screen (Home nearby list, live map, ...).
 *
 *  ready              coordinates exist (GPS, cached or a selected address) → load results
 *  checking           OS permission not read yet this session → skeleton, never a permission prompt
 *  permission-needed  not granted, the OS dialog can still be shown → "Allow location"
 *  permission-blocked not granted, dialog suppressed → "Open Settings"
 *  services-off       granted, device GPS switched off → "Turn on GPS"
 *  locating           granted + GPS on, acquisition running or about to → skeleton
 *  unavailable        granted + GPS on, last attempt failed (timeout, weak signal, ...) → Retry
 *
 * A GPS timeout or network failure can therefore never surface as a permission problem, and a
 * granted permission can never show "Turn on location".
 */
export type LocationAvailability =
  | 'ready'
  | 'checking'
  | 'permission-needed'
  | 'permission-blocked'
  | 'services-off'
  | 'locating'
  | 'unavailable';

export interface LocationAvailabilityInput {
  hasCoordinates: boolean;
  permissionChecked: boolean;
  permissionStatus: 'granted' | 'denied' | 'undetermined';
  canAskAgain: boolean;
  servicesEnabled: boolean;
  isLocating: boolean;
  /** Last acquisition failure code, or null. */
  locationError: string | null;
}

export function deriveLocationAvailability(i: LocationAvailabilityInput): LocationAvailability {
  if (i.hasCoordinates) return 'ready';
  if (!i.permissionChecked) return 'checking';
  if (i.permissionStatus !== 'granted') return i.canAskAgain ? 'permission-needed' : 'permission-blocked';
  if (!i.servicesEnabled || i.locationError === 'SERVICES_DISABLED') return 'services-off';
  if (i.isLocating) return 'locating';
  if (i.locationError) return 'unavailable';
  return 'locating';
}

/** States where the UI should show a placeholder/skeleton rather than guidance. */
export const isLocationPending = (a: LocationAvailability): boolean => a === 'checking' || a === 'locating';
