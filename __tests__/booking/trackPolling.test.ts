import { test, describe } from 'node:test';
import assert from 'node:assert';
import {
  nextTrackPollMs,
  formatWorkerDistance,
  TRACK_POLL_MS,
  TRACK_ERROR_POLL_MS,
} from '../../src/utils/trackPolling.ts';

describe('nextTrackPollMs', () => {
  test('polls at the normal cadence only while enabled AND focused', () => {
    assert.equal(nextTrackPollMs({ enabled: true, focused: true, failed: false }), TRACK_POLL_MS);
    assert.equal(nextTrackPollMs({ enabled: false, focused: true, failed: false }), false);
    assert.equal(nextTrackPollMs({ enabled: true, focused: false, failed: false }), false);
  });

  test('backs off after a failure instead of hammering the limiter', () => {
    assert.equal(nextTrackPollMs({ enabled: true, focused: true, failed: true }), TRACK_ERROR_POLL_MS);
    assert.ok(TRACK_ERROR_POLL_MS > TRACK_POLL_MS);
  });

  test('stays inside the backend limiter (30/min/user)', () => {
    assert.ok(60_000 / TRACK_POLL_MS <= 10);
  });
});

describe('formatWorkerDistance', () => {
  test('rounds below 1 km to 50 m and never claims 0 m', () => {
    assert.equal(formatWorkerDistance(12), '50 m');
    assert.equal(formatWorkerDistance(430), '450 m');
  });
  test('uses km with one decimal from 1 km', () => {
    assert.equal(formatWorkerDistance(1240), '1.2 km');
  });
  test('returns empty text for invalid input rather than a made-up number', () => {
    assert.equal(formatWorkerDistance(NaN), '');
    assert.equal(formatWorkerDistance(-5), '');
  });
});
