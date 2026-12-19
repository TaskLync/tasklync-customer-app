import { FC, useState } from 'react';
import { StyleSheet, View, Text, TextInput, Pressable } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
} from 'react-native-reanimated';
import { ChevronDownIcon, ChevronUpIcon } from '../ui/Icon/icons';
import { fontFamily } from '../../design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import {
  checkoutRadius,
  checkoutSpace,
  getCheckoutColors,
} from '../booking/checkout/checkoutTokens';

interface CartNoteInputProps {
  value: string;
  onChangeText: (text: string) => void;
}

export const CartNoteInput: FC<CartNoteInputProps> = ({
  value,
  onChangeText,
}) => {
  const theme = useAppTheme();
  const c = getCheckoutColors(theme);
  const styles = useThemedStyles(createStyles);
  const [isExpanded, setIsExpanded] = useState(Boolean(value));
  const opacity = useSharedValue(isExpanded ? 1 : 0);

  const toggleExpand = () => {
    const nextState = !isExpanded;
    setIsExpanded(nextState);
    opacity.value = withTiming(nextState ? 1 : 0, { duration: 160 });
  };

  const animatedInputStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <View style={styles.card}>
      <Pressable
        style={({ pressed }) => [styles.headerRow, pressed && styles.headerPressed]}
        onPress={toggleExpand}
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel={isExpanded ? 'Collapse note for worker' : 'Add note for worker'}
      >
        <Text style={styles.headerText}>
          {value ? 'Note for worker' : 'Add a note for the worker'}
        </Text>

        {isExpanded ? (
          <ChevronUpIcon size={18} color={c.textTertiary} strokeWidth={2} />
        ) : (
          <ChevronDownIcon size={18} color={c.textTertiary} strokeWidth={2} />
        )}
      </Pressable>

      {isExpanded ? (
        <Animated.View style={[styles.inputContainer, animatedInputStyle]}>
          <TextInput
            style={styles.input}
            placeholder="E.g., ring the doorbell twice, bring a ladder..."
            placeholderTextColor={c.textTertiary}
            value={value}
            onChangeText={onChangeText}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
          />
        </Animated.View>
      ) : null}
    </View>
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
      overflow: 'hidden',
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: checkoutSpace.lg,
      paddingVertical: checkoutSpace.md + 2,
    },
    headerPressed: {
      backgroundColor: c.surfaceMuted,
    },
    headerText: {
      fontFamily: fontFamily.inter.medium,
      fontSize: 15,
      lineHeight: 20,
      color: c.textPrimary,
    },
    inputContainer: {
      paddingHorizontal: checkoutSpace.lg,
      paddingBottom: checkoutSpace.lg,
    },
    input: {
      fontFamily: fontFamily.inter.regular,
      fontSize: 14,
      lineHeight: 20,
      color: c.textPrimary,
      minHeight: 76,
      padding: checkoutSpace.md,
      backgroundColor: c.bg,
      borderRadius: checkoutRadius.md - 2,
      borderWidth: 1,
      borderColor: c.border,
    },
  });
};
