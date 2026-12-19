import { forwardRef, useEffect, useRef, useState } from 'react';
import {
  View,
  TextInput as RNTextInput,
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
import { Text } from '@components/ui/Text';
import { fontFamily } from '@design/index';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../../theme/useAppTheme';

const FIELD_HEIGHT = 54;
const FIELD_RADIUS = 12;

export interface FloatingLabelInputProps
  extends Omit<TextInputProps, 'placeholder' | 'placeholderTextColor' | 'style'> {
  label: string;
  value: string;
  error?: string | undefined;
  /** Surface color behind the input so the floating label cleanly masks the top border notch. */
  surfaceBackgroundColor?: string | undefined;
}

/**
 * Reusable Material-style outlined floating-label input matching Tasklync's PhoneInput.
 *
 * - Empty & unfocused: label sits centered inside the field.
 * - Focused: label smoothly floats onto the top border edge with a matching notch mask
 *   and Tasklync brand green focus highlight.
 * - Filled & unfocused: label stays floating cleanly above the entered value.
 */
export const FloatingLabelInput = forwardRef<RNTextInput, FloatingLabelInputProps>(
  (
    {
      label,
      value,
      error,
      onFocus,
      onBlur,
      surfaceBackgroundColor,
      editable = true,
      ...rest
    },
    ref,
  ) => {
    const { colors, isDark } = useAppTheme();
    const styles = useThemedStyles(createStyles);
    const innerRef = useRef<RNTextInput | null>(null);
    const [focused, setFocused] = useState(false);

    const hasText = value.length > 0;
    const hasError = Boolean(error);
    const shouldFloat = focused || hasText;

    const floatProgress = useSharedValue(shouldFloat ? 1 : 0);
    const focusProgress = useSharedValue(focused ? 1 : 0);

    useEffect(() => {
      floatProgress.value = withTiming(shouldFloat ? 1 : 0, { duration: 160 });
    }, [shouldFloat, floatProgress]);

    useEffect(() => {
      focusProgress.value = withTiming(focused ? 1 : 0, { duration: 160 });
    }, [focused, focusProgress]);

    const surfaceBg = surfaceBackgroundColor ?? colors.bgCard;
    const idleBorder = isDark ? colors.border : '#DADFDA';
    const focusBorder = colors.primaryDark;
    const labelIdle = isDark ? colors.neutralInkSecondary : '#737A77';
    const labelFocused = colors.primaryDark;
    const errorColor = colors.borderError;

    const boxAnimatedStyle = useAnimatedStyle(() => {
      if (hasError) {
        return {
          borderColor: errorColor,
          borderWidth: 1.4,
        };
      }
      return {
        borderColor: interpolateColor(focusProgress.value, [0, 1], [idleBorder, focusBorder]),
        borderWidth: interpolate(focusProgress.value, [0, 1], [1, 1.5]),
      };
    }, [hasError, errorColor, idleBorder, focusBorder]);

    const labelWrapAnimatedStyle = useAnimatedStyle(() => ({
      transform: [
        { translateY: interpolate(floatProgress.value, [0, 1], [0, -FIELD_HEIGHT / 2]) },
        { translateX: interpolate(floatProgress.value, [0, 1], [0, -2]) },
      ],
    }));

    const labelTextAnimatedStyle = useAnimatedStyle(() => ({
      fontSize: interpolate(floatProgress.value, [0, 1], [15, 12.5]),
      lineHeight: interpolate(floatProgress.value, [0, 1], [20, 16]),
      color: hasError
        ? errorColor
        : interpolateColor(focusProgress.value, [0, 1], [labelIdle, labelFocused]),
    }), [hasError, errorColor, labelIdle, labelFocused]);

    const setRef = (node: RNTextInput | null) => {
      innerRef.current = node;
      if (typeof ref === 'function') {
        ref(node);
      } else if (ref) {
        ref.current = node;
      }
    };

    return (
      <View style={styles.root}>
        <Pressable
          accessible={false}
          onPress={() => {
            if (editable) innerRef.current?.focus();
          }}
        >
          <Animated.View style={[styles.fieldBox, { backgroundColor: surfaceBg }, boxAnimatedStyle]}>
            <Animated.View
              pointerEvents="none"
              style={[
                styles.labelWrap,
                { backgroundColor: shouldFloat ? surfaceBg : 'transparent' },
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

            <RNTextInput
              ref={setRef}
              style={styles.input}
              value={value}
              editable={editable}
              selectionColor={colors.primaryDark}
              onFocus={(e) => {
                setFocused(true);
                onFocus?.(e);
              }}
              onBlur={(e) => {
                setFocused(false);
                onBlur?.(e);
              }}
              {...rest}
            />
          </Animated.View>
        </Pressable>

        {hasError ? (
          <Text variant="caption" style={styles.errorText} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
      </View>
    );
  },
);

FloatingLabelInput.displayName = 'FloatingLabelInput';

const createStyles = ({ colors }: AppTheme) =>
  StyleSheet.create({
    root: {
      width: '100%',
      paddingTop: 6,
    },
    fieldBox: {
      height: FIELD_HEIGHT,
      borderRadius: FIELD_RADIUS,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      position: 'relative',
    },
    labelWrap: {
      position: 'absolute',
      left: 12,
      paddingHorizontal: 5,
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
      fontFamily: fontFamily.inter.medium,
      fontSize: 16,
      color: colors.textPrimary,
      paddingVertical: 0,
      ...(Platform.OS === 'android' ? { textAlignVertical: 'center' as const } : {}),
    },
    errorText: {
      color: colors.textDanger,
      marginTop: 8,
      marginLeft: 4,
    },
  });
