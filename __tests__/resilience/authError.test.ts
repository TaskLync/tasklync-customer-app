import { test, describe } from 'node:test';
import assert from 'node:assert';
import {
  mapOtpSendError,
  mapOtpResendError,
  mapOtpVerificationError,
} from '../../src/utils/authError.ts';

describe('Customer App Phone & OTP error mapping', () => {
  test('mapOtpSendError differentiates offline, rate limit, invalid phone, and server errors', () => {
    assert.match(mapOtpSendError({ isNetworkError: true }).message, /internet/i);
    assert.strictEqual(mapOtpSendError({ status: 429 }).isRateLimited, true);
    assert.match(mapOtpSendError({ status: 400, code: 'INVALID_PHONE' }).message, /valid pakistani/i);
    assert.match(mapOtpSendError({ status: 500 }).message, /trouble sending/i);
    assert.match(mapOtpSendError(null).message, /send/i);
  });

  test('mapOtpResendError uses resend fallback without leaking internals', () => {
    assert.match(mapOtpResendError(undefined).message, /resend/i);
    assert.strictEqual(mapOtpResendError({ status: 429 }).isRateLimited, true);
  });

  test('mapOtpVerificationError handles network, expired, wrong code, locked, and 5xx', () => {
    assert.strictEqual(mapOtpVerificationError({ isNetworkError: true }).isOtpError, false);
    assert.strictEqual(mapOtpVerificationError({ status: 410 }).code, 'EXPIRED_OTP');
    assert.strictEqual(mapOtpVerificationError({ status: 401, code: 'INVALID_OTP' }).code, 'INVALID_OTP');
    assert.strictEqual(mapOtpVerificationError({ status: 429 }).code, 'RATE_LIMIT');
    assert.strictEqual(mapOtpVerificationError({ status: 503 }).code, 'SERVER_ERROR');
  });
});
