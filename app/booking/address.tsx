import { useEffect, useRef } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

// Design system
import { fontFamily } from '../../src/design';
import { validateServiceArea, SERVICE_UNAVAILABLE_MESSAGE } from '../../src/config/serviceArea.config';

// Store & Hooks
import { useBookingDraftStore, BookingAddress } from '../../src/store/bookingDraft.store';

// Funnel Primitives
import { CheckoutHeader } from '../../src/components/booking/checkout/CheckoutHeader';
import { checkoutSpace, getCheckoutColors } from '../../src/components/booking/checkout/checkoutTokens';
import { BookingFooterCTA } from '../../src/components/booking/BookingFooterCTA';

// Address Components
import { AddressList } from '../../src/components/address/AddressList';
import { AddNewAddressRow } from '../../src/components/address/AddNewAddressRow';
import { AddAddressBottomSheet, AddAddressBottomSheetRef } from '../../src/components/address/AddAddressBottomSheet';
import { RouteErrorBoundary } from '../../src/components/feedback';
import { useThemedStyles, type AppTheme } from '../../src/theme/useAppTheme';
import { ThemedStatusBar } from '../../src/theme/ThemedStatusBar';
import { showAlert } from '../../src/components/feedback/AppAlert';

export { RouteErrorBoundary as ErrorBoundary };

export default function AddressScreen() {
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const addAddressSheetRef = useRef<AddAddressBottomSheetRef>(null);

  const { addressId, address, setAddress, hydrate } = useBookingDraftStore();

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  const handleSelectAddress = (selected: BookingAddress) => {
    setAddress(selected);
  };

  const handleOpenAddSheet = () => {
    addAddressSheetRef.current?.open();
  };

  const handleContinue = () => {
    if (address?.latitude && address?.longitude) {
      const validation = validateServiceArea({ lat: address.latitude, lng: address.longitude });
      if (!validation.isServiceable) {
        showAlert('Outside service area', SERVICE_UNAVAILABLE_MESSAGE);
        return;
      }
    }
    router.push('/booking/summary' as any);
  };

  const isEnabled = Boolean(addressId || address);
  const caption = address ? address.label || 'Selected address' : undefined;
  const subtext = address ? address.street : 'Select or add an address';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ThemedStatusBar />
      <View style={styles.container}>
        {/* Unified Funnel Header (Step 3 of 4) */}
        <CheckoutHeader
          title="Select address"
          showProgress
          progressStep={3}
          totalSteps={4}
        />

        {/* Scrollable Content */}
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.section}>
            <Text style={styles.sectionLabel} accessibilityRole="header">
              Saved addresses
            </Text>
            <AddressList
              selectedAddressId={addressId}
              onSelectAddress={handleSelectAddress}
            />
          </View>

          <AddNewAddressRow onPress={handleOpenAddSheet} />
        </ScrollView>

        {/* Sticky Continue Footer CTA */}
        <BookingFooterCTA
          label="Continue"
          caption={caption}
          subtext={subtext}
          enabled={isEnabled}
          onPress={handleContinue}
          placement="inline"
        />

        {/* Add Address Modal Bottom Sheet */}
        <AddAddressBottomSheet
          ref={addAddressSheetRef}
          onAddressCreated={handleSelectAddress}
        />
      </View>
    </SafeAreaView>
  );
}

const createStyles = (theme: AppTheme) => {
  const c = getCheckoutColors(theme);
  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: c.surface,
    },
    container: {
      flex: 1,
      backgroundColor: c.bg,
    },
    scrollView: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: checkoutSpace.xl,
      paddingTop: checkoutSpace.lg,
      paddingBottom: checkoutSpace.xxl,
      gap: checkoutSpace.lg,
    },
    section: {
      gap: checkoutSpace.sm,
    },
    sectionLabel: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 13,
      lineHeight: 18,
      color: c.textSecondary,
    },
  });
};
