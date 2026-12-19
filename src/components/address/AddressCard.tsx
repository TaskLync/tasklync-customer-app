import { View, Text, Pressable, StyleSheet } from 'react-native';
import { CheckIcon } from '../ui/Icon/icons';
import { Address } from '../../types/address.types';
import { labelToIcon } from '../../utils/address';
import { DefaultAddressBadge } from './DefaultAddressBadge';
import { fontFamily } from '../../design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import {
  checkoutRadius,
  checkoutSpace,
  getCheckoutColors,
} from '../booking/checkout/checkoutTokens';

export interface AddressCardProps {
  address: Address;
  onPress?: ((address: Address) => void) | undefined;
  onLongPress?: ((address: Address) => void) | undefined;
  isSelected?: boolean | undefined;
  onSelect?: ((address: any) => void) | undefined;
}

export const AddressCard: React.FC<AddressCardProps> = ({
  address,
  onPress,
  onLongPress,
  isSelected,
  onSelect,
}) => {
  const theme = useAppTheme();
  const c = getCheckoutColors(theme);
  const styles = useThemedStyles(createStyles);
  const { label, custom_label, address_line, city, is_default } = address as any;
  const displayLabel = custom_label || label || 'Address';
  const IconComponent = labelToIcon(label);

  const isSelectionMode = isSelected !== undefined;

  const handlePress = () => {
    if (onSelect) {
      onSelect(address);
    } else if (onPress) {
      onPress(address);
    }
  };

  const handleLongPress = () => {
    if (onLongPress) {
      onLongPress(address);
    }
  };

  const street = address_line || (address as any).street || '';
  const fullAddressLine = [street, city].filter(Boolean).join(', ');
  const a11yLabel = `${displayLabel}, ${fullAddressLine}${
    is_default ? ', Default address' : ''
  }${isSelectionMode && isSelected ? ', selected' : ''}`;

  return (
    <Pressable
      onPress={handlePress}
      onLongPress={handleLongPress}
      delayLongPress={400}
      style={({ pressed }) => [
        styles.card,
        isSelectionMode && isSelected && styles.cardSelected,
        pressed && styles.cardPressed,
      ]}
      accessibilityRole={isSelectionMode ? 'radio' : 'button'}
      accessibilityState={isSelectionMode ? { selected: isSelected } : undefined}
      accessibilityLabel={a11yLabel}
      accessibilityHint={
        isSelectionMode
          ? 'Double tap to select this address'
          : 'Double tap to edit address. Long press for options.'
      }
    >
      <View style={styles.contentRow}>
        {/* Left: Neutral icon container */}
        <View
          style={[
            styles.iconCircle,
            isSelectionMode && isSelected && styles.iconCircleSelected,
          ]}
        >
          <IconComponent
            size={18}
            color={isSelectionMode && isSelected ? c.surface : c.textSecondary}
            strokeWidth={1.9}
          />
        </View>

        {/* Middle: Label + multiline address */}
        <View style={styles.textContainer}>
          <Text
            style={styles.labelTitle}
            numberOfLines={1}
            maxFontSizeMultiplier={1.3}
          >
            {displayLabel}
          </Text>
          <Text
            style={styles.addressSubtitle}
            numberOfLines={2}
            ellipsizeMode="tail"
            maxFontSizeMultiplier={1.3}
          >
            {fullAddressLine}
          </Text>
        </View>

        {/* Right: Selection indicator or Default badge */}
        {isSelectionMode ? (
          <View
            style={[
              styles.radioOuter,
              isSelected ? styles.radioOuterSelected : styles.radioOuterUnselected,
            ]}
          >
            {isSelected ? <CheckIcon size={12} color={c.surface} strokeWidth={3} /> : null}
          </View>
        ) : (
          <View style={styles.rightContainer}>
            {is_default ? <DefaultAddressBadge /> : <View style={styles.emptyBadgeSpacer} />}
          </View>
        )}
      </View>
    </Pressable>
  );
};

const createStyles = (theme: AppTheme) => {
  const c = getCheckoutColors(theme);
  return StyleSheet.create({
    card: {
      minHeight: 72,
      paddingHorizontal: checkoutSpace.lg,
      paddingVertical: checkoutSpace.md + 2,
      backgroundColor: c.surface,
      borderRadius: checkoutRadius.card,
      borderWidth: 1,
      borderColor: c.border,
      marginBottom: checkoutSpace.sm + 2,
      justifyContent: 'center',
    },
    cardSelected: {
      borderColor: c.textPrimary,
      borderWidth: 1.4,
    },
    cardPressed: {
      backgroundColor: c.surfaceMuted,
    },
    contentRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    iconCircle: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: c.bg,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: checkoutSpace.md,
    },
    iconCircleSelected: {
      backgroundColor: c.textPrimary,
    },
    textContainer: {
      flex: 1,
      justifyContent: 'center',
      marginRight: checkoutSpace.md,
    },
    labelTitle: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 15,
      lineHeight: 20,
      color: c.textPrimary,
    },
    addressSubtitle: {
      fontFamily: fontFamily.inter.regular,
      fontSize: 13.5,
      lineHeight: 19,
      color: c.textSecondary,
      marginTop: 2,
    },
    rightContainer: {
      minWidth: 54,
      alignItems: 'flex-end',
      justifyContent: 'center',
    },
    emptyBadgeSpacer: {
      width: 1,
      height: 1,
    },
    radioOuter: {
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
    },
    radioOuterUnselected: {
      borderWidth: 1.6,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    radioOuterSelected: {
      backgroundColor: c.textPrimary,
    },
  });
};
