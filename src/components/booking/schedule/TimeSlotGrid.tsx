import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { SlotInfo } from '../../../hooks/useWorkerSlots';
import { TimeSlotChip } from './TimeSlotChip';
import { TimeSlotSkeleton } from './TimeSlotSkeleton';
import { SkeletonGroup } from '../../ui/Skeleton/Skeleton';
import { fontFamily } from '../../../design';
import { useThemedStyles, type AppTheme } from '../../../theme/useAppTheme';
import {
  checkoutRadius,
  checkoutSpace,
  getCheckoutColors,
} from '../checkout/checkoutTokens';

export interface TimeSlotGridProps {
  slots: SlotInfo[];
  isLoading: boolean;
  selectedTimeSlot: string | null;
  onSelectSlot: (timeStr: string) => void;
  isError?: boolean;
  onRetry?: () => void;
}

export const TimeSlotGrid: React.FC<TimeSlotGridProps> = ({
  slots,
  isLoading,
  selectedTimeSlot,
  onSelectSlot,
  isError = false,
  onRetry,
}) => {
  const styles = useThemedStyles(createStyles);
  const availableCount = slots.filter((s) => s.available).length;

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          Available time slots
        </Text>
        {!isLoading && !isError && slots.length > 0 && (
          <Text style={styles.slotCountText}>{availableCount} available</Text>
        )}
      </View>

      <View style={styles.card}>
        <View style={styles.grid}>
          {isLoading ? (
            <SkeletonGroup style={[styles.grid, styles.skeletonGrid]} accessibilityLabel="Loading time slots">
              {Array.from({ length: 6 }).map((_, idx) => (
                <TimeSlotSkeleton key={`slot-skel-${idx}`} />
              ))}
            </SkeletonGroup>
          ) : isError ? (
            <View style={styles.emptySlotBox}>
              <Text style={styles.emptySlotText}>Couldn't load available slots</Text>
              <Text style={styles.emptySlotSub}>
                Check your internet connection and try again.
              </Text>
              {onRetry && (
                <Pressable
                  style={({ pressed }) => [styles.retryBtn, pressed && styles.retryBtnPressed]}
                  onPress={onRetry}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Retry loading slots"
                >
                  <Text style={styles.retryBtnText} numberOfLines={1}>
                    Try again
                  </Text>
                </Pressable>
              )}
            </View>
          ) : slots.length > 0 ? (
            slots.map((slot) => (
              <TimeSlotChip
                key={slot.id}
                slot={slot}
                isSelected={selectedTimeSlot === slot.timeStr}
                onSelect={onSelectSlot}
              />
            ))
          ) : (
            <View style={styles.emptySlotBox}>
              <Text style={styles.emptySlotText}>No available slots on this date</Text>
              <Text style={styles.emptySlotSub}>
                Please pick another date on the calendar.
              </Text>
            </View>
          )}
        </View>
      </View>
    </View>
  );
};

const createStyles = (theme: AppTheme) => {
  const c = getCheckoutColors(theme);
  return StyleSheet.create({
    section: {
      gap: checkoutSpace.sm,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    sectionTitle: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 13,
      lineHeight: 18,
      color: c.textSecondary,
    },
    slotCountText: {
      fontFamily: fontFamily.inter.medium,
      fontSize: 12.5,
      lineHeight: 16,
      color: c.textTertiary,
    },
    card: {
      backgroundColor: c.surface,
      borderRadius: checkoutRadius.card,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: checkoutSpace.md,
      paddingTop: checkoutSpace.md,
      paddingBottom: 2,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
    },
    skeletonGrid: {
      width: '100%',
    },
    emptySlotBox: {
      width: '100%',
      paddingVertical: checkoutSpace.xl,
      paddingHorizontal: checkoutSpace.lg,
      alignItems: 'center',
      marginBottom: checkoutSpace.md,
    },
    emptySlotText: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 14,
      color: c.textPrimary,
      marginBottom: 4,
    },
    emptySlotSub: {
      fontFamily: fontFamily.inter.regular,
      fontSize: 13,
      color: c.textSecondary,
      textAlign: 'center',
      lineHeight: 18,
    },
    retryBtn: {
      marginTop: checkoutSpace.md,
      paddingHorizontal: checkoutSpace.lg,
      paddingVertical: checkoutSpace.sm,
      borderRadius: checkoutRadius.sm + 2,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    retryBtnPressed: {
      backgroundColor: c.surfaceMuted,
    },
    retryBtnText: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 13,
      lineHeight: 18,
      color: c.textPrimary,
      includeFontPadding: false,
    },
  });
};
