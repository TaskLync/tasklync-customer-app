import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyWorkerPatch,
  createWorkerSyncTracker,
  patchInfiniteCache,
  patchNearbyCache,
  patchProfileCache,
  withAvatarVersion,
  type WorkerRealtimeEvent,
} from '../../src/utils/workerRealtimeSync.ts';

const baseWorker = (id: string, name: string) => ({
  id,
  name,
  avatarUrl: 'https://res.cloudinary.com/demo/image/upload/avatar.jpg',
  categories: ['Plumber'],
  categoryIds: ['cat-1'],
  startingPrice: 1000,
  minPrice: 1000,
  maxPrice: 2000,
  isAvailable: true,
  availabilityStatus: 'AVAILABLE',
  isOnJob: false,
  isVerified: true,
  verificationStatus: 'VERIFIED',
  avgRating: 4.5,
  totalReviews: 12,
  totalBookings: 20,
});

describe('workerRealtimeSync', () => {
  it('appends avatar version query param without breaking existing query strings', () => {
    assert.equal(
      withAvatarVersion('https://cdn.example.com/a.jpg', 100),
      'https://cdn.example.com/a.jpg?v=100'
    );
    assert.equal(
      withAvatarVersion('https://cdn.example.com/a.jpg?v=50&w=200', 200),
      'https://cdn.example.com/a.jpg?w=200&v=200'
    );
    assert.equal(withAvatarVersion(null, 100), null);
  });

  it('deduplicates identical eventIds and rejects older versions', () => {
    const tracker = createWorkerSyncTracker();
    const v2: WorkerRealtimeEvent = {
      eventId: 'evt-2',
      eventType: 'worker.profile_updated',
      workerId: 'w-1',
      version: 200,
      updatedAt: '2026-12-19T18:00:00Z',
      patch: { name: 'Taimoor Khan' },
    };
    const v1: WorkerRealtimeEvent = {
      eventId: 'evt-1',
      eventType: 'worker.profile_updated',
      workerId: 'w-1',
      version: 100,
      updatedAt: '2026-12-19T17:59:00Z',
      patch: { name: 'Farhan Sabir' },
    };

    assert.equal(tracker.shouldApply(v2), true);
    assert.equal(tracker.shouldApply(v2), false); // duplicate eventId
    assert.equal(tracker.shouldApply(v1), false); // stale older version
  });

  it('synchronizes name, avatar, pricing, categories, and availability across Nearby, All Workers, and Profile', () => {
    const w1 = baseWorker('w-1', 'Farhan Sabir');
    const w2 = baseWorker('w-2', 'Ali Raza');

    const event: WorkerRealtimeEvent = {
      eventId: 'evt-10',
      eventType: 'worker.profile_updated',
      workerId: 'w-1',
      version: 500,
      updatedAt: '2026-12-19T18:10:00Z',
      patch: {
        name: 'Taimoor Khan',
        avatar_url: 'https://cdn.example.com/taimoor.jpg',
        min_price: 1500,
        max_price: 3000,
        category_ids: ['cat-2'],
        category_names: ['Electrician'],
        is_available: false,
      },
    };

    const nearby = patchNearbyCache({ workers: [w1, w2] }, event)!;
    assert.equal(nearby.workers[0].name, 'Taimoor Khan');
    assert.equal(nearby.workers[0].avatarUrl, 'https://cdn.example.com/taimoor.jpg?v=500');
    assert.equal(nearby.workers[0].startingPrice, 1500);
    assert.equal(nearby.workers[0].maxPrice, 3000);
    assert.deepEqual(nearby.workers[0].categories, ['Electrician']);
    assert.equal(nearby.workers[0].isAvailable, false);
    assert.equal(nearby.workers[0].availabilityStatus, 'PAUSED');
    assert.equal(nearby.workers[1], w2); // untouched reference preserved

    const infinite = patchInfiniteCache(
      { pages: [{ workers: [w2] }, { workers: [w1] }] },
      event
    )!;
    assert.equal(infinite.pages[0].workers[0], w2);
    assert.equal(infinite.pages[1].workers[0].name, 'Taimoor Khan');
    assert.equal(infinite.pages[1].workers[0].avatarUrl, 'https://cdn.example.com/taimoor.jpg?v=500');
    assert.equal(infinite.pages[1].workers.length, 1); // no duplicates

    const profile = patchProfileCache(w1, event)!;
    assert.equal(profile.name, 'Taimoor Khan');
    assert.equal(profile.avatarUrl, 'https://cdn.example.com/taimoor.jpg?v=500');
  });

  it('preserves reference when worker id does not match', () => {
    const w = baseWorker('w-9', 'Hamza');
    const event: WorkerRealtimeEvent = {
      eventId: 'evt-9',
      eventType: 'worker.paused',
      workerId: 'w-1',
      version: 99,
      updatedAt: '2026-12-19T18:00:00Z',
      patch: { is_available: false },
    };
    assert.equal(applyWorkerPatch(w, event), w);
  });
});
