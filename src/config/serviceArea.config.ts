import type { MapRegion } from '../types/address.types.ts';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface BoundingBox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export interface ServiceCity {
  id: string;
  name: string;
  displayName: string;
  center: GeoPoint;
  defaultRegion: MapRegion;
  boundingBox: BoundingBox;
  polygon: GeoPoint[];
  isActive: boolean;
}

export interface ServiceAreaValidationResult {
  isServiceable: boolean;
  city: ServiceCity | null;
  cityName: string;
  errorMessage: string | null;
}

/**
 * Standard user-facing message required when an address or GPS coordinate
 * falls outside the supported operating area.
 */
export const SERVICE_UNAVAILABLE_MESSAGE =
  'TaskLync is currently available in Faisalabad only.';

export const SERVICE_AREA_EMPTY_TITLE = "We're not available in your area yet";

export const SERVICE_AREA_EMPTY_DESCRIPTION =
  "TaskLync currently provides home services in Faisalabad only. We're working on expanding to your area soon.";

/**
 * Faisalabad City Center & Default Region Configuration
 */
export const FAISALABAD_CENTER: GeoPoint = {
  lat: 31.4187,
  lng: 73.0791,
};

export const FAISALABAD_DEFAULT_REGION: MapRegion = {
  latitude: FAISALABAD_CENTER.lat,
  longitude: FAISALABAD_CENTER.lng,
  latitudeDelta: 0.04,
  longitudeDelta: 0.04,
};

/**
 * Authoritative Faisalabad URBAN City Geofence Boundary Polygon (SRID 4326)
 *
 * Mirrors backend PostGIS migration `027_service_areas_geofencing.sql` verbatim.
 * Encompasses urban Faisalabad city (not the full Faisalabad District):
 * - Clock Tower & Inner 8 Bazaars
 * - UAF, Gulberg, Jinnah Colony, Ghulam Muhammad Abad
 * - D-Ground, Peoples Colony 1 & 2, Batala Colony, Samanabad
 * - Madina Town, Susan Road, Kohinoor City, Jaranwala Road urban
 * - Millat Town, FDA City, Narwala/Nishatabad, Jhang Road urban
 * - Canal Road, Eden Valley, Wapda City, Gatwala
 * - Satiana Road urban, Samundri Road urban, Faisalabad Airport (LYP)
 *
 * Excludes distant/rural areas: Chak 257 GB, Chak 257 RB, Dijkot, Samundri,
 * Jaranwala, Tandlianwala, Gojra, Toba Tek Singh, Chak Jhumra, Khurrianwala,
 * Chiniot, Lahore, etc.
 */
export const FAISALABAD_POLYGON: GeoPoint[] = [
  { lat: 31.4880, lng: 73.0150 }, // NW: Narwala / Aminpur urban edge
  { lat: 31.4420, lng: 72.9900 }, // WNW: Ghulam Muhammad Abad west edge
  { lat: 31.3980, lng: 72.9680 }, // WSW: Jhang Road urban edge
  { lat: 31.3520, lng: 72.9680 }, // SW: Faisalabad Airport (LYP) west
  { lat: 31.3320, lng: 73.0250 }, // SSW: Airport south / Dijkot Rd urban edge
  { lat: 31.3300, lng: 73.0950 }, // S: Samundri Road Bypass / Samanabad south
  { lat: 31.3420, lng: 73.1550 }, // SSE: Satiana Road urban edge
  { lat: 31.3850, lng: 73.1980 }, // ESE: Lower Canal / Jaranwala Rd urban edge
  { lat: 31.4380, lng: 73.2080 }, // E: Canal Road / Eden Valley east
  { lat: 31.4820, lng: 73.1950 }, // ENE: Gatwala / Wapda City east
  { lat: 31.5080, lng: 73.1550 }, // NE: Canal Expressway / M-4 link
  { lat: 31.5150, lng: 73.1050 }, // N: FDA City / Sargodha Road urban edge
  { lat: 31.5080, lng: 73.0580 }, // NNW: Millat Town north / Motorway edge
];

export const FAISALABAD_BOUNDING_BOX: BoundingBox = {
  minLat: 31.32,
  maxLat: 31.525,
  minLng: 72.96,
  maxLng: 73.22,
};

export const FAISALABAD_CITY: ServiceCity = {
  id: 'faisalabad',
  name: 'Faisalabad',
  displayName: 'Faisalabad, Pakistan',
  center: FAISALABAD_CENTER,
  defaultRegion: FAISALABAD_DEFAULT_REGION,
  boundingBox: FAISALABAD_BOUNDING_BOX,
  polygon: FAISALABAD_POLYGON,
  isActive: true,
};

/**
 * Registry of all service cities. Additional cities (Lahore, Islamabad, etc.)
 * can be added here in the future with their respective boundaries.
 */
export const SERVICE_CITIES: ServiceCity[] = [FAISALABAD_CITY];

export const DEFAULT_SERVICE_CITY = FAISALABAD_CITY;

/**
 * Fast O(1) Bounding Box check.
 */
export function isPointInBoundingBox(point: GeoPoint, box: BoundingBox): boolean {
  return (
    point.lat >= box.minLat &&
    point.lat <= box.maxLat &&
    point.lng >= box.minLng &&
    point.lng <= box.maxLng
  );
}

function isPointOnSegment(p: GeoPoint, a: GeoPoint, b: GeoPoint): boolean {
  const eps = 1e-9;
  const cross = (p.lng - a.lng) * (b.lat - a.lat) - (p.lat - a.lat) * (b.lng - a.lng);
  if (Math.abs(cross) > eps) return false;
  const minLat = Math.min(a.lat, b.lat) - eps;
  const maxLat = Math.max(a.lat, b.lat) + eps;
  const minLng = Math.min(a.lng, b.lng) - eps;
  const maxLng = Math.max(a.lng, b.lng) + eps;
  return p.lat >= minLat && p.lat <= maxLat && p.lng >= minLng && p.lng <= maxLng;
}

/**
 * Point-in-Polygon (Ray Casting Algorithm / Jordan Curve Theorem)
 * Includes exact polygon boundary edges to match PostGIS `ST_Covers`.
 */
export function isPointInPolygon(point: GeoPoint, polygon: GeoPoint[]): boolean {
  if (polygon.length < 3) return false;

  const x = point.lat;
  const y = point.lng;
  let inside = false;

  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const pI = polygon[i];
    const pJ = polygon[j];
    if (!pI || !pJ) continue;

    if (isPointOnSegment(point, pI, pJ)) {
      return true;
    }

    const xi = pI.lat;
    const yi = pI.lng;
    const xj = pJ.lat;
    const yj = pJ.lng;

    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;

    if (intersect) {
      inside = !inside;
    }
  }

  return inside;
}

/**
 * Check if coordinates fall inside an active service city.
 */
export function findServiceCityForLocation(
  coords: GeoPoint | null | undefined
): ServiceCity | null {
  if (!coords) return null;
  const lat = Number(coords.lat);
  const lng = Number(coords.lng);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180 ||
    (lat === 0 && lng === 0)
  ) {
    return null;
  }

  const point: GeoPoint = { lat, lng };

  for (const city of SERVICE_CITIES) {
    if (!city.isActive) continue;

    // 1. O(1) Bounding box pre-filter
    if (!isPointInBoundingBox(point, city.boundingBox)) {
      continue;
    }

    // 2. High-precision Ray Casting algorithm against city boundary polygon
    if (isPointInPolygon(point, city.polygon)) {
      return city;
    }
  }

  return null;
}

/**
 * Validate given coordinates against active service cities.
 * Always returns a structured validation result and the exact required error message if outside.
 */
export function validateServiceArea(
  coords: GeoPoint | null | undefined
): ServiceAreaValidationResult {
  const city = findServiceCityForLocation(coords);

  if (city) {
    return {
      isServiceable: true,
      city,
      cityName: city.name,
      errorMessage: null,
    };
  }

  return {
    isServiceable: false,
    city: null,
    cityName: '',
    errorMessage: SERVICE_UNAVAILABLE_MESSAGE,
  };
}

/**
 * Quick boolean check whether coordinates are in a serviceable area.
 */
export function isLocationInServiceArea(coords: GeoPoint | null | undefined): boolean {
  return validateServiceArea(coords).isServiceable;
}
