import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { fontFamily } from '../../design';
import { useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import {
  checkoutRadius,
  checkoutSpace,
  getCheckoutColors,
} from '../booking/checkout/checkoutTokens';

export interface PreferenceOption<T extends string = string> {
  label: string;
  value: T;
}

export interface PreferenceToggleRowProps<T extends string = string> {
  label: string;
  subtitle?: string | undefined;
  options: PreferenceOption<T>[];
  selectedValue: T;
  onSelect: (value: T) => void;
  disabled?: boolean;
  /** Hides the bottom hairline divider for the last row in a grouped card. */
  isLast?: boolean;
}

/**
 * Refined iOS/Uber-style preference row with a clean, neutral segmented pill control.
 */
export function PreferenceToggleRow<T extends string = string>({
  label,
  subtitle,
  options,
  selectedValue,
  onSelect,
  disabled = false,
  isLast = false,
}: PreferenceToggleRowProps<T>) {
  const styles = useThemedStyles(createStyles);

  const handleSelect = (val: T) => {
    if (disabled || selectedValue === val) return;
    onSelect(val);
  };

  return (
    <View style={[styles.container, !isLast && styles.rowDivider]}>
      <View style={styles.textCol}>
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>

      <View style={styles.segmentTrack} accessibilityRole="radiogroup">
        {options.map((opt) => {
          const isSelected = selectedValue === opt.value;
          return (
            <TouchableOpacity
              key={opt.value}
              activeOpacity={0.78}
              style={[styles.segmentBtn, isSelected && styles.segmentBtnActive]}
              onPress={() => handleSelect(opt.value)}
              disabled={disabled}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${label}: ${opt.label}`}
            >
              <Text
                style={[styles.segmentText, isSelected && styles.segmentTextActive]}
                numberOfLines={1}
              >
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const createStyles = (theme: AppTheme) => {
  const c = getCheckoutColors(theme);
  return StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: checkoutSpace.lg,
      paddingVertical: checkoutSpace.md + 2,
      gap: checkoutSpace.md,
    },
    rowDivider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    textCol: {
      flex: 1,
      minWidth: 0,
    },
    label: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 15,
      lineHeight: 20,
      color: c.textPrimary,
    },
    subtitle: {
      fontFamily: fontFamily.inter.regular,
      fontSize: 12.5,
      lineHeight: 17,
      color: c.textSecondary,
      marginTop: 2,
    },
    segmentTrack: {
      flexDirection: 'row',
      backgroundColor: c.bg,
      borderRadius: checkoutRadius.sm + 2,
      padding: 3,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
      flexShrink: 0,
    },
    segmentBtn: {
      minWidth: 58,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: checkoutRadius.sm - 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    segmentBtnActive: {
      backgroundColor: c.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
    },
    segmentText: {
      fontFamily: fontFamily.inter.medium,
      fontSize: 12.5,
      lineHeight: 16,
      color: c.textSecondary,
      includeFontPadding: false,
    },
    segmentTextActive: {
      fontFamily: fontFamily.inter.semiBold,
      color: c.textPrimary,
    },
  });
};
