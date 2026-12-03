import { FC } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MyLocationIcon } from '../ui/Icon/icons';
import { useLocationAvailability } from '../../hooks/useLocationAvailability';
import type { LocationAvailability } from '../../utils/locationAvailability';
import { fontFamily, radius } from '../../design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

export interface LocationRequiredStateProps {
  /** e.g. "See professionals near you" */
  title?: string;
  /** Secondary way in when the customer cannot / will not share location. */
  onEnterAddress?: (() => void) | undefined;
  /** Extra bottom space (e.g. above a tab bar). */
  bottomInset?: number;
}

type Guidance = Exclude<LocationAvailability, 'ready'>;

const COPY: Record<Guidance, { body: string; action: string | null }> = {
  checking: { body: 'Finding your location…', action: null },
  locating: { body: 'Finding your location…', action: null },
  'permission-needed': { body: 'Allow location access so we can show what is near you.', action: 'Allow location' },
  'permission-blocked': { body: 'Location access is off for Tasklync. Turn it on in Settings.', action: 'Open Settings' },
  'services-off': { body: "Your phone's location is switched off. Turn it on to continue.", action: 'Turn on location' },
  unavailable: { body: "We couldn't find your location. Check your signal and try again.", action: 'Try again' },
};

/**
 * Shown INSTEAD of a map or nearby list when the customer's position is unknown. Location is required:
 * this never substitutes a city centre or any other made-up point. One clear action per state (allow /
 * settings / turn on GPS / retry), driven by the shared location availability state, plus an optional
 * "enter an address" path.
 */
export const LocationRequiredState: FC<LocationRequiredStateProps> = ({
  title = 'See professionals near you',
  onEnterAddress,
  bottomInset = 0,
}) => {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const { availability, requestPermission, openSettings, enableServices, retry } = useLocationAvailability();

  if (availability === 'ready') return null;
  const pending = availability === 'checking' || availability === 'locating';
  const copy = COPY[availability];

  const onAction = () => {
    if (availability === 'permission-needed') void requestPermission();
    else if (availability === 'permission-blocked') openSettings();
    else if (availability === 'services-off') void enableServices();
    else retry();
  };

  return (
    <View
      style={[styles.container, { paddingBottom: Math.max(insets.bottom, 16) + 24 + bottomInset }]}
      accessibilityLiveRegion="polite"
    >
      <View style={styles.iconWrap}>
        {pending ? (
          <ActivityIndicator size="small" color={colors.neutralInk} />
        ) : (
          <MyLocationIcon size={26} color={colors.neutralInk} strokeWidth={2} />
        )}
      </View>
      <Text style={styles.title} maxFontSizeMultiplier={1.3} accessibilityRole="header">
        {title}
      </Text>
      <Text style={styles.body} maxFontSizeMultiplier={1.3}>
        {copy.body}
      </Text>

      {copy.action ? (
        <Pressable
          onPress={onAction}
          style={({ pressed }) => [styles.primary, pressed && styles.primaryPressed]}
          accessibilityRole="button"
        >
          <Text style={styles.primaryText} maxFontSizeMultiplier={1.3}>
            {copy.action}
          </Text>
        </Pressable>
      ) : null}

      {onEnterAddress && !pending ? (
        <Pressable onPress={onEnterAddress} style={styles.secondary} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.secondaryText} maxFontSizeMultiplier={1.3}>
            Enter an address instead
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
};

const createStyles = ({ colors }: AppTheme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      justifyContent: 'center',
      paddingHorizontal: 24,
      backgroundColor: colors.neutralBg,
    },
    iconWrap: {
      width: 52,
      height: 52,
      borderRadius: radius.circle,
      backgroundColor: colors.neutralFill,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 20,
    },
    title: {
      fontFamily: fontFamily.jakarta.bold,
      fontSize: 22,
      lineHeight: 28,
      color: colors.neutralInk,
    },
    body: {
      marginTop: 8,
      fontFamily: fontFamily.jakarta.regular,
      fontSize: 15,
      lineHeight: 21,
      color: colors.neutralInkSecondary,
    },
    primary: {
      marginTop: 28,
      height: 52,
      borderRadius: radius.md,
      backgroundColor: colors.buttonPrimary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryPressed: {
      backgroundColor: colors.buttonPrimaryPressed,
    },
    primaryText: {
      fontFamily: fontFamily.jakarta.semiBold,
      fontSize: 16,
      color: colors.buttonPrimaryText,
    },
    secondary: {
      marginTop: 16,
      alignSelf: 'center',
      paddingVertical: 8,
    },
    secondaryText: {
      fontFamily: fontFamily.jakarta.semiBold,
      fontSize: 15,
      color: colors.neutralInk,
    },
  });
