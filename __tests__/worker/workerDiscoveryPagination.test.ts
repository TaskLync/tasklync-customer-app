import { test, describe } from 'node:test';
import assert from 'node:assert';
import {
  SEARCH_MAX_PAGE,
  isIndividualWorker,
  isPageCapReached,
  mergeWorkerPages,
  nextSearchPage,
  nextSearchPageParam,
  isInvalidCursorError,
  workerGeoMode,
} from '../../src/utils/workerPagination.ts';

type W = { id: string; providerType?: 'INDIVIDUAL' | 'COMPANY'; isCompany?: boolean };
const w = (id: string, extra: Partial<W> = {}): W => ({ id, providerType: 'INDIVIDUAL', ...extra });

/**
 * Fake search-service: offset pagination over a ranked list, same caps as the real one
 * (page 1..50, limit 1..20; page > 50 is clamped by the client sanitizer to 50).
 */
function fakeBackend(all: W[], limit = 20) {
  return (requestedPage: number) => {
    const page = Math.max(1, Math.min(requestedPage, SEARCH_MAX_PAGE)); // client clamp
    const start = (page - 1) * limit;
    const workers = all.slice(start, start + limit);
    return { page, workers, hasMore: start + limit < all.length, total: all.length };
  };
}

/** Drive pagination the way useInfiniteQuery does: fetch until getNextPageParam says stop. */
function paginate(fetchPage: (p: number) => { page: number; workers: W[]; hasMore: boolean }, maxCalls = 500) {
  const pages: { page: number; workers: W[]; hasMore: boolean }[] = [];
  let next: number | undefined = 1;
  let calls = 0;
  while (next !== undefined) {
    if (++calls > maxCalls) throw new Error('pagination did not terminate');
    const res = fetchPage(next);
    pages.push(res);
    next = nextSearchPage(res);
  }
  return { pages, calls };
}

describe('nextSearchPage', () => {
  test('advances while the backend reports more', () => {
    assert.strictEqual(nextSearchPage({ page: 1, hasMore: true, workers: [1] }), 2);
  });
  test('stops when there is no more', () => {
    assert.strictEqual(nextSearchPage({ page: 3, hasMore: false, workers: [1] }), undefined);
  });
  test('stops at the backend page cap instead of re-requesting page 50 forever', () => {
    assert.strictEqual(nextSearchPage({ page: SEARCH_MAX_PAGE, hasMore: true, workers: [1] }), undefined);
  });
  test('an empty page ends pagination even if hasMore is wrongly true', () => {
    assert.strictEqual(nextSearchPage({ page: 2, hasMore: true, workers: [] }), undefined);
  });
});

describe('All Workers pagination against a fake backend', () => {
  test('returns every eligible worker across pages, once each, in backend order', () => {
    const all = Array.from({ length: 137 }, (_, i) => w(`w${i}`));
    const { pages, calls } = paginate(fakeBackend(all));
    const merged = mergeWorkerPages(pages);
    assert.strictEqual(calls, 7);
    assert.deepStrictEqual(merged.map((x) => x.id), all.map((x) => x.id));
  });

  test('exact multiple of the page size does not request an extra page', () => {
    const all = Array.from({ length: 40 }, (_, i) => w(`w${i}`));
    const { calls } = paginate(fakeBackend(all));
    assert.strictEqual(calls, 2);
  });

  test('regression: more than 1000 workers terminates at page 50 with no duplicates', () => {
    const all = Array.from({ length: 1500 }, (_, i) => w(`w${i}`));
    const { pages, calls } = paginate(fakeBackend(all));
    assert.strictEqual(calls, SEARCH_MAX_PAGE);
    const merged = mergeWorkerPages(pages);
    assert.strictEqual(merged.length, 1000);
    assert.strictEqual(new Set(merged.map((x) => x.id)).size, 1000);
    assert.strictEqual(isPageCapReached(pages[pages.length - 1]), true);
  });

  test('page cap is not reported when the list really ended', () => {
    const all = Array.from({ length: 30 }, (_, i) => w(`w${i}`));
    const { pages } = paginate(fakeBackend(all));
    assert.strictEqual(isPageCapReached(pages[pages.length - 1]), false);
    assert.strictEqual(isPageCapReached(undefined), false);
  });

  test('a worker that moves to the next page between requests is shown once', () => {
    const ranking = Array.from({ length: 40 }, (_, i) => w(`w${i}`));
    const backend = fakeBackend(ranking);
    const p1 = backend(1);
    // Ranking shifts: a new top worker pushes w19 (last of page 1) onto page 2.
    ranking.unshift(w('new-top'));
    const p2 = backend(2);
    const merged = mergeWorkerPages([p1, p2]);
    const ids = merged.map((x) => x.id);
    assert.strictEqual(ids.filter((id) => id === 'w19').length, 1);
    assert.strictEqual(new Set(ids).size, ids.length);
  });

  test('a worker activated mid-browse is included when it ranks after the loaded pages', () => {
    const ranking = Array.from({ length: 25 }, (_, i) => w(`w${i}`));
    const backend = fakeBackend(ranking);
    const p1 = backend(1);
    ranking.push(w('newly-active'));
    const p2 = backend(2);
    const ids = mergeWorkerPages([p1, p2]).map((x) => x.id);
    assert.ok(ids.includes('newly-active'));
  });
});

describe('mergeWorkerPages', () => {
  test('drops companies when given the individual filter, keeps order', () => {
    const merged = mergeWorkerPages(
      [{ workers: [w('a'), w('c1', { providerType: 'COMPANY' }), w('b'), w('c2', { isCompany: true })] }],
      isIndividualWorker
    );
    assert.deepStrictEqual(merged.map((x) => x.id), ['a', 'b']);
  });
  test('ignores malformed entries without an id', () => {
    const merged = mergeWorkerPages([{ workers: [w('a'), { id: '' } as W, null as unknown as W] }]);
    assert.deepStrictEqual(merged.map((x) => x.id), ['a']);
  });
  test('undefined data yields an empty list', () => {
    assert.deepStrictEqual(mergeWorkerPages(undefined), []);
  });
});

describe('workerGeoMode (All Workers is never radius-limited)', () => {
  test('home All Workers with a known position ranks by distance without filtering', () => {
    assert.strictEqual(workerGeoMode({ hasCoordinates: true }), 'rank');
  });
  test('an explicit radius (category distance setting) filters', () => {
    assert.strictEqual(workerGeoMode({ hasCoordinates: true, radius: 10_000 }), 'filter');
  });
  test('unknown position sends no location at all (no fake city centre)', () => {
    assert.strictEqual(workerGeoMode({ hasCoordinates: false }), 'none');
    assert.strictEqual(workerGeoMode({ hasCoordinates: false, radius: 10_000 }), 'none');
  });
  test('zero / invalid radius is not a filter', () => {
    assert.strictEqual(workerGeoMode({ hasCoordinates: true, radius: 0 }), 'rank');
    assert.strictEqual(workerGeoMode({ hasCoordinates: true, radius: NaN }), 'rank');
  });
});

describe('cursor paging (search-service v1.3+)', () => {
  test('uses the cursor when the backend sends one', () => {
    assert.deepStrictEqual(
      nextSearchPageParam({ page: 3, hasMore: true, workers: [1], nextCursor: 'abc' }),
      { page: 4, cursor: 'abc' }
    );
  });
  test('no page cap with a cursor', () => {
    assert.deepStrictEqual(
      nextSearchPageParam({ page: 50, hasMore: true, workers: [1], nextCursor: 'c50' }),
      { page: 51, cursor: 'c50' }
    );
    assert.strictEqual(isPageCapReached({ page: 50, hasMore: true, workers: [1], nextCursor: 'c50' }), false);
  });
  test('falls back to page numbers against an older backend', () => {
    assert.deepStrictEqual(nextSearchPageParam({ page: 2, hasMore: true, workers: [1] }), { page: 3 });
    assert.deepStrictEqual(nextSearchPageParam({ page: 2, hasMore: true, workers: [1], nextCursor: null }), { page: 3 });
  });
  test('last page ends paging even if a cursor is present', () => {
    assert.strictEqual(nextSearchPageParam({ page: 4, hasMore: false, workers: [1], nextCursor: 'x' }), undefined);
  });
  test('simulated 1,500 workers with cursors: all reached once', () => {
    const all = Array.from({ length: 1500 }, (_, i) => w(`w${i}`));
    const pages: { page: number; workers: W[]; hasMore: boolean; nextCursor: string | null }[] = [];
    let param: { page: number; cursor?: string | undefined } | undefined = { page: 1 };
    while (param) {
      const start = param.cursor ? Number(param.cursor) : 0;
      const workers = all.slice(start, start + 20);
      const hasMore = start + 20 < all.length;
      const res = { page: param.page, workers, hasMore, nextCursor: hasMore ? String(start + 20) : null };
      pages.push(res);
      param = nextSearchPageParam(res);
    }
    const merged = mergeWorkerPages(pages);
    assert.strictEqual(pages.length, 75);
    assert.strictEqual(merged.length, 1500);
  });
  test('recognises the expired/mismatched cursor error', () => {
    assert.strictEqual(isInvalidCursorError({ code: 'INVALID_CURSOR', status: 400 }), true);
    assert.strictEqual(isInvalidCursorError({ code: 'VALIDATION_ERROR' }), false);
    assert.strictEqual(isInvalidCursorError(null), false);
  });
});
