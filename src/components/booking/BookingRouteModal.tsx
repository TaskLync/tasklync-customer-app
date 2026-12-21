/**
 * BookingRouteModal — Customer App full-screen route & live tracking modal.
 * Matches the minimalist UI of the Worker App's OrderNavigationModal:
 *  - Full-screen Google Map with real Google Routes API v2 driving route + alternatives
 *  - Floating Origin → Destination card (Customer ↔ Worker) + Close button
 *  - Honest inline status pill when worker GPS isn't live yet or route fails
 *  - Minimalist bottom sheet: ETA · distance, worker avatar/name, readable address, Call button
 */

import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CloseIcon, PhoneIcon } from '../ui/Icon/icons';
import { BookingRouteMap } from './BookingRouteMap';
import { useBookingRoute } from '../../hooks/useBookingRoute';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import { formatRouteDistance, formatRouteDuration, isValidLatLng, LatLng } from '../../utils/polyline';

export interface BookingRouteModalProps {
  visible: boolean;
  onClose: () => void;
  bookingStatus: string;
  customerLocation: LatLng | null;
  customerAddress: string;
  workerLocation: LatLng | null;
  workerName?: string | null | undefined;
  workerCategory?: string | null | undefined;
  workerAvatar?: string | null | undefined;
  onCallWorker?: (() => void) | undefined;
  onRefreshTracking?: (() => void) | undefined;
}

const ORIGIN_BLUE = '#1A73E8';
const DEST_RED = '#EA4335';
const DEFAULT_SHEET_HEIGHT = 180;
const DEFAULT_HEADER_HEIGHT = 128;

function shortAddress(address?: string | null): string {
  const first = (address || '').split(',')[0]?.trim();
  return first && first.length >= 2 ? first : 'Your location';
}

function getInitials(name?: string | null): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'W';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export function BookingRouteModal({
  visible,
  onClose,
  bookingStatus,
  customerLocation,
  customerAddress,
  workerLocation,
  workerName,
  workerCategory,
  workerAvatar,
  onCallWorker,
  onRefreshTracking,
}: BookingRouteModalProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [sheetHeight, setSheetHeight] = useState(DEFAULT_SHEET_HEIGHT);
  const [headerHeight, setHeaderHeight] = useState(DEFAULT_HEADER_HEIGHT);

  const hasCustomer = isValidLatLng(customerLocation);
  const hasWorker = isValidLatLng(workerLocation);

  const { route, isLoading, error, retry } = useBookingRoute({
    origin: workerLocation,
    destination: customerLocation,
    enabled: visible && hasWorker && hasCustomer,
  });

  const altPolylines = useMemo(
    () => (route?.alternatives ? route.alternatives.map((a) => a.coordinates) : []),
    [route]
  );

  const shortDest = useMemo(() => shortAddress(customerAddress), [customerAddress]);
  const displayWorkerName = workerName?.trim() || 'Assigned Worker';
  const originLabel = hasWorker ? displayWorkerName : 'Waiting for live GPS';

  const statusHeadline = route
    ? formatRouteDuration(route.durationSeconds)
    : hasWorker && isLoading
      ? 'Calculating route…'
      : hasWorker && error
        ? 'Route unavailable'
        : bookingStatus === 'ACCEPTED'
          ? 'Worker on the way'
          : bookingStatus === 'IN_PROGRESS'
            ? 'Service in progress'
            : shortDest;

  const distanceText = route ? formatRouteDistance(route.distanceMeters) : null;

  let bannerText: string | null = null;
  let bannerPress: (() => void) | undefined;
  if (!hasCustomer) {
    bannerText = 'No valid map location is saved for this booking.';
  } else if (!hasWorker) {
    if (bookingStatus === 'PENDING') {
      bannerText = 'Live route starts once a worker accepts your booking.';
    } else if (bookingStatus === 'ACCEPTED') {
      bannerText = 'Worker’s live location isn’t available yet. Tap to refresh.';
      bannerPress = onRefreshTracking;
    }
  } else if (error) {
    bannerText = `${error} Tap to retry.`;
    bannerPress = retry;
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        <BookingRouteMap
          customerLocation={customerLocation}
          workerLocation={workerLocation}
          customerLabel={shortDest}
          workerLabel={hasWorker ? displayWorkerName : undefined}
          polyline={route?.coordinates}
          alternativePolylines={altPolylines}
          bottomPadding={sheetHeight}
          topOffset={insets.top + headerHeight}
        />

        {/* Floating Origin → Destination Navigation Header */}
        <View
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            if (h > 0) setHeaderHeight(h + 10);
          }}
          style={[styles.topHeader, { top: insets.top + 8 }]}
        >
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close route map"
            style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
          >
            <CloseIcon size={20} color={colors.textPrimary} strokeWidth={2.2} />
          </Pressable>

          <View style={styles.navCard}>
            <View style={styles.connectorCol}>
              <View style={styles.originOuter}>
                <View style={styles.originInner} />
              </View>
              <View style={styles.connectorLine} />
              <View style={styles.destDot} />
            </View>

            <View style={styles.navRows}>
              <View style={styles.navRow}>
                <Text style={styles.navCaption}>Worker</Text>
                <Text style={styles.navPlace} numberOfLines={1}>
                  {originLabel}
                </Text>
              </View>
              <View style={styles.navDivider} />
              <View style={styles.navRow}>
                <Text style={styles.navCaption}>Your location</Text>
                <Text style={styles.navPlace} numberOfLines={1}>
                  {shortDest}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Honest Status Banner (never fakes a route or position) */}
        {bannerText ? (
          <Pressable
            disabled={!bannerPress}
            onPress={bannerPress}
            style={[styles.banner, { top: insets.top + headerHeight + 8 }]}
            accessibilityRole={bannerPress ? 'button' : 'text'}
          >
            <Text style={styles.bannerText}>{bannerText}</Text>
          </Pressable>
        ) : null}

        {/* Minimalist Bottom Sheet */}
        <View
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            if (h > 0) setSheetHeight(h);
          }}
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom + 16, 22) }]}
        >
          <View style={styles.handle} />

          <View style={styles.etaRow}>
            <Text style={styles.etaTitle}>{statusHeadline}</Text>
            {distanceText ? <Text style={styles.etaMeta}>· {distanceText}</Text> : null}
            {isLoading && hasWorker ? (
              <ActivityIndicator size="small" color={ORIGIN_BLUE} style={styles.spinner} />
            ) : null}
          </View>

          <View style={styles.sheetDivider} />

          <View style={styles.workerRow}>
            {workerAvatar ? (
              <ExpoImage source={{ uri: workerAvatar }} style={styles.avatar} contentFit="cover" />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarInitials}>{getInitials(displayWorkerName)}</Text>
              </View>
            )}

            <View style={styles.workerText}>
              <Text style={styles.workerName} numberOfLines={1}>
                {displayWorkerName}
              </Text>
              <Text style={styles.addressText} numberOfLines={2}>
                {workerCategory ? `${workerCategory} · ` : ''}
                {customerAddress || 'Service address'}
              </Text>
            </View>

            {onCallWorker ? (
              <Pressable
                onPress={onCallWorker}
                accessibilityRole="button"
                accessibilityLabel="Call worker"
                style={({ pressed }) => [styles.callBtn, pressed && styles.callBtnPressed]}
              >
                <PhoneIcon size={19} color={colors.pureWhite} strokeWidth={2.1} />
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = ({ colors }: AppTheme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.bgApp,
    },
    topHeader: {
      position: 'absolute',
      left: 14,
      right: 14,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      zIndex: 30,
    },
    closeBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.bgCard,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.14,
      shadowRadius: 5,
      elevation: 5,
    },
    closeBtnPressed: {
      backgroundColor: colors.bgHover,
    },
    navCard: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.bgCard,
      borderRadius: 16,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.14,
      shadowRadius: 8,
      elevation: 6,
    },
    connectorCol: {
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 12,
      paddingVertical: 2,
    },
    originOuter: {
      width: 14,
      height: 14,
      borderRadius: 7,
      backgroundColor: 'rgba(26, 115, 232, 0.2)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    originInner: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: ORIGIN_BLUE,
    },
    connectorLine: {
      width: 1.5,
      height: 22,
      backgroundColor: colors.borderStrong,
      marginVertical: 3,
    },
    destDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: DEST_RED,
    },
    navRows: {
      flex: 1,
    },
    navRow: {
      paddingVertical: 2,
    },
    navCaption: {
      fontSize: 10.5,
      fontWeight: '500',
      color: colors.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.3,
    },
    navPlace: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.textPrimary,
      marginTop: 1,
    },
    navDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
      marginVertical: 6,
    },
    banner: {
      position: 'absolute',
      left: 16,
      right: 16,
      backgroundColor: colors.bgCard,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.12,
      shadowRadius: 6,
      elevation: 4,
      zIndex: 25,
    },
    bannerText: {
      fontSize: 12.5,
      fontWeight: '500',
      color: colors.textSecondary,
      textAlign: 'center',
    },
    sheet: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: colors.bgCard,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingTop: 10,
      paddingHorizontal: 20,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: -4 },
      shadowOpacity: 0.12,
      shadowRadius: 12,
      elevation: 12,
      zIndex: 30,
    },
    handle: {
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
      alignSelf: 'center',
      marginBottom: 14,
    },
    etaRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 8,
    },
    etaTitle: {
      fontSize: 22,
      fontWeight: '700',
      color: colors.textPrimary,
      letterSpacing: -0.3,
    },
    etaMeta: {
      fontSize: 15,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    spinner: {
      marginLeft: 'auto',
      alignSelf: 'center',
    },
    sheetDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
      marginVertical: 14,
    },
    workerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    avatar: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.bgSubtle,
    },
    avatarFallback: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.bgSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarInitials: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    workerText: {
      flex: 1,
      minWidth: 0,
    },
    workerName: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    addressText: {
      fontSize: 12.5,
      color: colors.textSecondary,
      marginTop: 2,
      lineHeight: 17,
    },
    callBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.buttonPrimary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    callBtnPressed: {
      opacity: 0.85,
    },
  });
