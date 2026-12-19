import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeftIcon } from '../../ui/Icon/icons';
import { fontFamily } from '../../../design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../../theme/useAppTheme';
import { checkoutSpace, getCheckoutColors } from './checkoutTokens';

export interface CheckoutHeaderProps {
  title: string;
  onBack?: () => void;
  /** Optional thin integrated progress bar along the bottom edge of the header. */
  showProgress?: boolean;
  progressStep?: number;
  totalSteps?: number;
}

export const CheckoutHeader: React.FC<CheckoutHeaderProps> = ({
  title,
  onBack,
  showProgress = false,
  progressStep = 4,
  totalSteps = 4,
}) => {
  const theme = useAppTheme();
  const c = getCheckoutColors(theme);
  const styles = useThemedStyles(createStyles);
  const router = useRouter();

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      router.back();
    }
  };

  const ratio = totalSteps > 0 ? Math.min(1, Math.max(0, progressStep / totalSteps)) : 0;

  return (
    <View style={styles.wrapper}>
      <View style={styles.row}>
        <Pressable
          onPress={handleBack}
          style={({ pressed }) => [styles.backButton, pressed && styles.backPressed]}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ArrowLeftIcon size={22} color={c.textPrimary} strokeWidth={2.2} />
        </Pressable>

        <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>

        {/* Spacer keeps header optically balanced on wide screens */}
        <View style={styles.rightSpacer} />
      </View>

      {showProgress ? (
        <View
          style={styles.progressTrack}
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: totalSteps, now: progressStep }}
        >
          <View style={[styles.progressFill, { width: `${ratio * 100}%` }]} />
        </View>
      ) : (
        <View style={styles.bottomHairline} />
      )}
    </View>
  );
};

const createStyles = (theme: AppTheme) => {
  const c = getCheckoutColors(theme);
  return StyleSheet.create({
    wrapper: {
      backgroundColor: c.surface,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      height: 56,
      paddingHorizontal: checkoutSpace.md,
    },
    backButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    backPressed: {
      backgroundColor: c.surfaceMuted,
    },
    title: {
      flex: 1,
      marginLeft: checkoutSpace.xs,
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 22,
      lineHeight: 28,
      letterSpacing: -0.4,
      color: c.textPrimary,
    },
    rightSpacer: {
      width: 12,
    },
    progressTrack: {
      height: 2,
      width: '100%',
      backgroundColor: c.border,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      backgroundColor: c.textPrimary,
    },
    bottomHairline: {
      height: StyleSheet.hairlineWidth,
      width: '100%',
      backgroundColor: c.border,
    },
  });
};
