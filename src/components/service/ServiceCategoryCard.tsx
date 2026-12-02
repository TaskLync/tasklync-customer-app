import React, { useEffect, useState } from 'react';
import { StyleSheet, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
} from 'react-native-reanimated';
import { Image } from 'expo-image';
import { Text } from '../ui/Text/Text';
import { Category } from '../../types/category.types';
import { fontFamily } from '../../design/typography';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

interface ServiceCategoryCardProps {
  category: Category;
  index?: number;
  /** Allocated slot width; tile and label are centred inside it. Defaults to the original 76. */
  width?: number | undefined;
  /** Square tile size. Defaults to 68. */
  tileSize?: number | undefined;
  iconSize?: number | undefined;
  tileRadius?: number | undefined;
}

/** Large system font sizes may grow the label this much before it shrinks to fit its slot. */
const LABEL_MAX_FONT_SCALE = 1.3;

interface CategoryStyleConfig {
  bg: string;
  /** Bundled artwork for the launch categories. Categories added later from the admin panel use their icon_url. */
  iconSource?: any;
  /** Accent for the letter mark shown when a category has no usable icon. */
  fg?: string;
  /** Single-colour (black) artwork: tinted white in dark mode. Multi-colour icons are never tinted. */
  monochrome?: boolean;
  displayName?: string;
}

const createCategoryStyles = ({ colors, palette, isDark }: AppTheme) => ({ map: {
  electrician: {
    bg: palette.amber100,
    iconSource: require('../../../assets/icons/categories/electrician.svg'),
    displayName: 'Electrician',
  },
  plumber: {
    bg: palette.blue100,
    iconSource: require('../../../assets/icons/categories/plumber.svg'),
    monochrome: true,
    displayName: 'Plumber',
  },
  carpenter: {
    bg: palette.orange100,
    iconSource: require('../../../assets/icons/categories/carpenter.svg'),
    monochrome: true,
    displayName: 'Carpenter',
  },
  painter: {
    bg: palette.purple100,
    iconSource: require('../../../assets/icons/categories/painter.svg'),
    monochrome: true,
    displayName: 'Painter',
  },
  cleaning: {
    // Dark: deep green tint, same tier as the amber/blue/sky 100 backgrounds. Light keeps the original.
    bg: isDark ? palette.green100 : colors.primaryLight,
    iconSource: require('../../../assets/icons/categories/cleaning.svg'),
    monochrome: true,
    displayName: 'Cleaner',
  },
  cleaner: {
    // Dark: deep green tint, same tier as the amber/blue/sky 100 backgrounds. Light keeps the original.
    bg: isDark ? palette.green100 : colors.primaryLight,
    iconSource: require('../../../assets/icons/categories/cleaning.svg'),
    monochrome: true,
    displayName: 'Cleaner',
  },
  ac_repair: {
    bg: palette.sky100,
    iconSource: require('../../../assets/icons/categories/air-conditioner.svg'),
    displayName: 'AC Repair',
  },
} as Record<string, CategoryStyleConfig>,
  /**
   * Tile tones for categories created from the admin panel. Same tier as the launch categories (the *100
   * backgrounds, *700 accents), picked deterministically from the category id, so a new category gets a stable
   * colour that sits naturally beside the others in both themes.
   */
  tones: [
    { bg: palette.amber100, fg: palette.amber700 },
    { bg: palette.blue100, fg: palette.blue700 },
    { bg: palette.orange100, fg: palette.orange700 },
    { bg: palette.purple100, fg: palette.purple700 },
    { bg: isDark ? palette.green100 : colors.primaryLight, fg: palette.green700 },
    { bg: palette.sky100, fg: palette.sky700 },
  ] as Array<{ bg: string; fg: string }>,
});

/** Admin ids are slugs ("ac-repair"); the bundled map uses snake_case keys. */
const normalizeKey = (id: string) => id.trim().toLowerCase().replace(/[\s-]+/g, '_');

/** Small stable string hash (djb2): same category, same tone, on every device and launch. */
function hashString(value: string): number {
  let h = 5381;
  for (let i = 0; i < value.length; i++) h = ((h << 5) + h + value.charCodeAt(i)) | 0;
  return Math.abs(h);
}

const isRemoteIcon = (url: string | null | undefined): url is string =>
  typeof url === 'string' && /^https?:\/\//i.test(url.trim());

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const ServiceCategoryCard: React.FC<ServiceCategoryCardProps> = ({
  category,
  width = 76,
  tileSize = 68,
  iconSize = 32,
  tileRadius = 20,
}) => {
  const { isDark, colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const categoryStyles = useThemedStyles(createCategoryStyles);
  const scale = useSharedValue(1);

  const handlePressIn = () => {
    scale.value = withSpring(0.95, { stiffness: 400, damping: 20 });
  };

  const handlePressOut = () => {
    scale.value = withSpring(1, { stiffness: 300, damping: 15 });
  };

  const handlePress = () => {
    router.push(('/category/' + category.id) as any);
  };

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const known = categoryStyles.map[normalizeKey(category.id)];
  const tone = categoryStyles.tones[hashString(category.id) % categoryStyles.tones.length]!;
  const styleConfig: CategoryStyleConfig = known ?? { bg: tone.bg, fg: tone.fg };
  const labelText = styleConfig.displayName || category.name;

  // A new category shows the icon uploaded in the admin panel; if it has none (or it fails to load),
  // a letter mark in the tile's accent colour keeps the tile complete instead of borrowing another category's art.
  const remoteIcon = !known && isRemoteIcon(category.iconUrl) ? category.iconUrl.trim() : null;
  const [remoteFailed, setRemoteFailed] = useState(false);
  useEffect(() => setRemoteFailed(false), [remoteIcon]);
  const iconSource = styleConfig.iconSource ?? (remoteIcon && !remoteFailed ? { uri: remoteIcon } : null);
  const initial = (category.name || labelText || '?').trim().charAt(0).toUpperCase();

  return (
    <AnimatedPressable
      style={[styles.container, { width }, animatedStyle]}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={`${labelText} services`}
      accessibilityHint={`Tap to browse ${labelText} services and workers`}
    >
      <View
        style={[
          styles.iconContainer,
          { width: tileSize, height: tileSize, borderRadius: tileRadius, backgroundColor: styleConfig.bg },
        ]}
      >
        {iconSource ? (
          <Image
            source={iconSource}
            style={{ width: iconSize, height: iconSize }}
            contentFit="contain"
            {...(isDark && styleConfig.monochrome ? { tintColor: '#FFFFFF' } : {})}
            priority="high"
            cachePolicy="memory-disk"
            transition={remoteIcon ? 150 : 0}
            {...(remoteIcon ? { onError: () => setRemoteFailed(true) } : {})}
          />
        ) : (
          <Text
            style={[styles.initial, { fontSize: Math.round(iconSize * 0.78), lineHeight: Math.round(iconSize), color: styleConfig.fg ?? colors.textPrimary }]}
            maxFontSizeMultiplier={1}
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            {initial}
          </Text>
        )}
      </View>
      <Text
        style={styles.label}
        align="center"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        maxFontSizeMultiplier={LABEL_MAX_FONT_SCALE}
      >
        {labelText}
      </Text>
    </AnimatedPressable>
  );
};

const createStyles = ({ colors }: AppTheme) => StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingHorizontal: 2,
    backgroundColor: 'transparent',
  },
  iconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: {
    fontFamily: fontFamily.jakarta.bold,
    textAlign: 'center',
    includeFontPadding: false,
  },
  label: {
    alignSelf: 'stretch',
    fontFamily: fontFamily.jakarta.semiBold,
    fontSize: 14.5,
    color: colors.textPrimary,
    textAlign: 'center',
    marginTop: 10,
  },
});
