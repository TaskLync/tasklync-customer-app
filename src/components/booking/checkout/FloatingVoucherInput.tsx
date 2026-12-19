import React, { useEffect, useRef, useState } from 'react';
import { View, TextInput, Text, Pressable, StyleSheet, Platform } from 'react-native';
import Animated, {
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { AlertCircleIcon, CloseIcon } from '../../ui/Icon/icons';
import { fontFamily } from '../../../design';
import { CODE_MAX_LENGTH } from '../../../utils/offers';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../../theme/useAppTheme';
import { checkoutRadius, checkoutSpace, getCheckoutColors } from './checkoutTokens';

export interface FloatingVoucherInputProps {
  value: string;
  onChangeText: (text: string) => void;
  onSubmit: () => void;
  label?: string;
  disabled?: boolean;
  errorMessage?: string | null;
  autoFocus?: boolean;
  /** Background color of the surface behind the input, used to mask the top border notch behind the floating label. */
  surfaceBackgroundColor?: string;
}

const INPUT_HEIGHT = 54;

/**
 * React Native outlined floating-label text input.
 *
 * - Unfocused & empty: label rests vertically centered inside the input.
 * - Focused or non-empty: label animates smoothly to the upper border edge with
 *   a matching background mask so the border visually separates around the label.
 */
export const FloatingVoucherInput: React.FC<FloatingVoucherInputProps> = ({
  value,
  onChangeText,
  onSubmit,
  label = 'Enter voucher code',
  disabled = false,
  errorMessage = null,
  autoFocus = false,
  surfaceBackgroundColor,
}) => {
  const theme = useAppTheme();
  const c = getCheckoutColors(theme);
  const styles = useThemedStyles(createStyles);
  const inputRef = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);

  const hasText = value.length > 0;
  const shouldFloat = focused || hasText;

  // 0 = resting inside, 1 = floating on top border
  const floatProgress = useSharedValue(shouldFloat ? 1 : 0);
  const focusProgress = useSharedValue(focused ? 1 : 0);

  useEffect(() => {
    floatProgress.value = withTiming(shouldFloat ? 1 : 0, { duration: 160 });
  }, [shouldFloat, floatProgress]);

  useEffect(() => {
    focusProgress.value = withTiming(focused ? 1 : 0, { duration: 160 });
  }, [focused, focusProgress]);

  const hasError = Boolean(errorMessage);
  const labelBg = surfaceBackgroundColor ?? c.bg;

  const containerAnimatedStyle = useAnimatedStyle(() => {
    if (hasError) {
      return {
        borderColor: c.danger,
        borderWidth: 1.4,
      };
    }
    return {
      borderColor: interpolateColor(focusProgress.value, [0, 1], [c.border, c.borderFocused]),
      borderWidth: interpolate(focusProgress.value, [0, 1], [1.1, 1.5]),
    };
  }, [hasError, c.danger, c.border, c.borderFocused]);

  const labelContainerAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(floatProgress.value, [0, 1], [0, -INPUT_HEIGHT / 2]) },
      { translateX: interpolate(floatProgress.value, [0, 1], [0, -2]) },
    ],
  }));

  const labelTextAnimatedStyle = useAnimatedStyle(() => ({
    fontSize: interpolate(floatProgress.value, [0, 1], [15, 12]),
    lineHeight: interpolate(floatProgress.value, [0, 1], [20, 15]),
    color: hasError
      ? c.danger
      : interpolateColor(
          focusProgress.value,
          [0, 1],
          [hasText ? c.textSecondary : c.textTertiary, c.textPrimary],
        ),
  }), [hasError, hasText, c.danger, c.textSecondary, c.textTertiary, c.textPrimary]);

  return (
    <View style={styles.wrapper}>
      <Pressable
        onPress={() => {
          if (!disabled) inputRef.current?.focus();
        }}
        accessible={false}
      >
        <Animated.View style={[styles.fieldBox, disabled && styles.fieldDisabled, containerAnimatedStyle]}>
          {/* Floating label anchored at vertical center; animates up to border line */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.floatingLabelWrap,
              { backgroundColor: shouldFloat ? labelBg : 'transparent' },
              labelContainerAnimatedStyle,
            ]}
          >
            <Animated.Text style={[styles.floatingLabelText, labelTextAnimatedStyle]} numberOfLines={1}>
              {label}
            </Animated.Text>
          </Animated.View>

          <TextInput
            ref={inputRef}
            value={value}
            onChangeText={onChangeText}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onSubmitEditing={onSubmit}
            editable={!disabled}
            autoFocus={autoFocus}
            autoCapitalize="characters"
            autoCorrect={false}
            spellCheck={false}
            maxLength={CODE_MAX_LENGTH}
            returnKeyType="done"
            selectionColor={c.textPrimary}
            style={styles.input}
            accessibilityLabel={label}
            accessibilityHint="Type a voucher or promo code to apply to your booking"
          />

          {hasText && !disabled ? (
            <Pressable
              onPress={() => {
                onChangeText('');
                inputRef.current?.focus();
              }}
              hitSlop={10}
              style={({ pressed }) => [styles.clearBtn, pressed && styles.clearBtnPressed]}
              accessibilityRole="button"
              accessibilityLabel="Clear voucher code"
            >
              <CloseIcon size={16} color={c.textSecondary} strokeWidth={2.2} />
            </Pressable>
          ) : null}
        </Animated.View>
      </Pressable>

      {errorMessage ? (
        <View style={styles.errorRow} accessibilityLiveRegion="polite">
          <AlertCircleIcon size={14} color={c.danger} strokeWidth={2} />
          <Text style={styles.errorText}>{errorMessage}</Text>
        </View>
      ) : null}
    </View>
  );
};

const createStyles = (theme: AppTheme) => {
  const c = getCheckoutColors(theme);
  return StyleSheet.create({
    wrapper: {
      width: '100%',
      paddingTop: 6, // Room for elevated label above top border
    },
    fieldBox: {
      height: INPUT_HEIGHT,
      borderRadius: checkoutRadius.md,
      backgroundColor: c.surface,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: checkoutSpace.lg,
      position: 'relative',
    },
    fieldDisabled: {
      opacity: 0.65,
    },
    floatingLabelWrap: {
      position: 'absolute',
      left: checkoutSpace.md,
      paddingHorizontal: 5,
      justifyContent: 'center',
      zIndex: 2,
    },
    floatingLabelText: {
      fontFamily: fontFamily.inter.medium,
      includeFontPadding: false,
    },
    input: {
      flex: 1,
      height: '100%',
      fontFamily: fontFamily.inter.medium,
      fontSize: 15,
      letterSpacing: 0.4,
      color: c.textPrimary,
      paddingVertical: 0,
      ...(Platform.OS === 'android' ? { textAlignVertical: 'center' as const } : {}),
    },
    clearBtn: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      marginLeft: checkoutSpace.xs,
    },
    clearBtnPressed: {
      backgroundColor: c.surfaceMuted,
    },
    errorRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 6,
      marginTop: checkoutSpace.sm,
      paddingHorizontal: 2,
    },
    errorText: {
      flex: 1,
      fontFamily: fontFamily.inter.regular,
      fontSize: 13,
      lineHeight: 18,
      color: c.danger,
    },
  });
};
