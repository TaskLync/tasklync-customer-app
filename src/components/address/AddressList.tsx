import { useEffect } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { AlertCircleIcon, RefreshIcon } from '../ui/Icon/icons';
import { BookingAddress, useBookingDraftStore } from '../../store/bookingDraft.store';
import { Address } from '../../types/address.types';
import { useAddresses } from '../../hooks/useAddresses';
import { AddressCard } from './AddressCard';
import { AddressCardSkeleton } from './AddressCardSkeleton';
import { SkeletonGroup } from '../ui/Skeleton/Skeleton';
import { fontFamily, layout } from '../../design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

export interface AddressListProps {
  selectedAddressId: string | null;
  onSelectAddress: (address: BookingAddress) => void;
}

export const AddressList: React.FC<AddressListProps> = ({
  selectedAddressId,
  onSelectAddress,
}) => {
  const { colors, palette } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const { addresses, isLoading, isError, refetch } = useAddresses();
  const setAddressStore = useBookingDraftStore((s) => s.setAddress);

  // Auto-select default address if no address is selected yet
  useEffect(() => {
    if (!selectedAddressId && addresses.length > 0) {
      const defaultAddr = addresses.find((a) => a.is_default) || addresses[0];
      if (defaultAddr) {
        setAddressStore({
          id: defaultAddr.id,
          label: defaultAddr.label,
          street: defaultAddr.address_line,
          city: defaultAddr.city || '',
          latitude: defaultAddr.lat,
          longitude: defaultAddr.lng,
          isDefault: Boolean(defaultAddr.is_default),
        });
      }
    }
  }, [addresses, selectedAddressId, setAddressStore]);

  if (isLoading) {
    return (
      <SkeletonGroup style={styles.container} accessibilityLabel="Loading addresses">
        <AddressCardSkeleton variant="select" />
        <AddressCardSkeleton variant="select" />
      </SkeletonGroup>
    );
  }

  if (isError) {
    return (
      <View style={styles.errorContainer}>
        <AlertCircleIcon size={20} color={palette.danger} />
        <View style={styles.errorTextWrap}>
          <Text style={styles.errorTitle}>Couldn&apos;t load addresses</Text>
          <Text style={styles.errorSubtitle}>Please check your connection and retry</Text>
        </View>
        <Pressable
          onPress={() => refetch()}
          style={styles.retryBtn}
          accessibilityRole="button"
          accessibilityLabel="Retry loading addresses"
        >
          <RefreshIcon size={14} color={colors.primary} />
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  if (addresses.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyText}>No saved delivery addresses</Text>
        <Text style={styles.emptySubtext}>Please add your delivery address below to proceed.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {addresses.map((item: Address, index: number) => (
        <View key={item.id || `addr-${index}`} style={styles.cardItemWrap}>
          <AddressCard
            address={item}
            isSelected={selectedAddressId === item.id}
            onSelect={(selected) => {
              onSelectAddress({
                id: selected.id,
                label: selected.label,
                street: selected.address_line,
                city: selected.city || '',
                latitude: selected.lat,
                longitude: selected.lng,
                isDefault: Boolean(selected.is_default),
              });
            }}
          />
        </View>
      ))}
    </View>
  );
};

const createStyles = ({ colors, palette }: AppTheme) => StyleSheet.create({
  container: {
    width: '100%',
  },
  cardItemWrap: {
    marginBottom: 10,
  },
  emptyContainer: {
    padding: 20,
    backgroundColor: palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: palette.gray200,
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyText: {
    fontFamily: fontFamily.poppins.semiBold,
    fontSize: 15,
    color: colors.textPrimary,
    marginBottom: 4,
  },
  emptySubtext: {
    fontFamily: fontFamily.jakarta.regular,
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.dangerLight,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
    gap: 10,
  },
  errorTextWrap: {
    flex: 1,
  },
  errorTitle: {
    fontFamily: fontFamily.poppins.semiBold,
    fontSize: 14,
    color: palette.gray900,
  },
  errorSubtitle: {
    fontFamily: fontFamily.jakarta.regular,
    fontSize: 12,
    color: palette.gray600,
    marginTop: 2,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: layout.iconGapCompact,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
  },
  retryText: {
    fontFamily: fontFamily.jakarta.semiBold,
    fontSize: 12,
    color: colors.primary,
  },
});
