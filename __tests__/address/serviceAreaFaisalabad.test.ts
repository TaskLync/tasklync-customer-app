import { test, describe } from 'node:test';
import assert from 'node:assert';
import {
  FAISALABAD_POLYGON,
  validateServiceArea,
  isLocationInServiceArea,
  SERVICE_UNAVAILABLE_MESSAGE,
} from '../../src/config/serviceArea.config.ts';

describe('Faisalabad urban service-area geofencing', () => {
  test('allows key urban Faisalabad locations (Clock Tower, UAF, D-Ground, Madina Town, Airport, Wapda City, FDA City)', () => {
    const insidePoints = [
      { name: 'Clock Tower', lat: 31.4187, lng: 73.0791 },
      { name: 'UAF / Jinnah Hall', lat: 31.429, lng: 73.0706 },
      { name: 'GTS Chowk', lat: 31.4165, lng: 73.087 },
      { name: 'D-Ground / Peoples Colony 1', lat: 31.409, lng: 73.1066 },
      { name: 'Madina Town / Susan Rd', lat: 31.4211, lng: 73.1165 },
      { name: 'Samanabad', lat: 31.3948, lng: 73.0642 },
      { name: 'Ghulam Muhammad Abad', lat: 31.4307, lng: 73.0419 },
      { name: 'Millat Town', lat: 31.4718, lng: 73.0956 },
      { name: 'FDA City', lat: 31.495, lng: 73.12 },
      { name: 'Wapda City / Gatwala', lat: 31.467, lng: 73.185 },
      { name: 'Faisalabad Airport (LYP)', lat: 31.365, lng: 72.9948 },
      { name: 'Eden Valley / Canal Rd', lat: 31.4445, lng: 73.1538 },
    ];

    for (const p of insidePoints) {
      const result = validateServiceArea({ lat: p.lat, lng: p.lng });
      assert.strictEqual(result.isServiceable, true, `Expected ${p.name} to be inside Faisalabad`);
      assert.strictEqual(result.cityName, 'Faisalabad');
      assert.strictEqual(result.errorMessage, null);
    }
  });

  test('blocks Chak 257 GB (screenshot bug: ~74-76 km outside Faisalabad)', () => {
    const result = validateServiceArea({ lat: 30.8816, lng: 72.6262 });
    assert.strictEqual(result.isServiceable, false);
    assert.strictEqual(result.errorMessage, SERVICE_UNAVAILABLE_MESSAGE);
  });

  test('blocks points ~44 km outside Faisalabad in all directions', () => {
    const fortyFourKmOutside = [
      { name: '44 km North', lat: 31.814, lng: 73.0791 },
      { name: '44 km South', lat: 31.023, lng: 73.0791 },
      { name: '44 km East', lat: 31.4187, lng: 73.542 },
      { name: '44 km West', lat: 31.4187, lng: 72.616 },
    ];

    for (const p of fortyFourKmOutside) {
      assert.strictEqual(
        isLocationInServiceArea({ lat: p.lat, lng: p.lng }),
        false,
        `Expected ${p.name} to be blocked`,
      );
    }
  });

  test('blocks distant Faisalabad-district and neighboring towns (Chak 257 RB, Dijkot, Samundri, Jaranwala, Gojra, Chak Jhumra, Khurrianwala, Lahore)', () => {
    const outsideTowns = [
      { name: 'Chak 257 RB', lat: 31.2656, lng: 72.9935 },
      { name: 'Dijkot', lat: 31.2133, lng: 72.9906 },
      { name: 'Samundri', lat: 31.0642, lng: 72.9569 },
      { name: 'Jaranwala', lat: 31.3342, lng: 73.4288 },
      { name: 'Tandlianwala', lat: 31.0336, lng: 73.1336 },
      { name: 'Gojra', lat: 31.1492, lng: 72.6836 },
      { name: 'Toba Tek Singh', lat: 30.9711, lng: 72.4828 },
      { name: 'Chak Jhumra', lat: 31.5681, lng: 73.1833 },
      { name: 'Khurrianwala', lat: 31.4972, lng: 73.2653 },
      { name: 'Lahore', lat: 31.5204, lng: 74.3587 },
    ];

    for (const p of outsideTowns) {
      assert.strictEqual(
        isLocationInServiceArea({ lat: p.lat, lng: p.lng }),
        false,
        `Expected ${p.name} to be outside urban Faisalabad polygon`,
      );
    }
  });

  test('handles exact boundary vertex / edge points cleanly (matches PostGIS ST_Covers)', () => {
    const v0 = FAISALABAD_POLYGON[0]!;
    const v1 = FAISALABAD_POLYGON[1]!;
    assert.strictEqual(isLocationInServiceArea(v0), true, 'Vertex should be covered');
    assert.strictEqual(
      isLocationInServiceArea({ lat: (v0.lat + v1.lat) / 2, lng: (v0.lng + v1.lng) / 2 }),
      true,
      'Edge midpoint should be covered',
    );
  });

  test('blocks missing, null, NaN, infinite, out-of-range, and (0,0) coordinates', () => {
    assert.strictEqual(isLocationInServiceArea(null), false);
    assert.strictEqual(isLocationInServiceArea(undefined), false);
    assert.strictEqual(isLocationInServiceArea({ lat: 0, lng: 0 }), false);
    assert.strictEqual(isLocationInServiceArea({ lat: NaN, lng: 73.08 }), false);
    assert.strictEqual(isLocationInServiceArea({ lat: 31.42, lng: Infinity }), false);
    assert.strictEqual(isLocationInServiceArea({ lat: 95, lng: 73.08 }), false);
    assert.strictEqual(isLocationInServiceArea({ lat: 31.42, lng: -185 }), false);
  });

  test('switching from outside (Chak 257 GB) to inside (UAF) re-evaluates to serviceable', () => {
    assert.strictEqual(isLocationInServiceArea({ lat: 30.8816, lng: 72.6262 }), false);
    assert.strictEqual(isLocationInServiceArea({ lat: 31.429, lng: 73.0706 }), true);
  });
});
