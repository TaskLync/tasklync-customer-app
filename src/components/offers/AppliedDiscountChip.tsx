import React from 'react';
import { View, Text, Pressable, ActivityIndicator, StyleSheet } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { CheckIcon } from '../ui/Icon/icons';
import { fontFamily } from '../../design';
import { formatRs, formatValidUntil } from '../../utils/offers';
import type { AppliedPromo } from '../../types/offers.types';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import { PROMO_FIELD_MIN_HEIGHT, PROMO_FIELD_RADIUS, PROMO_ICON_SLOT } from './promoField.tokens';

interface AppliedDiscountChipProps {
  applied: AppliedPromo;
  /** Name for worker-funded offers: "Offer from {worker}". */
  workerName?: string | undefined;
  onRemove: () => void;
  /** True while a request is in flight: Remove waits so the price never flips mid-request. */
  disabled?: boolean;
}

/**
 * The applied code, in the promo field's own footprint: what it is, what it saves (server figure), and Remove.
 * Same height, radius and icon slot as the empty field, so applying or removing never shifts the layout.
 */
export const AppliedDiscountChip: React.FC<AppliedDiscountChipProps> = ({
  applied,
  workerName,
  onRemove,
  disabled = false,
}) => {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const source =
    applied.funding === 'WORKER'
      ? workerName
        ? `Offer from ${workerName}`
        : 'Worker offer'
      : applied.title || 'Promo code';
  const code = applied.displayCode || applied.title;
  const until = formatValidUntil(applied.endsAt);
  const saving = applied.pricing.discount_amount;
  const meta = [source, until].filter(Boolean).join(' · ');

  return (
    <Animated.View
      entering={FadeIn.duration(200)}
      exiting={FadeOut.duration(120)}
      style={styles.row}
      accessible
      accessibilityLabel={`Promo code ${code} applied. You save ${formatRs(saving)}. ${meta}`}
    >
      <View style={styles.check}>
        <CheckIcon size={16} color={colors.textOnGreen} strokeWidth={3} />
      </View>

      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={styles.code} numberOfLines={1}>
            {code}
          </Text>
          <Text style={styles.saving} numberOfLines={1}>
            · You save {formatRs(saving)}
          </Text>
        </View>
        {meta ? (
          <Text style={styles.meta} numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
      </View>

      <Pressable
        onPress={onRemove}
        disabled={disabled}
        hitSlop={6}
        style={({ pressed }) => [styles.remove, pressed && styles.removePressed]}
        accessibilityRole="button"
        accessibilityState={{ disabled, busy: disabled }}
        accessibilityLabel={`Remove promo code ${code}`}
      >
        {disabled ? (
          <ActivityIndicator size="small" color={colors.textMuted} />
        ) : (
          <Text style={styles.removeText}>Remove</Text>
        )}
      </Pressable>
    </Animated.View>
  );
};

const createStyles = ({ colors }: AppTheme) => StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: PROMO_FIELD_MIN_HEIGHT,
    paddingLeft: 10,
    paddingRight: 6,
    paddingVertical: 8,
    borderRadius: PROMO_FIELD_RADIUS,
    borderWidth: 1,
    borderColor: colors.primaryBorderSubtle,
    backgroundColor: colors.primaryTint,
  },
  check: {
    width: PROMO_ICON_SLOT,
    height: PROMO_ICON_SLOT,
    borderRadius: 10,
    backgroundColor: colors.buttonPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    minWidth: 0,
    marginLeft: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  code: {
    flexShrink: 1,
    fontFamily: fontFamily.inter.bold,
    fontSize: 15,
    letterSpacing: 1,
    color: colors.textPrimary,
  },
  saving: {
    flexShrink: 0,
    fontFamily: fontFamily.jakarta.semiBold,
    fontSize: 13,
    color: colors.textGreen,
  },
  meta: {
    marginTop: 2,
    fontFamily: fontFamily.jakarta.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  remove: {
    minWidth: 72,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removePressed: {
    backgroundColor: colors.bgHover,
  },
  removeText: {
    fontFamily: fontFamily.jakarta.semiBold,
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
});
