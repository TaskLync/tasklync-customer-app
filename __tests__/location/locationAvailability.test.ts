import { test, describe } from 'node:test';
import assert from 'node:assert';
import {
  deriveLocationAvailability,
  isLocationPending,
  isNewerPermissionReading,
  shouldStartLocating,
  isLocationGuidance,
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

describe('stale permission readings never undo "Allow" (new-account onboarding)', () => {
  test('a reading older than the last applied one is ignored; same or newer is applied', () => {
    assert.equal(isNewerPermissionReading(5, 3), false);
    assert.equal(isNewerPermissionReading(5, 5), true);
    assert.equal(isNewerPermissionReading(5, 9), true);
    // legacy callers without an order are applied as before
    assert.equal(isNewerPermissionReading(5, undefined), true);
  });

  test('read started before the dialog lands after the grant: Nearby stays on workers, not "Allow location"', () => {
    // seq 1: home's read starts (undetermined); seq 2: customer taps Allow (granted); seq 1 lands late.
    let lastSeq = 0;
    let status: 'granted' | 'undetermined' = 'undetermined';
    const apply = (seq: number, s: typeof status) => {
      if (!isNewerPermissionReading(lastSeq, seq)) return;
      lastSeq = seq;
      status = s;
    };
    apply(2, 'granted');
    apply(1, 'undetermined');
    assert.equal(status, 'granted');
    const a = derive({ permissionStatus: status, hasCoordinates: false });
    assert.equal(a, 'locating');
    // nothing is running -> the UI starts locating itself instead of waiting forever
    assert.equal(shouldStartLocating(a, false), true);
  });

  test('locating is started only when nothing is already running, and never for guidance states', () => {
    assert.equal(shouldStartLocating('locating', true), false);
    assert.equal(shouldStartLocating('ready', false), false);
    assert.equal(shouldStartLocating('permission-needed', false), false);
    assert.equal(shouldStartLocating('unavailable', false), false);
  });

  test('only permission / GPS guidance is re-verified against the OS', () => {
    assert.ok(isLocationGuidance('permission-needed'));
    assert.ok(isLocationGuidance('permission-blocked'));
    assert.ok(isLocationGuidance('services-off'));
    assert.ok(!isLocationGuidance('ready'));
    assert.ok(!isLocationGuidance('unavailable'));
  });
});
