import React from 'react';
import { View, Text, StyleSheet, Pressable, type StyleProp, type ViewStyle } from 'react-native';
import { LocationIcon } from '../ui/Icon/icons';
import { fontFamily } from '../../design/typography';
import { radius } from '../../design/radius';
import {
  SERVICE_AREA_EMPTY_TITLE,
  SERVICE_AREA_EMPTY_DESCRIPTION,
} from '../../config/serviceArea.config';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

export interface ServiceAreaUnavailableProps {
  /** Optional readable label of the selected location (e.g. "Chak 257 GB"). */
  locationLabel?: string | null | undefined;
  /** Optional callback to open the address selector / map picker. */
  onChangeLocation?: (() => void) | undefined;
  /** Action button label. Defaults to "Change location". */
  actionLabel?: string | undefined;
  /** Compact spacing for embedded sections. */
  compact?: boolean | undefined;
  /** Extra container styling. */
  style?: StyleProp<ViewStyle> | undefined;
  testID?: string | undefined;
}

/**
 * Branded, minimal empty state shown whenever the customer's selected service
 * address lies outside TaskLync's supported Faisalabad service boundary.
 */
export const ServiceAreaUnavailable: React.FC<ServiceAreaUnavailableProps> = React.memo(({
  locationLabel,
  onChangeLocation,
  actionLabel = 'Change location',
  compact = false,
  style,
  testID = 'service-area-unavailable',
}) => {
  const { palette } = useAppTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <View
      testID={testID}
      style={[styles.container, compact && styles.containerCompact, style]}
      accessible
      accessibilityRole="summary"
      accessibilityLabel={`${SERVICE_AREA_EMPTY_TITLE}. ${SERVICE_AREA_EMPTY_DESCRIPTION}`}
    >
      <View style={[styles.iconBadge, compact && styles.iconBadgeCompact]}>
        <LocationIcon size={compact ? 22 : 26} color="#16A34A" strokeWidth={2} />
      </View>

      <Text style={[styles.title, compact && styles.titleCompact]} maxFontSizeMultiplier={1.3}>
        {SERVICE_AREA_EMPTY_TITLE}
      </Text>

      <Text style={[styles.description, compact && styles.descriptionCompact]} maxFontSizeMultiplier={1.3}>
        {SERVICE_AREA_EMPTY_DESCRIPTION}
      </Text>

      {Boolean(locationLabel) && (
        <View style={styles.locationPill}>
          <Text style={styles.locationText} numberOfLines={2} maxFontSizeMultiplier={1.2}>
            Your selected location: <Text style={styles.locationValue}>{locationLabel}</Text>
          </Text>
        </View>
      )}

      {onChangeLocation && (
        <Pressable
          onPress={onChangeLocation}
          style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
        >
          <Text style={[styles.buttonText, { color: palette.pureWhite }]} numberOfLines={1}>
            {actionLabel}
          </Text>
        </Pressable>
      )}
    </View>
  );
});

ServiceAreaUnavailable.displayName = 'ServiceAreaUnavailable';

const createStyles = ({ colors }: AppTheme) =>
  StyleSheet.create({
    container: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 24,
      paddingVertical: 28,
      marginHorizontal: 16,
      backgroundColor: colors.bgCard,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
    },
    containerCompact: {
      paddingHorizontal: 18,
      paddingVertical: 20,
    },
    iconBadge: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: 'rgba(22, 163, 74, 0.10)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 14,
    },
    iconBadgeCompact: {
      width: 46,
      height: 46,
      borderRadius: 23,
      marginBottom: 10,
    },
    title: {
      fontFamily: fontFamily.poppins.semiBold,
      fontSize: 17,
      lineHeight: 23,
      color: colors.textPrimary,
      textAlign: 'center',
      marginBottom: 8,
    },
    titleCompact: {
      fontSize: 15,
      lineHeight: 21,
      marginBottom: 6,
    },
    description: {
      fontFamily: fontFamily.jakarta.regular,
      fontSize: 13.5,
      lineHeight: 20,
      color: colors.textSecondary,
      textAlign: 'center',
      maxWidth: 300,
      marginBottom: 14,
    },
    descriptionCompact: {
      fontSize: 12.5,
      lineHeight: 18,
      maxWidth: 270,
      marginBottom: 12,
    },
    locationPill: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: radius.md,
      backgroundColor: colors.bgApp,
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: 16,
      maxWidth: '100%',
    },
    locationText: {
      fontFamily: fontFamily.jakarta.regular,
      fontSize: 12.5,
      lineHeight: 17,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    locationValue: {
      fontFamily: fontFamily.jakarta.semiBold,
      color: colors.textPrimary,
    },
    button: {
      height: 42,
      paddingHorizontal: 22,
      borderRadius: radius.md,
      backgroundColor: '#16A34A',
      alignItems: 'center',
      justifyContent: 'center',
      minWidth: 156,
    },
    buttonPressed: {
      opacity: 0.9,
      transform: [{ scale: 0.98 }],
    },
    buttonText: {
      fontFamily: fontFamily.jakarta.semiBold,
      fontSize: 13.5,
      lineHeight: 18,
      includeFontPadding: false,
    },
  });
