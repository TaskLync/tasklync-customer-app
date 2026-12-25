import { useCallback, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { NearbyWorkersParams } from '../types';
import { useCustomerCoords } from './useCustomerCoords';
import { useServiceArea } from './useServiceArea';
import { workerApi } from '../services/api/worker.api';
import { roundCoordForQuery, rememberWorkerCoords } from '../utils/locationUtils';

const MAX_ALLOWED_RADIUS = 20000; // Backend constraint: Radius cannot exceed 20,000 meters

const FILTER_KEYS = ['radius', 'limit', 'category', 'serviceId', 'minRating'] as const;
function sameFiltersIgnoringPosition(prev: unknown, next: Record<string, unknown>): boolean {
  if (!prev || typeof prev !== 'object') return false;
  const p = prev as Record<string, unknown>;
  return FILTER_KEYS.every((k) => p[k] === next[k]);
}

export const useNearbyWorkers = (params?: Partial<NearbyWorkersParams>) => {
  // Same customer position as every other worker list. null = unknown (never a fixed city centre).
  const activeCoords = useCustomerCoords();
  const { isOutsideServiceArea } = useServiceArea();

  // Poll only while the screen showing these workers is focused. Tab screens stay mounted, so
  // without this the home list kept polling every minute while the customer was on another tab.
  const [isScreenFocused, setScreenFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setScreenFocused(true);
      return () => setScreenFocused(false);
    }, [])
  );

  const lat = params?.lat ?? activeCoords?.lat;
  const lng = params?.lng ?? activeCoords?.lng;
  const radius = params?.radius ? Math.min(params.radius, MAX_ALLOWED_RADIUS) : 5000;

  const hasCoordinates = typeof lat === 'number' && typeof lng === 'number';

  const queryParams = {
    // Rounded (~110 m) ONLY for the query key so GPS jitter does not mint a new request each fix.
    // The requests below carry the exact coordinates so server-side distances are not skewed.
    lat: typeof lat === 'number' ? roundCoordForQuery(lat) : lat,
    lng: typeof lng === 'number' ? roundCoordForQuery(lng) : lng,
    radius,
    limit: params?.limit || 8,
    category: params?.category,
    serviceId: params?.serviceId,
    minRating: params?.minRating,
  };

  // Home "Nearby Workers": GET /api/v1/workers/nearby (worker-service). The backend orders by distance,
  // then rating. One request; no fallback to other lists (an empty nearby result is a real result), and
  // nothing is requested until the customer's position is known.
  const query = useQuery({
    queryKey: ['workers', 'nearby', queryParams],
    queryFn: async ({ signal }) => {
      const res = await workerApi.getNearbyWorkers({
        lat: lat!,
        lng: lng!,
        radius,
        limit: queryParams.limit,
        provider_type: 'INDIVIDUAL',
        ...(queryParams.category ? { category: queryParams.category } : {}),
        ...(queryParams.serviceId ? { serviceId: queryParams.serviceId } : {}),
        ...(queryParams.minRating !== undefined ? { minRating: queryParams.minRating } : {}),
      }, signal);
      // Share these live coordinates with every other worker list (same worker => same distance).
      res?.workers?.forEach(rememberWorkerCoords);
      return res;
    },
    enabled: hasCoordinates && !isOutsideServiceArea,
    // Cached → fresh fix (or the customer moving) re-keys the query; keep showing the previous
    // results while the new request runs instead of flashing a skeleton — but only when just the
    // position changed (a new category/filter must never show the old filter's workers).
    // Responses are cached per coordinate key, so a slow response for an old position can never
    // replace a newer one.
    placeholderData: (previous, previousQuery) =>
      previousQuery && sameFiltersIgnoringPosition(previousQuery.queryKey[2], queryParams)
        ? keepPreviousData(previous)
        : undefined,
    staleTime: 30_000,
    // Background refresh; paused while the screen is unfocused and (via focusManager) while the
    // app is in the background.
    refetchInterval: isScreenFocused ? 60_000 : false,
    refetchOnWindowFocus: false,
    // Backend order is preserved (no sort). Distance shown is the backend's own value.
    select: (data) => data?.workers ?? [],
  });

  return {
    workers: isOutsideServiceArea ? [] : (query.data || []),
    isLoading: isOutsideServiceArea ? false : query.isLoading,
    /** False until the customer's position is known: the query has not run, so "no results" would be wrong. */
    hasLocation: hasCoordinates,
    isOutsideServiceArea,
    /** A background refresh is running while results are already shown. */
    isRefreshing: query.isFetching && !query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
};
