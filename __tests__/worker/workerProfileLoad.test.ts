import { test, describe } from 'node:test';
import assert from 'node:assert';
import {
  classifyProfileLoadError,
  shouldRetryProfileLoad,
  profileRetryDelay,
  profileLoadMessage,
  PROFILE_MAX_RETRIES,
} from '../../src/utils/workerProfileLoad.ts';

// Shapes exactly as api/client.ts rejects them.
const offline = { category: 'NETWORK_ERROR', isNetworkError: true, status: undefined };
const timeout = { category: 'REQUEST_TIMEOUT', isTimeout: true, status: undefined };
const server = { category: 'SERVER_ERROR', status: 503 };
const notFound = { category: 'UNKNOWN_ERROR', status: 404 };

describe('worker profile load: never confuse a slow network with a missing worker', () => {
  test('only a confirmed 404/410 is NOT_FOUND', () => {
    assert.strictEqual(classifyProfileLoadError(notFound), 'NOT_FOUND');
    assert.strictEqual(classifyProfileLoadError({ status: 410 }), 'NOT_FOUND');
    assert.strictEqual(classifyProfileLoadError({ response: { status: 404 } }), 'NOT_FOUND');
  });

  test('offline, timeout, 5xx, 429, auth and unknown errors are NOT "not found"', () => {
    assert.strictEqual(classifyProfileLoadError(offline), 'OFFLINE');
    assert.strictEqual(classifyProfileLoadError(timeout), 'TIMEOUT');
    assert.strictEqual(classifyProfileLoadError(server), 'SERVER');
    assert.strictEqual(classifyProfileLoadError({ status: 429 }), 'SERVER');
    assert.strictEqual(classifyProfileLoadError({ status: 401 }), 'AUTH');
    assert.strictEqual(classifyProfileLoadError({ status: 403 }), 'AUTH');
    assert.strictEqual(classifyProfileLoadError(new Error('boom')), 'UNKNOWN');
    assert.strictEqual(classifyProfileLoadError(undefined), 'UNKNOWN');
  });

  test('retries transient failures up to the limit, never a 404 or auth error', () => {
    for (const e of [offline, timeout, server, { status: 429 }, { status: 408 }, new Error('x')]) {
      assert.strictEqual(shouldRetryProfileLoad(0, e), true);
      assert.strictEqual(shouldRetryProfileLoad(PROFILE_MAX_RETRIES, e), false);
    }
    for (const e of [notFound, { status: 410 }, { status: 401 }, { status: 403 }, { status: 400 }, { status: 422 }]) {
      assert.strictEqual(shouldRetryProfileLoad(0, e), false);
    }
  });

  test('exponential backoff, capped', () => {
    assert.deepStrictEqual([0, 1, 2, 3, 6].map(profileRetryDelay), [1000, 2000, 4000, 8000, 8000]);
  });

  test('copy: only NOT_FOUND says the worker is gone', () => {
    assert.match(profileLoadMessage('NOT_FOUND').title, /not found/i);
    for (const k of ['OFFLINE', 'TIMEOUT', 'SERVER', 'AUTH', 'UNKNOWN'] as const) {
      assert.doesNotMatch(profileLoadMessage(k).title + profileLoadMessage(k).description, /not found|does not exist/i, k);
    }
  });
});
