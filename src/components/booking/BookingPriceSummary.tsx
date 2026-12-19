import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { EscrowNote } from '../cart/EscrowNote';
import { Skeleton, SkeletonGroup } from '../ui/Skeleton/Skeleton';
import { fontFamily } from '../../design';
import { formatRs, type PriceSummaryRow } from '../../utils/offers';
import { useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import { useAppTheme } from '../../theme/useAppTheme';
import { checkoutSpace, getCheckoutColors } from './checkout/checkoutTokens';

export interface BookingPriceSummaryProps {
  /** Built by buildPriceSummaryRows() from server values. */
  rows: PriceSummaryRow[];
  /** Server total payable (already discounted). */
  total: number;
  /** The price is being (re)calculated by the server: show a placeholder instead of a stale number. */
  loading?: boolean;
  /** Escrow reassurance is for checkout only. */
  showEscrowNote?: boolean;
}

/** The rows alone (no card, no total): for screens that already own the card and the total row. */
export const PriceSummaryRows: React.FC<{ rows: PriceSummaryRow[]; compact?: boolean }> = ({ rows, compact = false }) => {
  const styles = useThemedStyles(createStyles);
  const theme = useAppTheme();
  const c = getCheckoutColors(theme);
  return (
    <>
      {rows.map((row) => {
        const good = row.kind === 'discount';
        return (
          <View key={row.key} style={[styles.row, compact && styles.rowCompact]}>
            <View style={styles.labelCol}>
              <Text style={styles.label} numberOfLines={1}>
                {row.label}
              </Text>
              {row.hint ? <Text style={styles.hint}>{row.hint}</Text> : null}
            </View>
            <Text style={[styles.value, good && { color: c.discountText }]}>
              {row.display ?? (good ? `- ${formatRs(Math.abs(row.amount))}` : formatRs(row.amount))}
            </Text>
          </View>
        );
      })}
    </>
  );
};

/** Original price → discount → platform fee → total. Used by checkout. Flat: the screen owns the section and its label. */
export const BookingPriceSummary: React.FC<BookingPriceSummaryProps> = ({
  rows,
  total,
  loading = false,
  showEscrowNote = true,
}) => {
  const styles = useThemedStyles(createStyles);

  if (loading) {
    return (
      <SkeletonGroup style={styles.card} accessibilityLabel="Calculating price">
        <Skeleton height={14} borderRadius={6} style={styles.skRow} />
        <Skeleton height={14} borderRadius={6} style={styles.skRow} />
        <Skeleton height={22} borderRadius={6} style={styles.skTotal} />
      </SkeletonGroup>
    );
  }

  return (
    <View style={styles.card}>
      <PriceSummaryRows rows={rows} compact />
      <View style={styles.totalRow} accessible accessibilityLabel={`Total payable ${formatRs(total)}`}>
        <Text style={styles.totalLabel}>Total payable</Text>
        <Text style={styles.totalAmount}>{formatRs(total)}</Text>
      </View>
      {showEscrowNote ? <EscrowNote /> : null}
    </View>
  );
};

const createStyles = (theme: AppTheme) => {
  const c = getCheckoutColors(theme);
  return StyleSheet.create({
    card: {
      width: '100%',
    },
    totalRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: checkoutSpace.md,
      paddingTop: checkoutSpace.md + 2,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.border,
      gap: checkoutSpace.md,
    },
    totalLabel: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 15,
      lineHeight: 20,
      color: c.textPrimary,
    },
    totalAmount: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 18,
      lineHeight: 24,
      letterSpacing: -0.3,
      color: c.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    row: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      paddingVertical: 6,
      gap: checkoutSpace.md,
    },
    rowCompact: {
      paddingVertical: 5,
    },
    labelCol: {
      flex: 1,
      minWidth: 0,
    },
    label: {
      fontFamily: fontFamily.inter.regular,
      fontSize: 14,
      lineHeight: 20,
      color: c.textSecondary,
    },
    hint: {
      marginTop: 1,
      fontFamily: fontFamily.inter.medium,
      fontSize: 11.5,
      lineHeight: 16,
      color: c.textTertiary,
    },
    value: {
      fontFamily: fontFamily.inter.medium,
      fontSize: 14,
      lineHeight: 20,
      color: c.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    skRow: {
      marginVertical: 7,
    },
    skTotal: {
      marginTop: 14,
    },
  });
};
