import type { AppTheme } from '../../../theme/useAppTheme';

/**
 * Disciplined 4pt spacing scale for the checkout & voucher flow.
 */
export const checkoutSpace = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const checkoutRadius = {
  sm: 8,
  md: 12,
  card: 14,
  pill: 999,
} as const;

export interface CheckoutColors {
  bg: string;
  surface: string;
  surfaceMuted: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  border: string;
  borderFocused: string;
  accent: string;
  accentPressed: string;
  onAccent: string;
  danger: string;
  dangerBg: string;
  discountText: string;
  disabledBg: string;
  disabledText: string;
}

/**
 * Tasklync minimalist checkout palette.
 *
 * Uses the app's canonical soft-grey canvas (`colors.canvasSubtle` = #F6F7F9 in light)
 * and neutral ink/surface tokens so the entire booking funnel (Cart → Schedule → Address
 * → Review & Confirm → Apply a Voucher) matches Bookings and the rest of Tasklync seamlessly.
 * Tasklync green (#16A34A) is reserved for primary action buttons only.
 */
export function getCheckoutColors(theme: AppTheme): CheckoutColors {
  if (theme.isDark) {
    return {
      bg: theme.colors.canvasSubtle,
      surface: theme.colors.cardRaised,
      surfaceMuted: theme.colors.neutralFillPressed,
      textPrimary: theme.colors.neutralInk,
      textSecondary: theme.colors.neutralInkSecondary,
      textTertiary: theme.colors.neutralInkTertiary,
      border: theme.colors.neutralDivider,
      borderFocused: theme.colors.neutralInk,
      accent: '#16A34A',
      accentPressed: '#15803D',
      onAccent: '#FFFFFF',
      danger: theme.colors.danger,
      dangerBg: 'rgba(239, 68, 68, 0.12)',
      discountText: '#4ADE80',
      disabledBg: theme.colors.neutralFill,
      disabledText: theme.colors.neutralInkTertiary,
    };
  }

  return {
    bg: theme.colors.canvasSubtle, // #F6F7F9 — same soft grey canvas as Bookings
    surface: theme.colors.cardRaised, // #FFFFFF
    surfaceMuted: theme.colors.neutralFillPressed, // #ECEDF0
    textPrimary: theme.colors.neutralInk, // #111318
    textSecondary: theme.colors.neutralInkSecondary, // #71757E
    textTertiary: theme.colors.neutralInkTertiary, // #A0A5AE
    border: theme.colors.border, // #E2E8F0
    borderFocused: theme.colors.neutralInk, // #111318
    accent: '#16A34A',
    accentPressed: '#15803D',
    onAccent: '#FFFFFF',
    danger: '#DC2626',
    dangerBg: '#FEF2F2',
    discountText: '#15803D',
    disabledBg: theme.colors.neutralFill, // #F4F5F7
    disabledText: theme.colors.neutralInkTertiary, // #A0A5AE
  };
}
