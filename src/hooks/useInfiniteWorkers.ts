import { useEffect, useMemo } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { workerApi } from '../services/api/worker.api';
import { searchApi } from '../services/api/search.api';
import { NearbyWorkersParams } from '../types';
import type { SearchSortOption } from '../types/search.types';
import { useCustomerCoords } from './useCustomerCoords';
import { useServiceArea } from './useServiceArea';
import { roundCoordForQuery } from '../utils/locationUtils';
import {
  FIRST_SEARCH_PAGE,
  isIndividualWorker,
  isInvalidCursorError,
  isPageCapReached,
  mergeWorkerPages,
  nextSearchPageParam,
  workerGeoMode,
  type SearchPageParam,
} from '../utils/workerPagination';

const MAX_SEARCH_RADIUS = 50_000; // search-service MAX_SEARCH_RADIUS_METERS
const PREFETCH_PROFILE_COUNT = 5;

/**
 * All Workers / category listings: GET /api/v1/search/workers (search-service ranking engine).
 *
 * Exactly ONE request per page. The backend order (rank_score, or the sort the customer explicitly
 * chose) is preserved: pages are appended in arrival order and nothing is re-sorted, prepended or
 * merged from other lists. Repeats of a worker across pages are dropped (first occurrence wins).
 *
 * Paging: keyset cursor (meta.next_cursor) — no 1,000-worker cap, no skips/repeats when rankings
 * change mid-scroll. Falls back to page numbers against an older backend.
 *
 * Location: with a `radius` the trio is a hard radius FILTER (category distance setting). Without one
 * (Home "All Workers"), lat/lng are sent alone: every eligible worker is listed, ranked partly by
 * proximity, with a distance label where the worker has a location.
 */
export const useInfiniteWorkers = (
  params: Partial<Omit<NearbyWorkersParams, 'page'>> & { minRate?: number } = {}
) => {
  const queryClient = useQueryClient();
  // Same customer position as Nearby Workers. null = unknown (never a fixed city centre).
  const activeCoords = useCustomerCoords();
  const { isOutsideServiceArea } = useServiceArea();

  const rawLat = params.lat ?? activeCoords?.lat;
  const rawLng = params.lng ?? activeCoords?.lng;
  const hasCoordinates = typeof rawLat === 'number' && typeof rawLng === 'number';
  const geoMode = workerGeoMode({ hasCoordinates, radius: params.radius });
  // ~110 m rounding, used for BOTH the query key and the request: GPS jitter neither mints a new
  // request nor changes the filters between pages (a cursor is only valid for identical filters).
  // The backend snaps worker locations to ~500 m and rounds distances to 100 m anyway.
  const lat = hasCoordinates ? roundCoordForQuery(rawLat!) : undefined;
  const lng = hasCoordinates ? roundCoordForQuery(rawLng!) : undefined;

  const queryKey = [
    'workers',
    'infinite',
    { ...params, lat: geoMode === 'none' ? undefined : lat, lng: geoMode === 'none' ? undefined : lng, geoMode },
  ] as const;

  const {
    data,
    isLoading,
    isFetchingNextPage,
    isFetchNextPageError,
    isRefetching,
    isError,
    error,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey,
    queryFn: async ({ pageParam, signal }) => {
      const res = await searchApi.searchWorkers(
        {
          ...(geoMode === 'filter'
            ? { lat, lng, radius: Math.min(params.radius ?? MAX_SEARCH_RADIUS, MAX_SEARCH_RADIUS), geoMode }
            : geoMode === 'rank'
              ? { lat, lng, geoMode }
              : {}),
          ...(params.category ? { category: params.category } : {}),
          ...(params.minRating !== undefined ? { minRating: params.minRating } : {}),
          ...(params.minRate ? { minRate: params.minRate } : {}),
          ...(params.maxRate ? { maxRate: params.maxRate } : {}),
          // sort only when the customer explicitly picked one; otherwise the backend ranking applies
          ...(params.sortBy ? { sortBy: params.sortBy as SearchSortOption } : {}),
          page: pageParam.page,
          ...(pageParam.cursor ? { cursor: pageParam.cursor } : {}),
          limit: params.limit || 20,
          provider_type: 'INDIVIDUAL',
        },
        signal,
        // A failed request must surface as an error (retry UI), never as "0 workers" / end of list.
        { throwOnError: true }
      );
      return {
        workers: res.workers,
        total: res.total,
        page: res.page,
        hasMore: res.hasMore,
        nextCursor: res.nextCursor ?? null,
      };
    },
    initialPageParam: FIRST_SEARCH_PAGE as SearchPageParam,
    getNextPageParam: nextSearchPageParam,
    enabled: !isOutsideServiceArea,
    staleTime: 30_000,
  });

  // A cursor expires (30 min) or stops matching after a backend ranking change: start the list over
  // instead of leaving the customer on a "load more" that can never succeed.
  useEffect(() => {
    if (isFetchNextPageError && isInvalidCursorError(error)) {
      void queryClient.resetQueries({ queryKey, exact: true });
    }
    // queryKey is rebuilt each render; its JSON identifies it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFetchNextPageError, error, queryClient, JSON.stringify(queryKey)]);

  const workers = useMemo(
    () => (isOutsideServiceArea ? [] : mergeWorkerPages(data?.pages, isIndividualWorker)),
    [data, isOutsideServiceArea],
  );
  const total = isOutsideServiceArea ? 0 : (data?.pages[0]?.total ?? 0);
  const lastPage = data?.pages[data.pages.length - 1];
  const reachedPageCap = isOutsideServiceArea ? false : isPageCapReached(lastPage);
  const isEmpty = !isOutsideServiceArea && workers.length === 0 && !isLoading && !isError;

  // Warm the first few profiles once per distinct set (not on every render).
  const prefetchKey = workers
    .slice(0, PREFETCH_PROFILE_COUNT)
    .map((w) => w.id)
    .join(',');
  useEffect(() => {
    if (!prefetchKey) return;
    prefetchKey.split(',').forEach((id) => {
      void queryClient.prefetchQuery({
        queryKey: ['worker', id],
        queryFn: async () => {
          try {
            return await workerApi.getWorkerProfile(id);
          } catch {
            return null;
          }
        },
        staleTime: 5 * 60 * 1000,
      });
    });
  }, [prefetchKey, queryClient]);

  // Scroll-driven: after a failed page it waits for an explicit retry instead of re-firing on
  // every onEndReached (which would hammer a struggling backend).
  const loadMore = () => {
    if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) {
      void fetchNextPage();
    }
  };
  const retryLoadMore = () => {
    if (hasNextPage && !isFetchingNextPage) {
      void fetchNextPage();
    }
  };

  return {
    workers,
    total,
    isLoading: isOutsideServiceArea ? false : isLoading,
    isLoadingMore: isOutsideServiceArea ? false : isFetchingNextPage,
    /** The latest "next page" request failed; already-loaded workers are kept. */
    isLoadMoreError: isOutsideServiceArea ? false : isFetchNextPageError,
    isRefreshing: isOutsideServiceArea ? false : (isRefetching && !isFetchingNextPage),
    isError: isOutsideServiceArea ? false : isError,
    error,
    hasNextPage: isOutsideServiceArea ? false : hasNextPage,
    isOutsideServiceArea,
    /** Older backend only: more workers exist than page numbers can reach (search narrows it). */
    reachedPageCap,
    loadMore,
    retryLoadMore,
    refetch,
    isEmpty,
  };
};
