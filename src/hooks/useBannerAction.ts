import { useCallback, useRef } from 'react';
import { useRouter } from 'expo-router';
import { openBrowserAsync, WebBrowserPresentationStyle } from 'expo-web-browser';
import { useToast } from '../providers/ToastProvider';
import { resolveBannerTarget } from '../utils/promoBanners';
import { trackBannerEvent } from '../services/banners/bannerEvents';
import type { PromoBanner } from '../types/banner.types';

const LOCK_MS = 800;
const UNAVAILABLE = 'This offer is no longer available. Pull down to refresh.';

/**
 * The single, type-safe handler for every banner tap. Destinations come only from
 * resolveBannerTarget (fixed routes); a link opens in the in-app browser; anything unknown or
 * unavailable shows a calm message instead of navigating.
 */
export function useBannerAction() {
  const router = useRouter();
  const { showToast } = useToast();
  const locked = useRef(false);

  return useCallback(
    async (banner: PromoBanner, source: 'CLICK' | 'CTA_CLICK') => {
      if (locked.current) return;
      locked.current = true;
      setTimeout(() => { locked.current = false; }, LOCK_MS);

      const target = resolveBannerTarget(banner.action);
      if (target.kind === 'unavailable') {
        // Informational banners (no destination) simply do nothing on tap.
        if (banner.action) showToast({ message: UNAVAILABLE, variant: 'info' });
        return;
      }
      trackBannerEvent(banner.id, source);
      try {
        if (target.kind === 'external') {
          await openBrowserAsync(target.url, { presentationStyle: WebBrowserPresentationStyle.AUTOMATIC });
        } else {
          router.push(target.href as any);
        }
      } catch {
        showToast({ message: UNAVAILABLE, variant: 'info' });
      }
    },
    [router, showToast]
  );
}
