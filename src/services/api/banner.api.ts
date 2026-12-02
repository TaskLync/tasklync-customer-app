import { apiClient } from './client';
import { unwrapEnvelope } from '../../utils/offers';
import { parseBannerFeed } from '../../utils/promoBanners';
import type { BannerEventType, PromoBannerFeed } from '../../types/banner.types';

/** Short: the home screen must never wait long for a banner. On timeout the built-in banner shows. */
const BANNER_TIMEOUT_MS = 6000;

/**
 * Promotional banners. booking-service owns them; the gateway routes /banners to it.
 * GET /banners/active is public (no session needed); /banners/events needs a signed-in customer.
 */
export const bannerApi = {
  getActive: async (signal?: AbortSignal): Promise<PromoBannerFeed> => {
    const response = await apiClient.get('/banners/active', {
      params: { placement: 'HOME_CAROUSEL' },
      timeout: BANNER_TIMEOUT_MS,
      ...(signal ? { signal } : {}),
    });
    return parseBannerFeed(unwrapEnvelope<unknown>(response.data));
  },

  sendEvents: async (events: { banner_id: string; type: BannerEventType }[]): Promise<void> => {
    await apiClient.post('/banners/events', { events }, { timeout: 10000 });
  },
};
