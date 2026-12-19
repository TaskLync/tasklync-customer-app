import { FC } from 'react';
import { StyleSheet, View, Text } from 'react-native';
import { PriceSummaryRow } from './PriceSummaryRow';
import { CartTotalRow } from './CartTotalRow';
import { EscrowNote } from './EscrowNote';
import { CartTotals } from '../../hooks/useCartTotals';
import { usePricingConfig } from '../../hooks/usePricingConfig';
import { platformFeeLabel, taxLabel } from '../../utils/feeDisplay';
import { fontFamily } from '../../design';
import { useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import {
  checkoutRadius,
  checkoutSpace,
  getCheckoutColors,
} from '../booking/checkout/checkoutTokens';

interface CartSummaryProps {
  totals: CartTotals;
}

/**
 * Cart summary matching the Review & Confirm price card.
 */
export const CartSummary: FC<CartSummaryProps> = ({ totals }) => {
  const styles = useThemedStyles(createStyles);
  const { data: cfg } = usePricingConfig();

  const feeOn = cfg?.customerFeeEnabled === true;
  const taxOn = cfg?.taxEnabled === true;
  const extraAtCheckout = feeOn || taxOn;

  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel} accessibilityRole="header">
        Price summary
      </Text>
      <View style={styles.card}>
        <PriceSummaryRow label="Subtotal" amount={totals.subtotal} />
        {cfg ? (
          <PriceSummaryRow
            label={platformFeeLabel(feeOn ? cfg.customerFeePercent : null)}
            amount={0}
            display={feeOn ? 'Added at checkout' : 'FREE'}
          />
        ) : null}
        {cfg && taxOn ? (
          <PriceSummaryRow label={taxLabel(cfg.taxLabel, cfg.taxPercent)} amount={0} display="Added at checkout" />
        ) : null}
        <CartTotalRow total={totals.subtotal} label={extraAtCheckout ? 'Service total' : 'Total payable'} />
        <EscrowNote />
      </View>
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
    card: {
      backgroundColor: c.surface,
      borderRadius: checkoutRadius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: checkoutSpace.lg,
    },
  });
};
