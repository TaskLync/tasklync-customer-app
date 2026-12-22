import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { bookingApi } from '../services/api/booking.api';
import { locationSocket, WorkerLocationPayload } from '../services/socket/location.socket';
import { socketService } from '../services/socket/socket.service';
import { BookingTrackData } from '../types/booking.types';
import { isValidLatLng } from '../utils/polyline';
import { nextTrackPollMs, TRACK_POLL_MS, TRACK_ERROR_POLL_MS } from '../utils/trackPolling';

export { TRACK_POLL_MS, TRACK_ERROR_POLL_MS, nextTrackPollMs };

/** Clear, honest tracking state surfaced to the customer UI (never fakes coordinates). */
export type CustomerTrackingStatus =
  | 'WAITING'         // Booking not accepted yet
  | 'CONNECTING'      // Initial fetch / waiting for first fix
  | 'LIVE'            // Fresh worker GPS fix (<= 30s)
  | 'UPDATING'        // Valid worker GPS fix (31-120s old)
  | 'STALE'           // Last fix is > 120s old
  | 'OUTSIDE_WINDOW'  // Scheduled later and worker isn't sharing early GPS yet
  | 'UNAVAILABLE';    // No GPS available / worker GPS off / network error

const LIVE_AGE_S = 30;
const UPDATING_AGE_S = 120;
const SOCKET_HEALTHY_POLL_MS = 30_000;

function timestampMsOf(data: BookingTrackData | null | undefined): number {
  if (!data) return 0;
  if (typeof data.last_updated_at === 'string') {
    const parsed = Date.parse(data.last_updated_at);
    if (Number.isFinite(parsed)) return parsed;
  }
  if (typeof data.updated_seconds_ago === 'number' && Number.isFinite(data.updated_seconds_ago)) {
    return Date.now() - Math.max(0, data.updated_seconds_ago) * 1000;
  }
  return 0;
}

/**
 * Live view of the worker on the way (REST initial/fallback + Socket.IO real-time stream).
 *
 * 1. Fetches GET /bookings/:id/track immediately so opening Booking Details AFTER the worker
 *    started moving paints their real position right away.
 * 2. Subscribes to `location:subscribe` on the existing singleton Socket.IO gateway and
 *    auto-resubscribes + resyncs on reconnect.
 * 3. Rejects out-of-order / stale updates using monotonic timestamps so the marker never jumps back.
 * 4. Keeps a lightweight REST fallback poll while focused (15s when offline/no fix, 30s when live).
 */
export function useBookingTrack(bookingId: string | null | undefined, enabled = false) {
  const queryClient = useQueryClient();
  const [focused, setFocused] = useState(true);
  const [socketConnected, setSocketConnected] = useState(() => socketService.isConnected());
  const [nowTick, setNowTick] = useState(() => Date.now());
  const lastAppliedTsRef = useRef<number>(0);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, [])
  );

  const active = Boolean(bookingId) && enabled;

  // Periodic tick to update freshness labels ("LIVE" -> "UPDATING" -> "STALE") honestly.
  useEffect(() => {
    if (!active || !focused) return;
    const t = setInterval(() => setNowTick(Date.now()), 15_000);
    return () => clearInterval(t);
  }, [active, focused]);

  const query = useQuery({
    queryKey: ['booking-track', bookingId],
    queryFn: async () => {
      if (!bookingId) return null;
      const res = await bookingApi.trackBooking(bookingId);
      const incomingTs = timestampMsOf(res);
      if (incomingTs > lastAppliedTsRef.current) {
        lastAppliedTsRef.current = incomingTs;
      }
      return res;
    },
    enabled: active && focused,
    refetchInterval: (q) => {
      const base = nextTrackPollMs({ enabled: active, focused, failed: q.state.status === 'error' });
      if (base === false) return false;
      const hasFix =
        typeof q.state.data?.worker_latitude === 'number' &&
        typeof q.state.data?.worker_longitude === 'number';
      if (socketConnected && hasFix && q.state.status !== 'error') {
        return SOCKET_HEALTHY_POLL_MS;
      }
      return base;
    },
    refetchIntervalInBackground: false,
    staleTime: 5_000,
    retry: false,
  });

  // Reset monotonic watermark when switching bookings.
  useEffect(() => {
    lastAppliedTsRef.current = 0;
  }, [bookingId]);

  // Real-time Socket.IO subscription + reconnect resubscribe.
  useEffect(() => {
    if (!active || !focused || !bookingId) return;

    const subscribeAndSync = () => {
      locationSocket.subscribeToWorker(bookingId);
    };

    const handleConnect = () => {
      setSocketConnected(true);
      subscribeAndSync();
      void query.refetch();
    };

    const handleDisconnect = () => {
      setSocketConnected(false);
    };

    const handleLocationUpdate = (payload: WorkerLocationPayload) => {
      if (!payload || payload.bookingId !== bookingId) return;
      if (!isValidLatLng({ lat: payload.latitude, lng: payload.longitude })) return;

      const incomingTs =
        typeof payload.updatedAt === 'number' && Number.isFinite(payload.updatedAt)
          ? payload.updatedAt
          : Date.parse(payload.timestamp) || Date.now();

      // Drop stale or out-of-order updates.
      if (incomingTs < lastAppliedTsRef.current) return;
      lastAppliedTsRef.current = incomingTs;

      const isoTimestamp = payload.timestamp || new Date(incomingTs).toISOString();

      queryClient.setQueryData<BookingTrackData | null>(['booking-track', bookingId], (prev) => ({
        booking_id: bookingId,
        status: prev?.status ?? 'ACCEPTED',
        scheduled_at: prev?.scheduled_at ?? isoTimestamp,
        started_at: prev?.started_at ?? null,
        worker_id: payload.workerId || prev?.worker_id || '',
        worker_name: prev?.worker_name,
        worker_phone: prev?.worker_phone,
        worker_latitude: payload.latitude,
        worker_longitude: payload.longitude,
        accuracy_meters:
          typeof payload.accuracy === 'number' && Number.isFinite(payload.accuracy)
            ? Math.round(payload.accuracy)
            : prev?.accuracy_meters,
        heading: typeof payload.heading === 'number' ? payload.heading : prev?.heading ?? null,
        speed: typeof payload.speed === 'number' ? payload.speed : prev?.speed ?? null,
        updated_seconds_ago: 0,
        location_status: 'LIVE',
        last_updated_at: isoTimestamp,
        distance_to_site_m: prev?.distance_to_site_m,
        eta_minutes: prev?.eta_minutes,
      }));
    };

    locationSocket.onWorkerLocationUpdate(handleLocationUpdate);
    const unsubConnect = socketService.on('connect', handleConnect);
    const unsubDisconnect = socketService.on('disconnect', handleDisconnect);

    setSocketConnected(socketService.isConnected());
    subscribeAndSync();

    return () => {
      locationSocket.offWorkerLocationUpdate(handleLocationUpdate);
      unsubConnect();
      unsubDisconnect();
      locationSocket.unsubscribeFromWorker(bookingId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, focused, bookingId, queryClient]);

  const trackData = query.data ?? null;

  const { trackingStatus, updatedSecondsAgo } = useMemo<{
    trackingStatus: CustomerTrackingStatus;
    updatedSecondsAgo: number | null;
  }>(() => {
    if (!enabled) return { trackingStatus: 'WAITING', updatedSecondsAgo: null };

    const hasCoords =
      typeof trackData?.worker_latitude === 'number' &&
      typeof trackData?.worker_longitude === 'number';

    if (hasCoords) {
      const ts = timestampMsOf(trackData);
      const ageS = ts > 0 ? Math.max(0, Math.round((nowTick - ts) / 1000)) : 0;
      if (ageS <= LIVE_AGE_S) return { trackingStatus: 'LIVE', updatedSecondsAgo: ageS };
      if (ageS <= UPDATING_AGE_S) return { trackingStatus: 'UPDATING', updatedSecondsAgo: ageS };
      return { trackingStatus: 'STALE', updatedSecondsAgo: ageS };
    }

    if (query.isLoading) return { trackingStatus: 'CONNECTING', updatedSecondsAgo: null };
    if (trackData?.location_status === 'OUTSIDE_WINDOW') {
      return { trackingStatus: 'OUTSIDE_WINDOW', updatedSecondsAgo: null };
    }
    if (trackData?.location_status === 'STALE') {
      return { trackingStatus: 'STALE', updatedSecondsAgo: trackData.updated_seconds_ago ?? null };
    }
    if (query.error || trackData?.location_status === 'UNAVAILABLE') {
      return { trackingStatus: 'UNAVAILABLE', updatedSecondsAgo: null };
    }
    return { trackingStatus: 'CONNECTING', updatedSecondsAgo: null };
  }, [enabled, trackData, query.isLoading, query.error, nowTick]);

  return {
    trackData,
    trackingStatus,
    updatedSecondsAgo,
    socketConnected,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}
