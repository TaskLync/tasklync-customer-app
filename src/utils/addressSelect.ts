/**
 * Pure address-candidate normalisation + selection (no network, no React Native imports so it is
 * unit-testable under node). Every value is read from a provider response; nothing is invented.
 *
 * Selection priority (highest first): named place → building → house+street → street →
 * neighbourhood/locality → city/region. A candidate is only allowed into a "specific" tier if
 * its own location is close to the requested coordinates; otherwise it is demoted.
 */
import type { ReverseGeocodeResult } from '../types/address.types';

export type AddressTier = 'place' | 'building' | 'house' | 'street' | 'locality' | 'city';

export type AddressSource = 'google';

export interface AddressCandidate {
  source: AddressSource;
  tier: AddressTier;
  name: string;
  houseNumber: string;
  road: string;
  /** Neighbourhood / suburb / sublocality */
  area: string;
  city: string;
  region: string;
  country: string;
  /** Where the provider says this result is (null if not supplied). */
  lat: number | null;
  lng: number | null;
  /** Distance from the requested coordinates in metres (null if unknown). */
  distanceM: number | null;
  /** Provider's own formatted address (used only when no components exist). */
  formatted: string;
  /** Google Place ID when provided by the response. */
  placeId?: string | undefined;
  /** Raw provider result types (used for institutional radius rules). */
  types?: string[] | undefined;
}

const TIER_WEIGHT: Record<AddressTier, number> = {
  place: 60,
  building: 50,
  house: 45,
  street: 30,
  locality: 15,
  city: 5,
};

/** A place / building / house result further than this from the point does not describe it. */
export const MAX_SPECIFIC_DISTANCE_M = 80;
/** Large institutional sites (universities, hospitals, campuses) have centroids further from entrances/blocks. */
export const MAX_CAMPUS_DISTANCE_M = 180;
/** A street centre-line can legitimately be further away than a building. */
export const MAX_STREET_DISTANCE_M = 400;
/** Max radius when inspecting Google Places Nearby Search candidates for weak reverse-geocode fallbacks. */
export const MAX_NEARBY_PLACE_DISTANCE_M = 150;

export const WEAK_ADDRESS_TIERS: readonly AddressTier[] = ['locality', 'city'];

export function isWeakAddressTier(tier: AddressTier | string | null | undefined): boolean {
  return tier === 'locality' || tier === 'city';
}

const PLUS_CODE_RE = /^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]*(\s|$)/i;
const INVALID_ADDRESS_TOKEN_RE = /^(?:no\.?|n\/a|na|nil|none|null|undefined|true|false|-+|unnamed\s+road|unknown)$/i;

/** True when a token is a meaningless placeholder / boolean / garbage value such as "No", "null", "N/A". */
export function isInvalidAddressToken(text: string | null | undefined): boolean {
  return !!text && INVALID_ADDRESS_TOKEN_RE.test(text.trim());
}

/** Returns a trimmed readable value, or '' when blank, a lone plus code, or an invalid token like "No". */
export function sanitizeAddressToken(text: string | null | undefined): string {
  if (typeof text !== 'string') return '';
  const t = text.trim();
  if (!t) return '';
  if (isPlusCode(t) && !/\s\S/.test(t)) return '';
  if (isInvalidAddressToken(t)) return '';
  return t;
}

export function isPlusCode(text: string | null | undefined): boolean {
  return !!text && PLUS_CODE_RE.test(text.trim());
}

/** A Plus Code alone is not an address. "7JCM+QX, Gulberg, Lahore" -> "Gulberg, Lahore"; "7JCM+QX" -> null. */
export function readableAddress(value: string | null | undefined): string | null {
  const t = typeof value === 'string' ? value.trim() : '';
  if (!t) return null;
  // A leading code, followed by a comma, a space or nothing ("7JCM+QX, …", "7JCM+QX …", "7JCM+QX").
  const rest = t.replace(LEADING_PLUS_CODE_RE, '').trim();
  return rest === t ? t : rest || null;
}

const LEADING_PLUS_CODE_RE = /^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]*(?=[\s,]|$)[\s,]*/i;

function clean(v: unknown): string {
  return sanitizeAddressToken(typeof v === 'string' ? v : '');
}

export function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function distanceOrNull(
  lat: number,
  lng: number,
  rLat: unknown,
  rLng: unknown
): number | null {
  const a = typeof rLat === 'string' ? parseFloat(rLat) : rLat;
  const b = typeof rLng === 'string' ? parseFloat(rLng) : rLng;
  if (typeof a !== 'number' || typeof b !== 'number' || isNaN(a) || isNaN(b)) return null;
  return haversineM(lat, lng, a, b);
}

/* ------------------------------------------------------------------ Google */

const GOOGLE_PLACE_TYPES = [
  'point_of_interest',
  'establishment',
  'natural_feature',
  'airport',
  'park',
  'subway_station',
  'transit_station',
  'university',
  'hospital',
  'school',
  'shopping_mall',
  'place_of_worship',
];

const GOOGLE_PLACE_NAME_TYPES = [
  'point_of_interest',
  'establishment',
  'natural_feature',
  'airport',
  'park',
  'subway_station',
  'transit_station',
  'university',
  'hospital',
  'school',
  'shopping_mall',
  'place_of_worship',
];

const CAMPUS_PLACE_TYPES = ['university', 'school', 'hospital', 'airport', 'park', 'shopping_mall'];

const GOOGLE_ADMIN_ONLY_TYPES = [
  'locality',
  'postal_town',
  'administrative_area_level_1',
  'administrative_area_level_2',
  'administrative_area_level_3',
  'administrative_area_level_4',
  'country',
  'postal_code',
  'plus_code',
  'political',
];

const MAX_GOOGLE_GEOCODE_RESULTS = 12;
const MAX_CONTAINER_DIAGONAL_M = 500;
const MAX_GPS_MARGIN_M = 40;
const UNRELIABLE_GPS_ACCURACY_M = 150;
const WEAK_GPS_ACCURACY_M = 50;
const CONTAINED_EFFECTIVE_DISTANCE_M = 20;

const LOW_VALUE_POI_NAME_RE = /\b(bathroom|washroom|toilet|restroom|wc|latrine|urinal|atm|parking|dustbin)\b/i;
const HIGH_VALUE_POI_NAME_RE =
  /\b(hall|hostel|block|wing|tower|building|bhawan|manzil|campus|university|college|school|hospital|clinic|mall|plaza|library|mosque|masjid|department|faculty|auditorium|stadium|courthouse|office)\b/i;
const LOW_VALUE_POI_TYPES = new Set([
  'public_bathroom',
  'restroom',
  'atm',
  'parking',
  'parking_lot',
  'bus_stop',
  'electric_vehicle_charging_station',
]);
const HIGH_VALUE_POI_TYPES = new Set([
  'university',
  'school',
  'college',
  'educational_institution',
  'secondary_school',
  'primary_school',
  'lodging',
  'hostel',
  'hotel',
  'dormitory',
  'student_housing_center',
  'residential_college',
  'academic_department',
  'research_institute',
  'auditorium',
  'hall',
  'building',
  'community_center',
  'convention_center',
  'event_venue',
  'hospital',
  'medical_center',
  'shopping_mall',
  'government_office',
  'city_hall',
  'courthouse',
  'place_of_worship',
  'mosque',
  'park',
  'library',
  'museum',
  'stadium',
  'airport',
  'train_station',
  'apartment_building',
  'apartment_complex',
  'condominium_complex',
  'corporate_office',
]);
const MEDIUM_VALUE_POI_TYPES = new Set([
  'restaurant',
  'cafe',
  'bakery',
  'supermarket',
  'bank',
  'pharmacy',
  'clinic',
  'store',
  'market',
]);

export interface PlaceViewport {
  low: { latitude: number; longitude: number };
  high: { latitude: number; longitude: number };
}

function isViewport(v: any): v is PlaceViewport {
  return (
    !!v &&
    typeof v.low?.latitude === 'number' &&
    typeof v.low?.longitude === 'number' &&
    typeof v.high?.latitude === 'number' &&
    typeof v.high?.longitude === 'number' &&
    v.high.latitude >= v.low.latitude &&
    v.high.longitude >= v.low.longitude
  );
}

export function viewportDiagonalM(v: unknown): number | null {
  if (!isViewport(v)) return null;
  return haversineM(v.low.latitude, v.low.longitude, v.high.latitude, v.high.longitude);
}

export function viewportContains(v: unknown, lat: number, lng: number, marginM: number): boolean {
  if (!isViewport(v)) return false;
  const dLat = marginM / 111_320;
  const dLng = marginM / (111_320 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));
  return (
    lat >= v.low.latitude - dLat &&
    lat <= v.high.latitude + dLat &&
    lng >= v.low.longitude - dLng &&
    lng <= v.high.longitude + dLng
  );
}

export function scoreNearbyPoi(
  name: string,
  types: string[],
  distanceM: number,
  opts: { contains?: boolean; viewportDiagM?: number | null } = {}
): number {
  let score: number;
  if (opts.contains) {
    const d = Math.min(distanceM, CONTAINED_EFFECTIVE_DISTANCE_M);
    const diag = opts.viewportDiagM ?? MAX_CONTAINER_DIAGONAL_M;
    score = 40 - d * 0.4 + 20 - Math.min(15, diag / 40);
  } else {
    score = 40 - distanceM * 0.4;
  }

  if (LOW_VALUE_POI_NAME_RE.test(name) || types.some((t) => LOW_VALUE_POI_TYPES.has(t))) {
    score -= 60;
  } else if (types.some((t) => HIGH_VALUE_POI_TYPES.has(t)) || HIGH_VALUE_POI_NAME_RE.test(name)) {
    score += 30;
  } else if (types.some((t) => MEDIUM_VALUE_POI_TYPES.has(t))) {
    score += 12;
  }

  if (name.trim().length < 4) score -= 15;
  return score;
}

export function googleCandidates(json: any, lat: number, lng: number): AddressCandidate[] {
  if (!json || json.status !== 'OK' || !Array.isArray(json.results)) return [];
  const out: AddressCandidate[] = [];

  for (const r of json.results.slice(0, MAX_GOOGLE_GEOCODE_RESULTS)) {
    if (!r || typeof r !== 'object') continue;
    const types: string[] = Array.isArray(r.types) ? r.types : [];
    if (types.length === 1 && types[0] === 'plus_code') continue;

    const comps: any[] = Array.isArray(r.address_components) ? r.address_components : [];
    const pick = (...wanted: string[]) => {
      for (const c of comps) {
        const t: string[] = c?.types || [];
        if (wanted.some((w) => t.includes(w))) return clean(c.long_name);
      }
      return '';
    };

    const placeName = pick(...GOOGLE_PLACE_NAME_TYPES);
    const premiseName = pick('premise', 'subpremise');
    const name = placeName || premiseName;
    const houseNumber = pick('street_number');
    const road = pick('route');
    const area = pick('neighbourhood', 'neighborhood', 'sublocality_level_1', 'sublocality', 'sublocality_level_2');
    const city = pick('locality', 'postal_town') || pick('administrative_area_level_3') || pick('administrative_area_level_2');
    const region = pick('administrative_area_level_1');
    const country = pick('country');

    const isPlaceType = types.some((t) => GOOGLE_PLACE_TYPES.includes(t));
    let tier: AddressTier;
    if (isPlaceType && placeName) tier = 'place';
    else if (types.includes('premise') || types.includes('subpremise')) tier = name ? 'building' : houseNumber && road ? 'house' : 'building';
    else if (houseNumber && road) tier = 'house';
    else if (road) tier = 'street';
    else if (area) tier = 'locality';
    else tier = 'city';

    const loc = r.geometry?.location;
    out.push({
      source: 'google',
      tier,
      name,
      houseNumber,
      road,
      area,
      city,
      region,
      country,
      lat: typeof loc?.lat === 'number' ? loc.lat : null,
      lng: typeof loc?.lng === 'number' ? loc.lng : null,
      distanceM: distanceOrNull(lat, lng, loc?.lat, loc?.lng),
      formatted: typeof r.formatted_address === 'string' ? r.formatted_address : '',
      ...(typeof r.place_id === 'string' && r.place_id.trim() ? { placeId: r.place_id.trim() } : {}),
      types,
    });
  }
  return out;
}

/**
 * Normalises Google Places Nearby Search responses (both Places API (New) `places:searchNearby`
 * and legacy `place/nearbysearch/json`) into ranked AddressCandidates.
 *
 * Strictly filters out administrative-only results and places beyond `maxRadiusM` so we never
 * pick an unrelated distant business or replace a city fallback with another city name.
 */
export function nearbyPlacesCandidates(
  json: any,
  lat: number,
  lng: number,
  maxRadiusM: number = MAX_NEARBY_PLACE_DISTANCE_M,
  fallbackCity = '',
  fallbackCountry = '',
  opts?: {
    accuracyM?: number | undefined;
    fallbackStreet?: string | undefined;
    fallbackArea?: string | undefined;
    fallbackRegion?: string | undefined;
  }
): AddressCandidate[] {
  if (!json || typeof json !== 'object') return [];
  if (opts?.accuracyM !== undefined && opts.accuracyM > UNRELIABLE_GPS_ACCURACY_M) return [];

  // Places API (New): { places: [...] }
  const isNewShape = Array.isArray(json.places);
  const rawList: any[] = isNewShape ? json.places : Array.isArray(json.results) ? json.results : [];
  if (!isNewShape && json.status && json.status !== 'OK') return [];

  const weakGps = opts?.accuracyM !== undefined && opts.accuracyM > WEAK_GPS_ACCURACY_M;
  const gpsMarginM = Math.min(opts?.accuracyM ?? 0, MAX_GPS_MARGIN_M);
  const safeFallbackStreet = sanitizeAddressToken(opts?.fallbackStreet);
  const safeFallbackArea = sanitizeAddressToken(opts?.fallbackArea);
  const safeFallbackRegion = sanitizeAddressToken(opts?.fallbackRegion);

  const ranked: Array<{ score: number; candidate: AddressCandidate }> = [];
  for (const p of rawList) {
    if (!p || typeof p !== 'object') continue;
    const types: string[] = Array.isArray(p.types) ? p.types : [];
    // Skip purely administrative/city/plus-code entries.
    if (types.length > 0 && types.every((t) => GOOGLE_ADMIN_ONLY_TYPES.includes(t))) continue;

    const rawName = isNewShape ? p.displayName?.text : p.name;
    const name = clean(readableAddress(rawName) || rawName);
    if (!name) continue;
    if (fallbackCity && name.toLowerCase() === fallbackCity.trim().toLowerCase()) continue;

    const pLat = isNewShape ? p.location?.latitude : p.geometry?.location?.lat;
    const pLng = isNewShape ? p.location?.longitude : p.geometry?.location?.lng;
    const dist = distanceOrNull(lat, lng, pLat, pLng);
    if (dist === null) continue;

    const diagM = isNewShape ? viewportDiagonalM(p.viewport) : null;
    const contains =
      isNewShape &&
      diagM !== null &&
      diagM <= MAX_CONTAINER_DIAGONAL_M &&
      viewportContains(p.viewport, lat, lng, gpsMarginM);

    const effectiveMaxAccept = Math.min(maxRadiusM, MAX_SPECIFIC_DISTANCE_M);
    if (!contains && dist > effectiveMaxAccept) continue;
    if (weakGps && !contains) continue;

    const score = scoreNearbyPoi(name, types, dist, { contains, viewportDiagM: diagM });
    if (score < 0) continue; // drop low-value utility POIs (bathrooms, ATMs, parking)

    const rawFormatted = isNewShape ? p.formattedAddress : p.vicinity || p.formatted_address;
    const formatted = typeof rawFormatted === 'string' ? rawFormatted.trim() : '';

    // Try to extract area / city from formatted address or vicinity when not explicitly provided.
    let area = safeFallbackArea;
    let city = fallbackCity;
    if (formatted) {
      const cleaned = readableAddress(formatted) || '';
      const segs = cleaned
        .split(',')
        .map((s) => sanitizeAddressToken(s))
        .filter((s) => s && s.toLowerCase() !== name.toLowerCase() && s.toLowerCase() !== fallbackCountry.toLowerCase());
      if (!city && segs.length > 0) city = segs[segs.length - 1]!;
      if (!area && segs.length >= 2) area = segs[segs.length - 2]!;
    }

    const placeId = isNewShape ? p.id : p.place_id;
    ranked.push({
      score,
      candidate: {
        source: 'google',
        tier: 'place',
        name,
        houseNumber: '',
        road: safeFallbackStreet,
        area,
        city,
        region: safeFallbackRegion,
        country: fallbackCountry,
        lat: typeof pLat === 'number' ? pLat : null,
        lng: typeof pLng === 'number' ? pLng : null,
        distanceM: contains ? Math.min(dist, CONTAINED_EFFECTIVE_DISTANCE_M) : dist,
        formatted,
        ...(typeof placeId === 'string' && placeId.trim() ? { placeId: placeId.trim() } : {}),
        types,
      },
    });
  }
  ranked.sort((a, b) => b.score - a.score);
  return ranked.map((r) => r.candidate);
}

/* --------------------------------------------------------------- Selection */

/** The tier a candidate may actually claim once proximity is taken into account. */
export function effectiveTier(c: AddressCandidate): AddressTier | null {
  const d = c.distanceM;
  const specific = c.tier === 'place' || c.tier === 'building' || c.tier === 'house';
  const isCampusType = !!c.types?.some((t) => CAMPUS_PLACE_TYPES.includes(t));
  const maxSpecificDist = isCampusType ? MAX_CAMPUS_DISTANCE_M : MAX_SPECIFIC_DISTANCE_M;
  if (specific && d !== null && d > maxSpecificDist) {
    // The named/building result is not at this point; fall back to what it says about the street/area.
    if (c.road) return d > MAX_STREET_DISTANCE_M ? (c.area ? 'locality' : c.city ? 'city' : null) : 'street';
    return c.area ? 'locality' : c.city ? 'city' : null;
  }
  if (c.tier === 'street' && d !== null && d > MAX_STREET_DISTANCE_M) {
    return c.area ? 'locality' : c.city ? 'city' : null;
  }
  return c.tier;
}

function componentCount(c: AddressCandidate): number {
  return [c.name, c.houseNumber, c.road, c.area, c.city, c.region, c.country].filter(Boolean).length;
}

export function scoreCandidate(c: AddressCandidate): number {
  const tier = effectiveTier(c);
  if (!tier) return -Infinity;
  const distancePenalty = c.distanceM === null ? 5 : Math.min(c.distanceM / 25, 40);
  // Do not let components that the demoted tier no longer claims count towards completeness.
  return TIER_WEIGHT[tier] + Math.min(componentCount(c), 7) - distancePenalty;
}

export function dedupeParts(parts: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const p of parts) {
    const t = p.trim();
    if (!t) continue;
    const key = t.toLowerCase();
    // skip a part already contained in (or containing) one we kept, e.g. "Gulberg" vs "Gulberg III"
    if (out.some((o) => o.toLowerCase() === key)) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
}

/** Build the display line from the parts the candidate's effective tier is entitled to. */
export function buildAddressLine(c: AddressCandidate): string {
  const tier = effectiveTier(c);
  if (!tier) return '';
  const street = [c.houseNumber, c.road].filter(Boolean).join(' ');
  const parts: string[] = [];
  if (tier === 'place' || tier === 'building') {
    if (c.name) parts.push(c.name);
    if (street) parts.push(street);
    if (c.area) parts.push(c.area);
    if (c.city) parts.push(c.city);
  } else if (tier === 'house') {
    parts.push(street);
    if (c.area) parts.push(c.area);
    if (c.city) parts.push(c.city);
  } else if (tier === 'street') {
    parts.push(c.road);
    if (c.area) parts.push(c.area);
    if (c.city) parts.push(c.city);
  } else if (tier === 'locality') {
    parts.push(c.area);
    if (c.city) parts.push(c.city);
  } else {
    parts.push(c.city || c.region);
  }
  return dedupeParts(parts).join(', ');
}

export interface SelectedAddress {
  result: ReverseGeocodeResult;
  source: AddressSource;
  tier: AddressTier;
}

/**
 * Picks the best candidate across providers. `lat`/`lng` are the REQUESTED coordinates and are
 * always what the result carries — the display text never changes the stored coordinates.
 */
export function selectBestAddress(
  candidates: AddressCandidate[],
  lat: number,
  lng: number
): SelectedAddress | null {
  let best: { c: AddressCandidate; score: number; line: string } | null = null;
  for (const c of candidates) {
    const line = buildAddressLine(c);
    if (!line) continue;
    const score = scoreCandidate(c);
    if (score === -Infinity) continue;
    // Ties: more complete wins; then the earlier (provider order) candidate.
    if (!best || score > best.score || (score === best.score && componentCount(c) > componentCount(best.c))) {
      best = { c, score, line };
    }
  }
  if (!best) return null;

  const { c, line } = best;
  const country = c.country;
  const city = c.city || c.area;
  const tier = effectiveTier(c)!;
  const entitledToName = tier === 'place' || tier === 'building';
  const safeName = entitledToName ? sanitizeAddressToken(c.name) : '';
  const safeStreet = sanitizeAddressToken([c.houseNumber, c.road].map(sanitizeAddressToken).filter(Boolean).join(' '));
  const safeArea = sanitizeAddressToken(c.area);
  const safeRegion = sanitizeAddressToken(c.region);
  return {
    source: c.source,
    tier,
    result: {
      formatted_address: country && !line.toLowerCase().includes(country.toLowerCase()) ? `${line}, ${country}` : line,
      address_line: line,
      city,
      country,
      ...(safeName ? { name: safeName } : {}),
      ...(safeStreet ? { street: safeStreet } : {}),
      ...(safeArea ? { area: safeArea } : {}),
      ...(safeRegion ? { region: safeRegion } : {}),
      ...(c.placeId && entitledToName ? { place_id: c.placeId } : {}),
      lat,
      lng,
    },
  };
}
