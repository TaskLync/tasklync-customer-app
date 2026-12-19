import React, { useEffect } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
} from 'react-native-reanimated';
import { SlotInfo } from '../../../hooks/useWorkerSlots';
import { fontFamily } from '../../../design';
import { useThemedStyles, type AppTheme } from '../../../theme/useAppTheme';
import { checkoutRadius, getCheckoutColors } from '../checkout/checkoutTokens';

export interface TimeSlotChipProps {
  slot: SlotInfo;
  isSelected: boolean;
  onSelect: (timeStr: string) => void;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const TimeSlotChip: React.FC<TimeSlotChipProps> = ({
  slot,
  isSelected,
  onSelect,
}) => {
  const styles = useThemedStyles(createStyles);
  const { timeStr, available, isPeak } = slot;

  const scale = useSharedValue(1);

  useEffect(() => {
    scale.value = withTiming(isSelected ? 0.99 : 1.0, { duration: 120 });
  }, [isSelected, scale]);

  const handlePress = () => {
    if (!available) return;
    onSelect(timeStr);
  };

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <View style={styles.chipWrapper}>
      <AnimatedPressable
        onPress={handlePress}
        disabled={!available}
        style={[
          styles.chip,
          !available && styles.chipUnavailable,
          available && !isSelected && styles.chipAvailable,
          isSelected && styles.chipSelected,
          animatedStyle,
        ]}
        accessibilityRole="button"
        accessibilityLabel={`${timeStr} ${isPeak ? 'Peak demand' : ''} ${
          isSelected ? 'selected' : ''
        }`}
        accessibilityState={{ selected: isSelected, disabled: !available }}
      >
        <Text
          style={[
            styles.timeText,
            !available && styles.textUnavailable,
            available && !isSelected && styles.textAvailable,
            isSelected && styles.textSelected,
          ]}
        >
          {timeStr}
        </Text>

        {isPeak && available && !isSelected && (
          <View style={styles.peakDot} />
        )}
      </AnimatedPressable>
    </View>
  );
};

const createStyles = (theme: AppTheme) => {
  const c = getCheckoutColors(theme);
  return StyleSheet.create({
    chipWrapper: {
      width: '31.5%',
      marginBottom: 10,
    },
    chip: {
      height: 44,
      borderRadius: checkoutRadius.md - 2,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 6,
      flexDirection: 'row',
    },
    chipAvailable: {
      backgroundColor: c.bg,
      borderWidth: 1,
      borderColor: c.border,
    },
    chipSelected: {
      backgroundColor: c.textPrimary,
      borderWidth: 1,
      borderColor: c.textPrimary,
    },
    chipUnavailable: {
      backgroundColor: c.surfaceMuted,
      borderWidth: 1,
      borderColor: c.border,
      opacity: 0.45,
    },
    timeText: {
      fontFamily: fontFamily.inter.medium,
      fontSize: 13,
      lineHeight: 16,
      fontVariant: ['tabular-nums'],
    },
    textAvailable: {
      color: c.textPrimary,
    },
    textSelected: {
      color: c.surface,
      fontFamily: fontFamily.inter.semiBold,
    },
    textUnavailable: {
      color: c.textTertiary,
      textDecorationLine: 'line-through',
    },
    peakDot: {
      width: 5,
      height: 5,
      borderRadius: 2.5,
      backgroundColor: theme.palette.warning,
      marginLeft: 4,
    },
  });
};
