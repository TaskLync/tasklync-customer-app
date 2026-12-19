import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { SummarySectionCard } from './SummarySectionCard';
import { CartItem } from '../../../store/cart.store';
import { fontFamily } from '../../../design';
import { useThemedStyles, type AppTheme } from '../../../theme/useAppTheme';
import { checkoutRadius, checkoutSpace, getCheckoutColors } from '../checkout/checkoutTokens';

export interface SummaryServicesListProps {
  items: CartItem[];
}

export const SummaryServicesList: React.FC<SummaryServicesListProps> = ({ items }) => {
  const styles = useThemedStyles(createStyles);
  const title = items.length > 1 ? 'Services' : 'Service';

  return (
    <SummarySectionCard title={title}>
      <View style={styles.card}>
        {items.map((item, idx) => {
          const hasQuantity = item.quantity && item.quantity > 1;
          const isLast = idx === items.length - 1;
          return (
            <View
              key={`sum-item-${item.serviceId}`}
              style={[styles.itemRow, !isLast && styles.itemRowDivider]}
            >
              <View style={styles.leftInfo}>
                <Text style={styles.serviceName}>
                  {hasQuantity ? `${item.quantity}× ` : ''}
                  {item.serviceName}
                </Text>
              </View>
              <Text style={styles.priceText}>
                Rs. {(hasQuantity ? item.price * item.quantity : item.price).toLocaleString()}
              </Text>
            </View>
          );
        })}
      </View>
    </SummarySectionCard>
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
      paddingHorizontal: checkoutSpace.lg,
      paddingVertical: checkoutSpace.md,
    },
    itemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: checkoutSpace.xs,
      gap: checkoutSpace.lg,
    },
    itemRowDivider: {
      paddingBottom: checkoutSpace.md,
      marginBottom: checkoutSpace.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    leftInfo: {
      flex: 1,
      minWidth: 0,
    },
    serviceName: {
      fontFamily: fontFamily.inter.medium,
      fontSize: 15,
      lineHeight: 21,
      color: c.textPrimary,
    },
    priceText: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 16,
      lineHeight: 22,
      color: c.textPrimary,
      fontVariant: ['tabular-nums'],
    },
  });
};
