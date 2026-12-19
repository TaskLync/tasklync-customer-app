import { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  StyleSheet,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { fontFamily } from '../../src/design';
import { CouponIcon } from '../../src/components/ui/Icon/icons';
import { Skeleton, SkeletonGroup } from '../../src/components/ui/Skeleton/Skeleton';
import { CheckoutHeader } from '../../src/components/booking/checkout/CheckoutHeader';
import { FloatingVoucherInput } from '../../src/components/booking/checkout/FloatingVoucherInput';
import { VoucherCard } from '../../src/components/booking/checkout/VoucherCard';
import {
  checkoutRadius,
  checkoutSpace,
  getCheckoutColors,
} from '../../src/components/booking/checkout/checkoutTokens';
import { useBookingQuoteParams } from '../../src/hooks/useBookingQuoteParams';
import { useCheckoutOffers } from '../../src/hooks/useCheckoutOffers';
import { usePromoCode } from '../../src/hooks/usePromoCode';
import { formatLockoutRemaining, trimCode } from '../../src/utils/offers';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../src/theme/useAppTheme';
import { ThemedStatusBar } from '../../src/theme/ThemedStatusBar';

export default function ApplyVoucherScreen() {
  const theme = useAppTheme();
  const c = getCheckoutColors(theme);
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const quoteParams = useBookingQuoteParams();
  const checkout = useCheckoutOffers(quoteParams);
  const isQuotePricing = checkout.offers?.pricing.price_type === 'quote';
  const promo = usePromoCode(quoteParams, !isQuotePricing);

  // Track which voucher code initiated the current validation so only that card shows a spinner.
  const [pendingCardCode, setPendingCardCode] = useState<string | null>(null);
  // Only auto-return when an apply action was initiated on this screen and transitions to 'applied'.
  const awaitingApplyRef = useRef(false);

  useEffect(() => {
    if (!awaitingApplyRef.current) return;
    if (promo.status === 'applied' && promo.applied) {
      awaitingApplyRef.current = false;
      setPendingCardCode(null);
      router.back();
    } else if (promo.status === 'invalid' || promo.status === 'error' || promo.status === 'locked') {
      awaitingApplyRef.current = false;
      setPendingCardCode(null);
    }
  }, [promo.status, promo.applied, router]);

  const trimmedInput = trimCode(promo.input);
  const canApplyManual =
    trimmedInput.length > 0 &&
    !promo.isBusy &&
    !promo.isLocked &&
    !(promo.applied && promo.applied.displayCode.toUpperCase() === trimmedInput.toUpperCase());

  const handleManualApply = useCallback(() => {
    if (!canApplyManual) return;
    awaitingApplyRef.current = true;
    setPendingCardCode(null);
    // If another voucher is currently applied, allow replacing it seamlessly using the same applyCode validation path.
    if (promo.applied) {
      promo.applyCode(trimmedInput);
    } else {
      promo.apply();
    }
  }, [canApplyManual, promo, trimmedInput]);

  const handleCardApply = useCallback(
    (code: string) => {
      if (promo.isBusy || promo.isLocked) return;
      awaitingApplyRef.current = true;
      setPendingCardCode(code.toUpperCase());
      promo.applyCode(code);
    },
    [promo],
  );

  const errorMessage = promo.isLocked
    ? `Too many invalid attempts. Try again in ${formatLockoutRemaining(promo.lockRemainingMs)}.`
    : promo.status === 'invalid' || promo.status === 'error'
      ? promo.message
      : null;

  const coupons = checkout.offers?.coupons ?? [];
  const appliedCode = promo.applied?.displayCode.toUpperCase() ?? null;
  const currentSubtotal = checkout.offers?.pricing.subtotal_before_discount;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ThemedStatusBar />

      <KeyboardAvoidingView style={styles.container} behavior="padding" keyboardVerticalOffset={0}>
        <CheckoutHeader title="Apply a voucher" showProgress={false} />

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, checkoutSpace.xl) + checkoutSpace.lg },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Manual Voucher Code Entry */}
          <View style={styles.inputSection}>
            <FloatingVoucherInput
              value={promo.input}
              onChangeText={promo.setInput}
              onSubmit={handleManualApply}
              label="Enter voucher code"
              disabled={promo.isBusy || promo.isLocked}
              errorMessage={errorMessage}
              surfaceBackgroundColor={c.bg}
            />

            <Pressable
              onPress={handleManualApply}
              disabled={!canApplyManual}
              style={({ pressed }) => [
                styles.applyPrimaryBtn,
                !canApplyManual && styles.applyPrimaryBtnDisabled,
                pressed && canApplyManual && styles.applyPrimaryBtnPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Apply voucher code"
              accessibilityState={{ disabled: !canApplyManual, busy: promo.isBusy && pendingCardCode === null }}
            >
              {promo.isBusy && pendingCardCode === null ? (
                <ActivityIndicator size="small" color={c.onAccent} />
              ) : (
                <Text
                  style={[
                    styles.applyPrimaryText,
                    !canApplyManual && styles.applyPrimaryTextDisabled,
                  ]}
                >
                  Apply
                </Text>
              )}
            </Pressable>
          </View>

          {/* Subtle section divider */}
          <View style={styles.divider} />

          {/* Available Vouchers Section */}
          <View style={styles.listSection}>
            <Text style={styles.sectionHeading} accessibilityRole="header">
              Available vouchers
            </Text>

            {checkout.isLoading && !checkout.offers ? (
              <SkeletonGroup style={styles.skeletonList} accessibilityLabel="Loading available vouchers">
                <Skeleton height={138} borderRadius={checkoutRadius.card} />
                <Skeleton height={138} borderRadius={checkoutRadius.card} />
              </SkeletonGroup>
            ) : checkout.isError && !checkout.offers ? (
              <View style={styles.stateCard}>
                <Text style={styles.stateTitle}>Unable to load vouchers</Text>
                <Text style={styles.stateSubtitle}>
                  Check your connection and try again to see available offers.
                </Text>
                <Pressable
                  onPress={() => checkout.refetch()}
                  style={({ pressed }) => [styles.retryBtn, pressed && styles.retryBtnPressed]}
                  accessibilityRole="button"
                  accessibilityLabel="Retry loading vouchers"
                >
                  <Text style={styles.retryBtnText}>Try again</Text>
                </Pressable>
              </View>
            ) : coupons.length === 0 ? (
              <View style={styles.stateCard}>
                <View style={styles.emptyIconWrap}>
                  <CouponIcon size={20} color={c.textTertiary} strokeWidth={1.8} />
                </View>
                <Text style={styles.stateTitle}>No vouchers available right now.</Text>
                <Text style={styles.stateSubtitle}>
                  If you have a promo code, enter it above to apply it to your booking.
                </Text>
              </View>
            ) : (
              <View style={styles.cardsList}>
                {coupons.map((coupon) => {
                  const isApplied = appliedCode !== null && coupon.code.toUpperCase() === appliedCode;
                  const isCardBusy = promo.isBusy && pendingCardCode === coupon.code.toUpperCase();
                  return (
                    <VoucherCard
                      key={coupon.code}
                      coupon={coupon}
                      applied={isApplied}
                      busy={isCardBusy}
                      locked={promo.isBusy || promo.isLocked}
                      currentSubtotal={currentSubtotal}
                      onApply={handleCardApply}
                      onRemove={promo.remove}
                    />
                  );
                })}
              </View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (theme: AppTheme) => {
  const c = getCheckoutColors(theme);
  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: c.surface,
    },
    container: {
      flex: 1,
      backgroundColor: c.bg,
    },
    scrollView: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: checkoutSpace.xl,
      paddingTop: checkoutSpace.xl,
      gap: checkoutSpace.xl,
    },
    inputSection: {
      gap: checkoutSpace.md,
    },
    applyPrimaryBtn: {
      height: 50,
      borderRadius: checkoutRadius.md,
      backgroundColor: c.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    applyPrimaryBtnPressed: {
      backgroundColor: c.accentPressed,
    },
    applyPrimaryBtnDisabled: {
      backgroundColor: c.disabledBg,
    },
    applyPrimaryText: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 15,
      lineHeight: 20,
      color: c.onAccent,
      includeFontPadding: false,
    },
    applyPrimaryTextDisabled: {
      color: c.disabledText,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: c.border,
    },
    listSection: {
      gap: checkoutSpace.md,
    },
    sectionHeading: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 15,
      lineHeight: 20,
      color: c.textPrimary,
    },
    skeletonList: {
      gap: checkoutSpace.md,
    },
    cardsList: {
      gap: checkoutSpace.md,
    },
    stateCard: {
      backgroundColor: c.surface,
      borderRadius: checkoutRadius.card,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: checkoutSpace.xl,
      paddingVertical: checkoutSpace.xxl,
      alignItems: 'center',
      gap: checkoutSpace.sm,
    },
    emptyIconWrap: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: c.bg,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: checkoutSpace.xs,
    },
    stateTitle: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 15,
      lineHeight: 21,
      color: c.textPrimary,
      textAlign: 'center',
    },
    stateSubtitle: {
      fontFamily: fontFamily.inter.regular,
      fontSize: 13.5,
      lineHeight: 19,
      color: c.textSecondary,
      textAlign: 'center',
      maxWidth: 280,
    },
    retryBtn: {
      marginTop: checkoutSpace.sm,
      paddingHorizontal: checkoutSpace.lg,
      paddingVertical: checkoutSpace.sm + 2,
      borderRadius: checkoutRadius.sm + 2,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    retryBtnPressed: {
      backgroundColor: c.surfaceMuted,
    },
    retryBtnText: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 14,
      color: c.textPrimary,
      includeFontPadding: false,
    },
  });
};
