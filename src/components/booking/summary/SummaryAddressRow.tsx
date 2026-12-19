import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { LocationIcon } from '../../ui/Icon/icons';
import { SummarySectionCard } from './SummarySectionCard';
import { BookingAddress } from '../../../store/bookingDraft.store';
import { fontFamily } from '../../../design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../../theme/useAppTheme';
import { checkoutRadius, checkoutSpace, getCheckoutColors } from '../checkout/checkoutTokens';

export interface SummaryAddressRowProps {
  address: BookingAddress | null;
  /** Optional navigation handler to edit/change the booking address. Only rendered when provided. */
  onEdit?: (() => void) | undefined;
}

export const SummaryAddressRow: React.FC<SummaryAddressRowProps> = ({ address, onEdit }) => {
  const theme = useAppTheme();
  const c = getCheckoutColors(theme);
  const styles = useThemedStyles(createStyles);
  const line = address ? [address.street, address.unit, address.city].filter(Boolean).join(', ') : '';

  const editAction = onEdit ? (
    <Pressable
      onPress={onEdit}
      hitSlop={8}
      style={({ pressed }) => [pressed && styles.editPressed]}
      accessibilityRole="button"
      accessibilityLabel="Edit booking address"
    >
      <Text style={styles.editText}>Edit</Text>
    </Pressable>
  ) : null;

  return (
    <SummarySectionCard title="Address" rightAction={editAction}>
      <View style={styles.card}>
        <View style={styles.iconSlot}>
          <LocationIcon size={18} color={c.textSecondary} strokeWidth={1.9} />
        </View>

        <View style={styles.body}>
          {address ? (
            <>
              {address.label ? <Text style={styles.labelTitle}>{address.label}</Text> : null}
              <Text style={address.label ? styles.addressLine : styles.labelTitle} numberOfLines={3}>
                {line}
              </Text>
            </>
          ) : (
            <Text style={styles.emptyText}>Not selected</Text>
          )}
        </View>
      </View>
    </SummarySectionCard>
  );
};

const createStyles = (theme: AppTheme) => {
  const c = getCheckoutColors(theme);
  return StyleSheet.create({
    card: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      backgroundColor: c.surface,
      borderRadius: checkoutRadius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: checkoutSpace.lg,
      gap: checkoutSpace.md,
    },
    iconSlot: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: c.bg,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 1,
    },
    body: {
      flex: 1,
      minWidth: 0,
      justifyContent: 'center',
    },
    labelTitle: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 15,
      lineHeight: 21,
      color: c.textPrimary,
    },
    addressLine: {
      fontFamily: fontFamily.inter.regular,
      fontSize: 13.5,
      lineHeight: 19,
      color: c.textSecondary,
      marginTop: 3,
    },
    emptyText: {
      fontFamily: fontFamily.inter.medium,
      fontSize: 15,
      lineHeight: 21,
      color: c.textTertiary,
      paddingTop: 7,
    },
    editText: {
      fontFamily: fontFamily.inter.medium,
      fontSize: 13,
      lineHeight: 18,
      color: c.textPrimary,
    },
    editPressed: {
      opacity: 0.6,
    },
  });
};
