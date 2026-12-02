import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { InfoIcon, SparklesIcon } from '../ui/Icon/icons';
import { fontFamily } from '../../design';
import { discountValueLabel, formatRs } from '../../utils/offers';
import type { CheckoutOffers } from '../../types/offers.types';
import type { usePromoCode } from '../../hooks/usePromoCode';
import { CouponOfferCard } from './CouponOfferCard';
import { PromoCodeInput } from './PromoCodeInput';
import { PROMO_FIELD_MIN_HEIGHT, PROMO_FIELD_RADIUS } from './promoField.tokens';
import { Skeleton, SkeletonGroup } from '../ui/Skeleton/Skeleton';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

type PromoController = ReturnType<typeof usePromoCode>;

interface CheckoutOffersSectionProps {
  offers: CheckoutOffers | undefined;
  isLoading: boolean;
  promo: PromoController;
  workerName?: string | undefined;
  onFocusField?: () => void;
  onBlurField?: () => void;
  /**
   * Frame of the field block (label + input + its message) inside this section. The screen keeps exactly
   * this block above the keyboard; it re-fires when an error message appears or the code is applied.
   */
  onFieldLayout?: (frame: { y: number; height: number }) => void;
}

/**
 * Checkout "Promo code & offers" block, in order of importance:
 *   1. the promo code field (typed codes, e.g. one a worker shared) or the applied code in its place;
 *   2. the worker's automatic offer, when the server applied one;
 *   3. one card per coupon the server says this customer can use (Apply / Applied ✓ / Remove).
 * Nothing here computes a price: every figure is the server's.
 */
export const CheckoutOffersSection: React.FC<CheckoutOffersSectionProps> = ({
  offers,
  isLoading,
  promo,
  workerName,
  onFocusField,
  onBlurField,
  onFieldLayout,
}) => {
  const { colors, palette } = useAppTheme();
  const styles = useThemedStyles(createStyles);

  if (isLoading && !offers) {
    return (
      <SkeletonGroup accessibilityLabel="Loading offers">
        <Skeleton width={96} height={12} borderRadius={6} />
        <Skeleton height={PROMO_FIELD_MIN_HEIGHT} borderRadius={PROMO_FIELD_RADIUS} style={styles.skeletonCard} />
      </SkeletonGroup>
    );
  }

  const coupons = offers?.coupons ?? [];
  const autoOffer = offers?.discount.applied;
  const appliedCode = promo.applied?.displayCode.toUpperCase() ?? null;
  // The coupon the customer applied wins over the automatic offer only when the server says so.
  const showAutoOffer = !!autoOffer && autoOffer.source === 'WORKER_OFFER' && !autoOffer.code && !promo.applied;
  const showPolicy = !!offers?.discount.not_applied && !promo.applied;

  return (
    <View style={styles.section}>
      {/* 1. The promo code field (or the applied code, in the same footprint). Always first. */}
      <View
        onLayout={(e) => onFieldLayout?.({ y: e.nativeEvent.layout.y, height: e.nativeEvent.layout.height })}
      >
        <Text style={styles.heading} accessibilityRole="header">Promo code</Text>
        <PromoCodeInput promo={promo} workerName={workerName} onFocusField={onFocusField} onBlurField={onBlurField} />
      </View>

      {/* 2. What the server already applied or offers for this exact booking. */}
      {showAutoOffer || coupons.length > 0 || showPolicy ? (
        <View style={styles.offers}>
          {coupons.length > 0 || showAutoOffer ? <Text style={styles.subheading}>Offers for you</Text> : null}

          {showAutoOffer && autoOffer ? (
            <View style={styles.autoOffer} accessible accessibilityLabel={`${workerName ? workerName + "'s" : 'Worker'} offer applied automatically`}>
              <SparklesIcon size={16} color={palette.green700} strokeWidth={2.2} />
              <View style={styles.autoText}>
                <Text style={styles.autoTitle} numberOfLines={1}>
                  {autoOffer.title || 'Worker offer'} · {discountValueLabel(autoOffer.discount_type, autoOffer.discount_value)}
                </Text>
                <Text style={styles.autoSub}>
                  Applied automatically · you save {formatRs(autoOffer.amount)}
                </Text>
              </View>
            </View>
          ) : null}

          {coupons.map((coupon) => {
            const isApplied = appliedCode !== null && coupon.code.toUpperCase() === appliedCode;
            return (
              <CouponOfferCard
                key={coupon.code}
                coupon={coupon}
                applied={isApplied}
                busy={promo.isBusy && !isApplied && promo.input.toUpperCase() === coupon.code.toUpperCase()}
                locked={promo.isBusy || promo.isLocked}
                onApply={promo.applyCode}
                onRemove={promo.remove}
              />
            );
          })}

          {/* Why a qualifying coupon was not used (server policy: one discount per booking). */}
          {showPolicy && offers?.discount.not_applied ? (
            <View style={styles.policy}>
              <InfoIcon size={14} color={colors.iconSecondary} style={styles.policyIcon} />
              <Text style={styles.policyText}>
                Only one discount applies per booking. Your {offers.discount.applied?.title ?? 'current offer'} saves more
                than {offers.discount.not_applied.title}.
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};

const createStyles = ({ colors, palette }: AppTheme) => StyleSheet.create({
  // Field → offers: one step down from the screen's 32 between sections, so they read as one group.
  section: {
    gap: 20,
  },
  offers: {
    gap: 10,
  },
  // Same label as every other review section (SummarySectionCard): label→content 8.
  heading: {
    fontFamily: fontFamily.jakarta.semiBold,
    fontSize: 11.5,
    lineHeight: 16,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  subheading: {
    fontFamily: fontFamily.jakarta.semiBold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  skeletonCard: {
    marginTop: 8,
  },
  autoOffer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.primaryTint,
    borderWidth: 1,
    borderColor: colors.primaryBorderSubtle,
  },
  autoText: {
    flex: 1,
    minWidth: 0,
  },
  autoTitle: {
    fontFamily: fontFamily.jakarta.bold,
    fontSize: 13.5,
    color: colors.textPrimary,
  },
  autoSub: {
    marginTop: 1,
    fontFamily: fontFamily.jakarta.regular,
    fontSize: 12,
    color: palette.green700,
  },
  policy: {
    flexDirection: 'row',
    gap: 8,
  },
  policyIcon: {
    marginTop: 2,
  },
  policyText: {
    flex: 1,
    fontFamily: fontFamily.jakarta.regular,
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.textSecondary,
  },
});
