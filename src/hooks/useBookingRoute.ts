/**
 * Fetches & caches the real Google Routes API v2 driving route from the worker's
 * live position to the customer's booking site.
 *
 * - Only queries when `enabled` and BOTH coordinates are valid.
 * - Reuses the current route until the worker moves >= 100 m (avoids redundant API calls).
 * - Guards against stale async responses overwriting a newer route.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { DrivingRouteResult, routeApi } from '../services/api/route.api';
import { haversineMeters, isValidLatLng, LatLng } from '../utils/polyline';

const MIN_REFETCH_MOVE_METERS = 100;

export interface UseBookingRouteOptions {
  origin: LatLng | null;
  destination: LatLng | null;
  enabled: boolean;
}

export interface UseBookingRouteResult {
  route: DrivingRouteResult | null;
  isLoading: boolean;
  error: string | null;
  retry: () => void;
}

export function useBookingRoute({
  origin,
  destination,
  enabled,
}: UseBookingRouteOptions): UseBookingRouteResult {
  const [route, setRoute] = useState<DrivingRouteResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const lastOriginRef = useRef<LatLng | null>(null);
  const lastDestRef = useRef<LatLng | null>(null);
  const requestIdRef = useRef(0);

  const originValid = isValidLatLng(origin);
  const destValid = isValidLatLng(destination);
  const originLat = originValid ? origin!.lat : null;
  const originLng = originValid ? origin!.lng : null;
  const destLat = destValid ? destination!.lat : null;
  const destLng = destValid ? destination!.lng : null;

  useEffect(() => {
    if (!enabled || originLat === null || originLng === null || destLat === null || destLng === null) {
      if (!originValid || !destValid) {
        setRoute(null);
        setError(null);
        lastOriginRef.current = null;
        lastDestRef.current = null;
      }
      return;
    }

    const nextOrigin: LatLng = { lat: originLat, lng: originLng };
    const nextDest: LatLng = { lat: destLat, lng: destLng };

    // Skip refetch when both endpoints barely moved (unless user tapped retry).
    const sameOrigin =
      lastOriginRef.current && haversineMeters(lastOriginRef.current, nextOrigin) < MIN_REFETCH_MOVE_METERS;
    const sameDest =
      lastDestRef.current && haversineMeters(lastDestRef.current, nextDest) < 25;
    if (retryToken === 0 && sameOrigin && sameDest) {
      return;
    }

    const reqId = ++requestIdRef.current;
    setIsLoading(true);
    setError(null);

    routeApi
      .fetchDrivingRoute(nextOrigin, nextDest)
      .then((res) => {
        if (requestIdRef.current !== reqId) return;
        if (res) {
          setRoute(res);
          lastOriginRef.current = nextOrigin;
          lastDestRef.current = nextDest;
          setError(null);
        } else {
          setRoute(null);
          setError('No driving route found between these locations.');
        }
      })
      .catch(() => {
        if (requestIdRef.current !== reqId) return;
        setError('Could not load directions right now.');
      })
      .finally(() => {
        if (requestIdRef.current === reqId) {
          setIsLoading(false);
        }
      });
  }, [enabled, originLat, originLng, destLat, destLng, originValid, destValid, retryToken]);

  const retry = useCallback(() => {
    lastOriginRef.current = null;
    setRetryToken((n) => n + 1);
  }, []);

  return { route, isLoading, error, retry };
}
