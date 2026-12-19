import React from 'react';
import { View, Text, Pressable, ActivityIndicator, StyleSheet } from 'react-native';
import { ChevronRightIcon, CouponIcon, CloseIcon } from '../../ui/Icon/icons';
import { fontFamily } from '../../../design';
import { discountValueLabel, formatRs } from '../../../utils/offers';
import type { AppliedDiscountView, AppliedPromo } from '../../../types/offers.types';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../../theme/useAppTheme';
import { checkoutRadius, checkoutSpace, getCheckoutColors } from './checkoutTokens';

export interface VoucherEntryButtonProps {
  /** Applied promo code (manual or from available vouchers list). */
  appliedPromo: AppliedPromo | null;
  /** Automatic worker offer applied by server when no promo code overrides it. */
  autoOffer?: AppliedDiscountView | null | undefined;
  /** True while voucher removal/validation is in progress. */
  busy?: boolean;
  /** Navigate to the dedicated Apply a voucher screen. */
  onPress: () => void;
  /** Remove the currently applied voucher. */
  onRemove: () => void;
}

/**
 * Replaces the inline promo input on Review & Confirm.
 *
 * - Default state: calm neutral secondary action row ("Apply a voucher" →).
 * - Applied state: compact white card displaying the code, discount summary, and Remove action.
 */
export const VoucherEntryButton: React.FC<VoucherEntryButtonProps> = ({
  appliedPromo,
  autoOffer,
  busy = false,
  onPress,
  onRemove,
}) => {
  const theme = useAppTheme();
  const c = getCheckoutColors(theme);
  const styles = useThemedStyles(createStyles);

  // Manual / selected voucher applied
  if (appliedPromo) {
    const code = appliedPromo.displayCode || appliedPromo.code;
    const discount = appliedPromo.discount;
    const saving = appliedPromo.pricing.discount_amount;
    const subtitle = discount
      ? `${discountValueLabel(discount.discount_type, discount.discount_value)} applied${saving > 0 ? ` · Saving ${formatRs(saving)}` : ''}`
      : saving > 0
        ? `Saving ${formatRs(saving)}`
        : appliedPromo.title || 'Discount applied';

    return (
      <View style={styles.section}>
        <Text style={styles.sectionLabel} accessibilityRole="header">
          Voucher applied
        </Text>
        <View style={styles.appliedCard}>
          <Pressable
            onPress={onPress}
            style={({ pressed }) => [styles.appliedMain, pressed && styles.rowPressed]}
            accessibilityRole="button"
            accessibilityLabel={`Voucher ${code} applied. ${subtitle}. Tap to change voucher.`}
          >
            <View style={styles.iconSlot}>
              <CouponIcon size={18} color={c.textPrimary} strokeWidth={1.9} />
            </View>
            <View style={styles.appliedBody}>
              <Text style={styles.appliedCode} numberOfLines={1}>
                {code}
              </Text>
              <Text style={styles.appliedSubtitle} numberOfLines={2}>
                {subtitle}
              </Text>
            </View>
          </Pressable>

          <Pressable
            onPress={onRemove}
            disabled={busy}
            hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
            style={({ pressed }) => [styles.removeBtn, pressed && styles.removeBtnPressed]}
            accessibilityRole="button"
            accessibilityLabel={`Remove voucher ${code}`}
            accessibilityState={{ disabled: busy, busy }}
          >
            {busy ? (
              <ActivityIndicator size="small" color={c.textSecondary} />
            ) : (
              <>
                <CloseIcon size={13} color={c.textSecondary} strokeWidth={2.2} />
                <Text style={styles.removeText}>Remove</Text>
              </>
            )}
          </Pressable>
        </View>
      </View>
    );
  }

  // Automatic worker offer (no manual code applied)
  const hasAutoOffer = Boolean(autoOffer && autoOffer.source === 'WORKER_OFFER' && !autoOffer.code);

  return (
    <View style={styles.section}>
      {hasAutoOffer && autoOffer ? (
        <View style={styles.autoCard}>
          <View style={styles.iconSlot}>
            <CouponIcon size={18} color={c.textPrimary} strokeWidth={1.9} />
          </View>
          <View style={styles.appliedBody}>
            <Text style={styles.autoTitle} numberOfLines={1}>
              {autoOffer.title || 'Worker offer'} · {discountValueLabel(autoOffer.discount_type, autoOffer.discount_value)}
            </Text>
            <Text style={styles.appliedSubtitle} numberOfLines={1}>
              Applied automatically · Saving {formatRs(autoOffer.amount)}
            </Text>
          </View>
        </View>
      ) : null}

      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.entryButton, pressed && styles.rowPressed]}
        accessibilityRole="button"
        accessibilityLabel="Apply a voucher"
      >
        <View style={styles.entryLeft}>
          <View style={styles.iconSlot}>
            <CouponIcon size={18} color={c.textPrimary} strokeWidth={1.9} />
          </View>
          <Text style={styles.entryText}>
            {hasAutoOffer ? 'Use a different voucher' : 'Apply a voucher'}
          </Text>
        </View>
        <ChevronRightIcon size={18} color={c.textTertiary} strokeWidth={2} />
      </Pressable>
    </View>
  );
};

const createStyles = (theme: AppTheme) => {
  const c = getCheckoutColors(theme);
  return StyleSheet.create({
    section: {
      gap: checkoutSpace.sm,
    },
    sectionLabel: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 13,
      lineHeight: 18,
      color: c.textSecondary,
    },
    entryButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 54,
      paddingHorizontal: checkoutSpace.lg,
      paddingVertical: checkoutSpace.md,
      borderRadius: checkoutRadius.card,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
    },
    entryLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: checkoutSpace.md,
      flex: 1,
      minWidth: 0,
    },
    entryText: {
      fontFamily: fontFamily.inter.medium,
      fontSize: 15,
      lineHeight: 21,
      color: c.textPrimary,
      flexShrink: 1,
    },
    rowPressed: {
      backgroundColor: c.surfaceMuted,
    },
    iconSlot: {
      width: 34,
      height: 34,
      borderRadius: 9,
      backgroundColor: c.bg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    appliedCard: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: checkoutRadius.card,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      overflow: 'hidden',
      paddingRight: checkoutSpace.md,
    },
    appliedMain: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: checkoutSpace.md,
      paddingHorizontal: checkoutSpace.lg,
      paddingVertical: checkoutSpace.md + 2,
      minWidth: 0,
    },
    appliedBody: {
      flex: 1,
      minWidth: 0,
    },
    appliedCode: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 15,
      lineHeight: 20,
      letterSpacing: 0.4,
      color: c.textPrimary,
    },
    appliedSubtitle: {
      marginTop: 2,
      fontFamily: fontFamily.inter.regular,
      fontSize: 13,
      lineHeight: 18,
      color: c.textSecondary,
    },
    removeBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: checkoutSpace.sm + 2,
      paddingVertical: checkoutSpace.xs + 2,
      borderRadius: checkoutRadius.sm,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    removeBtnPressed: {
      backgroundColor: c.surfaceMuted,
    },
    removeText: {
      fontFamily: fontFamily.inter.medium,
      fontSize: 13,
      lineHeight: 17,
      color: c.textSecondary,
    },
    autoCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: checkoutSpace.md,
      paddingHorizontal: checkoutSpace.lg,
      paddingVertical: checkoutSpace.md,
      borderRadius: checkoutRadius.card,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
    },
    autoTitle: {
      fontFamily: fontFamily.inter.medium,
      fontSize: 14,
      lineHeight: 20,
      color: c.textPrimary,
    },
  });
};
