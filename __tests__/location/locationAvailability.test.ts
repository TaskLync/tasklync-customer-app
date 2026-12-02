import { test, describe } from 'node:test';
import assert from 'node:assert';
import {
  deriveLocationAvailability,
  isLocationPending,
  type LocationAvailabilityInput,
} from '../../src/utils/locationAvailability.ts';

const base: LocationAvailabilityInput = {
  hasCoordinates: false,
  permissionChecked: true,
  permissionStatus: 'granted',
  canAskAgain: true,
  servicesEnabled: true,
  isLocating: false,
  locationError: null,
};
const derive = (o: Partial<LocationAvailabilityInput>) => deriveLocationAvailability({ ...base, ...o });

describe('deriveLocationAvailability', () => {
  test('any coordinates (GPS, cached or a selected address) mean results can load', () => {
    assert.equal(derive({ hasCoordinates: true }), 'ready');
    // even when permission is now denied: the cached/selected position is still usable
    assert.equal(derive({ hasCoordinates: true, permissionStatus: 'denied' }), 'ready');
  });

  test('a stale persisted "denied" is never shown before the OS was read this session', () => {
    assert.equal(derive({ permissionChecked: false, permissionStatus: 'denied' }), 'checking');
    assert.ok(isLocationPending('checking'));
  });

  test('granted permission never produces permission guidance, whatever went wrong', () => {
    for (const locationError of ['TIMEOUT', 'LOW_ACCURACY', 'UNKNOWN', 'MOCK_DETECTED', null]) {
      const a = derive({ locationError });
      assert.notEqual(a, 'permission-needed');
      assert.notEqual(a, 'permission-blocked');
    }
  });

  test('a GPS timeout / weak signal is a retryable failure, not a denial', () => {
    assert.equal(derive({ locationError: 'TIMEOUT' }), 'unavailable');
    assert.equal(derive({ locationError: 'LOW_ACCURACY' }), 'unavailable');
  });

  test('device GPS off is its own state', () => {
    assert.equal(derive({ servicesEnabled: false }), 'services-off');
    assert.equal(derive({ locationError: 'SERVICES_DISABLED' }), 'services-off');
  });

  test('not granted: askable vs blocked', () => {
    assert.equal(derive({ permissionStatus: 'undetermined' }), 'permission-needed');
    assert.equal(derive({ permissionStatus: 'denied', canAskAgain: true }), 'permission-needed');
    assert.equal(derive({ permissionStatus: 'denied', canAskAgain: false }), 'permission-blocked');
  });

  test('granted + GPS on with no result yet is locating (skeleton), retry clears into locating', () => {
    assert.equal(derive({ isLocating: true }), 'locating');
    assert.equal(derive({}), 'locating');
    // a retry run sets isLocating while the previous error is still visible to the store
    assert.equal(derive({ isLocating: true, locationError: 'TIMEOUT' }), 'locating');
  });
});
