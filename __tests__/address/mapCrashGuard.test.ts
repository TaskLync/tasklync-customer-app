import { test, describe } from 'node:test';
import assert from 'node:assert';
import { createMapCrashGuard, STALE_MARKER_MS, type GuardStore } from '../../src/utils/mapCrashGuard.ts';

const memoryStore = (): GuardStore & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getString: (k) => data.get(k),
    set: (k, v) => void data.set(k, v),
    remove: (k) => void data.delete(k),
  };
};

describe('mapCrashGuard', () => {
  test('first ever mount is allowed and leaves a "started" marker', () => {
    const store = memoryStore();
    const guard = createMapCrashGuard(store, () => 1_000);
    assert.deepStrictEqual(guard.begin(), { safeMode: false, suspectedCrashes: 0 });
    assert.ok(store.data.has('map_mount_started_at'));
  });

  test('a mount that reached onMapReady is never flagged on the next visit', () => {
    const store = memoryStore();
    const guard = createMapCrashGuard(store, () => 1_000);
    guard.begin();
    guard.markReady();
    assert.deepStrictEqual(guard.begin(), { safeMode: false, suspectedCrashes: 0 });
  });

  test('a mount that never reached onMapReady (process died) is detected on the next visit', () => {
    const store = memoryStore();
    let t = 1_000;
    const guard = createMapCrashGuard(store, () => t);
    guard.begin(); // ...app crashes natively here, markReady() never runs
    t += 5_000;
    assert.deepStrictEqual(guard.begin(), { safeMode: true, suspectedCrashes: 1 });
  });

  test('stale markers (app killed long ago) are not treated as a crash', () => {
    const store = memoryStore();
    let t = 1_000;
    const guard = createMapCrashGuard(store, () => t);
    guard.begin();
    t += STALE_MARKER_MS + 1;
    assert.strictEqual(guard.begin().safeMode, false);
  });

  test('explicit retry clears the crash count and re-arms the marker', () => {
    const store = memoryStore();
    let t = 1_000;
    const guard = createMapCrashGuard(store, () => t);
    guard.begin();
    t += 1_000;
    assert.strictEqual(guard.begin().safeMode, true);
    guard.retry();
    assert.ok(store.data.has('map_mount_started_at'));
    assert.strictEqual(store.data.has('map_suspected_native_crashes'), false);
    guard.markReady();
    assert.deepStrictEqual(guard.begin(), { safeMode: false, suspectedCrashes: 0 });
  });
});
