import { memo, useMemo, useState } from 'react';
import { View, Text, StyleSheet, Platform, Pressable, type TextStyle, type ViewStyle } from 'react-native';
import { Image, type ImageSource } from 'expo-image';
import Svg, { Path } from 'react-native-svg';

import { fontFamily } from '../../design/typography';
import { useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import type { PromoBanner } from '../../types/banner.types';
import { BANNER_RADIUS } from '../../utils/bannerLayout';
import {
  LEGACY_COLORS,
  resolveBannerDesign,
  type DesignFontFamily,
  type Len,
  type ResolvedText,
} from '../../utils/bannerDesign';
import { bannerHasContent, fitBannerContent } from '../../utils/bannerContent';
import { splitHeadline } from '../../utils/promoBanners';

/**
 * One home promo banner: a full-width hero image card (fixed shape, see utils/bannerLayout).
 *
 * Two looks, chosen by what the admin filled in:
 *   - IMAGE ONLY (no text, no button): the artwork alone, edge to edge — no border, no shadow,
 *     no gradient. The artwork carries the message.
 *   - WITH CONTENT (any of badge / headline / offer / subtitle / button): the copy sits directly on the
 *     artwork — no overlay, no fade, no border. A soft text shadow (invisible as a shape) keeps it
 *     readable on busy images. Badge, headline (offer highlighted in place), subtitle and a pill button.
 *     Admin typography (`design`) overrides the built-in look.
 * Content that cannot fit the card height is dropped in a fixed order (subtitle, then a headline line,
 * then the badge) instead of being clipped. The whole card is the tap target; the button reports CTA_CLICK.
 */

interface Props {
  banner: PromoBanner;
  width: number;
  height: number;
  onPress: (banner: PromoBanner, source: 'CLICK' | 'CTA_CLICK') => void;
  /** Bundled artwork instead of `banner.imageUrl` (the built-in banner). */
  image?: number | ImageSource | undefined;
  /** Uploaded font families the banner design may use, and which faces are loaded. */
  fonts?: DesignFontFamily[];
  loadedFaces?: ReadonlySet<string>;
  /** Screen-reader text when the banner has no copy of its own (e.g. the built-in artwork). */
  accessibilityLabel?: string;
}

const OFFER = '#4ADE80';
const NO_FONTS: DesignFontFamily[] = [];
const NO_FACES: ReadonlySet<string> = new Set();

export const PromoBannerSlide = memo(function PromoBannerSlide({
  banner,
  width,
  height,
  onPress,
  image,
  fonts = NO_FONTS,
  loadedFaces = NO_FACES,
  accessibilityLabel,
}: Props) {
  const styles = useThemedStyles(createStyles);
  const [failed, setFailed] = useState(false);
  const tappable = banner.action !== null;
  const label = [banner.badge, banner.title, banner.offerText, banner.subtitle].filter(Boolean).join('. ');
  const hasContent = bannerHasContent(banner);

  const d = useMemo(() => resolveBannerDesign(banner.design, fonts, width), [banner.design, fonts, width]);
  const fit = useMemo(() => fitBannerContent(banner, d, height, width), [banner, d, height, width]);
  const h = splitHeadline(banner.title, banner.offerText);
  const cta = banner.cta;
  const ctaColor = cta ? d.cta.color ?? (cta.style === 'brand' ? LEGACY_COLORS.ctaBrand : LEGACY_COLORS.ctaOnDark) : '';

  return (
    <Pressable
      style={({ pressed }) => [styles.card, { width, height }, pressed && tappable && styles.pressed]}
      onPress={tappable ? () => onPress(banner, 'CLICK') : undefined}
      disabled={!tappable}
      accessibilityRole={tappable ? 'link' : 'image'}
      accessibilityLabel={label || accessibilityLabel || 'Offer'}
    >
      {!failed ? (
        <Image
          source={image ?? { uri: banner.imageUrl }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          contentPosition={`${banner.imagePosition} center` as any}
          transition={Platform.select({ web: 200, default: 220 })}
          cachePolicy="memory-disk"
          recyclingKey={banner.id}
          priority={image ? 'high' : 'normal'}
          onError={() => setFailed(true)}
          accessible={false}
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.fallbackSurface]} />
      )}

      {hasContent ? (
        <>
          <View
            pointerEvents="box-none"
            style={[
              StyleSheet.absoluteFill,
              boxStyle('padding', d.layout.padding),
              { justifyContent: fit.showCta ? d.layout.justify : 'center' },
            ]}
          >
            <View
              pointerEvents="none"
              style={{ maxWidth: d.layout.textMaxWidth, alignSelf: d.layout.stretchText ? 'stretch' : 'flex-start' }}
            >
              {fit.showBadge ? (
                <View
                  style={[
                    styles.badge,
                    boxStyle('margin', d.badge.margin),
                    boxStyle('padding', d.badge.padding),
                    {
                      borderRadius: d.badge.borderRadius,
                      alignSelf: d.badge.alignSelf,
                      ...(d.badge.backgroundColor ? { backgroundColor: d.badge.backgroundColor } : null),
                    },
                  ]}
                >
                  <Text
                    style={[textStyle(d.badge, loadedFaces, false), { color: d.badge.color ?? LEGACY_COLORS.badge }]}
                    numberOfLines={1}
                  >
                    {banner.badge}
                  </Text>
                </View>
              ) : null}

              {banner.title ? (
                <Text
                  style={[textStyle(d.headline, loadedFaces), styles.legible, { color: d.headline.color ?? LEGACY_COLORS.headline }]}
                  numberOfLines={fit.headlineLines}
                >
                  {h.before}
                  {h.inline ? <Text style={styles.offerInline}>{h.highlight}</Text> : null}
                  {h.after}
                </Text>
              ) : null}

              {fit.showOfferLine ? (
                <Text
                  style={[
                    textStyle(d.headline, loadedFaces, false),
                    styles.offerLine,
                    styles.legible,
                    { fontSize: Math.round(d.headline.fontSize * 0.82), lineHeight: Math.round(d.headline.lineHeight * 0.82) },
                  ]}
                  numberOfLines={1}
                >
                  {banner.offerText}
                </Text>
              ) : null}

              {fit.showSubtitle ? (
                <Text
                  style={[textStyle(d.subtitle, loadedFaces), styles.legible, { color: d.subtitle.color ?? LEGACY_COLORS.subtitle }]}
                  numberOfLines={d.subtitle.maxLines ?? 1}
                >
                  {banner.subtitle}
                </Text>
              ) : null}
            </View>

            {fit.showCta && cta ? (
              <Pressable
                onPress={() => onPress(banner, 'CTA_CLICK')}
                accessibilityRole="button"
                accessibilityLabel={cta.label}
                hitSlop={6}
                style={({ pressed }) => [
                  styles.cta,
                  boxStyle('margin', d.cta.margin),
                  boxStyle('padding', d.cta.padding),
                  {
                    height: d.cta.height,
                    borderRadius: d.cta.borderRadius,
                    alignSelf: d.cta.alignSelf,
                    justifyContent: d.cta.justifyContent,
                    ...(d.cta.width !== undefined ? { width: d.cta.width } : { minWidth: d.cta.minWidth }),
                    backgroundColor:
                      d.cta.backgroundColor ??
                      (cta.style === 'brand' ? LEGACY_COLORS.ctaBrandBackground : LEGACY_COLORS.ctaOnDarkBackground),
                  },
                  pressed && styles.ctaPressed,
                ]}
              >
                <Text style={[textStyle(d.cta, loadedFaces, false), { color: ctaColor }]} numberOfLines={1}>
                  {cta.label}
                </Text>
                <Svg width={14} height={14} viewBox="0 0 24 24" style={styles.ctaArrow}>
                  <Path
                    d="M5 12h14M13 6l6 6-6 6"
                    stroke={ctaColor}
                    strokeWidth={2.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                </Svg>
              </Pressable>
            ) : null}
          </View>
        </>
      ) : null}
    </Pressable>
  );
});

// ─── Style helpers ────────────────────────────────────────────────────────────

type Box = Record<'top' | 'right' | 'bottom' | 'left', Len>;

function boxStyle(kind: 'margin' | 'padding', box: Box): ViewStyle {
  return {
    [`${kind}Top`]: box.top,
    [`${kind}Right`]: box.right,
    [`${kind}Bottom`]: box.bottom,
    [`${kind}Left`]: box.left,
  } as unknown as ViewStyle;
}

/** Concrete text style. `withBox` = apply the element's own margin / padding (not for text inside a pill). */
function textStyle(t: ResolvedText, loaded: ReadonlySet<string>, withBox = true): TextStyle {
  const face = t.font.custom && !loaded.has(t.font.custom.variantId) ? t.font.fallbackFace : t.font.face;
  return {
    fontFamily: face,
    fontSize: t.fontSize,
    lineHeight: t.lineHeight,
    letterSpacing: t.letterSpacing,
    textTransform: t.textTransform,
    ...(t.textAlign ? { textAlign: t.textAlign } : null),
    ...(t.font.synthItalic ? { fontStyle: 'italic' as const } : null),
    ...(withBox ? { ...boxStyle('margin', t.margin), ...boxStyle('padding', t.padding) } : null),
    ...(withBox && t.maxWidth !== undefined ? { maxWidth: t.maxWidth } : null),
  } as TextStyle;
}

const createStyles = (_theme: AppTheme) =>
  StyleSheet.create({
    // Clean, borderless card: no border, no shadow, no gray fill — the artwork, rounded.
    card: {
      borderRadius: BANNER_RADIUS,
      overflow: 'hidden',
      backgroundColor: 'transparent',
    },
    pressed: { transform: [{ scale: 0.98 }] },
    // Broken image: deep brand green, so any copy on top stays readable and the card is never empty.
    fallbackSurface: { backgroundColor: '#0E3B26' },
    badge: { backgroundColor: LEGACY_COLORS.badgeBackground },
    // Readability without an overlay: a soft, wide shadow behind the glyphs only.
    legible: {
      textShadowColor: 'rgba(0,0,0,0.45)',
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 6,
    },
    offerInline: { color: OFFER },
    offerLine: { color: OFFER, marginTop: 2, fontFamily: fontFamily.poppins.bold },
    cta: {
      flexDirection: 'row',
      alignItems: 'center',
      ...Platform.select({
        ios: { shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
        android: { elevation: 2 },
        default: {},
      }),
    },
    ctaPressed: { transform: [{ scale: 0.96 }], opacity: 0.92 },
    ctaArrow: { marginLeft: 6 },
  });
