import { test, describe } from 'node:test';
import assert from 'node:assert';
import { isPushExpired } from '../../src/services/notifications/pushExpiry.ts';

const NOW = Date.parse('2026-12-01T18:49:00Z');

describe('isPushExpired: late pushes are not presented', () => {
  test('a push past its expiry (beyond the 2 min skew grace) is suppressed', () => {
    assert.strictEqual(isPushExpired({ expires_at: '2026-12-01T18:40:00Z' }, NOW), true);
  });
  test('within expiry or within the grace it is shown', () => {
    assert.strictEqual(isPushExpired({ expires_at: '2026-12-01T19:00:00Z' }, NOW), false);
    assert.strictEqual(isPushExpired({ expires_at: '2026-12-01T18:48:00Z' }, NOW), false);
  });
  test('older servers (no field) and garbage are always shown', () => {
    assert.strictEqual(isPushExpired({}, NOW), false);
    assert.strictEqual(isPushExpired(undefined, NOW), false);
    assert.strictEqual(isPushExpired({ expires_at: 'soon' }, NOW), false);
  });
});
