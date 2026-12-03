import { useState, forwardRef, useImperativeHandle, useRef } from 'react';
import { useRouter } from 'expo-router';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { CheckIcon, CloseIcon, MyLocationIcon, PlusIcon } from '../ui/Icon/icons';
import { locationService } from '../../services/location/location.service';
import { BottomSheet, BottomSheetRef } from '../layout/BottomSheet/BottomSheet';
import { BottomSheetScrollView } from '../layout/BottomSheet/BottomSheetScrollView';
import { ErrorBoundary } from '../feedback/ErrorBoundary';
import { toBookingAddress } from '../../utils/activeAddress';
import { labelToIcon } from '../../utils/address';
import { useAddresses } from '../../hooks/useAddresses';
import { useBookingDraftStore, BookingAddress } from '../../store/bookingDraft.store';
import { useLocationStore } from '../../store/location.store';
import { Address } from '../../types/address.types';
import { fontFamily, radius } from '../../design';
import { validateServiceArea, SERVICE_UNAVAILABLE_MESSAGE } from '../../config/serviceArea.config';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import { showAlert } from '../feedback/AppAlert';

export interface AddAddressBottomSheetRef {
  open: () => void;
  close: () => void;
}

export interface AddAddressBottomSheetProps {
  onAddressCreated?: (address: BookingAddress) => void;
}

/** The saved-address list scrolls inside the sheet past this height. */
const LIST_MAX_HEIGHT = 300;

/**
 * "Where's the job?" — choose the address for a booking.
 *
 * Minimal, Foodpanda / Uber style: current location, saved addresses, add new. A new address (or the
 * current location) is always confirmed on the map screen, so every saved point is a real, checked pin;
 * this sheet never types an address against coordinates it made up.
 */
export const AddAddressBottomSheet = forwardRef<AddAddressBottomSheetRef, AddAddressBottomSheetProps>(
  ({ onAddressCreated }, ref) => {
    const { colors } = useAppTheme();
    const styles = useThemedStyles(createStyles);
    const router = useRouter();
    const sheetRef = useRef<BottomSheetRef>(null);
    const [isLocating, setIsLocating] = useState(false);

    const selectedId = useBookingDraftStore((s) => s.addressId);
    const setBookingAddress = useBookingDraftStore((s) => s.setAddress);
    const { addresses, isLoading, isError, refetch } = useAddresses();
    const list = Array.isArray(addresses) ? addresses : [];

    useImperativeHandle(ref, () => ({
      open: () => sheetRef.current?.open(),
      close: () => sheetRef.current?.close(),
    }));

    const close = () => sheetRef.current?.close();

    const openMap = (params: Record<string, string>) => {
      close();
      router.push({ pathname: '/profile/addresses/add', params: { returnToBooking: 'true', ...params } } as any);
    };

    const handleSelect = (addr: Address) => {
      // A saved address without its own point cannot be a destination (no city-centre substitute).
      if (!Number.isFinite(addr.lat) || !Number.isFinite(addr.lng)) {
        showAlert('Address needs a map location', 'Please edit this address and confirm its pin on the map.');
        return;
      }
      if (!validateServiceArea({ lat: addr.lat, lng: addr.lng }).isServiceable) {
        showAlert('Outside service area', SERVICE_UNAVAILABLE_MESSAGE);
        return;
      }
      const bookingAddr = toBookingAddress(addr);
      setBookingAddress(bookingAddr);
      const store = useLocationStore.getState();
      store.setSelectedAddress(addr);
      store.setCurrentCity(bookingAddr.city);
      onAddressCreated?.(bookingAddr);
      close();
    };

    /** Find the customer, then confirm the exact door on the map (opened right there). */
    const handleUseCurrentLocation = async () => {
      if (isLocating) return;
      setIsLocating(true);
      try {
        let state = await locationService.checkLocationState();
        if (!state.granted) {
          state = await locationService.requestPermission();
          if (!state.granted) {
            showAlert(
              'Location access needed',
              state.canAskAgain
                ? 'Allow location access to use your current location.'
                : 'Turn on location access in Settings to use your current location.',
              state.canAskAgain
                ? undefined
                : [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Open Settings', onPress: locationService.openSettings },
                  ]
            );
            return;
          }
        }
        if (!state.servicesEnabled) {
          showAlert('Location is turned off', 'Turn on location in your device settings to use your current location.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: locationService.openSettings },
          ]);
          return;
        }
        const res = await locationService.acquireFreshGPSPosition();
        if (!res.success) {
          showAlert(
            res.error.code === 'LOW_ACCURACY' ? 'Weak GPS signal' : "Couldn't get your location",
            res.error.userMessage || 'Please try again or search for your area on the map.'
          );
          return;
        }
        const coords = { lat: res.location.lat, lng: res.location.lng };
        if (!validateServiceArea(coords).isServiceable) {
          showAlert('Outside service area', SERVICE_UNAVAILABLE_MESSAGE);
          return;
        }
        useLocationStore.getState().setLiveLocation(coords, { accuracy: res.location.accuracy });
        openMap({ start: 'current' });
      } catch (_err) {
        showAlert("Couldn't get your location", 'Please try again or search for your area on the map.');
      } finally {
        setIsLocating(false);
      }
    };

    return (
      <BottomSheet ref={sheetRef} snapPoints={['auto']} contentPadding={false}>
        <ErrorBoundary
          fallback={
            <View style={styles.body}>
              <Text style={styles.title}>Something went wrong</Text>
              <Pressable onPress={close} style={styles.row} accessibilityRole="button">
                <Text style={styles.rowTitle}>Close</Text>
              </Pressable>
            </View>
          }
        >
          <View style={styles.body}>
            {/* Title */}
            <View style={styles.header}>
              <Text style={styles.title} maxFontSizeMultiplier={1.3} accessibilityRole="header">
                Where&apos;s the job?
              </Text>
              <Pressable onPress={close} style={styles.closeButton} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
                <CloseIcon size={18} color={colors.neutralInk} />
              </Pressable>
            </View>

            {/* Current location */}
            <Pressable
              onPress={handleUseCurrentLocation}
              disabled={isLocating}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              accessibilityRole="button"
              accessibilityState={{ busy: isLocating }}
            >
              <View style={styles.iconSlot}>
                {isLocating ? (
                  <ActivityIndicator size="small" color={colors.neutralInk} />
                ) : (
                  <MyLocationIcon size={20} color={colors.neutralInk} strokeWidth={2.2} />
                )}
              </View>
              <Text style={styles.rowTitle} maxFontSizeMultiplier={1.3}>
                {isLocating ? 'Finding you…' : 'Use my current location'}
              </Text>
            </Pressable>

            <View style={styles.divider} />

            {/* Saved addresses */}
            {isLoading ? (
              <View style={styles.stateRow}>
                <ActivityIndicator size="small" color={colors.neutralInkSecondary} />
              </View>
            ) : isError ? (
              <Pressable onPress={() => void refetch()} style={styles.stateRow} accessibilityRole="button">
                <Text style={styles.stateText} maxFontSizeMultiplier={1.3}>
                  Couldn&apos;t load your addresses. <Text style={styles.stateLink}>Try again</Text>
                </Text>
              </Pressable>
            ) : list.length > 0 ? (
              <>
                <Text style={styles.sectionLabel} maxFontSizeMultiplier={1.3}>
                  Saved
                </Text>
                <BottomSheetScrollView style={{ maxHeight: LIST_MAX_HEIGHT }} showsVerticalScrollIndicator={false}>
                  {list.map((addr) => {
                    const Icon = labelToIcon(addr.label);
                    const selected = addr.id === selectedId;
                    const title = addr.custom_label || addr.label || 'Address';
                    return (
                      <Pressable
                        key={addr.id}
                        onPress={() => handleSelect(addr)}
                        style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        accessibilityLabel={`${title}, ${addr.address_line}`}
                      >
                        <View style={styles.iconSlot}>
                          <Icon size={20} color={colors.neutralInkSecondary} strokeWidth={2} />
                        </View>
                        <View style={styles.rowText}>
                          <Text style={styles.rowTitle} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                            {title}
                          </Text>
                          <Text style={styles.rowSubtitle} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                            {addr.address_line}
                          </Text>
                        </View>
                        {selected ? <CheckIcon size={18} color={colors.neutralInk} strokeWidth={2.6} /> : null}
                      </Pressable>
                    );
                  })}
                </BottomSheetScrollView>
                <View style={styles.divider} />
              </>
            ) : null}

            {/* Add new */}
            <Pressable
              onPress={() => openMap({ mode: 'add' })}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              accessibilityRole="button"
            >
              <View style={styles.iconSlot}>
                <PlusIcon size={20} color={colors.neutralInk} strokeWidth={2.2} />
              </View>
              <Text style={styles.rowTitle} maxFontSizeMultiplier={1.3}>
                Add new address
              </Text>
            </Pressable>
          </View>
        </ErrorBoundary>
      </BottomSheet>
    );
  }
);

AddAddressBottomSheet.displayName = 'AddAddressBottomSheet';

const createStyles = ({ colors }: AppTheme) =>
  StyleSheet.create({
    body: {
      paddingHorizontal: 20,
      paddingBottom: 12,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: 4,
      paddingBottom: 12,
    },
    title: {
      fontFamily: fontFamily.jakarta.bold,
      fontSize: 20,
      lineHeight: 26,
      color: colors.neutralInk,
    },
    closeButton: {
      width: 36,
      height: 36,
      borderRadius: radius.circle,
      backgroundColor: colors.neutralFill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sectionLabel: {
      marginTop: 12,
      marginBottom: 2,
      fontFamily: fontFamily.jakarta.medium,
      fontSize: 13,
      color: colors.neutralInkSecondary,
    },
    row: {
      minHeight: 56,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingVertical: 10,
      borderRadius: radius.md,
    },
    rowPressed: {
      backgroundColor: colors.neutralFill,
    },
    iconSlot: {
      width: 24,
      alignItems: 'center',
    },
    rowText: {
      flex: 1,
    },
    rowTitle: {
      flexShrink: 1,
      fontFamily: fontFamily.jakarta.semiBold,
      fontSize: 15,
      lineHeight: 20,
      color: colors.neutralInk,
    },
    rowSubtitle: {
      marginTop: 2,
      fontFamily: fontFamily.jakarta.regular,
      fontSize: 13,
      lineHeight: 18,
      color: colors.neutralInkSecondary,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.neutralDivider,
      marginVertical: 4,
    },
    stateRow: {
      minHeight: 56,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stateText: {
      fontFamily: fontFamily.jakarta.regular,
      fontSize: 14,
      color: colors.neutralInkSecondary,
    },
    stateLink: {
      fontFamily: fontFamily.jakarta.semiBold,
      color: colors.neutralInk,
    },
  });
