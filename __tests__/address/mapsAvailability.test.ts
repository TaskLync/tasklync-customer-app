import { test, describe } from 'node:test';
import assert from 'node:assert';
import { nativeMapAvailability } from '../../src/utils/mapsAvailability.ts';

// Regression guard for the Add Address crash: on Android, mounting the Google MapView in a build with
// no Maps API key crashes the app natively ("API key not found"), which no JS error boundary can catch.

describe('nativeMapAvailability', () => {
  test('Android without a key: the map must NOT be mounted', () => {
    for (const key of [undefined, null, '', '   ', 42]) {
      assert.deepStrictEqual(nativeMapAvailability('android', key), {
        available: false,
        reason: 'missing_api_key',
      });
    }
  });

  test('Android with a key: the map is mounted', () => {
    assert.deepStrictEqual(nativeMapAvailability('android', 'AIzaSyExampleExampleExampleExample0000'), {
      available: true,
    });
  });

  test('iOS (Apple Maps) needs no key', () => {
    assert.deepStrictEqual(nativeMapAvailability('ios', ''), { available: true });
    assert.deepStrictEqual(nativeMapAvailability('ios', undefined), { available: true });
  });
});
