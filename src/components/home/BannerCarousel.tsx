import { useCallback } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';

import { PromoBannerSlide } from './PromoBannerSlide';
import { BANNER_SHADOW_PAD, bannerCardWidth, bannerHeight } from '../../utils/bannerLayout';
import type { PromoBanner } from '../../types/banner.types';

/**
 * Bundled banner artwork: a handyman at work in a home, "Your Home Our Priority".
 * 1600 x 533 (3:1). Fills the 2.4:1 card (scene is centred, so it stays in view).
 */
const HERO_ART = require('../../../assets/images/hero-images/hero-image.jpeg');

/**
 * Built-in banner, shown when no admin campaign is live (empty feed, error, offline). Same
 * hero image card as admin banners. Image only: the artwork carries its own message, so no copy is
 * drawn on top; the screen-reader label is passed separately.
 */
const BUILT_IN_BANNER: PromoBanner = {
  id: 'built-in-home-banner',
  badge: null,
  title: '',
  offerText: null,
  subtitle: null,
  imageUrl: '',
  imagePosition: 'center',
  expiresAt: null,
  action: { type: 'EXPLORE', params: {} },
  cta: null,
  design: null,
};

export const BannerCarousel = () => {
  const router = useRouter();
  const { width: screenWidth } = useWindowDimensions();
  // Same width as the admin carousel (utils/bannerLayout).
  const bannerWidth = bannerCardWidth(screenWidth);

  // Not an admin banner: navigate directly, never report analytics for a made-up banner id.
  const handlePress = useCallback(() => {
    router.push('/(tabs)/explore' as any);
  }, [router]);

  return (
    <View style={styles.container}>
      <PromoBannerSlide
        banner={BUILT_IN_BANNER}
        width={bannerWidth}
        height={bannerHeight(bannerWidth)}
        onPress={handlePress}
        image={HERO_ART}
        accessibilityLabel="Your home, our priority. Book trusted home-service professionals"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    paddingVertical: BANNER_SHADOW_PAD,
  },
});
