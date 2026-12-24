import { useCallback, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';

// Design system
import { fontFamily } from '../../src/design';

// Stores & Hooks
import { useCartStore } from '../../src/store/cart.store';
import { useBookingDraftStore } from '../../src/store/bookingDraft.store';
import { useCreateBooking, type DiscountFailure, type SubmitResult } from '../../src/hooks/useCreateBooking';
import { useBookingQuoteParams } from '../../src/hooks/useBookingQuoteParams';
import { usePromoCode } from '../../src/hooks/usePromoCode';
import { useCheckoutOffers } from '../../src/hooks/useCheckoutOffers';
import { usePayment } from '../../src/hooks/usePayment';
import { useEffect } from 'react';

// Redesigned Checkout Primitives
import { CheckoutHeader } from '../../src/components/booking/checkout/CheckoutHeader';
import { VoucherEntryButton } from '../../src/components/booking/checkout/VoucherEntryButton';
import {
  checkoutRadius,
  checkoutSpace,
  getCheckoutColors,
} from '../../src/components/booking/checkout/checkoutTokens';
import { BookingFooterCTA } from '../../src/components/booking/BookingFooterCTA';

// Summary Cards
import { SummaryWorkerRow } from '../../src/components/booking/summary/SummaryWorkerRow';
import { SummaryServicesList } from '../../src/components/booking/summary/SummaryServicesList';
import { SummaryScheduleRow } from '../../src/components/booking/summary/SummaryScheduleRow';
import { SummaryAddressRow } from '../../src/components/booking/summary/SummaryAddressRow';
import { SummarySectionCard } from '../../src/components/booking/summary/SummarySectionCard';
import { BookingPriceSummary } from '../../src/components/booking/BookingPriceSummary';

// Utils & Theme
import { appliedDiscountName, buildPriceSummaryRows, discountValueLabel, formatRs } from '../../src/utils/offers';
import { useThemedStyles, type AppTheme } from '../../src/theme/useAppTheme';
import { ThemedStatusBar } from '../../src/theme/ThemedStatusBar';
import { showAlert } from '../../src/components/feedback/AppAlert';
import { BookingIssueSheet, type BookingIssueKind } from '../../src/components/booking/BookingIssueSheet';
import { invalidateAvailability } from '../../src/utils/availabilityEvents';
import { checkoutHold } from '../../src/services/booking/checkoutHold';
import { bookingIdempotency } from '../../src/services/booking/bookingIdempotency';
import type { BookingDetails } from '../../src/types/booking.types';

export default function SummaryScreen() {
  const styles = useThemedStyles(createStyles);
  const router = useRouter();

  // Stores
  const cartItems = useCartStore((s) => s.items);
  const cartWorker = useCartStore((s) => s.worker);
  const clearCart = useCartStore((s) => s.clearCart);

  const selectedDate = useBookingDraftStore((s) => s.selectedDate);
  const selectedTimeSlot = useBookingDraftStore((s) => s.selectedTimeSlot);
  const address = useBookingDraftStore((s) => s.address);
  const hydrate = useBookingDraftStore((s) => s.hydrate);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  // Create booking mutation hook
  const { submit, isLoading, error: createError } = useCreateBooking();
  const queryClient = useQueryClient();

  // ── Pricing: authoritative server quote (worker offer + optional applied voucher). ──
  const quoteParams = useBookingQuoteParams();
  const checkout = useCheckoutOffers(quoteParams);
  // Custom-quote pricing has no discount path in the backend, so the voucher UI is hidden for it.
  const isQuotePricing = checkout.offers?.pricing.price_type === 'quote';
  const promo = usePromoCode(quoteParams, !isQuotePricing);

  const pricing = (isQuotePricing ? null : promo.pricing) ?? checkout.offers?.pricing ?? null;
  const appliedDiscount =
    promo.pricing && promo.applied ? promo.applied.discount : checkout.offers?.discount.applied ?? null;
  const priceReady = pricing !== null && !promo.isBusy && !checkout.isFetching;
  const displayTotal = pricing?.estimated_total ?? 0;

  const priceRows = pricing
    ? buildPriceSummaryRows({
        originalAmount: pricing.subtotal_before_discount,
        baseAmount: pricing.base_price,
        platformFee: pricing.platform_fee,
        platformFeePercent: pricing.customer_fee_percent,
        taxAmount: pricing.tax_amount,
        taxLabel: pricing.tax_label,
        taxPercent: pricing.tax_percent,
        discount: appliedDiscount
          ? {
              name: appliedDiscountName(appliedDiscount),
              valueLabel: discountValueLabel(appliedDiscount.discount_type, appliedDiscount.discount_value),
              amount: pricing.discount_on_subtotal,
            }
          : null,
      })
    : [];

  // Navigation to dedicated Apply a Voucher screen
  const openVoucherScreen = useCallback(() => {
    router.push('/booking/voucher' as any);
  }, [router]);

  const handleEditAddress = useCallback(() => {
    router.navigate('/booking/address' as any);
  }, [router]);

  // COD payment handling
  const { initiateCodPayment, isLoading: isPaying } = usePayment();

  const finishCheckout = () => {
    clearCart();
    bookingIdempotency.clear();
  };

  const goToSuccess = (booking: BookingDetails) => {
    const bookingId = booking.id;
    promo.reset();
    finishCheckout();

    // Navigate immediately once the server has durably committed the booking.
    router.replace({ pathname: '/booking/success', params: { bookingId } } as any);

    // Non-blocking background sync:
    // 1. booking-service already wrote booking.created (payment_method: CASH_ON_DELIVERY) to its
    //    transactional outbox so payment-service auto-provisions the COD row via Kafka.
    //    Triggering initiateCodPayment in parallel is an idempotent belt-and-suspenders fast path
    //    (PAYMENT_ALREADY_EXISTS is expected and ignored) without blocking the customer for 1-2s.
    if (!bookingId.startsWith('b-') && !bookingId.startsWith('TL-')) {
      const amount = booking.estimated_total ?? 0;
      void initiateCodPayment(
        bookingId,
        amount > 0 ? amount : undefined,
        booking.worker_id,
      ).catch(() => {});
    }

    // 2. Refresh booking lists & offers after navigation starts so they don't compete for bandwidth.
    queryClient.invalidateQueries({ queryKey: ['bookings-list'] });
    queryClient.invalidateQueries({ queryKey: ['bookings'] });
    queryClient.invalidateQueries({ queryKey: ['active-booking'] });
    queryClient.invalidateQueries({ queryKey: ['checkout-offers'] });
  };

  const handleDiscountFailure = (failure: DiscountFailure) => {
    if (failure.kind === 'continue_without') {
      promo.remove();
      if (failure.code === 'COUPON_ATTEMPTS_LOCKED') promo.markLocked(failure.message);
      showAlert('Discount unavailable', failure.message, [
        { text: 'Review booking', style: 'cancel' },
        {
          text: 'Continue without it',
          onPress: async () => {
            const retry = await submit({});
            if (retry.booking && retry.booking.id) goToSuccess(retry.booking);
            else handleSubmitFailure(retry);
          },
        },
      ]);
      return;
    }
    promo.rejectApplied(failure.message);
    showAlert('Voucher removed', failure.message);
  };

  const [issue, setIssue] = useState<{
    kind: BookingIssueKind;
    reason: string | null;
    attemptRef: string | null;
  } | null>(null);

  const handleSubmitFailure = (result: SubmitResult) => {
    if (result.discountFailure) {
      handleDiscountFailure(result.discountFailure);
      return;
    }
    const f = result.failure;
    if (f && f.kind !== 'other') {
      setIssue({ kind: f.kind, reason: f.reason, attemptRef: f.attemptRef });
      return;
    }
    showAlert("Couldn't place your booking", result.error || createError || 'Please try again.');
  };

  const confirming = useRef(false);

  const handleConfirmBooking = async () => {
    if (confirming.current || isLoading || isPaying || promo.isBusy || !priceReady) return;
    confirming.current = true;
    let result: SubmitResult;
    try {
      result = await submit({ couponCode: promo.codeForSubmit });
    } finally {
      confirming.current = false;
    }
    if (result.booking && result.booking.id) {
      checkoutHold.forget();
      goToSuccess(result.booking);
    } else {
      handleSubmitFailure(result);
    }
  };

  const backToSchedule = (dropSlot: boolean) => {
    setIssue(null);
    if (cartWorker?.id) invalidateAvailability(cartWorker.id);
    if (dropSlot) {
      useBookingDraftStore.getState().setSelectedTimeSlot(null);
      checkoutHold.release();
    }
    router.navigate('/booking/schedule' as any);
  };

  const onIssuePrimary = () => {
    if (!issue) return;
    if (issue.kind === 'retryable') {
      setIssue(null);
      handleConfirmBooking();
    } else if (issue.kind === 'worker_unavailable') {
      setIssue(null);
      checkoutHold.release();
      router.navigate('/(tabs)/explore' as any);
    } else {
      backToSchedule(true);
    }
  };

  const onIssueSecondary = () => {
    if (!issue) return;
    if (issue.kind === 'slot_taken' || issue.kind === 'time_unavailable') {
      backToSchedule(false);
    } else {
      setIssue(null);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ThemedStatusBar />

      <View style={styles.container}>
        {/* Clean Minimal Navigation Header with subtle integrated progress bar */}
        <CheckoutHeader
          title="Review & Confirm"
          showProgress
          progressStep={4}
          totalSteps={4}
        />

        {/* Scrollable Checkout Summary */}
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* 1. Worker Information Card */}
          <SummaryWorkerRow worker={cartWorker} />

          {/* 2. Service Details Card */}
          <SummaryServicesList items={cartItems} />

          {/* 3. Date & Time Card */}
          <SummaryScheduleRow
            selectedDate={selectedDate}
            selectedTimeSlot={selectedTimeSlot}
          />

          {/* 4. Address Card */}
          <SummaryAddressRow address={address} onEdit={handleEditAddress} />

          {/* 5. Apply a Voucher Action / Applied Voucher Card */}
          {!isQuotePricing && quoteParams ? (
            <VoucherEntryButton
              appliedPromo={promo.applied}
              autoOffer={checkout.offers?.discount.applied}
              busy={promo.isBusy}
              onPress={openVoucherScreen}
              onRemove={promo.remove}
            />
          ) : null}

          {/* 6. Price Details Card */}
          <SummarySectionCard title="Price details">
            <View style={styles.priceCard}>
              {checkout.isError && !checkout.offers ? (
                <View style={styles.priceError}>
                  <Text style={styles.priceErrorText}>
                    {quoteParams
                      ? "We couldn't load your price. Check your connection and try again."
                      : 'Choose a valid address and time to see your price.'}
                  </Text>
                  {quoteParams ? (
                    <Pressable
                      onPress={() => checkout.refetch()}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="Retry loading price"
                    >
                      <Text style={styles.priceErrorRetry}>Try again</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : (
                <BookingPriceSummary
                  rows={priceRows}
                  total={displayTotal}
                  loading={!pricing || checkout.isFetching || promo.isBusy}
                  showEscrowNote={false}
                />
              )}
            </View>
          </SummarySectionCard>
        </ScrollView>

        {/* Sticky Bottom Action Area */}
        <BookingFooterCTA
          label="Confirm Booking"
          caption={priceReady ? 'Total' : undefined}
          subtext={priceReady ? formatRs(displayTotal) : 'Calculating…'}
          enabled={priceReady}
          loading={isLoading || isPaying}
          onPress={handleConfirmBooking}
          accessibilityLabel={`Confirm booking for total ${formatRs(displayTotal)}`}
          placement="inline"
        />
      </View>

      {issue ? (
        <BookingIssueSheet
          visible
          kind={issue.kind}
          reason={issue.reason}
          attemptRef={issue.attemptRef}
          primaryLoading={isLoading}
          onPrimary={onIssuePrimary}
          onSecondary={onIssueSecondary}
          onDismiss={() => setIssue(null)}
        />
      ) : null}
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
      paddingTop: checkoutSpace.lg,
      paddingBottom: checkoutSpace.xxl,
      gap: checkoutSpace.xl,
    },
    priceCard: {
      backgroundColor: c.surface,
      borderRadius: checkoutRadius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: checkoutSpace.lg,
    },
    priceError: {
      gap: checkoutSpace.sm + 2,
    },
    priceErrorText: {
      fontFamily: fontFamily.inter.regular,
      fontSize: 14,
      lineHeight: 20,
      color: c.textSecondary,
    },
    priceErrorRetry: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 14,
      color: c.textPrimary,
      includeFontPadding: false,
    },
  });
};
