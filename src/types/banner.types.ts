/** Admin-managed promotional banners (GET /banners/active). Server decides visibility; the app only renders. */
import type { BannerDesign, DesignFontFamily } from '../utils/bannerDesign';

export type BannerActionType =
  | 'HOME'
  | 'EXPLORE'
  | 'CATEGORIES'
  | 'CATEGORY'
  | 'WORKER'
  | 'COMPANY'
  | 'COMPANIES'
  | 'CUSTOM_REQUEST'
  | 'EXTERNAL_URL';

export interface BannerAction {
  type: BannerActionType;
  params: Record<string, string>;
}

export interface PromoBanner {
  id: string;
  title: string;
  subtitle: string | null;
  badge: string | null;
  offerText: string | null;
  imageUrl: string;
  imagePosition: 'left' | 'center' | 'right';
  expiresAt: string | null;
  /** Where a tap on the banner (or its button) goes. null = informational banner. */
  action: BannerAction | null;
  cta: { label: string; style: 'onDark' | 'brand' } | null;
  /** Admin typography / spacing overrides. null = the built-in look (every banner made before this existed). */
  design: BannerDesign | null;
}

export interface PromoBannerFeed {
  autoSlide: boolean;
  intervalMs: number;
  banners: PromoBanner[];
  /** Font families the banners use (built-in or uploaded). A missing family = the built-in fallback face. */
  fonts: DesignFontFamily[];
}

export type BannerEventType = 'IMPRESSION' | 'CLICK' | 'CTA_CLICK';
