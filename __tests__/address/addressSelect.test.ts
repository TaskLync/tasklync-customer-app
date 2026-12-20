import { test, describe } from 'node:test';
import assert from 'node:assert';
import {
  googleCandidates,
  isWeakAddressTier,
  nearbyPlacesCandidates,
  sanitizeAddressToken,
  selectBestAddress,
  haversineM,
} from '../../src/utils/addressSelect.ts';

/**
 * These are LOGIC tests of normalisation + selection using provider-shaped inputs with neutral
 * placeholder values. They do not claim anything about real-world geocoding accuracy — that is
 * covered by scripts/live-geocode-check.js against the real providers.
 */
const LAT = 10;
const LNG = 20;
const comp = (long_name: string, ...types: string[]) => ({ long_name, short_name: long_name, types });
const near = (dLat = 0) => ({ lat: LAT + dLat, lng: LNG });

describe('addressSelect', () => {
  test('named place within range outranks a street result', () => {
    const google = {
      status: 'OK',
      results: [
        {
          types: ['route'],
          formatted_address: 'Road A, Town T',
          geometry: { location: near(0.0002) },
          address_components: [comp('Road A', 'route'), comp('Town T', 'locality'), comp('Land', 'country')],
        },
        {
          place_id: 'ChIJ_alpha_clinic',
          types: ['hospital', 'point_of_interest', 'establishment'],
          formatted_address: 'Alpha Clinic, Road A, Block 1, Town T, Land',
          geometry: { location: near() },
          address_components: [
            comp('Alpha Clinic', 'point_of_interest'),
            comp('Road A', 'route'),
            comp('Block 1', 'neighborhood'),
            comp('Town T', 'locality'),
            comp('Land', 'country'),
          ],
        },
      ],
    };
    const best = selectBestAddress(googleCandidates(google, LAT, LNG), LAT, LNG);
    assert.ok(best);
    assert.strictEqual(best.source, 'google');
    assert.strictEqual(best.tier, 'place');
    assert.strictEqual(best.result.address_line, 'Alpha Clinic, Road A, Block 1, Town T');
  });

  test('house + street beats bare street; coordinates stay the requested ones', () => {
    const google = {
      status: 'OK',
      results: [
        {
          types: ['street_address'],
          formatted_address: '12 Road A, Town T',
          geometry: { location: near(0.00003) },
          address_components: [comp('12', 'street_number'), comp('Road A', 'route'), comp('Town T', 'locality')],
        },
      ],
    };
    const best = selectBestAddress(googleCandidates(google, LAT, LNG), LAT, LNG);
    assert.ok(best);
    assert.strictEqual(best.tier, 'house');
    assert.strictEqual(best.result.address_line, '12 Road A, Town T');
    assert.strictEqual(best.result.lat, LAT);
    assert.strictEqual(best.result.lng, LNG);
  });

  test('a named place far from the point is demoted to the street, not shown as the place', () => {
    const google = {
      status: 'OK',
      results: [
        {
          types: ['shopping_mall', 'point_of_interest', 'establishment'],
          formatted_address: 'Far Mall, Road A, Town T',
          geometry: { location: near(0.01) }, // ~1.1 km away
          address_components: [
            comp('Far Mall', 'point_of_interest'),
            comp('Road A', 'route'),
            comp('Town T', 'locality'),
          ],
        },
      ],
    };
    const best = selectBestAddress(googleCandidates(google, LAT, LNG), LAT, LNG);
    assert.ok(best);
    assert.ok(!best.result.address_line.includes('Far Mall'));
  });

  test('plus-code-only Google results are ignored; with nothing else the answer is null', () => {
    const google = {
      status: 'OK',
      results: [{ types: ['plus_code'], formatted_address: '8FVC9G8F+6X', geometry: { location: near() }, address_components: [] }],
    };
    assert.strictEqual(googleCandidates(google, LAT, LNG).length, 0);
    assert.strictEqual(selectBestAddress([], LAT, LNG), null);
  });

  test('a plus code is never used as a name/segment', () => {
    const google = {
      status: 'OK',
      results: [
        {
          types: ['route'],
          formatted_address: '8FVC9G8F+6X Road A, Town T',
          geometry: { location: near() },
          address_components: [comp('Road A', 'route'), comp('Town T', 'locality')],
        },
      ],
    };
    const best = selectBestAddress(googleCandidates(google, LAT, LNG), LAT, LNG);
    assert.ok(best);
    assert.ok(!/\+/.test(best.result.address_line));
  });

  test('street without building name: street + area + city only, nothing invented', () => {
    const google = {
      status: 'OK',
      results: [
        {
          types: ['route'],
          formatted_address: 'Road A, Block 1, Town T, Land',
          geometry: { location: near() },
          address_components: [
            comp('Road A', 'route'),
            comp('Block 1', 'neighborhood'),
            comp('Town T', 'locality'),
            comp('Land', 'country'),
          ],
        },
      ],
    };
    const best = selectBestAddress(googleCandidates(google, LAT, LNG), LAT, LNG);
    assert.ok(best);
    assert.strictEqual(best.tier, 'street');
    assert.strictEqual(best.result.address_line, 'Road A, Block 1, Town T');
  });

  test('incomplete data degrades to the best real component (city only)', () => {
    const google = {
      status: 'OK',
      results: [
        {
          types: ['locality', 'political'],
          formatted_address: 'Town T, Land',
          geometry: { location: near() },
          address_components: [comp('Town T', 'locality'), comp('Land', 'country')],
        },
      ],
    };
    const best = selectBestAddress(googleCandidates(google, LAT, LNG), LAT, LNG);
    assert.ok(best);
    assert.strictEqual(best.tier, 'city');
    assert.strictEqual(best.result.address_line, 'Town T');
  });

  test('error / empty provider bodies yield no candidates', () => {
    assert.strictEqual(googleCandidates({ status: 'ZERO_RESULTS', results: [] }, LAT, LNG).length, 0);
    assert.strictEqual(googleCandidates({ status: 'REQUEST_DENIED' }, LAT, LNG).length, 0);
    assert.strictEqual(googleCandidates(null, LAT, LNG).length, 0);
  });

  test('haversine sanity: ~111 km per degree of latitude', () => {
    const d = haversineM(0, 0, 1, 0);
    assert.ok(d > 110000 && d < 112500);
  });

  test('inspects Google Geocoding results beyond index 6 and preserves place_id', () => {
    const fillers = Array.from({ length: 6 }, (_, i) => ({
      types: ['locality', 'political'],
      formatted_address: `City ${i}, Land`,
      geometry: { location: near() },
      address_components: [comp('City', 'locality'), comp('Land', 'country')],
    }));
    const google = {
      status: 'OK',
      results: [
        ...fillers,
        {
          place_id: 'ChIJ_jinnah_hall_a',
          types: ['university', 'point_of_interest', 'establishment'],
          formatted_address: 'Jinnah Hall A UAF, Faisalabad, Pakistan',
          geometry: { location: near(0.0001) },
          address_components: [
            comp('Jinnah Hall A UAF', 'university', 'point_of_interest', 'establishment'),
            comp('Faisalabad', 'locality'),
            comp('Pakistan', 'country'),
          ],
        },
      ],
    };
    const best = selectBestAddress(googleCandidates(google, LAT, LNG), LAT, LNG);
    assert.ok(best);
    assert.strictEqual(best.tier, 'place');
    assert.strictEqual(best.result.address_line, 'Jinnah Hall A UAF, Faisalabad');
    assert.strictEqual(best.result.place_id, 'ChIJ_jinnah_hall_a');
    assert.strictEqual(best.result.lat, LAT);
    assert.strictEqual(best.result.lng, LNG);
  });

  test('campus / university type within 180m is kept as place rather than demoted to city', () => {
    const google = {
      status: 'OK',
      results: [
        {
          place_id: 'ChIJ_uaf_campus',
          types: ['university', 'point_of_interest', 'establishment'],
          formatted_address: 'University of Agriculture Faisalabad, Faisalabad, Pakistan',
          geometry: { location: near(0.0011) }, // ~122m away
          address_components: [
            comp('University of Agriculture Faisalabad', 'university'),
            comp('Faisalabad', 'locality'),
            comp('Pakistan', 'country'),
          ],
        },
      ],
    };
    const best = selectBestAddress(googleCandidates(google, LAT, LNG), LAT, LNG);
    assert.ok(best);
    assert.strictEqual(best.tier, 'place');
    assert.strictEqual(best.result.address_line, 'University of Agriculture Faisalabad, Faisalabad');
    assert.strictEqual(best.result.city, 'Faisalabad');
  });

  test('nearbyPlacesCandidates (Places API New) resolves nearby POI without overwriting GPS coords', () => {
    const nearbyJson = {
      places: [
        {
          id: 'place_city_only',
          displayName: { text: 'Faisalabad' },
          formattedAddress: 'Faisalabad, Pakistan',
          location: { latitude: LAT, longitude: LNG },
          types: ['locality', 'political'],
        },
        {
          id: 'place_far',
          displayName: { text: 'Far Plaza' },
          formattedAddress: 'Far Plaza, Faisalabad, Pakistan',
          location: { latitude: LAT + 0.005, longitude: LNG }, // ~555m away
          types: ['shopping_mall', 'establishment'],
        },
        {
          id: 'place_jinnah_hall',
          displayName: { text: 'Jinnah Hall A UAF' },
          formattedAddress: 'Jinnah Hall A UAF, Jail Road, Faisalabad, Pakistan',
          location: { latitude: LAT + 0.00025, longitude: LNG }, // ~28m away
          types: ['point_of_interest', 'establishment'],
        },
      ],
    };
    const cands = nearbyPlacesCandidates(nearbyJson, LAT, LNG, 150, 'Faisalabad', 'Pakistan');
    assert.strictEqual(cands.length, 1);
    const best = selectBestAddress(cands, LAT, LNG);
    assert.ok(best);
    assert.strictEqual(best.tier, 'place');
    assert.strictEqual(best.result.address_line, 'Jinnah Hall A UAF, Jail Road, Faisalabad');
    assert.strictEqual(best.result.city, 'Faisalabad');
    assert.strictEqual(best.result.place_id, 'place_jinnah_hall');
    // GPS coordinates are preserved untouched
    assert.strictEqual(best.result.lat, LAT);
    assert.strictEqual(best.result.lng, LNG);
  });

  test('nearbyPlacesCandidates (legacy) parses valid nearby place and skips city-name matches', () => {
    const legacyJson = {
      status: 'OK',
      results: [
        {
          place_id: 'legacy_city',
          name: 'Faisalabad',
          vicinity: 'Faisalabad',
          geometry: { location: { lat: LAT, lng: LNG } },
          types: ['locality', 'political'],
        },
        {
          place_id: 'legacy_hostel',
          name: 'Jinnah Hall A UAF',
          vicinity: 'University of Agriculture, Faisalabad',
          geometry: { location: { lat: LAT + 0.00018, lng: LNG } }, // ~20m away
          types: ['establishment', 'point_of_interest'],
        },
      ],
    };
    const cands = nearbyPlacesCandidates(legacyJson, LAT, LNG, 150, 'Faisalabad', 'Pakistan');
    assert.strictEqual(cands.length, 1);
    assert.strictEqual(cands[0]?.name, 'Jinnah Hall A UAF');
    assert.strictEqual(cands[0]?.placeId, 'legacy_hostel');
  });

  test('isWeakAddressTier detects city and locality only', () => {
    assert.strictEqual(isWeakAddressTier('city'), true);
    assert.strictEqual(isWeakAddressTier('locality'), true);
    assert.strictEqual(isWeakAddressTier('street'), false);
    assert.strictEqual(isWeakAddressTier('house'), false);
    assert.strictEqual(isWeakAddressTier('building'), false);
    assert.strictEqual(isWeakAddressTier('place'), false);
    assert.strictEqual(isWeakAddressTier(undefined), false);
  });

  test('sanitizeAddressToken rejects "No", booleans, nulls, and unnamed road while keeping valid street numbers', () => {
    for (const bad of ['No', 'No.', 'no', 'N/A', 'null', 'undefined', 'false', 'true', 'none', '-', 'Unnamed Road', '']) {
      assert.strictEqual(sanitizeAddressToken(bad), '', `expected "${bad}" to be rejected`);
    }
    assert.strictEqual(sanitizeAddressToken('No. 12'), 'No. 12');
    assert.strictEqual(sanitizeAddressToken('House 5, Street 2'), 'House 5, Street 2');
    assert.strictEqual(sanitizeAddressToken('Jail Road'), 'Jail Road');
    assert.strictEqual(sanitizeAddressToken('Jinnah Hall A UAF'), 'Jinnah Hall A UAF');
  });

  test('nearbyPlacesCandidates demotes bathrooms, respects viewport containment at 50m, and preserves street/region', () => {
    const baseLat = 31.4322;
    const baseLng = 73.0661;
    const userLat = baseLat + 50 / 111320;
    const nearbyJson = {
      places: [
        {
          id: 'place_wc',
          displayName: { text: 'Bathroom' },
          formattedAddress: 'Faisalabad, Pakistan',
          location: { latitude: userLat, longitude: baseLng },
          types: ['public_bathroom', 'point_of_interest'],
        },
        {
          id: 'place_hall',
          displayName: { text: 'Jinnah Hall A UAF' },
          formattedAddress: 'Jail Road, Faisalabad, Punjab, Pakistan',
          location: { latitude: baseLat, longitude: baseLng },
          viewport: {
            low: { latitude: baseLat - 0.0004, longitude: baseLng - 0.0004 },
            high: { latitude: baseLat + 0.0004, longitude: baseLng + 0.0004 },
          },
          types: ['establishment', 'point_of_interest'],
        },
      ],
    };
    const cands = nearbyPlacesCandidates(nearbyJson, userLat, baseLng, 150, 'Faisalabad', 'Pakistan', {
      accuracyM: 25,
      fallbackStreet: 'Jail Road',
      fallbackArea: 'University of Agriculture',
      fallbackRegion: 'Punjab',
    });
    assert.strictEqual(cands.length, 1);
    const best = selectBestAddress(cands, userLat, baseLng);
    assert.ok(best);
    assert.strictEqual(best.tier, 'place');
    assert.strictEqual(best.result.name, 'Jinnah Hall A UAF');
    assert.strictEqual(best.result.street, 'Jail Road');
    assert.strictEqual(best.result.region, 'Punjab');
    assert.strictEqual(best.result.city, 'Faisalabad');
    assert.strictEqual(best.result.place_id, 'place_hall');
    assert.strictEqual(best.result.lat, userLat);
    assert.strictEqual(best.result.lng, baseLng);
  });
});
