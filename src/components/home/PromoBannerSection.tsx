import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { BannerCarousel } from './BannerCarousel';
import { PromoBannerCarousel } from './PromoBannerCarousel';
import { Skeleton } from '../ui/Skeleton';
import { usePromoBanners } from '../../hooks/usePromoBanners';
import { BANNER_RADIUS, BANNER_SHADOW_PAD, bannerCardWidth, bannerHeight } from '../../utils/bannerLayout';

/**
 * Home promotional slot (full-width hero image banners, one fixed shape).
 *   - admin banners available            -> dynamic carousel
 *   - empty feed / error / offline / bad -> the built-in BannerCarousel (same card, bundled artwork)
 *   - first load, nothing cached         -> a placeholder of the exact banner size
 * Loads on its own; never blocks the rest of the home screen.
 */
export function PromoBannerSection() {
  const { mode, banners, autoSlide, intervalMs, fonts, fresh } = usePromoBanners();
  const { width: screenWidth } = useWindowDimensions();
  const bannerWidth = bannerCardWidth(screenWidth);

  if (mode === 'dynamic') {
    return <PromoBannerCarousel banners={banners} autoSlide={autoSlide} intervalMs={intervalMs} fonts={fonts} fresh={fresh} />;
  }
  if (mode === 'loading') {
    return (
      <View style={styles.center}>
        <Skeleton width={bannerWidth} height={bannerHeight(bannerWidth)} borderRadius={BANNER_RADIUS} />
      </View>
    );
  }
  return <BannerCarousel />;
}

const styles = StyleSheet.create({
  center: { width: '100%', alignItems: 'center', paddingVertical: BANNER_SHADOW_PAD },
});
