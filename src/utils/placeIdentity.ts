/**
 * Pure, unit-testable POI identity continuity logic (no React Native imports).
 *
 * Keeps a verified named building stable when the marker moves slightly within the same building
 * AND the new lookup returned only a weak administrative fallback (`city` / `locality` / `coordinates`).
 * Always anchored to the original verified coordinate (never chained) so dragging cannot creep.
 * Never blocks switching to a different building, house, or street.
 */
import type { GeoPoint, ReverseGeocodeResult } from '../types/address.types';

/** Conservative same-building hold radius (metres). */
export const IDENTITY_HOLD_MAX_M = 45;

function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface ReconcileIdentityOutcome {
  result: ReverseGeocodeResult;
  nextVerified: ReverseGeocodeResult | null;
  retainedIdentity: boolean;
}

export function reconcilePlaceIdentity(
  prevVerified: ReverseGeocodeResult | null,
  incoming: ReverseGeocodeResult,
  targetCoords: GeoPoint
): ReconcileIdentityOutcome {
  const isNamedBuilding =
    (incoming.tier === 'place' || incoming.tier === 'building') &&
    Boolean(incoming.name && incoming.name.trim()) &&
    incoming.source !== 'coordinates';

  if (isNamedBuilding) {
    return { result: incoming, nextVerified: incoming, retainedIdentity: false };
  }

  const isCompetingSpecific =
    incoming.source !== 'coordinates' &&
    (incoming.tier === 'street' || incoming.tier === 'house');

  if (isCompetingSpecific) {
    return { result: incoming, nextVerified: null, retainedIdentity: false };
  }

  if (prevVerified && prevVerified.name && prevVerified.name.trim()) {
    const dist = haversineM(
      prevVerified.lat,
      prevVerified.lng,
      targetCoords.lat,
      targetCoords.lng
    );
    if (dist <= IDENTITY_HOLD_MAX_M) {
      return {
        result: {
          ...prevVerified,
          lat: targetCoords.lat,
          lng: targetCoords.lng,
          confidence: 'medium',
        },
        nextVerified: prevVerified,
        retainedIdentity: true,
      };
    }
  }

  return { result: incoming, nextVerified: null, retainedIdentity: false };
}
