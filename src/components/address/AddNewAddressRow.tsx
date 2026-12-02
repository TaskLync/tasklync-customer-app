import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { ChevronRightIcon, PlusIcon } from '../ui/Icon/icons';
import { fontFamily } from '../../design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

export interface AddNewAddressRowProps {
  onAdd?: () => void;
  onPress?: () => void;
}

export const AddNewAddressRow: React.FC<AddNewAddressRowProps> = ({ onAdd, onPress }) => {
  const { colors } = useAppTheme();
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
          <PlusIcon size={18} color={colors.primaryDark} strokeWidth={2.4} />
        </View>
        <Text style={styles.titleText}>Add new address</Text>
      </View>

      <ChevronRightIcon size={18} color={colors.iconSecondary} strokeWidth={2} />
    </Pressable>
  );
};

const createStyles = ({ colors, palette }: AppTheme) => StyleSheet.create({
  rowContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
    backgroundColor: palette.white,
    marginBottom: 8,
  },
  rowPressed: {
    opacity: 0.7,
  },
  leftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  plusCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.bgHover,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  titleText: {
    fontFamily: fontFamily.jakarta.semiBold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.primaryDark,
  },
});
