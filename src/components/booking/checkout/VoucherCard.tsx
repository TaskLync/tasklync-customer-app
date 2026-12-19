import React from 'react';
import { View, Text, Pressable, ActivityIndicator, StyleSheet } from 'react-native';
import { CheckIcon, CouponIcon } from '../../ui/Icon/icons';
import { fontFamily } from '../../../design';
import {
  discountValueLabel,
  formatRs,
  formatValidUntil,
  isOfferLive,
} from '../../../utils/offers';
import type { AvailableCoupon } from '../../../types/offers.types';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../../theme/useAppTheme';
import { checkoutRadius, checkoutSpace, getCheckoutColors } from './checkoutTokens';

export interface VoucherCardProps {
  coupon: AvailableCoupon;
  /** True when this exact voucher is currently applied to the booking. */
  applied: boolean;
  /** True when this specific voucher is currently being validated. */
  busy: boolean;
  /** True when any voucher action is in flight or user is temporarily locked out. */
  locked: boolean;
  /** Optional booking subtotal before discount, used to show shortfall if ineligible. */
  currentSubtotal?: number | undefined;
  onApply: (code: string) => void;
  onRemove: () => void;
}

/**
 * Minimalist voucher card for the Apply a voucher screen.
 * Supports eligible, ineligible, applied, and expired states cleanly.
 */
export const VoucherCard: React.FC<VoucherCardProps> = ({
  coupon,
  applied,
  busy,
  locked,
  currentSubtotal,
  onApply,
  onRemove,
}) => {
  const theme = useAppTheme();
  const c = getCheckoutColors(theme);
  const styles = useThemedStyles(createStyles);

  const expired = Boolean(coupon.ends_at) && !isOfferLive(coupon.ends_at);
  const belowMinimum =
    coupon.min_booking_amount > 0 &&
    typeof currentSubtotal === 'number' &&
    currentSubtotal < coupon.min_booking_amount;
  const blockedByOffer = !coupon.would_apply && !applied && !expired && !belowMinimum;
  const ineligible = expired || belowMinimum || blockedByOffer;

  const valueHeadline = discountValueLabel(coupon.discount_type, coupon.discount_value);
  const description = coupon.description || coupon.title;
  const validUntil = formatValidUntil(coupon.ends_at);

  const metaParts = [
    coupon.min_booking_amount > 0 ? `Min. booking: ${formatRs(coupon.min_booking_amount)}` : null,
    coupon.discount_type === 'PERCENT' && coupon.max_discount_amount
      ? `Max discount: ${formatRs(coupon.max_discount_amount)}`
      : null,
    coupon.first_booking_only ? 'First booking only' : null,
    expired ? null : validUntil,
  ].filter((part): part is string => Boolean(part));

  let eligibilityNote: string | null = null;
  if (expired) {
    eligibilityNote = 'This voucher has expired.';
  } else if (belowMinimum && typeof currentSubtotal === 'number') {
    const shortfall = Math.max(0, Math.round((coupon.min_booking_amount - currentSubtotal) * 100) / 100);
    eligibilityNote = `Add ${formatRs(shortfall)} more to meet the minimum booking amount.`;
  } else if (blockedByOffer) {
    eligibilityNote = 'Your current worker offer already saves more on this booking.';
  }

  return (
    <View
      style={[
        styles.card,
        applied && styles.cardApplied,
        ineligible && !applied && styles.cardMuted,
      ]}
      accessible
      accessibilityLabel={`Voucher ${coupon.code}, ${valueHeadline}. ${description || ''} ${
        applied ? 'Applied.' : eligibilityNote ?? 'Eligible to apply.'
      }`}
    >
      {/* Top row: Icon + Discount headline + Status pill */}
      <View style={styles.topRow}>
        <View style={styles.topLeft}>
          <View style={[styles.iconWrap, applied && styles.iconWrapApplied]}>
            <CouponIcon
              size={17}
              color={applied ? c.onAccent : c.textPrimary}
              strokeWidth={1.9}
            />
          </View>
          <Text style={styles.headline} numberOfLines={1}>
            {valueHeadline}
          </Text>
        </View>

        {applied ? (
          <View style={styles.appliedBadge}>
            <CheckIcon size={12} color={c.textPrimary} strokeWidth={2.6} />
            <Text style={styles.appliedBadgeText}>Applied</Text>
          </View>
        ) : expired ? (
          <View style={styles.expiredBadge}>
            <Text style={styles.expiredBadgeText}>Expired</Text>
          </View>
        ) : null}
      </View>

      {/* Description / offer title */}
      {description ? (
        <Text style={styles.description} numberOfLines={2}>
          {description}
        </Text>
      ) : null}

      {/* Code & Conditions */}
      <View style={styles.detailsBlock}>
        <Text style={styles.codeLine}>
          <Text style={styles.codeLabel}>Code: </Text>
          <Text style={styles.codeValue}>{coupon.code}</Text>
        </Text>

        {metaParts.length > 0 ? (
          <Text style={styles.metaText} numberOfLines={2}>
            {metaParts.join(' · ')}
          </Text>
        ) : null}
      </View>

      {/* Ineligibility reason */}
      {eligibilityNote && !applied ? (
        <Text style={styles.noteText}>{eligibilityNote}</Text>
      ) : null}

      {/* Divider + Action row */}
      <View style={styles.footerRow}>
        <Text style={styles.savingHint} numberOfLines={1}>
          {applied && coupon.saving > 0
            ? `Saving ${formatRs(coupon.saving)}`
            : !ineligible && coupon.saving > 0
              ? `Save ${formatRs(coupon.saving)} on this booking`
              : ''}
        </Text>

        {applied ? (
          <Pressable
            onPress={onRemove}
            disabled={locked}
            hitSlop={8}
            style={({ pressed }) => [styles.removeBtn, pressed && styles.btnPressed]}
            accessibilityRole="button"
            accessibilityLabel={`Remove voucher ${coupon.code}`}
          >
            <Text style={styles.removeBtnText}>Remove</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={() => onApply(coupon.code)}
            disabled={locked || ineligible}
            style={({ pressed }) => [
              styles.applyBtn,
              (locked || ineligible) && !busy && styles.applyBtnDisabled,
              pressed && !locked && !ineligible && styles.btnPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Apply voucher ${coupon.code}`}
            accessibilityState={{ disabled: locked || ineligible, busy }}
          >
            {busy ? (
              <ActivityIndicator size="small" color={c.textPrimary} />
            ) : (
              <Text
                style={[
                  styles.applyBtnText,
                  (locked || ineligible) && styles.applyBtnTextDisabled,
                ]}
              >
                Apply
              </Text>
            )}
          </Pressable>
        )}
      </View>
    </View>
  );
};

const createStyles = (theme: AppTheme) => {
  const c = getCheckoutColors(theme);
  return StyleSheet.create({
    card: {
      backgroundColor: c.surface,
      borderRadius: checkoutRadius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: checkoutSpace.lg,
      gap: checkoutSpace.sm + 2,
    },
    cardApplied: {
      borderColor: c.textPrimary,
    },
    cardMuted: {
      opacity: 0.68,
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: checkoutSpace.sm,
    },
    topLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: checkoutSpace.sm + 2,
      flex: 1,
      minWidth: 0,
    },
    iconWrap: {
      width: 32,
      height: 32,
      borderRadius: 8,
      backgroundColor: c.bg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconWrapApplied: {
      backgroundColor: c.textPrimary,
    },
    headline: {
      flexShrink: 1,
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 16,
      lineHeight: 22,
      letterSpacing: -0.2,
      color: c.textPrimary,
    },
    appliedBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: checkoutSpace.sm + 2,
      paddingVertical: 4,
      borderRadius: checkoutRadius.pill,
      backgroundColor: c.surfaceMuted,
    },
    appliedBadgeText: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 12,
      lineHeight: 15,
      color: c.textPrimary,
    },
    expiredBadge: {
      paddingHorizontal: checkoutSpace.sm + 2,
      paddingVertical: 4,
      borderRadius: checkoutRadius.pill,
      backgroundColor: c.surfaceMuted,
    },
    expiredBadgeText: {
      fontFamily: fontFamily.inter.medium,
      fontSize: 12,
      lineHeight: 15,
      color: c.textTertiary,
    },
    description: {
      fontFamily: fontFamily.inter.regular,
      fontSize: 13.5,
      lineHeight: 19,
      color: c.textSecondary,
    },
    detailsBlock: {
      gap: 4,
    },
    codeLine: {
      fontSize: 13,
      lineHeight: 18,
    },
    codeLabel: {
      fontFamily: fontFamily.inter.regular,
      color: c.textSecondary,
    },
    codeValue: {
      fontFamily: fontFamily.inter.semiBold,
      letterSpacing: 0.4,
      color: c.textPrimary,
    },
    metaText: {
      fontFamily: fontFamily.inter.regular,
      fontSize: 12,
      lineHeight: 17,
      color: c.textTertiary,
    },
    noteText: {
      fontFamily: fontFamily.inter.medium,
      fontSize: 12.5,
      lineHeight: 17,
      color: c.textSecondary,
    },
    footerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: checkoutSpace.sm + 2,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.border,
      gap: checkoutSpace.md,
    },
    savingHint: {
      flex: 1,
      fontFamily: fontFamily.inter.medium,
      fontSize: 12.5,
      lineHeight: 17,
      color: c.textSecondary,
    },
    applyBtn: {
      minWidth: 78,
      height: 36,
      paddingHorizontal: checkoutSpace.lg,
      borderRadius: checkoutRadius.sm + 2,
      borderWidth: 1,
      borderColor: c.textPrimary,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    applyBtnDisabled: {
      borderColor: c.border,
      backgroundColor: c.surfaceMuted,
    },
    applyBtnText: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 13.5,
      lineHeight: 18,
      color: c.textPrimary,
      includeFontPadding: false,
    },
    applyBtnTextDisabled: {
      color: c.textTertiary,
    },
    removeBtn: {
      minWidth: 78,
      height: 36,
      paddingHorizontal: checkoutSpace.md,
      borderRadius: checkoutRadius.sm + 2,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    removeBtnText: {
      fontFamily: fontFamily.inter.medium,
      fontSize: 13.5,
      lineHeight: 18,
      color: c.textSecondary,
      includeFontPadding: false,
    },
    btnPressed: {
      opacity: 0.72,
    },
  });
};
