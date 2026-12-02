import { test, describe } from 'node:test';
import assert from 'node:assert';
import {
  isSafeExternalUrl,
  liveBanners,
  parseBanner,
  parseBannerFeed,
  pktDay,
  resolveBannerTarget,
  splitHeadline,
} from '../../src/utils/promoBanners.ts';

const ID = '33333333-3333-4333-8333-333333333333';
const ID2 = '44444444-4444-4444-8444-444444444444';
const NOW = Date.parse('2026-11-21T10:00:00Z');

const raw = (over: Record<string, unknown> = {}) => ({
  id: ID,
  title: 'Get 10% Off on Your First Booking',
  subtitle: 'Quality service, right at your doorstep.',
  badge: 'SPECIAL OFFER',
  offer_text: '10% Off',
  image_url: 'https://res.cloudinary.com/tl/image/upload/b.jpg',
  image_position: 'RIGHT',
  expires_at: null,
  action: { type: 'EXPLORE', params: {} },
  cta: { label: 'Book Now', style: 'ON_DARK' },
  ...over,
});

describe('banner feed parsing (fallback decisions)', () => {
  test('a valid feed yields banners and carousel settings', () => {
    const feed = parseBannerFeed({ carousel: { auto_slide: true, interval_ms: 4000 }, banners: [raw()] }, NOW);
    assert.strictEqual(feed.banners.length, 1);
    assert.strictEqual(feed.intervalMs, 4000);
    assert.deepStrictEqual(feed.banners[0].cta, { label: 'Book Now', style: 'onDark' });
    assert.strictEqual(feed.banners[0].imagePosition, 'right');
  });

  test('empty, null or garbage payloads yield no banners (built-in banner shows)', () => {
    for (const data of [null, undefined, 'oops', 42, {}, { banners: null }, { banners: 'x' }, { banners: [] }]) {
      assert.strictEqual(parseBannerFeed(data, NOW).banners.length, 0);
    }
  });

  test('invalid entries are skipped, valid ones kept', () => {
    const feed = parseBannerFeed({
      banners: [
        raw({ id: 'not-a-uuid' }),
        raw({ image_url: null }),
        raw({ image_url: 'http://insecure/b.jpg' }),
        null,
        raw({ id: ID2 }),
        raw({ id: ID2 }), // duplicate
      ],
    }, NOW);
    assert.deepStrictEqual(feed.banners.map((b) => b.id), [ID2]);
  });

  test('expired banners (e.g. from the cache) are dropped', () => {
    assert.strictEqual(parseBanner(raw({ expires_at: '2026-11-21T09:59:00Z' }), NOW), null);
    const b = parseBanner(raw({ expires_at: '2026-11-21T10:05:00Z' }), NOW)!;
    assert.strictEqual(liveBanners([b], NOW).length, 1);
    assert.strictEqual(liveBanners([b], Date.parse('2026-11-21T10:06:00Z')).length, 0);
  });

  test('interval is clamped and auto-slide defaults on', () => {
    assert.strictEqual(parseBannerFeed({ carousel: { interval_ms: 50 }, banners: [] }).intervalMs, 2000);
    assert.strictEqual(parseBannerFeed({ carousel: { interval_ms: 99999 }, banners: [] }).intervalMs, 15000);
    assert.strictEqual(parseBannerFeed({ banners: [] }).autoSlide, true);
    assert.strictEqual(parseBannerFeed({ carousel: { auto_slide: false }, banners: [] }).autoSlide, false);
  });

  test('a button is never shown without a working destination', () => {
    const b = parseBanner(raw({ action: { type: 'LAUNCH_MISSILES', params: {} } }), NOW)!;
    assert.strictEqual(b.action, null);
    assert.strictEqual(b.cta, null);
    const noCta = parseBanner(raw({ cta: null }), NOW)!;
    assert.ok(noCta.action);
    assert.strictEqual(noCta.cta, null);
  });
});

describe('CTA navigation', () => {
  test('maps every destination to a fixed route', () => {
    assert.deepStrictEqual(resolveBannerTarget({ type: 'HOME', params: {} }), { kind: 'route', href: '/(tabs)' });
    assert.deepStrictEqual(resolveBannerTarget({ type: 'EXPLORE', params: {} }), { kind: 'route', href: '/(tabs)/explore' });
    assert.deepStrictEqual(resolveBannerTarget({ type: 'CATEGORIES', params: {} }), { kind: 'route', href: '/category' });
    assert.deepStrictEqual(resolveBannerTarget({ type: 'CATEGORY', params: { category_id: 'plumbing' } }), {
      kind: 'route', href: { pathname: '/category/[id]', params: { id: 'plumbing' } },
    });
    assert.deepStrictEqual(resolveBannerTarget({ type: 'WORKER', params: { worker_id: ID } }), {
      kind: 'route', href: { pathname: '/worker/[id]', params: { id: ID } },
    });
    assert.deepStrictEqual(resolveBannerTarget({ type: 'COMPANY', params: { worker_id: ID } }), {
      kind: 'route', href: { pathname: '/company/[id]', params: { id: ID } },
    });
    assert.deepStrictEqual(resolveBannerTarget({ type: 'COMPANIES', params: {} }), { kind: 'route', href: '/company' });
    assert.deepStrictEqual(resolveBannerTarget({ type: 'CUSTOM_REQUEST', params: {} }), { kind: 'route', href: '/custom-request/new' });
    assert.deepStrictEqual(resolveBannerTarget({ type: 'EXTERNAL_URL', params: { url: 'https://tasklync.pk/eid' } }), {
      kind: 'external', url: 'https://tasklync.pk/eid',
    });
  });

  test('bad or missing parameters are unavailable, never a guessed route', () => {
    const cases: unknown[] = [
      null,
      { type: 'CATEGORY', params: {} },
      { type: 'CATEGORY', params: { category_id: '../../admin' } },
      { type: 'WORKER', params: { worker_id: '123' } },
      { type: 'EXTERNAL_URL', params: { url: 'javascript:alert(1)' } },
      { type: 'EXTERNAL_URL', params: { url: 'http://tasklync.pk' } },
      { type: 'ROUTE', params: { path: '/profile/settings' } },
    ];
    for (const c of cases) assert.deepStrictEqual(resolveBannerTarget(c as any), { kind: 'unavailable' });
  });

  test('external links: https only, no credentials', () => {
    assert.strictEqual(isSafeExternalUrl('https://tasklync.pk/offers'), true);
    assert.strictEqual(isSafeExternalUrl('https://user:pw@tasklync.pk'), false);
    assert.strictEqual(isSafeExternalUrl('tasklync://home'), false);
    assert.strictEqual(isSafeExternalUrl('data:text/html,hi'), false);
  });
});

describe('presentation helpers', () => {
  test('offer text is highlighted inside the headline when present', () => {
    const h = splitHeadline('Get 10% Off on Your First Booking', '10% off');
    assert.strictEqual(h.inline, true);
    assert.strictEqual(h.highlight, '10% Off');
    assert.strictEqual(splitHeadline('Eid deals', 'Rs. 500 off').inline, false);
  });

  test('analytics day follows Karachi time', () => {
    assert.strictEqual(pktDay(Date.parse('2026-11-21T18:59:00Z')), '2026-11-21');
    assert.strictEqual(pktDay(Date.parse('2026-11-21T19:00:00Z')), '2026-11-22');
  });
});
