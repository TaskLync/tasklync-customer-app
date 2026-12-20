import { test, describe } from 'node:test';
import assert from 'node:assert';
import { reconcilePlaceIdentity } from '../../src/utils/placeIdentity.ts';
import type { ReverseGeocodeResult } from '../../src/types/address.types.ts';

const BASE_HALL: ReverseGeocodeResult = {
  lat: 31.430,
  lng: 73.070,
  name: 'North Residence Hall',
  place_id: 'place_north_hall',
  address_line: 'North Residence Hall, Campus Road, Faisalabad',
  formatted_address: 'North Residence Hall, Campus Road, Faisalabad, Punjab, Pakistan',
  street: 'Campus Road',
  city: 'Faisalabad',
  region: 'Punjab',
  country: 'Pakistan',
  source: 'google',
  tier: 'place',
  confidence: 'high',
};

const CITY_FALLBACK = (lat: number, lng: number): ReverseGeocodeResult => ({
  lat,
  lng,
  address_line: 'Faisalabad, Punjab',
  formatted_address: 'Faisalabad, Punjab, Pakistan',
  city: 'Faisalabad',
  region: 'Punjab',
  country: 'Pakistan',
  source: 'google',
  tier: 'city',
  confidence: 'low',
});

describe('reconcilePlaceIdentity', () => {
  test('retains verified building on slight move (20 m) when incoming is city-only, keeping NEW exact pin coords', () => {
    const movedLat = BASE_HALL.lat + 20 / 111_320;
    const out = reconcilePlaceIdentity(BASE_HALL, CITY_FALLBACK(movedLat, BASE_HALL.lng), {
      lat: movedLat,
      lng: BASE_HALL.lng,
    });
    assert.strictEqual(out.retainedIdentity, true);
    assert.strictEqual(out.result.name, 'North Residence Hall');
    assert.strictEqual(out.result.place_id, 'place_north_hall');
    assert.strictEqual(out.result.confidence, 'medium');
    assert.strictEqual(out.result.lat, movedLat);
    assert.strictEqual(out.result.lng, BASE_HALL.lng);
    // Anchored to ORIGINAL verified coordinate (never chained)
    assert.strictEqual(out.nextVerified?.lat, BASE_HALL.lat);
  });

  test('switches immediately to a different building even 15 m away', () => {
    const movedLat = BASE_HALL.lat + 15 / 111_320;
    const otherBuilding: ReverseGeocodeResult = {
      ...BASE_HALL,
      lat: movedLat,
      name: 'South Academic Wing',
      place_id: 'place_south_wing',
      address_line: 'South Academic Wing, Campus Road, Faisalabad',
    };
    const out = reconcilePlaceIdentity(BASE_HALL, otherBuilding, {
      lat: movedLat,
      lng: BASE_HALL.lng,
    });
    assert.strictEqual(out.retainedIdentity, false);
    assert.strictEqual(out.result.name, 'South Academic Wing');
    assert.strictEqual(out.result.place_id, 'place_south_wing');
  });

  test('switches immediately to a verified street when moving onto a road', () => {
    const movedLat = BASE_HALL.lat + 18 / 111_320;
    const road: ReverseGeocodeResult = {
      lat: movedLat,
      lng: BASE_HALL.lng,
      street: 'Main Arterial Road',
      address_line: 'Main Arterial Road, Faisalabad',
      formatted_address: 'Main Arterial Road, Faisalabad, Punjab, Pakistan',
      city: 'Faisalabad',
      region: 'Punjab',
      country: 'Pakistan',
      source: 'google',
      tier: 'street',
      confidence: 'medium',
    };
    const out = reconcilePlaceIdentity(BASE_HALL, road, { lat: movedLat, lng: BASE_HALL.lng });
    assert.strictEqual(out.retainedIdentity, false);
    assert.strictEqual(out.result.tier, 'street');
    assert.strictEqual(out.nextVerified, null);
  });

  test('drops building identity honestly when moving beyond 45 m with only city-level fallback', () => {
    const farLat = BASE_HALL.lat + 60 / 111_320;
    const out = reconcilePlaceIdentity(BASE_HALL, CITY_FALLBACK(farLat, BASE_HALL.lng), {
      lat: farLat,
      lng: BASE_HALL.lng,
    });
    assert.strictEqual(out.retainedIdentity, false);
    assert.strictEqual(out.result.tier, 'city');
    assert.strictEqual(out.nextVerified, null);
  });
});
