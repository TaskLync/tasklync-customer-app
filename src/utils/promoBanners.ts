/**
 * Promotional banner rules. Pure (no React / router imports) so they are unit-testable.
 *
 * The backend already filters what may be shown; everything here is defence in depth:
 * a malformed entry is dropped (never crashes the home screen), an unknown or unsafe
 * destination becomes "no destination", and nothing from the payload is ever used as a raw route.
 */
import type { BannerAction, BannerActionType, PromoBanner, PromoBannerFeed } from '../types/banner.types';
import type { BannerDesign, DesignFontFamily, DesignFontVariant } from './bannerDesign';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CATEGORY_RE = /^[a-z0-9][a-z0-9-]{0,48}[a-z0-9]$/i;
const MAX_BANNERS = 10;
const DEFAULT_INTERVAL_MS = 5000;

const ACTION_TYPES: readonly BannerActionType[] = [
  'HOME', 'EXPLORE', 'CATEGORIES', 'CATEGORY', 'WORKER', 'COMPANY', 'COMPANIES', 'CUSTOM_REQUEST', 'EXTERNAL_URL',
];

const str = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t && t.length <= max ? t : null;
};

/** https only, no credentials. The host allow-list is enforced by the backend. */
export function isSafeExternalUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 500) return false;
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password && !!u.hostname;
  } catch {
    return false;
  }
}

export function parseBannerAction(raw: unknown): BannerAction | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { type?: unknown; params?: unknown };
  const type = r.type as BannerActionType;
  if (!ACTION_TYPES.includes(type)) return null;
  const p = r.params && typeof r.params === 'object' ? (r.params as Record<string, unknown>) : {};
  switch (type) {
    case 'CATEGORY': {
      const id = str(p.category_id, 50);
      return id && CATEGORY_RE.test(id) ? { type, params: { category_id: id } } : null;
    }
    case 'WORKER':
    case 'COMPANY': {
      const id = str(p.worker_id, 36);
      return id && UUID_RE.test(id) ? { type, params: { worker_id: id } } : null;
    }
    case 'EXTERNAL_URL':
      return isSafeExternalUrl(p.url) ? { type, params: { url: p.url } } : null;
    default:
      return { type, params: {} };
  }
}

const MAX_DESIGN_JSON = 8000;
const MAX_FONTS = 12;
const SAFE_TOKEN_RE = /^[#%\w.-]{1,40}$/;

/**
 * Keeps a design only if it is a plain object of objects, finite numbers and short tokens (enums, #colours,
 * uuids). booking-service validates the real shape and limits; this only guarantees the renderer never sees
 * NaN, huge numbers or markup. Anything odd is dropped, and a dropped value means "built-in look".
 */
export function parseDesign(raw: unknown): BannerDesign | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  try {
    if (JSON.stringify(raw).length > MAX_DESIGN_JSON) return null;
  } catch {
    return null;
  }
  const walk = (v: unknown, depth: number): unknown => {
    if (typeof v === 'number') return Number.isFinite(v) && v >= -50 && v <= 500 ? v : undefined;
    if (typeof v === 'string') return SAFE_TOKEN_RE.test(v) ? v : undefined;
    if (!v || typeof v !== 'object' || Array.isArray(v) || depth > 3) return undefined;
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v)) {
      const w = walk(val, depth + 1);
      if (w !== undefined) out[k] = w;
    }
    return out;
  };
  const d = walk(raw, 0) as Record<string, unknown>;
  return Object.keys(d).length ? (d as BannerDesign) : null;
}

function parseFontVariant(raw: unknown): DesignFontVariant | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id, 36);
  const weight = Number(r.weight);
  if (!id || !UUID_RE.test(id) || !Number.isInteger(weight) || weight < 100 || weight > 900) return null;
  const style = r.style === 'italic' ? 'italic' : 'normal';
  const appFontName = str(r.app_font_name, 60);
  if (appFontName) return { id, weight, style, format: null, url: null, appFontName };
  // Uploaded faces: https only, and only formats expo-font can register (never WOFF).
  const url =
    typeof r.url === 'string' && /^https:\/\//i.test(r.url) && r.url.length <= 1000 ? r.url : null;
  const format = r.format === 'ttf' || r.format === 'otf' ? r.format : null;
  return url && format ? { id, weight, style, format, url, appFontName: null } : null;
}

export function parseFonts(raw: unknown): DesignFontFamily[] {
  if (!Array.isArray(raw)) return [];
  const out: DesignFontFamily[] = [];
  for (const f of raw.slice(0, MAX_FONTS)) {
    if (!f || typeof f !== 'object') continue;
    const r = f as Record<string, unknown>;
    const id = str(r.id, 36);
    if (!id || !UUID_RE.test(id)) continue;
    const variants = (Array.isArray(r.variants) ? r.variants : [])
      .map(parseFontVariant)
      .filter((v): v is DesignFontVariant => v !== null);
    if (!variants.length) continue;
    out.push({
      id: id.toLowerCase(),
      name: str(r.name, 60) ?? 'Font',
      source: r.source === 'BUNDLED' ? 'BUNDLED' : 'CUSTOM',
      variants,
    });
  }
  return out;
}

export function parseBanner(raw: unknown, now = Date.now()): PromoBanner | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id, 36);
  // Every piece of copy is optional (image-only banners): an empty headline is ''.
  const title = str(r.title, 120) ?? '';
  const imageUrl = typeof r.image_url === 'string' && /^https:\/\//i.test(r.image_url) ? r.image_url : null;
  if (!id || !UUID_RE.test(id) || !imageUrl) return null;

  const expiresAt = typeof r.expires_at === 'string' ? r.expires_at : null;
  if (expiresAt && Date.parse(expiresAt) <= now) return null; // cached past its end

  const action = parseBannerAction(r.action);
  const rawCta = r.cta as { label?: unknown; style?: unknown } | null | undefined;
  const label = rawCta ? str(rawCta.label, 40) : null;
  const pos = typeof r.image_position === 'string' ? r.image_position.toLowerCase() : 'right';

  return {
    id,
    title,
    subtitle: str(r.subtitle, 140),
    badge: str(r.badge, 40),
    offerText: str(r.offer_text, 48),
    imageUrl,
    imagePosition: pos === 'left' || pos === 'center' ? pos : 'right',
    expiresAt,
    action,
    // A button without a working destination is never shown.
    cta: action && label ? { label, style: rawCta?.style === 'BRAND' ? 'brand' : 'onDark' } : null,
    design: parseDesign(r.design),
  };
}

/** Normalises the API payload. Invalid entries are skipped; an unusable payload yields no banners. */
export function parseBannerFeed(data: unknown, now = Date.now()): PromoBannerFeed {
  const d = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  const carousel = d.carousel && typeof d.carousel === 'object' ? (d.carousel as Record<string, unknown>) : {};
  const interval = Number(carousel.interval_ms);
  const seen = new Set<string>();
  const banners = (Array.isArray(d.banners) ? d.banners : [])
    .map((b) => parseBanner(b, now))
    .filter((b): b is PromoBanner => {
      if (!b || seen.has(b.id)) return false;
      seen.add(b.id);
      return true;
    })
    .slice(0, MAX_BANNERS);
  return {
    autoSlide: carousel.auto_slide !== false,
    intervalMs: Number.isFinite(interval) ? Math.min(15000, Math.max(2000, interval)) : DEFAULT_INTERVAL_MS,
    banners,
    fonts: parseFonts(d.fonts),
  };
}

/** Drops banners that ended since the feed was fetched (cached data, app left open). */
export function liveBanners(banners: PromoBanner[], now = Date.now()): PromoBanner[] {
  return banners.filter((b) => !b.expiresAt || Date.parse(b.expiresAt) > now);
}

export type BannerTarget =
  | { kind: 'route'; href: string | { pathname: string; params: Record<string, string> } }
  | { kind: 'external'; url: string }
  | { kind: 'unavailable' };

/**
 * The only mapping from a banner destination to a screen. Every target is a fixed, existing route.
 */
export function resolveBannerTarget(action: BannerAction | null | undefined): BannerTarget {
  const a = parseBannerAction(action);
  if (!a) return { kind: 'unavailable' };
  switch (a.type) {
    case 'HOME': return { kind: 'route', href: '/(tabs)' };
    case 'EXPLORE': return { kind: 'route', href: '/(tabs)/explore' };
    case 'CATEGORIES': return { kind: 'route', href: '/category' };
    case 'CATEGORY': return { kind: 'route', href: { pathname: '/category/[id]', params: { id: a.params.category_id } } };
    case 'WORKER': return { kind: 'route', href: { pathname: '/worker/[id]', params: { id: a.params.worker_id } } };
    case 'COMPANY': return { kind: 'route', href: { pathname: '/company/[id]', params: { id: a.params.worker_id } } };
    case 'COMPANIES': return { kind: 'route', href: '/company' };
    case 'CUSTOM_REQUEST': return { kind: 'route', href: '/custom-request/new' };
    case 'EXTERNAL_URL': return { kind: 'external', url: a.params.url };
    default: return { kind: 'unavailable' };
  }
}

/** When the offer text appears inside the headline it is highlighted in place (same rule as the admin preview). */
export function splitHeadline(title: string, offer: string | null | undefined) {
  const o = (offer ?? '').trim();
  if (!o) return { before: title, highlight: '', after: '', inline: false };
  const at = title.toLowerCase().indexOf(o.toLowerCase());
  if (at < 0) return { before: title, highlight: '', after: '', inline: false };
  return { before: title.slice(0, at), highlight: title.slice(at, at + o.length), after: title.slice(at + o.length), inline: true };
}

/** Karachi calendar day (UTC+5, no DST), used to de-duplicate analytics events per day. */
export function pktDay(now = Date.now()): string {
  return new Date(now + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
