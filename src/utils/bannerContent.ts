/**
 * What a banner shows on top of its image, and how much of it fits the fixed card height.
 * Pure (no React Native imports) so it is unit-testable.
 *
 * Every piece of copy is optional: an admin can publish an image-only banner. When there IS copy and the
 * card is too short for all of it (small phones, big custom fonts), pieces are dropped in a fixed order —
 * subtitle, then the second headline line, then the badge, then the separate offer line — so nothing is
 * ever cut in half. The headline's first line and the button always stay.
 */
import type { PromoBanner } from '../types/banner.types';
import type { Len, ResolvedBanner } from './bannerDesign';
import { splitHeadline } from './promoBanners';

/** Minimum breathing room between the text block and the button. */
export const CTA_GAP = 8;

type BannerCopy = Pick<PromoBanner, 'title' | 'subtitle' | 'badge' | 'offerText' | 'cta'>;

/** True when the admin entered any copy or a button. False = image-only banner (no fade, no overlay). */
export function bannerHasContent(b: BannerCopy): boolean {
  return Boolean(b.title?.trim() || b.subtitle?.trim() || b.badge?.trim() || b.offerText?.trim() || b.cta);
}

export interface BannerContentFit {
  showBadge: boolean;
  headlineLines: number;
  /** The offer on its own line (when it is not highlighted inside the headline). */
  showOfferLine: boolean;
  showSubtitle: boolean;
  showCta: boolean;
}

/** A length in dp; percentages are of the card width (as React Native resolves them). */
const px = (v: Len | undefined, width: number): number =>
  v === undefined ? 0 : typeof v === 'number' ? v : (parseFloat(v) / 100) * width;

export function fitBannerContent(b: BannerCopy, d: ResolvedBanner, height: number, width = 328): BannerContentFit {
  const title = b.title?.trim() ?? '';
  const offer = b.offerText?.trim() ?? '';
  const inline = title ? splitHeadline(title, offer).inline : false;

  const fit: BannerContentFit = {
    showBadge: Boolean(b.badge?.trim()),
    headlineLines: title ? Math.max(1, d.headline.maxLines ?? 2) : 0,
    showOfferLine: Boolean(offer) && !inline,
    showSubtitle: Boolean(b.subtitle?.trim()),
    showCta: Boolean(b.cta),
  };

  const v = (box: Record<'top' | 'bottom', Len>) => px(box.top, width) + px(box.bottom, width);
  const avail = height - v(d.layout.padding);

  const need = () =>
    (fit.showBadge ? d.badge.lineHeight + v(d.badge.padding) + v(d.badge.margin) : 0) +
    (fit.headlineLines ? fit.headlineLines * d.headline.lineHeight + v(d.headline.margin) + v(d.headline.padding) : 0) +
    (fit.showOfferLine ? Math.round(d.headline.lineHeight * 0.82) + 2 : 0) +
    (fit.showSubtitle
      ? (d.subtitle.maxLines ?? 1) * d.subtitle.lineHeight + v(d.subtitle.margin) + v(d.subtitle.padding)
      : 0) +
    (fit.showCta ? d.cta.height + v(d.cta.margin) + CTA_GAP : 0);

  if (need() > avail) fit.showSubtitle = false;
  while (need() > avail && fit.headlineLines > 1) fit.headlineLines -= 1;
  if (need() > avail) fit.showBadge = false;
  if (need() > avail && title) fit.showOfferLine = false;
  return fit;
}
