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
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CloseIcon, PhoneIcon } from '../ui/Icon/icons';
import { MapErrorBoundary } from '../address/MapErrorBoundary';
import { BookingRouteMap } from './BookingRouteMap';
import { useBookingRoute } from '../../hooks/useBookingRoute';
import type { CustomerTrackingStatus } from '../../hooks/useBookingTrack';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import { formatRouteDistance, formatRouteDuration, isValidLatLng, LatLng } from '../../utils/polyline';

export interface BookingRouteModalProps {
  visible: boolean;
  onClose: () => void;
  bookingStatus: string;
  trackingStatus?: CustomerTrackingStatus | undefined;
  updatedSecondsAgo?: number | null | undefined;
  customerLocation: LatLng | null;
  customerAddress: string;
  workerLocation: LatLng | null;
  workerName?: string | null | undefined;
  workerCategory?: string | null | undefined;
  workerAvatar?: string | null | undefined;
  onCallWorker?: (() => void) | undefined;
  onRefreshTracking?: (() => void) | undefined;
}

const WORKER_BLUE = '#1A73E8';
const CUSTOMER_RED = '#EA4335';
const DEFAULT_SHEET_HEIGHT = 180;
const DEFAULT_HEADER_HEIGHT = 136;

function formatUpdatedAgo(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '';
  if (seconds < 15) return 'just now';
  if (seconds < 60) return `${Math.round(seconds)}s ago`;
  const mins = Math.round(seconds / 60);
  return `${mins} min ago`;
}

function describeTrackingStatus(
  bookingStatus: string,
  trackingStatus: CustomerTrackingStatus | undefined,
  updatedSecondsAgo: number | null | undefined,
  hasWorker: boolean
): string {
  if (bookingStatus === 'PENDING') return 'Waiting for worker acceptance';
  if (bookingStatus === 'IN_PROGRESS') return 'Worker is at your location';
  if (bookingStatus === 'COMPLETED' || bookingStatus === 'AUTO_COMPLETED' || bookingStatus === 'RESOLVED') {
    return 'Service completed';
  }
  const ago = formatUpdatedAgo(updatedSecondsAgo);
  switch (trackingStatus) {
    case 'LIVE':
      return ago ? `Live location · ${ago}` : 'Live location active';
    case 'UPDATING':
      return ago ? `Updating live location · ${ago}` : 'Updating live location';
    case 'STALE':
      return ago ? `Location update is stale · ${ago}` : 'Location update is stale';
    case 'OUTSIDE_WINDOW':
      return 'Tracking opens closer to scheduled time';
    case 'UNAVAILABLE':
      return 'Worker location temporarily unavailable';
    case 'CONNECTING':
      return hasWorker ? 'Updating live location' : "Connecting to worker's location...";
    default:
      return hasWorker ? 'Worker location available' : "Connecting to worker's location...";
  }
}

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
  trackingStatus,
  updatedSecondsAgo,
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

  // Route origin = Customer booking location, destination = Worker latest live GPS location.
  const { route, isLoading, error, retry } = useBookingRoute({
    origin: customerLocation,
    destination: workerLocation,
    enabled: visible && hasCustomer && hasWorker,
  });

  const altPolylines = useMemo(
    () => (route?.alternatives ? route.alternatives.map((a) => a.coordinates) : []),
    [route]
  );

  const shortDest = useMemo(() => shortAddress(customerAddress), [customerAddress]);
  const displayWorkerName = workerName?.trim() || 'Assigned Worker';
  const workerStatusLabel = useMemo(
    () => describeTrackingStatus(bookingStatus, trackingStatus, updatedSecondsAgo, hasWorker),
    [bookingStatus, trackingStatus, updatedSecondsAgo, hasWorker]
  );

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
      if (trackingStatus === 'OUTSIDE_WINDOW') {
        bannerText = 'Live tracking opens closer to your scheduled booking time.';
      } else if (trackingStatus === 'UNAVAILABLE') {
        bannerText = 'Worker location temporarily unavailable. Tap to retry.';
        bannerPress = onRefreshTracking;
      } else if (trackingStatus === 'STALE') {
        bannerText = 'Worker location update is stale. Tap to refresh.';
        bannerPress = onRefreshTracking;
      } else {
        bannerText = "Connecting to worker's location... Tap to refresh.";
        bannerPress = onRefreshTracking;
      }
    }
  } else if (error) {
    bannerText = `${error} Tap to retry.`;
    bannerPress = retry;
  }

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      {...(Platform.OS === 'ios' ? { presentationStyle: 'fullScreen' as const } : {})}
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        <MapErrorBoundary>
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
        </MapErrorBoundary>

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
            {/* Customer location (Red) strictly ABOVE Worker location (Blue) */}
            <View style={styles.connectorCol}>
              <View style={styles.customerOuter}>
                <View style={styles.customerDot} />
              </View>
              <View style={styles.connectorLine} />
              <View style={styles.workerOuter}>
                <View style={styles.workerInner} />
              </View>
            </View>

            <View style={styles.navRows}>
              <View style={styles.navRow}>
                <Text style={styles.navCaption}>Your location</Text>
                <Text style={styles.navPlace} numberOfLines={1}>
                  {customerAddress || shortDest}
                </Text>
              </View>
              <View style={styles.navDivider} />
              <View style={styles.navRow}>
                <Text style={styles.navCaption}>Worker</Text>
                <Text style={styles.navPlace} numberOfLines={1}>
                  {displayWorkerName}
                </Text>
                <Text
                  style={[
                    styles.navStatus,
                    trackingStatus === 'LIVE' && styles.navStatusLive,
                    trackingStatus === 'STALE' && styles.navStatusWarn,
                  ]}
                  numberOfLines={1}
                >
                  {workerStatusLabel}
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
              <ActivityIndicator size="small" color={WORKER_BLUE} style={styles.spinner} />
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
    customerOuter: {
      width: 14,
      height: 14,
      borderRadius: 7,
      backgroundColor: 'rgba(234, 67, 53, 0.2)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    customerDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: CUSTOMER_RED,
    },
    connectorLine: {
      width: 1.5,
      height: 28,
      backgroundColor: colors.borderStrong,
      marginVertical: 3,
    },
    workerOuter: {
      width: 14,
      height: 14,
      borderRadius: 7,
      backgroundColor: 'rgba(26, 115, 232, 0.2)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    workerInner: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: WORKER_BLUE,
    },
    navRows: {
      flex: 1,
    },
    navRow: {
      paddingVertical: 2,
    },
    navCaption: {
      fontSize: 10.5,
      fontWeight: '600',
      color: colors.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.35,
    },
    navPlace: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.textPrimary,
      marginTop: 1,
    },
    navStatus: {
      fontSize: 11.5,
      fontWeight: '500',
      color: colors.textSecondary,
      marginTop: 1,
    },
    navStatusLive: {
      color: '#15803D',
    },
    navStatusWarn: {
      color: '#B45309',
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
