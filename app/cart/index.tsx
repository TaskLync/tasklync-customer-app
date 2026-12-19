import { useEffect } from 'react';
import { StyleSheet, View, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useCartStore } from '../../src/store/cart.store';
import { useCartTotals } from '../../src/hooks/useCartTotals';

import { CheckoutHeader } from '../../src/components/booking/checkout/CheckoutHeader';
import { checkoutSpace, getCheckoutColors } from '../../src/components/booking/checkout/checkoutTokens';
import { CartWorkerCard } from '../../src/components/cart/CartWorkerCard';
import { CartItemList } from '../../src/components/cart/CartItemList';
import { AddMoreServicesLink } from '../../src/components/cart/AddMoreServicesLink';
import { CartNoteInput } from '../../src/components/cart/CartNoteInput';
import { CartSummary } from '../../src/components/cart/CartSummary';
import { ProceedFooter } from '../../src/components/cart/ProceedFooter';
import { EmptyCart } from '../../src/components/feedback/EmptyState/EmptyCart';
import { useThemedStyles, type AppTheme } from '../../src/theme/useAppTheme';
import { ThemedStatusBar } from '../../src/theme/ThemedStatusBar';

export default function CartScreen() {
  const styles = useThemedStyles(createStyles);

  const items = useCartStore((state) => state.items);
  const worker = useCartStore((state) => state.worker);
  const note = useCartStore((state) => state.note);

  const removeItem = useCartStore((state) => state.removeItem);
  const setNote = useCartStore((state) => state.setNote);
  const hydrate = useCartStore((state) => state.hydrate);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  const totals = useCartTotals();
  const hasItems = items.length > 0;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ThemedStatusBar />

      <View style={styles.screenContainer}>
        {/* Unified Funnel Header (Step 1 of 4) */}
        <CheckoutHeader
          title="Your Cart"
          showProgress={hasItems}
          progressStep={1}
          totalSteps={4}
        />

        {hasItems ? (
          <View style={styles.contentWrapper}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled"
            >
              {/* 1. Selected Worker Card */}
              <CartWorkerCard worker={worker} />

              {/* 2. Selected Services List Card */}
              <CartItemList items={items} onRemoveItem={removeItem} />

              {/* 3. Add More Services Secondary Action */}
              <AddMoreServicesLink workerId={worker?.id} />

              {/* 4. Optional Note Card */}
              <CartNoteInput value={note} onChangeText={setNote} />

              {/* 5. Price Summary Card */}
              <CartSummary totals={totals} />
            </ScrollView>

            {/* Sticky Bottom Action */}
            <ProceedFooter total={totals.subtotal} itemCount={totals.itemCount} />
          </View>
        ) : (
          <EmptyCart />
        )}
      </View>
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
    screenContainer: {
      flex: 1,
      backgroundColor: c.bg,
    },
    contentWrapper: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: checkoutSpace.xl,
      paddingTop: checkoutSpace.lg,
      paddingBottom: checkoutSpace.xxl,
      gap: checkoutSpace.lg,
    },
  });
};
