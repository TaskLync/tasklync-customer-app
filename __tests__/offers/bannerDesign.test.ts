import { test, describe } from 'node:test';
import assert from 'node:assert';
import { parseBanner, parseBannerFeed, parseDesign, parseFonts } from '../../src/utils/promoBanners.ts';
import { BUNDLED_FAMILY, customFaceName, resolveBannerDesign } from '../../src/utils/bannerDesign.ts';

const ID = '33333333-3333-4333-8333-333333333333';
const FAMILY = '44444444-4444-4444-8444-444444444444';
const V700 = '66666666-6666-4666-8666-666666666666';
const NOW = Date.parse('2026-11-21T10:00:00Z');

const banner = (over: Record<string, unknown> = {}) => ({
  id: ID, title: 'Eid offer', image_url: 'https://res.cloudinary.com/tl/image/upload/a.jpg', image_position: 'RIGHT',
  action: { type: 'HOME', params: {} }, cta: { label: 'Book now', style: 'ON_DARK' }, ...over,
});

const customFont = {
  id: FAMILY, name: 'Brand Sans', source: 'CUSTOM',
  variants: [{ id: V700, weight: 700, style: 'normal', format: 'ttf', url: 'https://res.cloudinary.com/tl/raw/upload/b.ttf', app_font_name: null }],
};

describe('feed parsing: designs and fonts', () => {
  test('a banner without a design (every existing banner) keeps design = null', () => {
    assert.strictEqual(parseBanner(banner(), NOW)?.design, null);
    assert.strictEqual(parseBanner(banner({ design: null }), NOW)?.design, null);
  });

  test('a valid design is kept as sent', () => {
    const design = { headline: { font_family_id: FAMILY, font_size: 26, margin: { top: 12, bottom: 8 } } };
    assert.deepStrictEqual(parseBanner(banner({ design }), NOW)?.design, design);
  });

  test('bad values are dropped instead of reaching the renderer; the banner still shows', () => {
    const d = parseDesign({
      headline: { font_size: 1e9, color: 'red; url(x)', margin: { top: Number.NaN, left: 4 } },
      cta: ['not', 'an', 'object'],
    });
    assert.deepStrictEqual(d, { headline: { margin: { left: 4 } } });
    assert.strictEqual(parseDesign('<script>'), null);
    assert.strictEqual(parseDesign({ headline: { font_size: 'x'.repeat(9000) } }), null);
    assert.ok(parseBanner(banner({ design: 'garbage' }), NOW));
  });

  test('fonts: keeps bundled and https ttf/otf faces only (never WOFF)', () => {
    const fonts = parseFonts([
      customFont,
      { id: FAMILY.replace('4444-8', '4444-9'), name: 'Web only', variants: [{ id: V700, weight: 400, format: 'woff2', url: 'https://x/a.woff2' }] },
      { id: FAMILY.replace('44444444-', '55555555-'), name: 'Plain http', variants: [{ id: V700, weight: 400, format: 'ttf', url: 'http://x/a.ttf' }] },
      { id: BUNDLED_FAMILY.inter, name: 'Inter', source: 'BUNDLED', variants: [{ id: ID, weight: 500, style: 'normal', app_font_name: 'Inter-Medium' }] },
      'nonsense',
    ]);
    assert.deepStrictEqual(fonts.map((f) => f.name), ['Brand Sans', 'Inter']);
    assert.strictEqual(fonts[0].variants[0].url, customFont.variants[0].url);
    assert.strictEqual(fonts[1].variants[0].appFontName, 'Inter-Medium');
  });

  test('a feed without fonts (older backend / cached) parses with an empty list', () => {
    assert.deepStrictEqual(parseBannerFeed({ banners: [banner()] }, NOW).fonts, []);
  });
});

describe('design resolver (twin of the admin preview)', () => {
  test('no design = the built-in banner values', () => {
    const r = resolveBannerDesign(null, [], 328);
    assert.strictEqual(r.headline.font.face, 'Poppins-Bold');
    assert.strictEqual(r.headline.fontSize, 16);
    assert.strictEqual(r.headline.lineHeight, 21);
    assert.strictEqual(r.subtitle.font.face, 'PlusJakartaSans-Medium');
    assert.strictEqual(r.cta.height, 36);
    assert.strictEqual(r.layout.textMaxWidth, 203);
    assert.deepStrictEqual(r.customFonts, []);
  });

  test('an uploaded face is requested for loading and has a bundled fallback', () => {
    const fonts = parseFonts([customFont]);
    const r = resolveBannerDesign({ cta: { font_family_id: FAMILY, padding: { left: 24, right: 24 } } }, fonts, 328);
    assert.strictEqual(r.cta.font.face, customFaceName(V700));
    assert.strictEqual(r.cta.font.fallbackFace, 'Poppins-SemiBold');
    assert.deepStrictEqual(r.customFonts.map((f) => f.variantId), [V700]);
    assert.deepStrictEqual(r.cta.padding, { top: 0, right: 24, bottom: 0, left: 24 });
  });

  test('a font that is no longer in the feed falls back to the built-in face', () => {
    const r = resolveBannerDesign({ headline: { font_family_id: FAMILY, font_weight: 500 } }, [], 328);
    assert.strictEqual(r.headline.font.face, 'Poppins-Medium');
    assert.strictEqual(r.headline.font.custom, null);
  });

  test('percent values pass straight through to React Native', () => {
    const r = resolveBannerDesign({ layout: { text_max_width: { value: 70, unit: '%' } }, cta: { width: { value: 50, unit: '%' } } }, [], 328);
    assert.strictEqual(r.layout.textMaxWidth, '70%');
    assert.strictEqual(r.cta.width, '50%');
    assert.strictEqual(r.cta.minWidth, undefined);
  });
});
