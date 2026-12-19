import { FC } from 'react';
import { StyleSheet, View, Text } from 'react-native';
import { CartItem as CartItemType } from '../../store/cart.store';
import { CartItem } from './CartItem';
import { SwipeToDeleteRow } from './SwipeToDeleteRow';
import { CartSkeletonItem } from './CartSkeletonItem';
import { SkeletonGroup } from '../ui/Skeleton/Skeleton';
import { fontFamily } from '../../design';
import { useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import {
  checkoutRadius,
  checkoutSpace,
  getCheckoutColors,
} from '../booking/checkout/checkoutTokens';

interface CartItemListProps {
  items: CartItemType[];
  isLoading?: boolean;
  onRemoveItem: (serviceId: string) => void;
}

/** Selected services wrapped in a single clean white card. Swipe left or tap Remove to take one out. */
export const CartItemList: FC<CartItemListProps> = ({ items, isLoading = false, onRemoveItem }) => {
  const styles = useThemedStyles(createStyles);

  if (isLoading) {
    return (
      <SkeletonGroup style={styles.card} accessibilityLabel="Loading cart">
        <CartSkeletonItem />
        <CartSkeletonItem />
      </SkeletonGroup>
    );
  }

  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel} accessibilityRole="header">
        {items.length > 1 ? 'Selected services' : 'Selected service'}
      </Text>
      <View style={styles.card}>
        {items.map((item, idx) => (
          <View key={item.serviceId} style={idx < items.length - 1 ? styles.divider : undefined}>
            <SwipeToDeleteRow onDelete={() => onRemoveItem(item.serviceId)}>
              <CartItem item={item} onRemove={onRemoveItem} />
            </SwipeToDeleteRow>
          </View>
        ))}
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
      overflow: 'hidden',
    },
    divider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
  });
};
