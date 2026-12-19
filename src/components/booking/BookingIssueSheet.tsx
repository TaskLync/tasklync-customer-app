import React from 'react';
import { View, Text, Pressable, StyleSheet, Modal, ActivityIndicator } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CalendarClockIcon, CloudOffIcon, UserRemoveIcon } from '../ui/Icon/icons';
import { fontFamily, fontSize, radius, spacing, shadows } from '../../design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import {
  BOTTOM_SHEET_HANDLE_HEIGHT,
  BOTTOM_SHEET_HANDLE_RADIUS,
  BOTTOM_SHEET_HANDLE_TOP_SPACING,
  BOTTOM_SHEET_HANDLE_WIDTH,
  BOTTOM_SHEET_HORIZONTAL_PADDING,
  BOTTOM_SHEET_OVERLAY_COLOR,
  BOTTOM_SHEET_RADIUS,
  getBottomSheetColors,
} from '../layout/BottomSheet/bottomSheetTokens';
import type { BookingFailureKind } from '../../utils/availabilityEvents';

export type BookingIssueKind = Exclude<BookingFailureKind, 'other'>;

export interface BookingIssueSheetProps {
  visible: boolean;
  kind: BookingIssueKind;
  /** Backend reason (SLOT_TAKEN / SLOT_HELD / ...). Only used to pick accurate wording. */
  reason?: string | null | undefined;
  /** Attempt reference, shown so customer support can find this exact attempt. */
  attemptRef?: string | null | undefined;
  onPrimary: () => void;
  onSecondary?: (() => void) | undefined;
  onDismiss: () => void;
  primaryLoading?: boolean;
}

interface Copy {
  title: string;
  body: string;
  primary: string;
  secondary?: string;
}

/**
 * Copy is chosen ONLY from what the backend verified. "Another customer has booked this time" is
 * shown exclusively for a verified conflict; a network/server failure never claims that.
 */
export function bookingIssueCopy(kind: BookingIssueKind, reason?: string | null): Copy {
  switch (kind) {
    case 'slot_taken':
      return {
        title: 'This time slot is no longer available',
        body:
          reason === 'SLOT_HELD'
            ? "Another customer is booking this time right now. Your booking hasn't been confirmed. Please choose another available time."
            : "Another customer has booked this time. Your booking hasn't been confirmed. Please choose another available time.",
        primary: 'Choose another time',
        secondary: 'Refresh availability',
      };
    case 'time_unavailable':
      return {
        title: "This time isn't available",
        body: "The worker isn't available at this time. Your booking hasn't been confirmed. Please choose another available time.",
        primary: 'Choose another time',
        secondary: 'Refresh availability',
      };
    case 'worker_unavailable':
      return {
        title: 'Not taking bookings right now',
        body: "This worker isn't accepting new bookings at the moment. Your booking hasn't been confirmed and you haven't been charged.",
        primary: 'Find another worker',
        secondary: 'Not now',
      };
    case 'retryable':
    default:
      return {
        title: "We couldn't place your booking",
        body: "We couldn't complete the booking right now. Your selected time and booking details are saved. Please try again.",
        primary: 'Try again',
        secondary: 'Not now',
      };
  }
}

export const BookingIssueSheet: React.FC<BookingIssueSheetProps> = ({
  visible,
  kind,
  reason,
  attemptRef,
  onPrimary,
  onSecondary,
  onDismiss,
  primaryLoading = false,
}) => {
  const { colors, palette } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const copy = bookingIssueCopy(kind, reason);
  const Icon = kind === 'retryable' ? CloudOffIcon : kind === 'worker_unavailable' ? UserRemoveIcon : CalendarClockIcon;

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={onDismiss}>
      <Animated.View entering={FadeIn.duration(180)} style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onDismiss} accessibilityLabel="Dismiss" />
        <Animated.View
          entering={SlideInDown.springify().damping(22).stiffness(220)}
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.md }]}
          accessibilityViewIsModal
          accessibilityRole="alert"
        >
          <View style={styles.grabber} />

          <View style={styles.iconCircle}>
            <Icon size={24} color={kind === 'retryable' ? colors.iconSecondary : palette.amberDark} strokeWidth={2} />
          </View>

          <Text style={styles.title} maxFontSizeMultiplier={1.3}>{copy.title}</Text>
          <Text style={styles.body} maxFontSizeMultiplier={1.3}>{copy.body}</Text>

          {attemptRef ? (
            <Text style={styles.reference} selectable maxFontSizeMultiplier={1.2}>
              Reference: {attemptRef}
            </Text>
          ) : null}

          <Pressable
            onPress={onPrimary}
            disabled={primaryLoading}
            style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={copy.primary}
          >
            {primaryLoading ? (
              <ActivityIndicator color={palette.pureWhite} />
            ) : (
              <Text style={styles.primaryText}>{copy.primary}</Text>
            )}
          </Pressable>

          {copy.secondary ? (
            <Pressable
              onPress={onSecondary ?? onDismiss}
              disabled={primaryLoading}
              style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={copy.secondary}
            >
              <Text style={styles.secondaryText}>{copy.secondary}</Text>
            </Pressable>
          ) : null}
        </Animated.View>
      </Animated.View>
    </Modal>
  );
};

const createStyles = (theme: AppTheme) => {
  const { colors, palette } = theme;
  const sheetColors = getBottomSheetColors(theme);
  return StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: BOTTOM_SHEET_OVERLAY_COLOR,
  },
  sheet: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    backgroundColor: sheetColors.background,
    borderTopLeftRadius: BOTTOM_SHEET_RADIUS,
    borderTopRightRadius: BOTTOM_SHEET_RADIUS,
    paddingHorizontal: BOTTOM_SHEET_HORIZONTAL_PADDING,
    paddingTop: BOTTOM_SHEET_HANDLE_TOP_SPACING,
    alignItems: 'center',
    ...shadows.lg,
  },
  grabber: {
    width: BOTTOM_SHEET_HANDLE_WIDTH,
    height: BOTTOM_SHEET_HANDLE_HEIGHT,
    borderRadius: BOTTOM_SHEET_HANDLE_RADIUS,
    backgroundColor: sheetColors.handle,
    marginBottom: spacing.lg,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: palette.amberLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  title: {
    fontFamily: fontFamily.poppins.semiBold,
    fontSize: fontSize.h3,
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  body: {
    fontFamily: fontFamily.jakarta.regular,
    fontSize: fontSize.body2,
    lineHeight: 21,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  reference: {
    fontFamily: fontFamily.jakarta.regular,
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: spacing.lg,
  },
  primaryBtn: {
    width: '100%',
    height: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.buttonPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {
    fontFamily: fontFamily.jakarta.bold,
    fontSize: fontSize.body2 + 1,
    color: palette.pureWhite,
  },
  secondaryBtn: {
    width: '100%',
    height: 48,
    marginTop: spacing.sm,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    fontFamily: fontFamily.jakarta.semiBold,
    fontSize: fontSize.body2 + 1,
    color: colors.primaryDark,
  },
  pressed: {
    opacity: 0.85,
  },
});
};
