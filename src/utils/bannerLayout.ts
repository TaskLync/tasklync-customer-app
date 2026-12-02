/**
 * Geometry for the home promo banner: a full-width hero image card (no text drawn on top).
 * Every banner and every carousel slide has the SAME fixed shape, so the height is known before any
 * image loads (the home screen never shifts) and the carousel never changes height while swiping.
 * Pure, so the numbers can be unit-tested.
 */

/**
 * Banner shape, width ÷ height. 2.4:1 gives a confident hero card (≈137 px tall on a 360 dp phone)
 * — tall enough for real artwork and headlines, still leaves the categories and lists above the fold.
 * Recommended upload: 1200 × 500 (or 1440 × 600). Artwork at (or near) this shape fills the card
 * edge to edge with nothing cropped; other shapes are trimmed to fill.
 */
export const BANNER_RATIO = 2.4;

/** Height bounds: never a thin strip on small windows, never a wall on tablets / landscape. */
export const MIN_BANNER_HEIGHT = 112;
export const MAX_BANNER_HEIGHT = 220;

/** Same 16 px side margins as every other home section, so the banner lines up with them. */
export const BANNER_SIDE_MARGIN = 16;
/** Narrowest card, for very small or split-screen windows. */
const MIN_CARD_WIDTH = 260;

/** Corner radius of the banner card (and its loading skeleton). */
export const BANNER_RADIUS = 20;

/** Vertical room around each card (0: the card is borderless and shadowless). */
export const BANNER_SHADOW_PAD = 0;

/**
 * Largest share of the artwork `cover` may trim (top+bottom or left+right together). Beyond this,
 * headlines, faces and logos start to disappear, so the whole image is shown instead.
 */
export const MAX_COVER_CROP = 0.12;

/** Card width for a screen width. The ONE place this is decided (section, carousel, fallback). */
export function bannerCardWidth(screenWidth: number): number {
  return Math.max(Math.round(screenWidth) - BANNER_SIDE_MARGIN * 2, MIN_CARD_WIDTH);
}

/** Card height for a card width: the fixed banner shape, within the bounds. */
export function bannerHeight(cardWidth: number): number {
  const h = Math.round(Math.max(0, cardWidth) / BANNER_RATIO);
  return Math.min(MAX_BANNER_HEIGHT, Math.max(MIN_BANNER_HEIGHT, h));
}

/** Share of the image `cover` would trim to fill a card (0 = perfect fit). */
export function coverCropFraction(imageRatio: number, cardRatio: number): number {
  if (!(imageRatio > 0) || !(cardRatio > 0)) return 0;
  return imageRatio > cardRatio ? 1 - cardRatio / imageRatio : 1 - imageRatio / cardRatio;
}

/**
 * How to place artwork in the card.
 *  - 'cover'   : close to the banner shape → fill edge to edge (tiny, invisible trim).
 *  - 'contain' : a different shape → show the WHOLE image, centred over a blurred, colour-matched
 *                backdrop of itself, so nothing (headline, logo, CTA) is ever cut off.
 * Unknown size (still loading) → 'cover', which is right for correctly sized uploads.
 */
export function bannerFitMode(
  imageWidth: number | undefined,
  imageHeight: number | undefined,
  cardWidth: number,
  cardHeight: number
): 'cover' | 'contain' {
  if (!imageWidth || !imageHeight || !cardWidth || !cardHeight) return 'cover';
  return coverCropFraction(imageWidth / imageHeight, cardWidth / cardHeight) <= MAX_COVER_CROP
    ? 'cover'
    : 'contain';
}
