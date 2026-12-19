import { FC } from 'react';
import { StyleSheet, View, Text, Pressable } from 'react-native';
import { CartItem as CartItemType } from '../../store/cart.store';
import { fontFamily } from '../../design';
import { useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import { checkoutSpace, getCheckoutColors } from '../booking/checkout/checkoutTokens';

interface CartItemProps {
  item: CartItemType;
  onRemove: (serviceId: string) => void;
}

/** One selected service inside the Cart card: name, price, Remove. */
export const CartItem: FC<CartItemProps> = ({ item, onRemove }) => {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.cardRow}>
      <View style={styles.infoCol}>
        <Text style={styles.serviceName} numberOfLines={2}>
          {item.serviceName}
        </Text>
        <Text style={styles.priceText}>Rs. {item.price.toLocaleString()}</Text>
      </View>

      <Pressable
        onPress={() => onRemove(item.serviceId)}
        hitSlop={10}
        style={({ pressed }) => [styles.removeBtn, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`Remove ${item.serviceName}`}
      >
        <Text style={styles.removeText}>Remove</Text>
      </Pressable>
    </View>
  );
};

const createStyles = (theme: AppTheme) => {
  const c = getCheckoutColors(theme);
  return StyleSheet.create({
    cardRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: checkoutSpace.lg,
      paddingVertical: checkoutSpace.md + 2,
      backgroundColor: c.surface,
    },
    infoCol: {
      flex: 1,
      minWidth: 0,
      paddingRight: checkoutSpace.md,
    },
    serviceName: {
      fontFamily: fontFamily.inter.medium,
      fontSize: 15,
      lineHeight: 21,
      color: c.textPrimary,
    },
    priceText: {
      marginTop: 3,
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 14,
      lineHeight: 20,
      color: c.textSecondary,
      fontVariant: ['tabular-nums'],
    },
    removeBtn: {
      minHeight: 32,
      paddingHorizontal: checkoutSpace.xs,
      justifyContent: 'center',
    },
    pressed: {
      opacity: 0.55,
    },
    removeText: {
      fontFamily: fontFamily.inter.medium,
      fontSize: 13,
      lineHeight: 18,
      color: c.textSecondary,
    },
  });
};
