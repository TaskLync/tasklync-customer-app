import { test, describe } from 'node:test';
import assert from 'node:assert';
import {
  classifyError,
  sanitizeUserMessage,
  parseRetryAfterSeconds,
  isIdempotentHttpMethod,
  extractRequestId,
} from '../../src/services/api/errorClassifier.ts';

describe('Customer App errorClassifier resilience', () => {
  test('classifies offline network failure as retryable NETWORK_ERROR', () => {
    const res = classifyError({ code: 'ERR_NETWORK', message: 'Network Error' });
    assert.strictEqual(res.category, 'NETWORK_ERROR');
    assert.strictEqual(res.isRetryable, true);
    assert.match(res.userMessage, /internet connection/i);
  });

  test('classifies request timeout and HTTP 408 as retryable REQUEST_TIMEOUT', () => {
    const t1 = classifyError({ code: 'ECONNABORTED', message: 'timeout of 15000ms exceeded' });
    assert.strictEqual(t1.category, 'REQUEST_TIMEOUT');
    assert.strictEqual(t1.isRetryable, true);

    const t2 = classifyError({ response: { status: 408, data: { message: 'Request Timeout' } } });
    assert.strictEqual(t2.category, 'REQUEST_TIMEOUT');
    assert.strictEqual(t2.isRetryable, true);
  });

  test('handles 400, 401, 403, 404, 409, 422, 429, 500, 502, 503, 504 distinctly', () => {
    const cases: Array<[number, string, boolean]> = [
      [400, 'VALIDATION_ERROR', false],
      [401, 'AUTHENTICATION_ERROR', false],
      [403, 'AUTHORIZATION_ERROR', false],
      [404, 'NOT_FOUND_ERROR', false],
      [409, 'CONFLICT_ERROR', false],
      [422, 'VALIDATION_ERROR', false],
      [429, 'RATE_LIMIT_ERROR', true],
      [500, 'SERVER_ERROR', true],
      [502, 'SERVER_ERROR', true],
      [503, 'SERVER_ERROR', true],
      [504, 'SERVER_ERROR', true],
    ];
    for (const [status, expectedCategory, expectedRetryable] of cases) {
      const c = classifyError({ response: { status, data: { error: { code: `ERR_${status}` } } } });
      assert.strictEqual(c.category, expectedCategory, `HTTP ${status} category mismatch`);
      assert.strictEqual(c.isRetryable, expectedRetryable, `HTTP ${status} retryable mismatch`);
      assert.ok(c.userMessage.length > 0, `HTTP ${status} must provide userMessage`);
    }
  });

  test('never leaks raw SQL, stack traces, or Axios status strings to users', () => {
    const fallback = 'Please check your details and try again.';
    assert.strictEqual(
      sanitizeUserMessage('SELECT * FROM bookings WHERE id = 1 syntax error at line 3', fallback),
      fallback,
    );
    assert.strictEqual(
      sanitizeUserMessage('relation "worker_locations" does not exist', fallback),
      fallback,
    );
    assert.strictEqual(
      sanitizeUserMessage('Error at BookingService (services/booking.service.ts:42)', fallback),
      fallback,
    );
    assert.strictEqual(sanitizeUserMessage('Request failed with status code 500', fallback), fallback);
    assert.strictEqual(sanitizeUserMessage('This slot is already taken.', fallback), 'This slot is already taken.');
  });

  test('parses numeric and HTTP-date Retry-After headers cleanly', () => {
    assert.strictEqual(parseRetryAfterSeconds('12'), 12);
    assert.strictEqual(parseRetryAfterSeconds('999'), 300);
    const future = new Date(Date.now() + 5000).toUTCString();
    const parsedDate = parseRetryAfterSeconds(future);
    assert.ok(parsedDate !== undefined && parsedDate >= 1 && parsedDate <= 10);
    assert.strictEqual(parseRetryAfterSeconds('invalid'), undefined);
  });

  test('extracts correlation requestId from header or body', () => {
    assert.strictEqual(
      extractRequestId({ response: { headers: { 'x-request-id': 'req-abc-123' } } }),
      'req-abc-123',
    );
    assert.strictEqual(
      extractRequestId({ response: { data: { requestId: 'req-body-456' } } }),
      'req-body-456',
    );
    assert.strictEqual(
      extractRequestId({ response: { headers: { 'x-request-id': 'bad id with spaces;drop' } } }),
      undefined,
    );
  });

  test('marks cancelled requests non-retryable with empty userMessage', () => {
    const c = classifyError({ code: 'ERR_CANCELED', name: 'CanceledError' });
    assert.strictEqual(c.category, 'CANCELLED_REQUEST');
    assert.strictEqual(c.isRetryable, false);
    assert.strictEqual(c.userMessage, '');
  });

  test('identifies idempotent vs non-idempotent HTTP methods accurately', () => {
    assert.strictEqual(isIdempotentHttpMethod('GET'), true);
    assert.strictEqual(isIdempotentHttpMethod('HEAD'), true);
    assert.strictEqual(isIdempotentHttpMethod('PUT'), true);
    assert.strictEqual(isIdempotentHttpMethod('DELETE'), true);
    assert.strictEqual(isIdempotentHttpMethod('POST'), false);
    assert.strictEqual(isIdempotentHttpMethod('PATCH'), false);
  });
});
