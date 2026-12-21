/**
 * Pure geometry & formatting helpers for Google Routes API v2 driving routes.
 * Zero external dependencies — safe on both native and web.
 */

export interface LatLng {
  lat: number;
  lng: number;
}

export interface MapCoordinate {
  latitude: number;
  longitude: number;
}

export function isValidLatLng(p: { lat?: number | null; lng?: number | null } | null | undefined): p is LatLng {
  return (
    Boolean(p) &&
    typeof p!.lat === 'number' &&
    typeof p!.lng === 'number' &&
    Number.isFinite(p!.lat) &&
    Number.isFinite(p!.lng) &&
    p!.lat >= -90 &&
    p!.lat <= 90 &&
    p!.lng >= -180 &&
    p!.lng <= 180 &&
    (p!.lat !== 0 || p!.lng !== 0)
  );
}

/** Standard Google encoded polyline decoder (precision 5). */
export function decodePolyline(encoded: string | null | undefined): MapCoordinate[] {
  if (!encoded || typeof encoded !== 'string') return [];
  const points: MapCoordinate[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let b: number;
    do {
      if (index >= encoded.length) return points;
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      if (index >= encoded.length) return points;
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    points.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }
  return points;
}

export function haversineMeters(a: LatLng, b: LatLng): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLng / 2);
  const h = s1 * s1 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * s2 * s2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

export function formatRouteDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '';
  if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatRouteDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '';
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h} hr ${m} min` : `${h} hr`;
}
