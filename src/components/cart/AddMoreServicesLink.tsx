import { FC } from 'react';
import { StyleSheet, Text, Pressable } from 'react-native';
import { PlusIcon, ChevronRightIcon } from '../ui/Icon/icons';
import { useRouter } from 'expo-router';
import { fontFamily } from '../../design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import {
  checkoutRadius,
  checkoutSpace,
  getCheckoutColors,
} from '../booking/checkout/checkoutTokens';

interface AddMoreServicesLinkProps {
  workerId?: string | undefined;
  onPress?: (() => void) | undefined;
}

export const AddMoreServicesLink: FC<AddMoreServicesLinkProps> = ({
  workerId,
  onPress,
}) => {
  const theme = useAppTheme();
  const c = getCheckoutColors(theme);
  const styles = useThemedStyles(createStyles);
  const router = useRouter();

  const handlePress = () => {
    if (onPress) {
      onPress();
    } else if (workerId) {
      router.push(`/worker/${workerId}`);
    } else {
      router.push('/(tabs)/explore');
    }
  };

  return (
    <Pressable
      style={({ pressed }) => [styles.container, pressed && styles.pressed]}
      onPress={handlePress}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel="Add more services"
    >
      <PlusIcon size={17} color={c.textPrimary} strokeWidth={2.1} />
      <Text style={styles.linkText}>Add more services</Text>
      <ChevronRightIcon size={17} color={c.textTertiary} strokeWidth={2} />
    </Pressable>
  );
};

const createStyles = (theme: AppTheme) => {
  const c = getCheckoutColors(theme);
  return StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 50,
      paddingHorizontal: checkoutSpace.lg,
      paddingVertical: checkoutSpace.md,
      borderRadius: checkoutRadius.card,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      gap: checkoutSpace.sm + 2,
    },
    pressed: {
      backgroundColor: c.surfaceMuted,
    },
    linkText: {
      flex: 1,
      fontFamily: fontFamily.inter.medium,
      fontSize: 15,
      lineHeight: 20,
      color: c.textPrimary,
    },
  });
};
