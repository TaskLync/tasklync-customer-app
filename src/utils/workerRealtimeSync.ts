/**
 * Pure, unit-testable worker real-time synchronization utilities.
 *
 * Guarantees:
 * - Event deduplication (bounded Set of seen eventIds).
 * - Monotonic version ordering (old/out-of-order events can never overwrite newer worker state).
 * - Zero duplicate worker records across lists / pages.
 * - Image cache-busting via `?v=<version>` without disabling image caching.
 * - Referential equality preserved for untouched workers (no wasted re-renders).
 */

export interface WorkerRealtimePatch {
  name?: string;
  avatar_url?: string | null;
  bio?: string | null;
  city?: string | null;
  category_ids?: string[];
  category_names?: string[];
  min_price?: number | null;
  max_price?: number | null;
  is_available?: boolean;
  is_verified?: boolean;
  avg_rating?: number;
  total_reviews?: number;
  total_bookings?: number;
  provider_type?: 'INDIVIDUAL' | 'COMPANY';
  business_name?: string | null;
  max_concurrent_jobs?: number;
  company_verified?: boolean;
}

export interface WorkerRealtimeEvent {
  eventId: string;
  eventType: string;
  workerId: string;
  version: number;
  updatedAt: string;
  city?: string | null;
  patch: WorkerRealtimePatch;
}

const MAX_SEEN_EVENT_IDS = 500;
const MAX_TRACKED_WORKERS = 2000;

/**
 * Append a cache-busting version query parameter to an avatar URL so updated profile photos
 * appear immediately while keeping normal HTTP/disk image caching fully enabled.
 */
export function withAvatarVersion(url: string | null | undefined, version: number): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  // Don't double-append or touch data/blob URIs.
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:') || trimmed.startsWith('file:')) {
    return trimmed;
  }
  const clean = trimmed.replace(/([?&])v=\d+(&|$)/, (_m, sep, tail) => (tail === '&' ? sep : ''));
  const sep = clean.includes('?') ? '&' : '?';
  return `${clean}${sep}v=${Math.floor(version)}`;
}

export interface WorkerSyncTracker {
  /** Returns true if this event should be applied; false if duplicate or stale. */
  shouldApply(event: WorkerRealtimeEvent): boolean;
  reset(): void;
}

export function createWorkerSyncTracker(): WorkerSyncTracker {
  const seenEventIds = new Set<string>();
  const latestVersionByWorker = new Map<string, number>();

  return {
    shouldApply(event: WorkerRealtimeEvent): boolean {
      if (!event?.workerId || !Number.isFinite(event.version)) return false;

      if (event.eventId && seenEventIds.has(event.eventId)) {
        return false;
      }

      const prevVersion = latestVersionByWorker.get(event.workerId);
      if (prevVersion !== undefined && event.version < prevVersion) {
        return false;
      }

      if (event.eventId) {
        seenEventIds.add(event.eventId);
        if (seenEventIds.size > MAX_SEEN_EVENT_IDS) {
          const oldest = seenEventIds.values().next().value;
          if (oldest !== undefined) seenEventIds.delete(oldest);
        }
      }

      latestVersionByWorker.set(event.workerId, event.version);
      if (latestVersionByWorker.size > MAX_TRACKED_WORKERS) {
        const oldestWorker = latestVersionByWorker.keys().next().value;
        if (oldestWorker !== undefined) latestVersionByWorker.delete(oldestWorker);
      }

      return true;
    },
    reset(): void {
      seenEventIds.clear();
      latestVersionByWorker.clear();
    },
  };
}

/**
 * Applies a real-time patch to a single worker record (Nearby, All Workers, or Profile shape).
 * Returns the original reference if the worker ID does not match.
 */
export function applyWorkerPatch<T extends Record<string, any>>(worker: T, event: WorkerRealtimeEvent): T {
  if (!worker || worker.id !== event.workerId) return worker;
  const p = event.patch;
  if (!p || typeof p !== 'object') return worker;

  const next: Record<string, any> = { ...worker };

  if (typeof p.name === 'string' && p.name.trim()) next.name = p.name.trim();
  if (p.avatar_url !== undefined) {
    next.avatarUrl = withAvatarVersion(p.avatar_url, event.version);
  }
  if (p.bio !== undefined) next.bio = p.bio;
  if (p.city !== undefined) next.city = p.city;
  if (Array.isArray(p.category_ids)) next.categoryIds = p.category_ids;
  if (Array.isArray(p.category_names)) next.categories = p.category_names;
  if (p.min_price !== undefined) {
    next.minPrice = p.min_price;
    next.startingPrice = p.min_price;
  }
  if (p.max_price !== undefined) next.maxPrice = p.max_price;
  if (typeof p.is_available === 'boolean') {
    next.isAvailable = p.is_available;
    next.availabilityStatus = p.is_available
      ? worker.isOnJob
        ? 'BUSY'
        : 'AVAILABLE'
      : 'PAUSED';
    next.hasLiveAvailability = true;
  }
  if (typeof p.is_verified === 'boolean') {
    next.isVerified = p.is_verified;
    if ('verificationStatus' in worker) {
      next.verificationStatus = p.is_verified ? 'VERIFIED' : 'UNVERIFIED';
    }
  }
  if (typeof p.avg_rating === 'number' && Number.isFinite(p.avg_rating)) next.avgRating = p.avg_rating;
  if (typeof p.total_reviews === 'number' && Number.isFinite(p.total_reviews)) next.totalReviews = p.total_reviews;
  if (typeof p.total_bookings === 'number' && Number.isFinite(p.total_bookings)) next.totalBookings = p.total_bookings;
  if (p.provider_type === 'INDIVIDUAL' || p.provider_type === 'COMPANY') {
    next.providerType = p.provider_type;
    next.isCompany = p.provider_type === 'COMPANY';
    if ('provider_type' in worker) next.provider_type = p.provider_type;
  }
  if (p.business_name !== undefined) {
    next.businessName = p.business_name;
    if ('business_name' in worker) next.business_name = p.business_name;
  }
  if (typeof p.max_concurrent_jobs === 'number') next.maxConcurrentJobs = p.max_concurrent_jobs;
  if (typeof p.company_verified === 'boolean') next.companyVerified = p.company_verified;

  return next as T;
}

/** Updates a Nearby Workers React Query cache payload (`{ workers: WorkerNearby[] }`). */
export function patchNearbyCache<T extends { workers?: any[] } | undefined>(
  data: T,
  event: WorkerRealtimeEvent
): T {
  if (!data || !Array.isArray(data.workers)) return data;
  let changed = false;
  const workers = data.workers.map((w) => {
    const updated = applyWorkerPatch(w, event);
    if (updated !== w) changed = true;
    return updated;
  });
  return changed ? ({ ...data, workers } as T) : data;
}

/** Updates an All Workers infinite React Query cache payload (`{ pages: Array<{ workers: WorkerNearby[] }> }`). */
export function patchInfiniteCache<T extends { pages?: Array<{ workers?: any[] }> } | undefined>(
  data: T,
  event: WorkerRealtimeEvent
): T {
  if (!data || !Array.isArray(data.pages)) return data;
  let anyChanged = false;
  const pages = data.pages.map((page) => {
    if (!page || !Array.isArray(page.workers)) return page;
    let pageChanged = false;
    const workers = page.workers.map((w) => {
      const updated = applyWorkerPatch(w, event);
      if (updated !== w) pageChanged = true;
      return updated;
    });
    if (!pageChanged) return page;
    anyChanged = true;
    return { ...page, workers };
  });
  return anyChanged ? ({ ...data, pages } as T) : data;
}

/** Updates a single Worker Profile React Query cache payload (`['worker', workerId]`). */
export function patchProfileCache<T extends Record<string, any> | null | undefined>(
  data: T,
  event: WorkerRealtimeEvent
): T {
  if (!data || typeof data !== 'object') return data;
  const updated = applyWorkerPatch(data, event);
  return (updated === data ? data : updated) as T;
}
