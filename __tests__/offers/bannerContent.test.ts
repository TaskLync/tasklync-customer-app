import { test, describe } from 'node:test';
import assert from 'node:assert';
import { bannerHasContent, fitBannerContent } from '../../src/utils/bannerContent.ts';
import { resolveBannerDesign } from '../../src/utils/bannerDesign.ts';
import { bannerCardWidth, bannerHeight } from '../../src/utils/bannerLayout.ts';
import { parseBanner } from '../../src/utils/promoBanners.ts';

const ID = '11111111-1111-4111-8111-111111111111';
const CTA = { label: 'Book Now', style: 'onDark' as const };
const empty = { title: '', subtitle: null, badge: null, offerText: null, cta: null };
const full = {
  title: 'Get 10% Off on Your First Booking',
  subtitle: 'Quality service, right at your doorstep.',
  badge: 'SPECIAL OFFER',
  offerText: '10% Off',
  cta: CTA,
};

describe('every piece of banner copy is optional', () => {
  test('image-only banner has no content (no fade, no overlay)', () => {
    assert.strictEqual(bannerHasContent(empty), false);
    assert.strictEqual(bannerHasContent({ ...empty, title: '   ' }), false);
  });

  test('any single piece counts as content', () => {
    assert.ok(bannerHasContent({ ...empty, title: 'Eid offer' }));
    assert.ok(bannerHasContent({ ...empty, badge: 'NEW' }));
    assert.ok(bannerHasContent({ ...empty, cta: CTA }));
  });

  test('the feed keeps a banner with no headline (image-only)', () => {
    const b = parseBanner({ id: ID, image_url: 'https://res.cloudinary.com/tl/image/upload/a.jpg', title: null });
    assert.ok(b);
    assert.strictEqual(b!.title, '');
  });
});

describe('content fits the card instead of being clipped', () => {
  const d = resolveBannerDesign(null, [], 328);

  test('everything fits on a large phone', () => {
    const w = bannerCardWidth(428);
    const fit = fitBannerContent(full, resolveBannerDesign(null, [], w), bannerHeight(w), w);
    assert.strictEqual(fit.showCta, true);
    assert.strictEqual(fit.showBadge, true);
    assert.ok(fit.headlineLines >= 1);
  });

  test('on a small card the subtitle goes first, the headline and button always stay', () => {
    const fit = fitBannerContent(full, d, 112, 288);
    assert.strictEqual(fit.showSubtitle, false);
    assert.strictEqual(fit.showCta, true);
    assert.ok(fit.headlineLines >= 1);
  });

  test('offer inside the headline is highlighted in place, not repeated', () => {
    assert.strictEqual(fitBannerContent(full, d, 200, 328).showOfferLine, false);
    assert.strictEqual(fitBannerContent({ ...full, offerText: 'Rs. 500 off' }, d, 200, 328).showOfferLine, true);
  });

  test('no button: nothing reserved for it', () => {
    assert.strictEqual(fitBannerContent({ ...full, cta: null }, d, 137, 328).showCta, false);
  });
});
