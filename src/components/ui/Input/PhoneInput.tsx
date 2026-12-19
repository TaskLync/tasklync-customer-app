import { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, Pressable, TextInput as RNTextInput, Platform } from 'react-native';
import Animated, {
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Text } from '@components/ui/Text';
import { fontFamily } from '@design/index';
import { ChevronDownIcon } from '../Icon/icons';
import { PakistanFlagIcon } from '../Icon/PakistanFlagIcon';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../../theme/useAppTheme';

const FIELD_HEIGHT = 54;
const FIELD_RADIUS = 12;

export interface PhoneInputProps {
  value: string;
  onChangeText: (value: string) => void;
  error?: string | undefined;
  countryCode?: string | undefined;
  /** Kept for API compatibility; Pakistan uses the crisp vector SVG flag. */
  countryFlag?: string | undefined;
  onCountryPress?: (() => void) | undefined;
  autoFocus?: boolean | undefined;
  onSubmitEditing?: (() => void) | undefined;
  onFocus?: (() => void) | undefined;
  onBlur?: (() => void) | undefined;
}

/**
 * Premium dual-component phone input inspired by Apple & Uber auth flows:
 * - Independent left country code card with crisp vector Pakistan SVG flag + "+92".
 * - Independent right floating-label "Mobile number" input with animated border notch.
 */
export const PhoneInput = ({
  value,
  onChangeText,
  error,
  countryCode = '+92',
  onCountryPress,
  autoFocus = true,
  onSubmitEditing,
  onFocus,
  onBlur,
}: PhoneInputProps) => {
  const theme = useAppTheme();
  const { colors, isDark } = theme;
  const styles = useThemedStyles(createStyles);
  const inputRef = useRef<RNTextInput>(null);
  const [isFocused, setIsFocused] = useState(false);

  const hasText = value.length > 0;
  const shouldFloat = isFocused || hasText;

  const floatProgress = useSharedValue(shouldFloat ? 1 : 0);
  const focusProgress = useSharedValue(isFocused ? 1 : 0);

  useEffect(() => {
    floatProgress.value = withTiming(shouldFloat ? 1 : 0, { duration: 160 });
  }, [shouldFloat, floatProgress]);

  useEffect(() => {
    focusProgress.value = withTiming(isFocused ? 1 : 0, { duration: 160 });
  }, [isFocused, focusProgress]);

  // Surface color matches the PhoneScreen background so the floating label notch is seamless.
  const surfaceBg = colors.bgCard;
  const idleBorder = isDark ? colors.border : '#DADFDA';
  const focusBorder = isDark ? colors.neutralInk : '#171A19';
  const labelIdle = isDark ? colors.neutralInkSecondary : '#737A77';
  const labelFocused = isDark ? colors.neutralInk : '#171A19';
  const errorColor = colors.borderError;
  const hasError = Boolean(error);

  const inputBoxAnimatedStyle = useAnimatedStyle(() => {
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

  const CountryWrapper = onCountryPress ? Pressable : View;
  const countryWrapperProps = onCountryPress
    ? {
        onPress: onCountryPress,
        accessibilityRole: 'button' as const,
        accessibilityLabel: `Country code ${countryCode}. Tap to change.`,
      }
    : {
        accessible: true,
        accessibilityLabel: `Country code Pakistan ${countryCode}`,
      };

  return (
    <View style={styles.root}>
      <View style={styles.row}>
        {/* 1. Independent Country Code Component: [ SVG Flag ] +92 */}
        <CountryWrapper
          {...countryWrapperProps}
          style={[styles.countryCard, { borderColor: idleBorder, backgroundColor: surfaceBg }]}
        >
          <PakistanFlagIcon
            width={24}
            height={16}
            borderRadius={2.5}
            borderColor={isDark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.14)'}
          />
          <Text style={styles.code}>{countryCode}</Text>
          {onCountryPress ? (
            <ChevronDownIcon size={14} color={colors.iconSecondary} strokeWidth={2} />
          ) : null}
        </CountryWrapper>

        {/* 2. Independent Floating-Label Mobile Number Input */}
        <Pressable
          style={styles.inputFlex}
          accessible={false}
          onPress={() => inputRef.current?.focus()}
        >
          <Animated.View
            style={[styles.inputCard, { backgroundColor: surfaceBg }, inputBoxAnimatedStyle]}
          >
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
                Mobile number
              </Animated.Text>
            </Animated.View>

            <RNTextInput
              ref={inputRef}
              style={styles.input}
              value={value}
              onChangeText={onChangeText}
              keyboardType="phone-pad"
              maxLength={10}
              autoFocus={autoFocus}
              selectionColor={colors.textPrimary}
              onFocus={() => {
                setIsFocused(true);
                onFocus?.();
              }}
              onBlur={() => {
                setIsFocused(false);
                onBlur?.();
              }}
              returnKeyType="done"
              onSubmitEditing={onSubmitEditing}
              accessibilityLabel="Mobile number"
              accessibilityHint="Enter your 10-digit Pakistani mobile number"
            />
          </Animated.View>
        </Pressable>
      </View>

      {hasError ? (
        <Text variant="caption" style={styles.errorText} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
};

const createStyles = ({ colors }: AppTheme) =>
  StyleSheet.create({
    root: {
      width: '100%',
      paddingTop: 6, // Room for floating label above the top border
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      width: '100%',
    },
    countryCard: {
      height: FIELD_HEIGHT,
      minWidth: 96,
      paddingHorizontal: 14,
      borderRadius: FIELD_RADIUS,
      borderWidth: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    code: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 16,
      lineHeight: 20,
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
      includeFontPadding: false,
    },
    inputFlex: {
      flex: 1,
      minWidth: 0,
    },
    inputCard: {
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
      letterSpacing: 0.4,
      color: colors.textPrimary,
      paddingVertical: 0,
      fontVariant: ['tabular-nums'],
      ...(Platform.OS === 'android' ? { textAlignVertical: 'center' as const } : {}),
    },
    errorText: {
      color: colors.textDanger,
      marginTop: 8,
      marginLeft: 4,
    },
  });
