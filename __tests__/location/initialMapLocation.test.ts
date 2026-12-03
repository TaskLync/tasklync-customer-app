import { test, describe } from 'node:test';
import assert from 'node:assert';
import {
  isUsableMapPoint,
  pickSavedAddress,
  resolveInitialMapLocation,
  pickSearchBiasPoint,
  localizeGeocodeQuery,
} from '../../src/utils/initialMapLocation.ts';

// Neutral points in Faisalabad and Lahore; no customer data.
const HOME = { id: 'a-home', lat: 31.4504, lng: 73.135, is_default: true, updated_at: '2026-10-01T10:00:00Z' };
const OFFICE = { id: 'a-office', lat: 31.42, lng: 73.08, is_default: false, updated_at: '2026-11-20T10:00:00Z' };
const GPS = { lat: 31.401, lng: 73.101 };
const LAST_KNOWN = { lat: 31.5204, lng: 74.3587 };
const CLOCK_TOWER = { lat: 31.4187, lng: 73.0791 };

describe('isUsableMapPoint', () => {
  test('accepts a real point in the service country', () => {
    assert.strictEqual(isUsableMapPoint(HOME), true);
  });
  test('rejects missing, NaN, (0,0) and out-of-range points', () => {
    assert.strictEqual(isUsableMapPoint(null), false);
    assert.strictEqual(isUsableMapPoint({ lat: NaN, lng: 73 }), false);
    assert.strictEqual(isUsableMapPoint({ lat: 0, lng: 0 }), false);
    assert.strictEqual(isUsableMapPoint({ lat: 91, lng: 73 }), false);
  });
  test('rejects swapped latitude / longitude', () => {
    assert.strictEqual(isUsableMapPoint({ lat: 73.135, lng: 31.4504 }), false);
  });
  test('accepts coordinates that arrive as strings (DECIMAL columns)', () => {
    assert.strictEqual(isUsableMapPoint({ lat: '31.45' as unknown as number, lng: '73.13' as unknown as number }), true);
  });
});

describe('pickSavedAddress', () => {
  test('the address the customer is using now wins', () => {
    assert.strictEqual(pickSavedAddress([HOME, OFFICE], 'a-office')?.id, 'a-office');
  });
  test('then the default address', () => {
    assert.strictEqual(pickSavedAddress([OFFICE, HOME], null)?.id, 'a-home');
  });
  test('then the most recently changed one', () => {
    const older = { ...HOME, is_default: false, updated_at: '2026-01-01T00:00:00Z' };
    assert.strictEqual(pickSavedAddress([older, OFFICE], null)?.id, 'a-office');
  });
  test('an active id that is no longer saved (deleted) is ignored', () => {
    assert.strictEqual(pickSavedAddress([HOME, OFFICE], 'deleted-id')?.id, 'a-home');
  });
  test('addresses without a usable point are skipped', () => {
    assert.strictEqual(pickSavedAddress([{ ...HOME, lat: 0, lng: 0 }, OFFICE], 'a-home')?.id, 'a-office');
    assert.strictEqual(pickSavedAddress([], null), null);
  });
});

describe('resolveInitialMapLocation: where the Add Address map opens', () => {
  test('a customer with a saved address opens there, not at GPS or an old phone position', () => {
    const r = resolveInitialMapLocation({ savedAddresses: [HOME], liveGps: GPS, lastKnown: LAST_KNOWN });
    assert.deepStrictEqual([r?.source, r?.lat, r?.lng, r?.strong], ['saved', HOME.lat, HOME.lng, true]);
  });
  test('editing opens on the edited address', () => {
    const r = resolveInitialMapLocation({ editing: OFFICE, savedAddresses: [HOME], liveGps: GPS });
    assert.deepStrictEqual([r?.source, r?.lat, r?.lng], ['editing', OFFICE.lat, OFFICE.lng]);
  });
  test('an unsaved draft pin wins over saved addresses', () => {
    const draft = { lat: 31.43, lng: 73.11 };
    const r = resolveInitialMapLocation({ draft, savedAddresses: [HOME] });
    assert.deepStrictEqual([r?.source, r?.lat], ['draft', 31.43]);
  });
  test('no saved address: this session GPS', () => {
    const r = resolveInitialMapLocation({ savedAddresses: [], liveGps: GPS, lastKnown: LAST_KNOWN });
    assert.deepStrictEqual([r?.source, r?.strong], ['gps', true]);
  });
  test('new user right after sign-up: the position captured on this phone, as a weak start', () => {
    const r = resolveInitialMapLocation({ savedAddresses: [], liveGps: null, lastKnown: LAST_KNOWN });
    assert.deepStrictEqual([r?.source, r?.strong, r?.lat], ['last_known', false, LAST_KNOWN.lat]);
  });
  test('nothing known: null (the screen asks for location) — never the Clock Tower', () => {
    const r = resolveInitialMapLocation({ savedAddresses: [], liveGps: null, lastKnown: null });
    assert.strictEqual(r, null);
  });
  test('invalid inputs everywhere still give null, never a substitute point', () => {
    const r = resolveInitialMapLocation({
      editing: { lat: NaN, lng: NaN },
      draft: { lat: 0, lng: 0 },
      savedAddresses: [{ id: 'x', lat: 73.1, lng: 31.4 }],
      liveGps: { lat: undefined, lng: undefined },
      lastKnown: { lat: 200, lng: 73 },
    });
    assert.strictEqual(r, null);
  });
  test('"use my current location": the live fix wins over the saved address and a draft', () => {
    const r = resolveInitialMapLocation({ preferLiveGps: true, draft: { lat: 31.43, lng: 73.11 }, savedAddresses: [HOME], liveGps: GPS });
    assert.deepStrictEqual([r?.source, r?.lat, r?.lng], ['gps', GPS.lat, GPS.lng]);
  });
  test('"use my current location" without a fix falls back to the normal order', () => {
    const r = resolveInitialMapLocation({ preferLiveGps: true, savedAddresses: [HOME], liveGps: null });
    assert.strictEqual(r?.source, 'saved');
  });
  test('a Clock Tower result only ever comes from real data pointing there', () => {
    for (const input of [{}, { savedAddresses: [] }, { liveGps: null, lastKnown: null }]) {
      const r = resolveInitialMapLocation(input);
      assert.ok(r === null || !(r.lat === CLOCK_TOWER.lat && r.lng === CLOCK_TOWER.lng));
    }
  });
});

describe('place search ranking point (no assumed city)', () => {
  test('GPS mode: live fix first, then the last device position; rounded to ~110 m', () => {
    assert.deepEqual(
      pickSearchBiasPoint({ locationMode: 'gps', liveLocation: { lat: 31.520412, lng: 74.358712 }, currentLocation: { lat: 30, lng: 70 } }),
      { lat: 31.52, lng: 74.359 }
    );
    assert.deepEqual(pickSearchBiasPoint({ locationMode: 'gps', liveLocation: null, currentLocation: { lat: 24.86, lng: 67.01 } }), { lat: 24.86, lng: 67.01 });
  });

  test('address mode: the selected address (string coordinates from the API are fine)', () => {
    assert.deepEqual(
      pickSearchBiasPoint({ locationMode: 'address', selectedAddress: { lat: '33.6844', lng: '73.0479' }, liveLocation: { lat: 31.5, lng: 74.3 } }),
      { lat: 33.684, lng: 73.048 }
    );
  });

  test('unknown or unusable position: null (search ranks country-wide, never around Faisalabad)', () => {
    assert.equal(pickSearchBiasPoint({ locationMode: 'gps' }), null);
    assert.equal(pickSearchBiasPoint({ locationMode: 'gps', currentLocation: { lat: 0, lng: 0 } }), null);
    assert.equal(pickSearchBiasPoint({ locationMode: 'gps', currentLocation: { lat: 73.08, lng: 31.42 } }), null); // swapped
  });

  test('offline geocoder text uses the customer\'s own city, else only the country', () => {
    assert.equal(localizeGeocodeQuery('Mall Road', 'Lahore'), 'Mall Road, Lahore, Pakistan');
    assert.equal(localizeGeocodeQuery('Mall Road, Lahore', 'Lahore'), 'Mall Road, Lahore, Pakistan');
    assert.equal(localizeGeocodeQuery('Mall Road, Lahore, Pakistan', 'Lahore'), 'Mall Road, Lahore, Pakistan');
    assert.equal(localizeGeocodeQuery('Mall Road', null), 'Mall Road, Pakistan');
    assert.ok(!localizeGeocodeQuery('Mall Road', null).includes('Faisalabad'));
  });
});
