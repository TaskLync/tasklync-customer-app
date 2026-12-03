/**
 * Where the Add / Edit Address map opens — pure and unit-tested.
 *
 * The map never opens on a made-up place (the old screen started on the Faisalabad Clock Tower and
 * only moved if GPS happened to answer in time). It opens on the best REAL point we know, in this
 * order, or reports that there is none so the screen can ask for location / search instead:
 *
 *   1. editing      the address being edited
 *      (gps        when the customer explicitly asked for "current location", a live fix comes next)
 *   2. draft        an unsaved pin from a session that was interrupted (< 30 min, kept by the store)
 *   3. saved        the customer's saved location on the server: the address they are using now,
 *                   else their default address, else their most recent one
 *   4. gps          a verified GPS fix from this app session
 *   5. last_known   the last device position stored on this phone (e.g. captured when they signed up);
 *                   it can be old, so it is only a starting view that a fresh GPS fix may replace
 *
 * "Strong" sources (1–4) are where the customer actually is or chose; automatic GPS must not move
 * the map away from them. A "weak" start (5) is refined by the first fresh GPS fix.
 */

export interface GeoPointLike {
  lat?: number | null | undefined;
  lng?: number | null | undefined;
}

export interface SavedAddressLike extends GeoPointLike {
  id?: string | undefined;
  is_default?: boolean | undefined;
  created_at?: string | undefined;
  updated_at?: string | undefined;
}

export type InitialLocationSource = 'editing' | 'draft' | 'saved' | 'gps' | 'last_known';

export interface InitialMapLocation<A extends SavedAddressLike = SavedAddressLike> {
  lat: number;
  lng: number;
  source: InitialLocationSource;
  /** True when automatic GPS must not move the map away from this point. */
  strong: boolean;
  /** Map zoom as a region delta (smaller = closer). */
  delta: number;
  /** The saved address the point came from (editing / saved). */
  address?: A | undefined;
}

/**
 * Service country bounding box (Pakistan). Mirrors user-service PAKISTAN_BBOX: a point outside it
 * cannot be saved, and a latitude/longitude pair that was swapped (73, 31) always lands outside it.
 */
export const PAKISTAN_BBOX = { minLat: 23.5, maxLat: 37.2, minLng: 60.8, maxLng: 77.9 } as const;

const toNum = (v: unknown): number => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);

/** A real point inside the service country: finite, not (0,0), not swapped. */
export function isUsableMapPoint(p: GeoPointLike | null | undefined): p is { lat: number; lng: number } {
  if (!p) return false;
  const lat = toNum(p.lat);
  const lng = toNum(p.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat === 0 && lng === 0) return false;
  return (
    lat >= PAKISTAN_BBOX.minLat &&
    lat <= PAKISTAN_BBOX.maxLat &&
    lng >= PAKISTAN_BBOX.minLng &&
    lng <= PAKISTAN_BBOX.maxLng
  );
}

const timeOf = (a: SavedAddressLike): number => {
  const t = Date.parse(a.updated_at ?? a.created_at ?? '');
  return Number.isFinite(t) ? t : 0;
};

/**
 * The saved address that best represents "where this customer is": the one they are using now (if it
 * is still one of their saved addresses), else the default, else the most recently changed one.
 */
export function pickSavedAddress<A extends SavedAddressLike>(
  saved: readonly A[] | null | undefined,
  activeAddressId?: string | null | undefined
): A | null {
  const usable = (saved ?? []).filter((a) => a && isUsableMapPoint(a));
  if (usable.length === 0) return null;
  if (activeAddressId) {
    const active = usable.find((a) => a.id === activeAddressId);
    if (active) return active;
  }
  const byDefault = usable.find((a) => a.is_default);
  if (byDefault) return byDefault;
  return [...usable].sort((a, b) => timeOf(b) - timeOf(a))[0] ?? null;
}

export interface InitialMapLocationInput<A extends SavedAddressLike> {
  /** Edit mode: the address being edited (undefined while it is still loading). */
  editing?: A | null | undefined;
  /** Unsaved pin from an interrupted session (already age-checked by the caller). */
  draft?: GeoPointLike | null | undefined;
  /** The customer's saved addresses from the server. */
  savedAddresses?: readonly A[] | null | undefined;
  /** Id of the address the app is currently using (location store). */
  activeAddressId?: string | null | undefined;
  /** Verified GPS fix from this app session. */
  liveGps?: GeoPointLike | null | undefined;
  /** Last device position stored on this phone (may be old). */
  lastKnown?: GeoPointLike | null | undefined;
  /** The customer explicitly asked for their current location: a live GPS fix wins over draft / saved. */
  preferLiveGps?: boolean | undefined;
}

export const CLOSE_DELTA = 0.005;
export const AREA_DELTA = 0.012;

export function resolveInitialMapLocation<A extends SavedAddressLike>(
  input: InitialMapLocationInput<A>
): InitialMapLocation<A> | null {
  const at = (p: GeoPointLike) => ({ lat: toNum(p.lat), lng: toNum(p.lng) });

  if (input.editing && isUsableMapPoint(input.editing)) {
    return { ...at(input.editing), source: 'editing', strong: true, delta: CLOSE_DELTA, address: input.editing };
  }
  if (input.preferLiveGps && input.liveGps && isUsableMapPoint(input.liveGps)) {
    return { ...at(input.liveGps), source: 'gps', strong: true, delta: CLOSE_DELTA };
  }
  if (input.draft && isUsableMapPoint(input.draft)) {
    return { ...at(input.draft), source: 'draft', strong: true, delta: CLOSE_DELTA };
  }
  const saved = pickSavedAddress(input.savedAddresses, input.activeAddressId);
  if (saved) {
    return { ...at(saved), source: 'saved', strong: true, delta: CLOSE_DELTA, address: saved };
  }
  if (input.liveGps && isUsableMapPoint(input.liveGps)) {
    return { ...at(input.liveGps), source: 'gps', strong: true, delta: CLOSE_DELTA };
  }
  if (input.lastKnown && isUsableMapPoint(input.lastKnown)) {
    return { ...at(input.lastKnown), source: 'last_known', strong: false, delta: AREA_DELTA };
  }
  return null;
}

export interface SearchBiasInput {
  locationMode: 'gps' | 'address' | string;
  selectedAddress?: GeoPointLike | null;
  liveLocation?: GeoPointLike | null;
  currentLocation?: GeoPointLike | null;
}

/**
 * Where place search should rank results around: the place the customer is working with right now
 * (their selected address, else their own GPS position). Rounded to ~110 m — ranking needs no more,
 * and the exact position is not sent with every keystroke. null when unknown: search then ranks
 * country-wide; it is never biased to an assumed city.
 */
export function pickSearchBiasPoint(i: SearchBiasInput): { lat: number; lng: number } | null {
  const order = i.locationMode === 'address' ? [i.selectedAddress, i.liveLocation, i.currentLocation] : [i.liveLocation, i.currentLocation];
  for (const p of order) {
    if (p && isUsableMapPoint(p)) {
      const round = (v: unknown) => Math.round(toNum(v) * 1000) / 1000;
      return { lat: round(p.lat), lng: round(p.lng) };
    }
  }
  return null;
}

/**
 * Text for the OS geocoder (offline fallback only): adds the customer's own city when known, else
 * just the country. Never appends a fixed city the customer may not be in.
 */
export function localizeGeocodeQuery(q: string, city?: string | null): string {
  const lower = q.toLowerCase();
  const c = (city || '').trim();
  if (c && !lower.includes(c.toLowerCase())) return `${q}, ${c}, Pakistan`;
  return lower.includes('pakistan') ? q : `${q}, Pakistan`;
}
