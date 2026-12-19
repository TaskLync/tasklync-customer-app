import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { ChevronRightIcon, PlusIcon } from '../ui/Icon/icons';
import { fontFamily } from '../../design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import {
  checkoutRadius,
  checkoutSpace,
  getCheckoutColors,
} from '../booking/checkout/checkoutTokens';

export interface AddNewAddressRowProps {
  onAdd?: () => void;
  onPress?: () => void;
}

export const AddNewAddressRow: React.FC<AddNewAddressRowProps> = ({ onAdd, onPress }) => {
  const theme = useAppTheme();
  const c = getCheckoutColors(theme);
  const styles = useThemedStyles(createStyles);

  const handlePress = () => {
    if (onPress) {
      onPress();
    } else if (onAdd) {
      onAdd();
    }
  };

  return (
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [
        styles.rowContainer,
        pressed && styles.rowPressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel="Add new delivery address"
    >
      <View style={styles.leftGroup}>
        <View style={styles.plusCircle}>
          <PlusIcon size={17} color={c.textPrimary} strokeWidth={2.2} />
        </View>
        <Text style={styles.titleText}>Add new address</Text>
      </View>

      <ChevronRightIcon size={18} color={c.textTertiary} strokeWidth={2} />
    </Pressable>
  );
};

const createStyles = (theme: AppTheme) => {
  const c = getCheckoutColors(theme);
  return StyleSheet.create({
    rowContainer: {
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
    rowPressed: {
      backgroundColor: c.surfaceMuted,
    },
    leftGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: checkoutSpace.md,
    },
    plusCircle: {
      width: 34,
      height: 34,
      borderRadius: 9,
      backgroundColor: c.bg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    titleText: {
      fontFamily: fontFamily.inter.medium,
      fontSize: 15,
      lineHeight: 20,
      color: c.textPrimary,
    },
  });
};
