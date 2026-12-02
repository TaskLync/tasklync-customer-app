import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { bookingApi } from '../services/api/booking.api';
import { nextTrackPollMs, TRACK_POLL_MS, TRACK_ERROR_POLL_MS } from '../utils/trackPolling';

export { TRACK_POLL_MS, TRACK_ERROR_POLL_MS, nextTrackPollMs };

/**
 * Live view of the worker on the way.
 *
 * Polls GET /bookings/:id/track ONLY while `enabled` (the booking is ACCEPTED, i.e. the worker is travelling) and
 * the screen is focused. It was switched off entirely because an earlier version polled too fast and hit 429;
 * this one is paced well inside the limiter, backs off after errors and stops when the screen is left, so a
 * customer finally sees "worker is X km away". (A push channel would replace polling later without changing callers.)
 */
export function useBookingTrack(bookingId: string | null | undefined, enabled = false) {
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, [])
  );

  const active = Boolean(bookingId) && enabled;

  const query = useQuery({
    queryKey: ['booking-track', bookingId],
    queryFn: async () => {
      if (!bookingId) return null;
      return await bookingApi.trackBooking(bookingId);
    },
    enabled: active && focused,
    refetchInterval: (q) => nextTrackPollMs({ enabled: active, focused, failed: q.state.status === 'error' }),
    refetchIntervalInBackground: false,
    staleTime: 10_000,
    retry: false,
  });

  return {
    trackData: query.data,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}
