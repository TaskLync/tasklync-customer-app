import { forwardRef, useEffect, useState } from 'react';
import {
  View,
  TextInput,
  Pressable,
  StyleSheet,
  Platform,
  type TextInputProps,
} from 'react-native';
import Animated, {
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { fontFamily } from '../../design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

const INPUT_HEIGHT = 64;
const INPUT_RADIUS = 16;

export interface FloatingAddressInputProps
  extends Omit<TextInputProps, 'placeholder' | 'placeholderTextColor' | 'style'> {
  label: string;
  value: string;
  hasError?: boolean;
  /** Optional hint shown only while focused so it never overlaps the resting floating label. */
  placeholder?: string | undefined;
  placeholderTextColor?: string | undefined;
  /** Surface color behind the input so the floating label cleanly masks the top border notch. */
  surfaceBackgroundColor?: string;
}

/**
 * Outlined floating-label address input inspired by Foodpanda's minimalist checkout field.
 *
 * - Empty & unfocused: label rests vertically centered inside the field.
 * - Focused or filled: label smoothly floats onto the top border edge with a matching
 *   surface mask creating a clean visual notch in the border.
 */
export const FloatingAddressInput = forwardRef<TextInput, FloatingAddressInputProps>(
  (
    {
      label,
      value,
      hasError = false,
      onFocus,
      onBlur,
      placeholder,
      placeholderTextColor,
      surfaceBackgroundColor,
      editable = true,
      ...rest
    },
    ref,
  ) => {
    const theme = useAppTheme();
    const styles = useThemedStyles(createStyles);
    const [focused, setFocused] = useState(false);

    const hasText = value.length > 0;
    const shouldFloat = focused || hasText;

    const floatProgress = useSharedValue(shouldFloat ? 1 : 0);
    const focusProgress = useSharedValue(focused ? 1 : 0);

    useEffect(() => {
      floatProgress.value = withTiming(shouldFloat ? 1 : 0, { duration: 160 });
    }, [shouldFloat, floatProgress]);

    useEffect(() => {
      focusProgress.value = withTiming(focused ? 1 : 0, { duration: 160 });
    }, [focused, focusProgress]);

    const bgSurface = surfaceBackgroundColor ?? (theme.isDark ? theme.colors.neutralBg : '#FFFFFF');
    const idleBorder = theme.isDark ? theme.colors.border : '#DADFDA';
    const focusBorder = theme.isDark ? theme.colors.neutralInkSecondary : '#737A77';
    const labelColorIdle = theme.isDark ? theme.colors.neutralInkSecondary : '#737A77';
    const labelColorFocused = theme.isDark ? theme.colors.neutralInk : '#737A77';
    const errorColor = theme.colors.borderError;

    const boxAnimatedStyle = useAnimatedStyle(() => {
      if (hasError) {
        return {
          borderColor: errorColor,
          borderWidth: 1.4,
        };
      }
      return {
        borderColor: interpolateColor(focusProgress.value, [0, 1], [idleBorder, focusBorder]),
        borderWidth: interpolate(focusProgress.value, [0, 1], [1, 1.4]),
      };
    }, [hasError, errorColor, idleBorder, focusBorder]);

    const labelWrapAnimatedStyle = useAnimatedStyle(() => ({
      transform: [
        { translateY: interpolate(floatProgress.value, [0, 1], [0, -INPUT_HEIGHT / 2]) },
        { translateX: interpolate(floatProgress.value, [0, 1], [0, -2]) },
      ],
    }));

    const labelTextAnimatedStyle = useAnimatedStyle(() => ({
      fontSize: interpolate(floatProgress.value, [0, 1], [15, 13]),
      lineHeight: interpolate(floatProgress.value, [0, 1], [20, 16]),
      color: hasError
        ? errorColor
        : interpolateColor(focusProgress.value, [0, 1], [labelColorIdle, labelColorFocused]),
    }), [hasError, errorColor, labelColorIdle, labelColorFocused]);

    return (
      <View style={styles.wrapper}>
        <Pressable
          accessible={false}
          onPress={() => {
            if (!editable) return;
            if (typeof ref !== 'function' && ref?.current) {
              ref.current.focus();
            }
          }}
        >
          <Animated.View style={[styles.fieldBox, { backgroundColor: bgSurface }, boxAnimatedStyle]}>
            <Animated.View
              pointerEvents="none"
              style={[
                styles.labelWrap,
                { backgroundColor: shouldFloat ? bgSurface : 'transparent' },
                labelWrapAnimatedStyle,
              ]}
            >
              <Animated.Text
                style={[styles.labelText, labelTextAnimatedStyle]}
                numberOfLines={1}
                maxFontSizeMultiplier={1.2}
              >
                {label}
              </Animated.Text>
            </Animated.View>

            <TextInput
              ref={ref}
              value={value}
              editable={editable}
              onFocus={(e) => {
                setFocused(true);
                onFocus?.(e);
              }}
              onBlur={(e) => {
                setFocused(false);
                onBlur?.(e);
              }}
              selectionColor={theme.isDark ? theme.colors.neutralInk : '#171A19'}
              style={styles.input}
              {...rest}
              placeholder={focused ? placeholder : undefined}
              placeholderTextColor={placeholderTextColor}
            />
          </Animated.View>
        </Pressable>
      </View>
    );
  },
);

FloatingAddressInput.displayName = 'FloatingAddressInput';

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    wrapper: {
      width: '100%',
      paddingTop: 8, // Clearance for floating label notch above top border
    },
    fieldBox: {
      height: INPUT_HEIGHT,
      borderRadius: INPUT_RADIUS,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      position: 'relative',
    },
    labelWrap: {
      position: 'absolute',
      left: 12,
      paddingHorizontal: 6,
      justifyContent: 'center',
      zIndex: 2,
    },
    labelText: {
      fontFamily: fontFamily.inter.regular,
      includeFontPadding: false,
    },
    input: {
      flex: 1,
      height: '100%',
      fontFamily: fontFamily.inter.regular,
      fontSize: 16,
      color: theme.isDark ? theme.colors.neutralInk : '#171A19',
      paddingVertical: 0,
      ...(Platform.OS === 'android' ? { textAlignVertical: 'center' as const } : {}),
    },
  });
