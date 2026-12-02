/**
 * Pure pagination / discovery rules shared by the worker list hooks.
 * Kept free of React and network imports so they can be unit-tested directly.
 */

/** search-service rejects page > 50 (MAX_PAGE_NUMBER) and caps limit at 20. */
export const SEARCH_MAX_PAGE = 50;

export interface WorkerPageLike {
  page: number;
  hasMore: boolean;
  workers: readonly unknown[];
  /** search-service v1.3+ keyset cursor for the next page */
  nextCursor?: string | null | undefined;
}

/** What the next request carries: a cursor when the backend gave one, otherwise a page number. */
export interface SearchPageParam {
  page: number;
  cursor?: string | undefined;
}

export const FIRST_SEARCH_PAGE: SearchPageParam = { page: 1 };

/**
 * Next page to request, or undefined when there is nothing more we can fetch.
 *
 * With a cursor (search-service v1.3+) there is no page cap and offset drift cannot skip or repeat
 * workers. Without one (older backend) it falls back to page numbers and stops at the page cap:
 * asking for page 51 used to be clamped to page 50 by the request sanitizer, so the same page came
 * back with hasMore=true and the list looped on duplicates.
 * An empty page also ends pagination so a backend that mis-reports hasMore cannot loop forever.
 */
export function nextSearchPageParam(lastPage: WorkerPageLike): SearchPageParam | undefined {
  if (!lastPage.hasMore) return undefined;
  if (lastPage.workers.length === 0) return undefined;
  if (lastPage.nextCursor) return { page: lastPage.page + 1, cursor: lastPage.nextCursor };
  if (lastPage.page >= SEARCH_MAX_PAGE) return undefined;
  return { page: lastPage.page + 1 };
}

/** Page-number form of nextSearchPageParam (legacy callers). */
export function nextSearchPage(lastPage: WorkerPageLike): number | undefined {
  return nextSearchPageParam(lastPage)?.page;
}

/** True when the backend says more exist but the page cap stops us from fetching them (no cursor). */
export function isPageCapReached(lastPage: WorkerPageLike | undefined): boolean {
  return !!lastPage && lastPage.hasMore && !lastPage.nextCursor && lastPage.page >= SEARCH_MAX_PAGE;
}

/**
 * Flatten pages in arrival order and drop repeats of a worker id (first occurrence wins).
 *
 * Offset pagination over a live ranking can shift a worker from page N to page N+1 between
 * requests (rating, availability or activity changed), which used to render the same worker twice
 * and produce duplicate React keys.
 */
export function mergeWorkerPages<T extends { id: string }>(
  pages: readonly { workers: readonly T[] }[] | undefined,
  keep: (worker: T) => boolean = () => true
): T[] {
  if (!pages) return [];
  const seen = new Set<string>();
  const out: T[] = [];
  for (const page of pages) {
    for (const worker of page.workers) {
      if (!worker || !worker.id || seen.has(worker.id)) continue;
      if (!keep(worker)) continue;
      seen.add(worker.id);
      out.push(worker);
    }
  }
  return out;
}

export const isIndividualWorker = (w: { providerType?: string | undefined; isCompany?: boolean | undefined }) =>
  w.providerType !== 'COMPANY' && !w.isCompany;

/**
 * How a worker-list request uses the customer's position:
 * - 'filter': lat/lng/radius trio, a hard PostGIS radius filter (drops everyone outside it and
 *   individual workers without an indexed location). Only when the caller explicitly asked for a
 *   distance constraint (radius) — e.g. the category screen's distance setting.
 * - 'rank': lat/lng only (search-service v1.3+): every eligible worker stays, ranked partly by
 *   proximity, with distance_meters for the ones that have a location. Used by All Workers and by
 *   distance sort without a radius.
 * - 'none': position unknown.
 */
export function workerGeoMode(opts: {
  hasCoordinates: boolean;
  radius?: number | undefined;
}): 'filter' | 'rank' | 'none' {
  if (!opts.hasCoordinates) return 'none';
  if (typeof opts.radius === 'number' && Number.isFinite(opts.radius) && opts.radius > 0) return 'filter';
  return 'rank';
}

/** search-service error code for an expired / mismatched cursor: restart the list from page 1. */
export const isInvalidCursorError = (err: unknown): boolean =>
  !!err && typeof err === 'object' && (err as { code?: unknown }).code === 'INVALID_CURSOR';
