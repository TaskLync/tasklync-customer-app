import { test, describe } from 'node:test';
import assert from 'node:assert';
import {
  BANNER_RATIO,
  BANNER_SIDE_MARGIN,
  MIN_BANNER_HEIGHT,
  MAX_BANNER_HEIGHT,
  MAX_COVER_CROP,
  bannerCardWidth,
  bannerHeight,
  bannerFitMode,
  coverCropFraction,
} from '../../src/utils/bannerLayout.ts';

// Common Android / iOS screen widths (dp), small phone → large phone.
const PHONES = [320, 360, 375, 393, 412, 428];

describe('bannerCardWidth: full width, aligned with the other home sections', () => {
  test('16 px margins on both sides, like every other home section', () => {
    assert.equal(BANNER_SIDE_MARGIN, 16);
    for (const s of PHONES) assert.equal(bannerCardWidth(s), s - 32, `screen ${s}`);
  });

  test('never wider than the screen, never too small', () => {
    for (const s of PHONES) assert.ok(bannerCardWidth(s) < s);
    assert.ok(bannerCardWidth(240) >= 260);
  });
});

describe('bannerHeight: hero card, one fixed shape', () => {
  test('about 137 px on a typical 360 dp phone (was a thin 86 px strip)', () => {
    assert.equal(bannerHeight(bannerCardWidth(360)), 137);
  });

  test('every phone keeps the 2.4:1 banner shape, so artwork looks the same everywhere', () => {
    for (const s of PHONES) {
      const w = bannerCardWidth(s);
      const h = bannerHeight(w);
      assert.ok(Math.abs(w / h - BANNER_RATIO) < 0.05, `screen ${s}: ${w}x${h}`);
      assert.ok(h >= 120 && h <= 170, `screen ${s}: ${h} px`);
    }
  });

  test('height depends only on width: known before any image loads (no layout shift)', () => {
    assert.equal(bannerHeight(328), bannerHeight(328));
    assert.equal(typeof bannerHeight(328), 'number');
  });

  test('tablets / landscape are capped; tiny windows never become a thin strip', () => {
    assert.equal(bannerHeight(bannerCardWidth(800)), MAX_BANNER_HEIGHT);
    assert.equal(bannerHeight(200), MIN_BANNER_HEIGHT);
  });
});

describe('bannerFitMode: artwork always fits, nothing important is cropped', () => {
  const w = bannerCardWidth(360);
  const h = bannerHeight(w);

  test('artwork at the recommended shape (1200x500) fills edge to edge', () => {
    assert.equal(bannerFitMode(1200, 500, w, h), 'cover');
  });

  test('slightly off-shape artwork still fills (trim stays under the limit)', () => {
    assert.equal(bannerFitMode(1200, 540, w, h), 'cover');
    assert.ok(coverCropFraction(1200 / 540, w / h) <= MAX_COVER_CROP);
  });

  test('very different shapes are shown whole (3:1 strip, 16:9, square, portrait)', () => {
    for (const [iw, ih] of [[1600, 533], [1920, 1080], [1000, 1000], [800, 1200]]) {
      assert.equal(bannerFitMode(iw, ih, w, h), 'contain', `${iw}x${ih}`);
    }
  });

  test('unknown size (still loading) defaults to cover', () => {
    assert.equal(bannerFitMode(undefined, undefined, w, h), 'cover');
  });
});
