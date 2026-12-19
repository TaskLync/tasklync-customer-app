import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { socketService } from '../services/socket/socket.service';
import { useSocketStore } from '../store/socket.store';
import {
  createWorkerSyncTracker,
  patchInfiniteCache,
  patchNearbyCache,
  patchProfileCache,
  type WorkerRealtimeEvent,
} from '../utils/workerRealtimeSync';

/**
 * Global real-time worker data synchronization hook.
 *
 * - Subscribes to the backend's scoped `worker:profile_updated` Socket.IO event.
 * - Deduplicates repeated deliveries and drops stale/out-of-order updates via monotonic version checks.
 * - Atomically patches EVERY active React Query cache (`nearby`, `infinite`, `worker`, `search`)
 *   so Nearby Workers, All Workers, and Profile Detail screens stay 100% consistent with zero manual refresh.
 * - On reconnection after a network drop, performs one fallback invalidation of active worker lists.
 */
export function useWorkerRealtimeSync(enabled: boolean): void {
  const queryClient = useQueryClient();
  const isConnected = useSocketStore((s) => s.isConnected);
  const trackerRef = useRef(createWorkerSyncTracker());
  const hadConnectedOnceRef = useRef(false);
  const prevConnectedRef = useRef(false);

  // Subscribe to discovery room & handle incoming real-time worker updates
  useEffect(() => {
    if (!enabled) {
      trackerRef.current.reset();
      return;
    }

    const handleWorkerUpdated = (payload: WorkerRealtimeEvent) => {
      if (!trackerRef.current.shouldApply(payload)) return;

      // 1. Patch Nearby Workers cache(s)
      queryClient.setQueriesData({ queryKey: ['workers', 'nearby'] }, (old: any) =>
        patchNearbyCache(old, payload)
      );

      // 2. Patch All Workers / category infinite cache(s)
      queryClient.setQueriesData({ queryKey: ['workers', 'infinite'] }, (old: any) =>
        patchInfiniteCache(old, payload)
      );

      // 3. Patch individual Worker Profile cache (if loaded/prefetched)
      queryClient.setQueriesData({ queryKey: ['worker', payload.workerId] }, (old: any) =>
        patchProfileCache(old, payload)
      );

      // 4. Patch Search Results cache(s)
      queryClient.setQueriesData({ queryKey: ['search'] }, (old: any) =>
        patchInfiniteCache(old, payload)
      );
    };

    const unsub = socketService.on('worker:profile_updated', handleWorkerUpdated);

    return () => {
      unsub();
      if (socketService.isConnected()) {
        socketService.emit('workers.unsubscribe', {});
      }
    };
  }, [enabled, queryClient]);

  // Re-join room on every connection and perform ONE fallback API resync after a reconnect
  useEffect(() => {
    const justConnected = isConnected && !prevConnectedRef.current;
    prevConnectedRef.current = isConnected;

    if (!enabled || !justConnected) return;

    socketService.emit('workers.subscribe', {});

    if (hadConnectedOnceRef.current) {
      // Fallback reconciliation for any updates missed while offline/disconnected
      void queryClient.invalidateQueries({ queryKey: ['workers', 'nearby'] });
      void queryClient.invalidateQueries({ queryKey: ['workers', 'infinite'] });
    } else {
      hadConnectedOnceRef.current = true;
    }
  }, [enabled, isConnected, queryClient]);
}
