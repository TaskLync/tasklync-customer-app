import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View, useWindowDimensions, type ViewToken } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Animated, {
  Extrapolation,
  interpolate,
  interpolateColor,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { useAppTheme } from '../../theme/useAppTheme';
import { useBannerAction } from '../../hooks/useBannerAction';
import { trackBannerEvent } from '../../services/banners/bannerEvents';
import { PromoBannerSlide } from './PromoBannerSlide';
import { useBannerFonts } from '../../hooks/useBannerFonts';
import type { DesignFontFamily } from '../../utils/bannerDesign';
import type { PromoBanner } from '../../types/banner.types';
import { BANNER_SHADOW_PAD, bannerCardWidth, bannerHeight } from '../../utils/bannerLayout';

interface Props {
  banners: PromoBanner[];
  autoSlide: boolean;
  intervalMs: number;
  /** Uploaded fonts the banner designs use (from the feed). */
  fonts?: DesignFontFamily[];
  /** The feed was just fetched from the server (lets unused cached fonts be pruned). */
  fresh?: boolean;
}

const NO_FONTS: DesignFontFamily[] = [];

const DOT = 6;
const DOT_ACTIVE = 18;
/** After a manual swipe, wait one extra interval before auto-sliding again. */
const RESUME_AFTER_TOUCH_MS = 1500;

/**
 * Horizontal, paged carousel of admin banners. One full-width page per banner (16 px side margins,
 * aligned with the other home sections). Every page has the SAME fixed height (utils/bannerLayout),
 * known before any image loads, so the dots and the home sections below never move.
 * Auto-slide runs only while the home screen is focused, the app is in the foreground, the customer
 * is not touching it and reduced motion is off. It rewinds to the first banner after the last.
 */
export function PromoBannerCarousel({ banners, autoSlide, intervalMs, fonts = NO_FONTS, fresh = false }: Props) {
  const { width: screenWidth } = useWindowDimensions();
  const bannerWidth = bannerCardWidth(screenWidth);
  const pageWidth = Math.max(screenWidth, bannerWidth);

  // One fixed height for every slide: known before any image loads, never changes on swipe.
  const slotHeight = bannerHeight(bannerWidth);

  const listRef = useRef<Animated.FlatList<PromoBanner>>(null);
  const scrollX = useSharedValue(0);
  const [index, setIndex] = useState(0);
  const indexRef = useRef(0);
  const [focused, setFocused] = useState(true);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [touching, setTouching] = useState(false);
  const reduceMotion = useReducedMotion();
  const onAction = useBannerAction();
  const loadedFaces = useBannerFonts(banners, fonts, fresh);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, [])
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setAppActive(s === 'active'));
    return () => sub.remove();
  }, []);

  // The feed can shrink (a campaign ended): keep the index in range.
  useEffect(() => {
    if (index >= banners.length && banners.length > 0) {
      indexRef.current = 0;
      setIndex(0);
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
    }
  }, [banners.length, index]);

  // One impression per banner actually seen (de-duplicated per day in trackBannerEvent).
  const current = banners[index];
  useEffect(() => {
    if (focused && appActive && current) trackBannerEvent(current.id, 'IMPRESSION');
  }, [focused, appActive, current]);

  const canAutoSlide = autoSlide && banners.length > 1 && focused && appActive && !touching && !reduceMotion;
  useEffect(() => {
    if (!canAutoSlide) return;
    const t = setInterval(() => {
      const next = (indexRef.current + 1) % banners.length;
      listRef.current?.scrollToOffset({ offset: next * pageWidth, animated: true });
    }, intervalMs);
    return () => clearInterval(t);
  }, [canAutoSlide, banners.length, intervalMs, pageWidth]);

  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (resumeTimer.current) clearTimeout(resumeTimer.current); }, []);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollX.value = e.contentOffset.x;
    },
  });

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 60 }).current;
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const first = viewableItems[0];
    if (first?.index != null) {
      indexRef.current = first.index;
      setIndex(first.index);
    }
  }).current;

  const renderItem = useCallback(
    ({ item }: { item: PromoBanner }) => (
      <View style={[styles.page, { width: pageWidth, height: slotHeight + BANNER_SHADOW_PAD * 2 }]}>
        <PromoBannerSlide
          banner={item}
          width={bannerWidth}
          height={slotHeight}
          onPress={onAction}
          fonts={fonts}
          loadedFaces={loadedFaces}
        />
      </View>
    ),
    [pageWidth, bannerWidth, slotHeight, onAction, fonts, loadedFaces]
  );

  return (
    <View>
      <Animated.FlatList
        ref={listRef}
        data={banners}
        keyExtractor={(b) => b.id}
        renderItem={renderItem}
        extraData={loadedFaces}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        getItemLayout={(_, i) => ({ length: pageWidth, offset: pageWidth * i, index: i })}
        onScrollBeginDrag={() => {
          if (resumeTimer.current) clearTimeout(resumeTimer.current);
          setTouching(true);
        }}
        onScrollEndDrag={() => {
          resumeTimer.current = setTimeout(() => setTouching(false), RESUME_AFTER_TOUCH_MS);
        }}
        initialNumToRender={2}
        windowSize={3}
        scrollEnabled={banners.length > 1}
        accessibilityRole="adjustable"
        accessibilityLabel={`Offers, ${index + 1} of ${banners.length}`}
      />

      {banners.length > 1 ? (
        <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {banners.map((b, i) => (
            <Dot key={b.id} i={i} scrollX={scrollX} pageWidth={pageWidth} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Dot({ i, scrollX, pageWidth }: { i: number; scrollX: SharedValue<number>; pageWidth: number }) {
  const { palette, isDark } = useAppTheme();
  const active = palette.green600;
  const inactive = isDark ? 'rgba(255,255,255,0.22)' : 'rgba(17,24,39,0.16)';
  const style = useAnimatedStyle(() => {
    const range = [(i - 1) * pageWidth, i * pageWidth, (i + 1) * pageWidth];
    return {
      width: interpolate(scrollX.value, range, [DOT, DOT_ACTIVE, DOT], Extrapolation.CLAMP),
      backgroundColor: interpolateColor(scrollX.value, range, [inactive, active, inactive]),
    };
  });
  return <Animated.View style={[styles.dot, style]} />;
}

const styles = StyleSheet.create({
  page: { alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 10, gap: 5, height: DOT },
  dot: { height: DOT, borderRadius: DOT / 2 },
});
