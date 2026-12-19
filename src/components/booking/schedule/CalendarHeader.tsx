import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { ChevronLeftIcon, ChevronRightIcon } from '../../ui/Icon/icons';
import { fontFamily } from '../../../design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../../theme/useAppTheme';
import { checkoutSpace, getCheckoutColors } from '../checkout/checkoutTokens';

export interface CalendarHeaderProps {
  monthLabel: string;
  canGoPrev: boolean;
  onPrevMonth?: () => void;
  onNextMonth?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
}

export const CalendarHeader: React.FC<CalendarHeaderProps> = ({
  monthLabel,
  canGoPrev,
  onPrevMonth,
  onNextMonth,
  onPrev,
  onNext,
}) => {
  const theme = useAppTheme();
  const c = getCheckoutColors(theme);
  const styles = useThemedStyles(createStyles);
  const handlePrev = onPrevMonth ?? onPrev ?? (() => {});
  const handleNext = onNextMonth ?? onNext ?? (() => {});

  return (
    <View style={styles.container}>
      <Text style={styles.monthText}>{monthLabel}</Text>

      <View style={styles.navContainer}>
        <Pressable
          onPress={handlePrev}
          disabled={!canGoPrev}
          style={({ pressed }) => [
            styles.arrowButton,
            !canGoPrev && styles.arrowDisabled,
            pressed && canGoPrev && styles.arrowPressed,
          ]}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Previous Month"
          accessibilityState={{ disabled: !canGoPrev }}
        >
          <ChevronLeftIcon
            size={18}
            color={canGoPrev ? c.textPrimary : c.textTertiary}
            strokeWidth={2.1}
          />
        </Pressable>

        <Pressable
          onPress={handleNext}
          style={({ pressed }) => [
            styles.arrowButton,
            pressed && styles.arrowPressed,
          ]}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Next Month"
        >
          <ChevronRightIcon size={18} color={c.textPrimary} strokeWidth={2.1} />
        </Pressable>
      </View>
    </View>
  );
};

const createStyles = (theme: AppTheme) => {
  const c = getCheckoutColors(theme);
  return StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: checkoutSpace.lg,
      paddingTop: checkoutSpace.lg,
      paddingBottom: checkoutSpace.md,
      backgroundColor: c.surface,
    },
    monthText: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 16,
      lineHeight: 22,
      letterSpacing: -0.2,
      color: c.textPrimary,
    },
    navContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: checkoutSpace.sm,
    },
    arrowButton: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: c.bg,
      borderWidth: 1,
      borderColor: c.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    arrowPressed: {
      backgroundColor: c.surfaceMuted,
    },
    arrowDisabled: {
      opacity: 0.45,
    },
  });
};
