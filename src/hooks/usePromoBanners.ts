import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { bannerApi } from '../services/api/banner.api';
import { liveBanners } from '../utils/promoBanners';
import type { PromoBannerFeed } from '../types/banner.types';

export const PROMO_BANNERS_QUERY_KEY = ['promo-banners', 'HOME_CAROUSEL'] as const;

/** Campaigns change rarely; 2 minutes keeps the home screen fresh without a request per visit. */
const STALE_MS = 2 * 60 * 1000;

export type PromoBannerMode = 'loading' | 'dynamic' | 'legacy';

/**
 * Home carousel feed. One shared query (de-duplicated by TanStack Query), persisted with the rest of
 * the cache so a cold start shows the last banners instantly instead of a placeholder.
 *
 * mode:
 *   dynamic  at least one valid banner to show
 *   legacy   empty feed, request failed / timed out, offline with nothing cached, or invalid data
 *            -> the built-in hardcoded banner
 *   loading  first fetch still in flight with nothing cached (bounded by the 6 s request timeout)
 */
export function usePromoBanners() {
  const query = useQuery<PromoBannerFeed, Error>({
    queryKey: PROMO_BANNERS_QUERY_KEY,
    queryFn: ({ signal }) => bannerApi.getActive(signal),
    staleTime: STALE_MS,
    // No retry ladder: a failure falls back to the built-in banner straight away; the next visit retries.
    retry: false,
  });

  const { refetch, isStale } = query;
  // Re-check when the home tab comes back into view, only if the data is stale.
  useFocusEffect(
    useCallback(() => {
      if (isStale) refetch();
    }, [isStale, refetch])
  );

  const banners = useMemo(() => liveBanners(query.data?.banners ?? []), [query.data]);

  let mode: PromoBannerMode;
  if (banners.length > 0) mode = 'dynamic';
  else if (query.data || query.isError || query.fetchStatus !== 'fetching') mode = 'legacy';
  else mode = 'loading';

  return {
    mode,
    banners,
    autoSlide: query.data?.autoSlide ?? true,
    intervalMs: query.data?.intervalMs ?? 5000,
    // A feed persisted by an older app version has no fonts: designs then fall back to built-in faces.
    fonts: query.data?.fonts ?? [],
    /** The data came from the server during this session (not only from the persisted cache). */
    fresh: query.isFetchedAfterMount && query.isSuccess,
    refetch,
  };
}
