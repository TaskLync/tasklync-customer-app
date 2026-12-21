import * as Location from 'expo-location';
import Constants from 'expo-constants';
import type { ReverseGeocodeResult } from '../../types/address.types';
import {
  googleCandidates,
  haversineM,
  isWeakAddressTier,
  nearbyPlacesCandidates,
  sanitizeAddressToken,
  selectBestAddress,
  MAX_NEARBY_PLACE_DISTANCE_M,
  type AddressCandidate,
  type AddressTier,
} from '../../utils/addressSelect';
import { proxyReverseGeocode } from './geoProxy';
import { providerHealth, classifyGoogleFailure } from './providerHealth';
import { trackLocationEvent, startTimer } from '../location/locationTelemetry';
import { createSharedRequests } from '../../utils/sharedRequest';

/**
 * Single entry point for coordinates → human-readable address (Google Maps Platform only).
 *
 *  1. Backend Google geo proxy (server key, server cache, Google Geocoding + Places Nearby (New)) — preferred.
 *  2. Direct Google Geocoding + Google Places Nearby (New) — only while a client key is configured
 *     AND Google accepts it.
 *  3. Native platform geocoder (Google Play Services on Android / CoreLocation on iOS).
 *  4. Honest coordinates fallback — never an invented address and never OpenStreetMap/Nominatim.
 *
 * Results are cached per ~1 m cell (split by GPS accuracy band) for this app session; concurrent
 * identical lookups share one request, and that shared request is cancelled once every caller
 * waiting on it has given up.
 */

const GOOGLE_TIMEOUT_MS = 2500;
/** Google content cached briefly (Maps Platform terms). */
const GOOGLE_CACHE_TTL_MS = 30 * 60 * 1000;
const NATIVE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
/** Weak city/locality fallbacks are cached only briefly so a transient miss never sticks as a bare city. */
const WEAK_CACHE_TTL_MS = 2 * 60 * 1000;
/** Reuse a non-weak, same-accuracy-band cached result within this radius to absorb minor GPS drift. */
const SPATIAL_CACHE_RADIUS_M = 15;
const CACHE_MAX = 200;
const WEAK_TIERS: AddressTier[] = ['locality', 'city'];
const TIER_RANK: Record<AddressTier, number> = {
  place: 6,
  building: 5,
  house: 4,
  street: 3,
  locality: 2,
  city: 1,
};

declare const __DEV__: boolean | undefined;

let resolverReqSeq = 0;
function nextReqId(): string {
  resolverReqSeq = (resolverReqSeq + 1) % 1_000_000;
  return `cli-${Date.now().toString(36)}-${resolverReqSeq.toString(36)}`;
}

function devLog(label: string, payload: Record<string, unknown>): void {
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.info(`[AddressResolver] ${label}`, payload);
  }
}

const cache = new Map<string, { at: number; ttl: number; lat: number; lng: number; band: string; weak: boolean; value: ReverseGeocodeResult }>();
/** Identical concurrent lookups share one request; it is cancelled once nobody waits for it. */
const inflight = createSharedRequests<ReverseGeocodeResult>();

function findSpatialCacheHit(lat: number, lng: number, band: string, now: number): ReverseGeocodeResult | null {
  let bestDist = SPATIAL_CACHE_RADIUS_M + 0.01;
  let best: ReverseGeocodeResult | null = null;
  for (const [k, entry] of cache.entries()) {
    if (now - entry.at >= entry.ttl) {
      cache.delete(k);
      continue;
    }
    // Allow manual map pin lookups (band === '') to reuse a non-weak GPS cache hit within 15 m.
    if (entry.weak || (band !== '' && entry.band !== band)) continue;
    const d = haversineM(lat, lng, entry.lat, entry.lng);
    if (d <= SPATIAL_CACHE_RADIUS_M && d < bestDist) {
      bestDist = d;
      best = entry.value;
    }
  }
  return best;
}

function accuracySuffix(accuracyM?: number): string {
  if (accuracyM === undefined || !Number.isFinite(accuracyM)) return '';
  if (accuracyM <= 20) return '|a20';
  if (accuracyM <= 50) return '|a50';
  if (accuracyM <= 150) return '|a150';
  return '|aX';
}

function cacheKey(lat: number, lng: number, accuracyM?: number): string {
  return `${lat.toFixed(5)},${lng.toFixed(5)}${accuracySuffix(accuracyM)}`;
}

function googleKey(): string {
  const k =
    Constants.expoConfig?.extra?.googleMapsKey ||
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_KEY ||
    process.env.GOOGLE_MAPS_KEY ||
    '';
  return k && k !== 'your_key_here' ? k : '';
}

/**
 * Address text language. Stored addresses are read by workers and support, so one canonical
 * language (default English) is used instead of whatever the customer's phone is set to.
 */
function geocodeLanguage(): string {
  const configured = Constants.expoConfig?.extra?.geocodeLanguage;
  return typeof configured === 'string' && configured.trim() ? configured.trim() : 'en';
}

function abortError(): Error {
  const e = new Error('Aborted');
  e.name = 'AbortError';
  return e;
}

/** fetch with a timeout that also honours the caller's abort signal. */
async function fetchJson(
  url: string,
  timeoutMs: number,
  signal?: AbortSignal,
  headers?: Record<string, string>,
  init?: { method?: string; body?: string }
) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort);
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      ...(init?.method ? { method: init.method } : {}),
      ...(init?.body ? { body: init.body } : {}),
      ...(headers ? { headers } : {}),
    });
    return { status: res.status, json: res.ok ? await res.json().catch(() => null) : null };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/** null = provider unavailable / failed (distinct from "answered with nothing"). */
async function fromGoogle(lat: number, lng: number, signal: AbortSignal): Promise<AddressCandidate[] | null> {
  const key = googleKey();
  if (!key || !providerHealth.isAvailable('google_geocode')) return null;
  const url =
    `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}` +
    `&language=${encodeURIComponent(geocodeLanguage())}&key=${key}`;
  try {
    const { status, json } = await fetchJson(url, GOOGLE_TIMEOUT_MS, signal);
    const failure = classifyGoogleFailure(status, json?.status);
    if (failure) {
      if (providerHealth.recordFailure('google_geocode', failure)) {
        trackLocationEvent('provider_down', { provider: 'google_geocode', reason: failure });
      }
      return null;
    }
    providerHealth.recordSuccess('google_geocode');
    const candidates = googleCandidates(json, lat, lng); // ZERO_RESULTS → []
    devLog('google_geocode', {
      lat: Number(lat.toFixed(5)),
      lng: Number(lng.toFixed(5)),
      status: json?.status ?? null,
      resultCount: Array.isArray(json?.results) ? json.results.length : 0,
      tiers: candidates.map((c) => `${c.tier}:${c.distanceM === null ? '?' : Math.round(c.distanceM)}m`),
    });
    return candidates;
  } catch (e) {
    if (signal.aborted) throw e;
    providerHealth.recordFailure('google_geocode', 'network');
    return null;
  }
}

/**
 * Nearby Places fallback — ONLY invoked when reverse geocoding could not resolve anything more
 * specific than a locality/city (e.g. a university hostel/hall in Pakistan where Geocoding only
 * returns a Plus Code + "Faisalabad"). Uses the exact GPS coordinates as the search centre and
 * never replaces the caller's coordinates.
 */
async function fromGoogleNearbyPlaces(
  lat: number,
  lng: number,
  signal: AbortSignal,
  fallbacks: {
    city?: string;
    region?: string;
    country?: string;
    street?: string;
    area?: string;
    accuracyM?: number | undefined;
    reqId?: string;
  } = {}
): Promise<AddressCandidate[]> {
  const key = googleKey();
  if (!key) return [];
  const { city: fallbackCity = '', region: fallbackRegion = '', country: fallbackCountry = '', street: fallbackStreet = '', area: fallbackArea = '', accuracyM, reqId } = fallbacks;

  // 1. Places API (New): searchNearby (20 results + viewport containment + utility-POI demotion)
  if (providerHealth.isAvailable('places_new')) {
    try {
      const { status, json } = await fetchJson(
        'https://places.googleapis.com/v1/places:searchNearby',
        GOOGLE_TIMEOUT_MS,
        signal,
        {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': key,
          'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location,places.types,places.viewport',
        },
        {
          method: 'POST',
          body: JSON.stringify({
            maxResultCount: 20,
            rankPreference: 'DISTANCE',
            languageCode: geocodeLanguage(),
            locationRestriction: {
              circle: {
                center: { latitude: lat, longitude: lng },
                radius: MAX_NEARBY_PLACE_DISTANCE_M,
              },
            },
          }),
        }
      );
      const failure = classifyGoogleFailure(status, json?.error?.status);
      if (!failure && status === 200) {
        providerHealth.recordSuccess('places_new');
        const cands = nearbyPlacesCandidates(json, lat, lng, MAX_NEARBY_PLACE_DISTANCE_M, fallbackCity, fallbackCountry, {
          accuracyM,
          fallbackStreet,
          fallbackArea,
          fallbackRegion,
        });
        devLog('nearby_places_new', {
          reqId,
          rawCount: Array.isArray(json?.places) ? json.places.length : 0,
          accepted: cands.length,
          top: cands.slice(0, 3).map((c) => `${c.name} (${c.distanceM === null ? '?' : Math.round(c.distanceM)}m)`),
        });
        return cands;
      }
      devLog('nearby_places_new_failed', { reqId, status, failure: failure ?? 'non_200', errStatus: json?.error?.status ?? null });
      if (failure && providerHealth.recordFailure('places_new', failure)) {
        trackLocationEvent('provider_down', { provider: 'places_new', reason: failure });
      }
    } catch (e) {
      if (signal.aborted) throw e;
      providerHealth.recordFailure('places_new', 'network');
    }
  }

  // 2. Legacy Places Nearby Search fallback
  if (providerHealth.isAvailable('places_legacy')) {
    try {
      const url =
        `https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=${lat},${lng}` +
        `&rankby=distance&language=${encodeURIComponent(geocodeLanguage())}&key=${key}`;
      const { status, json } = await fetchJson(url, GOOGLE_TIMEOUT_MS, signal);
      const failure = classifyGoogleFailure(status, json?.status);
      if (failure) {
        devLog('nearby_places_legacy_failed', { reqId, status, failure, apiStatus: json?.status ?? null });
        if (providerHealth.recordFailure('places_legacy', failure)) {
          trackLocationEvent('provider_down', { provider: 'places_legacy', reason: failure });
        }
        return [];
      }
      providerHealth.recordSuccess('places_legacy');
      const cands = nearbyPlacesCandidates(json, lat, lng, MAX_NEARBY_PLACE_DISTANCE_M, fallbackCity, fallbackCountry, {
        accuracyM,
        fallbackStreet,
        fallbackArea,
        fallbackRegion,
      });
      devLog('nearby_places_legacy', {
        reqId,
        count: cands.length,
        top: cands.slice(0, 3).map((c) => `${c.name} (${c.distanceM === null ? '?' : Math.round(c.distanceM)}m)`),
      });
      return cands;
    } catch (e) {
      if (signal.aborted) throw e;
      providerHealth.recordFailure('places_legacy', 'network');
    }
  }

  return [];
}

const PLUS_CODE_ONLY_RE = /^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}$/i;
const PLUS_CODE_LEADING_RE = /^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}[\s,]+/i;

function stripPlusCode(text: string | null | undefined): string {
  if (!text) return '';
  const trimmed = text.trim();
  if (PLUS_CODE_ONLY_RE.test(trimmed)) return '';
  return trimmed.replace(PLUS_CODE_LEADING_RE, '').trim();
}

async function fromNative(lat: number, lng: number): Promise<ReverseGeocodeResult | null> {
  try {
    const results = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
    const item = results?.[0];
    if (!item) return null;
    const rawStreetNum = sanitizeAddressToken(stripPlusCode(item.streetNumber));
    const rawStreet = sanitizeAddressToken(stripPlusCode(item.street));
    const street = [rawStreetNum, rawStreet].filter(Boolean).join(' ');
    const rawName = sanitizeAddressToken(stripPlusCode(item.name));
    const city = sanitizeAddressToken(stripPlusCode(item.city)) || sanitizeAddressToken(stripPlusCode(item.subregion)) || '';
    const district = sanitizeAddressToken(stripPlusCode(item.district));
    const subregion = sanitizeAddressToken(stripPlusCode(item.subregion));
    const region = sanitizeAddressToken(stripPlusCode(item.region));
    const name =
      rawName &&
      rawName.toLowerCase() !== rawStreet.toLowerCase() &&
      rawName.toLowerCase() !== street.toLowerCase() &&
      rawName.toLowerCase() !== city.toLowerCase()
        ? rawName
        : '';
    const parts: string[] = [];
    for (const p of [name, street, district, subregion, city]) {
      const t = sanitizeAddressToken(stripPlusCode(p));
      if (t && !parts.some((x) => x.toLowerCase() === t.toLowerCase())) parts.push(t);
    }
    if (parts.length === 0) return null;
    const country = sanitizeAddressToken(item.country);
    const line = parts.join(', ');
    const tier: AddressTier = name ? 'building' : rawStreetNum && rawStreet ? 'house' : street ? 'street' : district ? 'locality' : 'city';
    return {
      formatted_address: [line, region, country].filter(Boolean).join(', '),
      address_line: line,
      ...(name ? { name } : {}),
      ...(street ? { street } : {}),
      ...(district ? { area: district } : {}),
      ...(region ? { region } : {}),
      city: city || district || subregion || '',
      country,
      lat,
      lng,
      source: 'native',
      tier,
    };
  } catch {
    return null;
  }
}

function coordinatesFallback(lat: number, lng: number): ReverseGeocodeResult {
  const coords = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  return {
    formatted_address: `Pin Location (${coords})`,
    address_line: `Location (${coords})`,
    city: '',
    country: '',
    lat,
    lng,
    source: 'coordinates',
  };
}

function isMoreSpecific(a: ReverseGeocodeResult, b: ReverseGeocodeResult): boolean {
  const rankA = a.tier ? TIER_RANK[a.tier] : 0;
  const rankB = b.tier ? TIER_RANK[b.tier] : 0;
  if (rankA !== rankB) return rankA > rankB;
  const lineA = (a.address_line || '').trim();
  const lineB = (b.address_line || '').trim();
  const cityA = (a.city || '').trim().toLowerCase();
  const cityB = (b.city || '').trim().toLowerCase();
  const aIsCityOnly = !!cityA && lineA.toLowerCase() === cityA;
  const bIsCityOnly = !!cityB && lineB.toLowerCase() === cityB;
  if (!aIsCityOnly && bIsCityOnly) return true;
  return lineA.length > lineB.length && !aIsCityOnly;
}

function buildProxyResult(
  proxied: NonNullable<Awaited<ReturnType<typeof proxyReverseGeocode>>>,
  lat: number,
  lng: number,
  reqId?: string
): ReverseGeocodeResult {
  const cleanLine = stripPlusCode(proxied.address_line || proxied.formatted_address);
  const cleanName = sanitizeAddressToken(stripPlusCode(proxied.name));
  const cleanStreet = sanitizeAddressToken(stripPlusCode(proxied.street));
  const cleanArea = sanitizeAddressToken(stripPlusCode(proxied.area));
  const cleanRegion = sanitizeAddressToken(stripPlusCode(proxied.region));
  const resolvedLine =
    cleanName && cleanLine && !cleanLine.toLowerCase().includes(cleanName.toLowerCase())
      ? `${cleanName}, ${cleanLine}`
      : cleanLine || cleanName;
  const resolvedFormatted = stripPlusCode(proxied.formatted_address) || resolvedLine;
  const rawTier = (proxied.tier as AddressTier | null) ?? undefined;
  return {
    formatted_address: resolvedFormatted,
    address_line: resolvedLine,
    city: proxied.city || '',
    country: proxied.country || '',
    ...(cleanName ? { name: cleanName } : {}),
    ...(cleanStreet ? { street: cleanStreet } : {}),
    ...(cleanArea ? { area: cleanArea } : {}),
    ...(cleanRegion ? { region: cleanRegion } : {}),
    lat,
    lng,
    source: proxied.source ?? 'google',
    tier: rawTier,
    ...(proxied.place_id ? { place_id: proxied.place_id } : {}),
    ...(proxied.confidence ? { confidence: proxied.confidence } : {}),
    ...(reqId ? { reqId } : {}),
  };
}

async function resolveUncached(
  lat: number,
  lng: number,
  signal: AbortSignal,
  accuracyM?: number
): Promise<ReverseGeocodeResult> {
  const reqId = nextReqId();
  const stop = startTimer();
  let weakFallback: ReverseGeocodeResult | null = null;

  // 1. Backend proxy
  const proxied = await proxyReverseGeocode(lat, lng, signal, accuracyM);
  if (signal.aborted) throw abortError();
  if (proxied?.resolved && (proxied.address_line || proxied.name)) {
    const proxyRes = buildProxyResult(proxied, lat, lng, reqId);
    const cityOnly =
      !proxyRes.name &&
      !proxyRes.street &&
      !!proxyRes.city &&
      proxyRes.address_line.trim().toLowerCase() === proxyRes.city.trim().toLowerCase();
    const isWeak = (isWeakAddressTier(proxyRes.tier) && !proxyRes.name) || cityOnly;

    devLog('proxy_result', {
      reqId,
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      accuracyM: accuracyM ?? null,
      source: proxyRes.source ?? 'unknown',
      tier: proxyRes.tier ?? 'unknown',
      confidence: proxyRes.confidence ?? null,
      name: proxyRes.name ?? null,
      street: proxyRes.street ?? null,
      area: proxyRes.area ?? null,
      city: proxyRes.city ?? null,
      region: proxyRes.region ?? null,
      placeId: proxyRes.place_id ?? null,
      weak: isWeak,
    });

    if (!isWeak) {
      trackLocationEvent('geocode', { provider: `proxy_${proxied.source ?? 'unknown'}`, ms: stop(), resolved: true, tier: proxied.tier });
      return proxyRes;
    }
    // Keep as fallback, but try richer providers before settling on a city/locality-only answer.
    weakFallback = proxyRes;
  } else {
    devLog('proxy_empty_or_failed', { reqId, lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)), accuracyM: accuracyM ?? null, resolved: proxied?.resolved ?? null });
  }

  // 2. Direct Google Geocoding + Nearby Places — ONLY when the backend proxy did NOT answer at all.
  //    If the backend already ran Google Geocoding + Places Nearby (New) and returned a weak fallback,
  //    re-calling Google web services from the device with an SDK-restricted key only adds 4–12 s of
  //    failing round-trips. Jump straight to fast native enrichment instead.
  let best: ReturnType<typeof selectBestAddress> = null;
  let bestNearby: AddressCandidate[] = [];
  if (!weakFallback) {
    const g = await fromGoogle(lat, lng, signal);
    if (signal.aborted) throw abortError();
    const googleBest = g ? selectBestAddress(g, lat, lng) : null;

    const fallbackCity = googleBest?.result.city || '';
    const fallbackCountry = googleBest?.result.country || '';
    const fallbackStreet = googleBest?.result.street || '';
    const fallbackArea = googleBest?.result.area || '';
    const fallbackRegion = googleBest?.result.region || '';

    const needEnrichment = !googleBest || WEAK_TIERS.includes(googleBest.tier) || googleBest.tier === 'street';
    let nearby: AddressCandidate[] = [];
    if (needEnrichment) {
      nearby = await fromGoogleNearbyPlaces(lat, lng, signal, {
        city: fallbackCity,
        region: fallbackRegion,
        country: fallbackCountry,
        street: fallbackStreet,
        area: fallbackArea,
        accuracyM,
        reqId,
      });
      if (signal.aborted) throw abortError();
    }

    // Keep only the top-ranked Nearby POI so scoreNearbyPoi stays authoritative over centroid tie-breakers.
    bestNearby = nearby.length > 0 ? [nearby[0]!] : [];
    best = selectBestAddress([...bestNearby, ...(g ?? [])], lat, lng);
  }
  if (best && (!WEAK_TIERS.includes(best.tier) || !weakFallback)) {
    trackLocationEvent('geocode', {
      provider: bestNearby.length > 0 && best.tier === 'place' ? 'google_nearby' : best.source,
      ms: stop(),
      resolved: true,
      tier: best.tier,
    });
    devLog('resolved_final', {
      reqId,
      provider: best.source,
      tier: best.tier,
      name: best.result.name ?? null,
      street: best.result.street ?? null,
      area: best.result.area ?? null,
      city: best.result.city ?? '',
      hasPlaceId: !!best.result.place_id,
    });
    return { ...best.result, source: best.source, tier: best.tier, reqId };
  }

  // 3. Native geocoder — compare against any weak proxy fallback so richer text wins
  const native = await fromNative(lat, lng);
  if (signal.aborted) throw abortError();
  if (native && (!weakFallback || isMoreSpecific(native, weakFallback))) {
    trackLocationEvent('geocode', { provider: 'native', ms: stop(), resolved: true, tier: native.tier ?? 'unknown' });
    devLog('resolved_native', {
      reqId,
      tier: native.tier ?? null,
      name: native.name ?? null,
      street: native.street ?? null,
      addressLine: native.address_line,
      city: native.city ?? '',
    });
    return { ...native, reqId };
  }

  if (weakFallback) {
    trackLocationEvent('geocode', {
      provider: `proxy_${weakFallback.source ?? 'unknown'}`,
      ms: stop(),
      resolved: true,
      tier: weakFallback.tier ?? 'city',
    });
    devLog('resolved_weak_fallback', {
      reqId,
      source: weakFallback.source ?? 'unknown',
      tier: weakFallback.tier ?? 'city',
      addressLine: weakFallback.address_line,
    });
    return weakFallback;
  }

  if (best) {
    trackLocationEvent('geocode', { provider: best.source, ms: stop(), resolved: true, tier: best.tier });
    return { ...best.result, source: best.source, tier: best.tier, reqId };
  }

  // 4. Honest fallback
  trackLocationEvent('geocode', { provider: 'none', ms: stop(), resolved: false });
  devLog('resolved_coordinates_fallback', { reqId, lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) });
  return { ...coordinatesFallback(lat, lng), reqId };
}

export function isResolvedAddress(r: ReverseGeocodeResult | null | undefined): boolean {
  return !!r && r.source !== 'coordinates';
}

/**
 * Resolve actual coordinates into the best readable address. Rejects with an AbortError only when
 * the caller aborts; provider failures degrade to the next provider / honest fallback instead.
 */
export async function resolveAddress(
  lat: number,
  lng: number,
  signal?: AbortSignal,
  accuracyM?: number
): Promise<ReverseGeocodeResult> {
  if (typeof lat !== 'number' || typeof lng !== 'number' || isNaN(lat) || isNaN(lng)) {
    throw new Error('Invalid coordinates');
  }
  if (signal?.aborted) throw abortError();

  const startedAt = Date.now();
  const band = accuracySuffix(accuracyM);
  const key = cacheKey(lat, lng, accuracyM);
  const hit = cache.get(key);
  if (hit && startedAt - hit.at < hit.ttl) {
    // refresh LRU position; always report the exact coordinates that were asked for
    cache.delete(key);
    cache.set(key, hit);
    devLog('REVERSE_GEOCODING_COMPLETED', { cache: 'exact_hit', durationMs: Date.now() - startedAt, tier: hit.value.tier ?? null });
    return { ...hit.value, lat, lng };
  }

  // Absorb small (<= 15 m) GPS wobble without hitting Google/backend again, while keeping adjacent buildings distinct.
  const spatialHit = findSpatialCacheHit(lat, lng, band, startedAt);
  if (spatialHit) {
    devLog('REVERSE_GEOCODING_COMPLETED', { cache: 'spatial_hit', durationMs: Date.now() - startedAt, tier: spatialHit.tier ?? null });
    return { ...spatialHit, lat, lng };
  }

  devLog('REVERSE_GEOCODING_STARTED', { cache: 'miss', band: band || 'none' });
  const value = await inflight.run(
    key,
    (sharedSignal) =>
      resolveUncached(lat, lng, sharedSignal, accuracyM).then((v) => {
        if (isResolvedAddress(v)) {
          const isWeak =
            isWeakAddressTier(v.tier) ||
            (!!v.city && v.address_line.trim().toLowerCase() === v.city.trim().toLowerCase());
          const ttl = isWeak
            ? WEAK_CACHE_TTL_MS
            : v.source === 'google'
            ? GOOGLE_CACHE_TTL_MS
            : NATIVE_CACHE_TTL_MS;
          cache.set(key, { at: Date.now(), ttl, lat, lng, band, weak: isWeak, value: v });
          while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
        }
        devLog('REVERSE_GEOCODING_COMPLETED', {
          cache: 'miss',
          durationMs: Date.now() - startedAt,
          provider: v.source ?? 'none',
          tier: v.tier ?? null,
          confidence: v.confidence ?? null,
        });
        return v;
      }),
    signal
  );
  return { ...value, lat, lng };
}

/** Test/maintenance hook. */
export function clearAddressCache(): void {
  cache.clear();
  inflight.clear();
}
