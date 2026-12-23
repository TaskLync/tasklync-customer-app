import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Pressable, ActivityIndicator, TextInput, Linking } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import {
  ArrowLeftIcon,
  CashIcon,
  ChatIcon,
  CheckIcon,
  ClockIcon,
  CopyIcon,
  DocumentIcon,
  ExternalLinkIcon,
  LocationIcon,
  NavigationIcon,
  PhoneIcon,
  RefreshIcon,
  StarIcon,
} from '../../src/components/ui/Icon/icons';
import { Image as ExpoImage } from 'expo-image';

import { useBookingDetails } from '../../src/hooks/useBookingDetails';
import { useBookingTrack } from '../../src/hooks/useBookingTrack';
import { formatWorkerDistance } from '../../src/utils/trackPolling';
import { useWorkerProfile } from '../../src/hooks/useWorkerProfile';
import { useCategories } from '../../src/hooks/useCategories';
import { useCartStore } from '../../src/store/cart.store';
import { useConfirmCompletion } from '../../src/hooks/useConfirmCompletion';
import { useBookingDispute } from '../../src/hooks/useBookingDispute';
import { BookingCancelModal } from '../../src/components/booking/BookingCancelModal';
import { BookingRouteMap } from '../../src/components/booking/BookingRouteMap';
import { BookingRouteModal } from '../../src/components/booking/BookingRouteModal';
import { useBookingRoute } from '../../src/hooks/useBookingRoute';
import { isValidLatLng } from '../../src/utils/polyline';
import { BookingDisputeCard } from '../../src/components/booking/BookingDisputeCard';
import { BookingCountdown } from '../../src/components/booking/BookingCountdown';
import { BookingVerificationSection } from '../../src/components/booking/BookingVerificationSection';
import { DispatchedTechnicianCard } from '../../src/components/booking/DispatchedTechnicianCard';
import { WorkerProfileLink } from '../../src/components/worker/WorkerProfileLink';
import { TechnicianReassignedBanner } from '../../src/components/booking/TechnicianReassignedBanner';
import { useBookingRealtimeUpdates } from '../../src/hooks/useBookingRealtimeUpdates';
import { CustomRefreshControl } from '../../src/components/feedback/CustomRefreshControl';
import { ErrorState } from '../../src/components/feedback/ErrorState';
import { BookingStatus } from '../../src/types/booking.types';
import { BookingReviewPrompt } from '../../src/components/review';
import { formatCategoryName } from '../../src/utils/formatters';
import { CANONICAL_FALLBACK_UUIDS } from '../../src/utils/uuid';
import { isGenericWorkerName } from '../../src/services/api/booking.api';
import { PriceSummaryRows } from '../../src/components/booking/BookingPriceSummary';
import { bookingItemDiscount, buildPriceSummaryRows, getBookingSavings } from '../../src/utils/offers';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../src/theme/useAppTheme';
import { ThemedStatusBar } from '../../src/theme/ThemedStatusBar';
import {
  checkoutRadius,
  checkoutSpace,
  getCheckoutColors,
} from '../../src/components/booking/checkout/checkoutTokens';
import { layout } from '../../src/design/spacing';
import { showAlert } from '../../src/components/feedback/AppAlert';
import { toDialableNumber } from '../../src/utils/phoneDial';
import { AppDialog } from '../../src/components/feedback/AppDialog';
const WORKER_AVATAR_SIZE = 50;

// 4 simple milestone steps like Uber / Foodpanda
const TRACK_STEPS = [
  { key: 'PENDING', label: 'Placed' },
  { key: 'ACCEPTED', label: 'Confirmed' },
  { key: 'IN_PROGRESS', label: 'In Progress' },
  { key: 'COMPLETED', label: 'Completed' },
];

export default function BookingDetailsScreen() {
  const { colors, palette } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();

  // Data fetching
  const { booking, isLoading, isRefetching, error, refetch } = useBookingDetails(id);
  // Live worker position only while the worker is on the way (ACCEPTED); stops on arrival/start.
  const {
    trackData,
    trackingStatus,
    updatedSecondsAgo,
    error: trackError,
    refetch: refetchTrack,
  } = useBookingTrack(id, booking?.status === 'ACCEPTED');
  const bookingSite = isValidLatLng(booking?.job_site_location) ? booking!.job_site_location! : null;
  const liveWorkerLocation =
    typeof trackData?.worker_latitude === 'number' && typeof trackData?.worker_longitude === 'number'
      ? { lat: trackData.worker_latitude, lng: trackData.worker_longitude }
      : null;
  // Route origin = Customer's booking site; destination = Worker's live GPS position.
  const { route: bookingRoute } = useBookingRoute({
    origin: bookingSite,
    destination: liveWorkerLocation,
    enabled: Boolean(booking?.status === 'ACCEPTED' && bookingSite && liveWorkerLocation),
  });

  // Mutations
  const { confirmCompletion, isLoading: isConfirming } = useConfirmCompletion();
  const { dispute, openDispute, isSubmittingDispute } = useBookingDispute(id);

  // Scalable Dispute Resolution: Strictly real dispute record from API query or booking.dispute
  const activeDispute = dispute || booking?.dispute || null;

  // UI state
  const cartWorker = useCartStore((s) => s.worker);
  const [cancelModalVisible, setCancelModalVisible] = useState(false);
  const [routeModalVisible, setRouteModalVisible] = useState(false);
  const [disputeModalVisible, setDisputeModalVisible] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const confirmInFlight = useRef(false);
  // Blocks rapid repeat taps on the call button (time until which taps are ignored).
  const callLock = useRef(0);
  const [copied, setCopied] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [reassignedAlert, setReassignedAlert] = useState<{
    newName: string;
    reason?: string | null | undefined;
  } | null>(null);

  // Always pull the latest backend state when the screen regains focus
  // (e.g. arriving from a push notification or returning from another screen).
  useFocusEffect(
    useCallback(() => {
      // cancelRefetch: false joins a fetch already in flight (e.g. the initial load) instead of
      // cancelling and restarting it, which doubled the first load time.
      if (id) refetch({ cancelRefetch: false });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id])
  );

  useBookingRealtimeUpdates({
    bookingId: id,
    onReassigned: (data) => {
      setReassignedAlert({ newName: data.newWorkerName, reason: data.reason });
    },
  });

  // The response window is decided by the server. When the local timer reaches the deadline, ask the server
  // what happened (accepted, or expired and waiting for support) instead of guessing; keep asking every 30 s
  // while it still reports PENDING (the server may take a moment to expire it).
  const pendingExpiresAt = booking?.status === 'PENDING' ? booking?.expires_at : undefined;
  useEffect(() => {
    if (!pendingExpiresAt || !id) return;
    const msLeft = new Date(pendingExpiresAt).getTime() - Date.now();
    let interval: ReturnType<typeof setInterval> | undefined;
    const timeout = setTimeout(() => {
      refetch({ cancelRefetch: false });
      interval = setInterval(() => refetch({ cancelRefetch: false }), 30_000);
    }, Math.max(0, msLeft) + 3_000);
    return () => {
      clearTimeout(timeout);
      if (interval) clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingExpiresAt, id]);

  // Scalable Worker Identity Resolution (called unconditionally before early returns)
  const effectiveWorkerId =
    booking?.worker_id ||
    trackData?.worker_id ||
    (cartWorker?.id && cartWorker.id !== CANONICAL_FALLBACK_UUIDS.WORKER_DEFAULT ? cartWorker.id : '');

  // Asynchronously query & reactively subscribe to worker public profile
  const { worker: workerProfile } = useWorkerProfile(effectiveWorkerId);

  // Category catalog (cached for an hour) maps a booking's category id to its display name.
  const { categories } = useCategories();

  // Copy Reference ID
  const handleCopyId = async () => {
    if (booking?.id) {
      await Clipboard.setStringAsync(booking.id);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ThemedStatusBar />
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.primaryDark} />
          <Text style={styles.loadingText}>Loading booking details...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!booking) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ThemedStatusBar />
        <View style={styles.container}>
          <View style={styles.header}>
            <TouchableOpacity
              style={styles.headerBtn}
              onPress={() => router.back()}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <ArrowLeftIcon size={20} color={colors.iconPrimary} />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Booking Details</Text>
            <View style={{ width: 40 }} />
          </View>
          <ErrorState
            type="error"
            title="Booking Not Found"
            subtitle={error?.message || "Couldn't load booking details. Please try again."}
            onRetry={refetch}
            retryButtonText="Retry"
            style={{ flex: 1, justifyContent: 'center' }}
          />
        </View>
      </SafeAreaView>
    );
  }

  // booking-details is the authoritative, socket-invalidated source. The track query is
  // disabled with an infinite staleTime, so letting it win could pin a stale status
  // (e.g. IN_PROGRESS) and hide the completion CTA.
  const currentStatus: BookingStatus = booking.status || trackData?.status;
  const needsCustomerConfirmation = currentStatus === 'COMPLETED_BY_WORKER';
  const isTerminal = ['CANCELLED', 'REJECTED', 'EXPIRED', 'DISPUTED'].includes(currentStatus);
  // The professional did not take the job: the booking stays open for support to assign someone else.
  const isAwaitingReassignment = currentStatus === 'EXPIRED' || currentStatus === 'REJECTED';

  // Helper to detect generic placeholder names
  const isGeneric = (name?: string | null) => isGenericWorkerName(name);

  // Scalable worker name resolution
  const displayWorkerName =
    (workerProfile?.name && !isGeneric(workerProfile.name) ? workerProfile.name : null) ||
    (booking?.worker_name && !isGeneric(booking.worker_name) ? booking.worker_name : null) ||
    (trackData?.worker_name && !isGeneric(trackData.worker_name) ? trackData.worker_name : null) ||
    (cartWorker?.id === effectiveWorkerId && cartWorker?.name && !isGeneric(cartWorker.name) ? cartWorker.name : null) ||
    (booking?.worker_name ? booking.worker_name : null) ||
    (workerProfile?.name ? workerProfile.name : null) ||
    null;

  // Scalable avatar resolution (Cloudinary CDN or uploaded photo)
  const displayWorkerAvatar =
    workerProfile?.avatarUrl ||
    booking?.worker_avatar_url ||
    (cartWorker?.id === effectiveWorkerId ? cartWorker?.avatarUrl : null) ||
    null;

  // Scalable category resolution
  const displayCategory =
    booking?.category_name ||
    (workerProfile as any)?.category ||
    workerProfile?.categories?.[0] ||
    (cartWorker?.id === effectiveWorkerId ? cartWorker?.category : null) ||
    (booking?.category_id ? formatCategoryName(booking.category_id, 'Service', 'title') : 'Service Worker');

  // Booked service: strictly this booking's own data (stored cart snapshot, then the server-resolved
  // service name). Never the worker's catalog or profile category.
  // Always a category NAME: when the server only echoes the raw id back, use the catalog name instead.
  const bookingCategoryId = booking.category_id && booking.category_id !== 'service' ? booking.category_id : null;
  const serverCategoryName = booking.category_name?.trim() || null;
  const serverSentRawId = Boolean(
    serverCategoryName && bookingCategoryId && serverCategoryName.toLowerCase() === bookingCategoryId.toLowerCase()
  );
  const catalogCategoryName = bookingCategoryId
    ? categories.find((c) => c.id.toLowerCase() === bookingCategoryId.toLowerCase())?.name?.trim() || null
    : null;
  const bookedCategory =
    (serverCategoryName && !serverSentRawId ? serverCategoryName : null) ||
    catalogCategoryName ||
    (bookingCategoryId ? formatCategoryName(bookingCategoryId.replace(/-/g, ' '), 'Service', 'title') : null);
  const bookedSnapshotLines = (booking.items ?? []).filter((line) => line.name.trim().length > 0);
  const bookedServices: { key: string; name: string; quantity: number }[] =
    bookedSnapshotLines.length > 0
      ? bookedSnapshotLines.map((line, idx) => ({
          key: `${line.service_id}-${idx}`,
          name: line.name.trim(),
          quantity: line.quantity,
        }))
      : booking.service_name?.trim()
        ? [{ key: 'service', name: booking.service_name.trim(), quantity: 1 }]
        : [];

  // Original custom-request text from the server (custom_service_requests.description via custom_request_id).
  const customRequestDescription = booking.custom_request_id
    ? booking.custom_request_description?.trim() || null
    : null;

  const isCompanyBooking = Boolean(
    booking.is_company ||
    booking.provider_type === 'COMPANY' ||
    workerProfile?.is_company ||
    workerProfile?.provider_type === 'COMPANY'
  );

  const agencyName =
    booking.provider_name ||
    (booking as any).business_name ||
    (booking as any).businessName ||
    workerProfile?.business_name ||
    (workerProfile as any)?.businessName ||
    (isCompanyBooking ? (displayWorkerName || 'Service Agency') : null);

  // Scalable Field Technician Resolution for Company Bookings
  // In a Company Booking, the field technician MUST be the specific assignee dispatched by the company.
  // It MUST NEVER fall back to the agency manager / account owner (e.g. Muhammad Uzair).
  const candidateAssigneeName =
    booking.assigned_worker_name ||
    (booking as any).assignedWorkerName ||
    (booking as any).assignee?.name ||
    (booking as any).assignee?.full_name ||
    (booking as any).assigned_worker?.name ||
    (booking as any).assigned_worker?.full_name ||
    (booking as any).assignedWorker?.name ||
    (booking as any).assignee_name ||
    (booking as any).technician?.name ||
    (booking as any).assigned_technician?.name ||
    (reassignedAlert?.newName ? reassignedAlert.newName : null) ||
    null;

  const assignedTechnicianName =
    candidateAssigneeName && !isGeneric(candidateAssigneeName)
      ? candidateAssigneeName
      : null;

  const assignedTechnicianPhone =
    booking.assigned_worker_phone ||
    (booking as any).assignedWorkerPhone ||
    (booking as any).assignee?.phone ||
    (booking as any).assignee?.phone_number ||
    (booking as any).assigned_worker?.phone ||
    (booking as any).assigned_worker?.phone_number ||
    (booking as any).assignedWorker?.phone ||
    (booking as any).assignee_phone ||
    (booking as any).technician?.phone ||
    (booking as any).assigned_technician?.phone ||
    null;

  const assignedTechnicianPhoto =
    (booking as any).assigned_worker_avatar ||
    (booking as any).assigned_worker_avatar_url ||
    (booking as any).assignee?.avatar_url ||
    (booking as any).assignee?.avatar ||
    (booking as any).assigned_worker?.avatar_url ||
    (booking as any).assignedWorker?.avatar_url ||
    null;

  // Scalable phone resolution
  const displayPhone =
    booking?.worker_phone ||
    trackData?.worker_phone ||
    (workerProfile as any)?.phone ||
    (workerProfile as any)?.phone_number ||
    (workerProfile as any)?.phoneNumber ||
    null;

  // Rating & review count (never fall back to a hardcoded fake rating)
  const displayRating =
    (typeof workerProfile?.avgRating === 'number' && workerProfile.avgRating > 0 ? workerProfile.avgRating : null) ||
    (typeof cartWorker?.avgRating === 'number' && cartWorker.avgRating > 0 ? cartWorker.avgRating : null);
  const displayReviewCount =
    (typeof workerProfile?.totalReviews === 'number' && workerProfile.totalReviews > 0 ? workerProfile.totalReviews : null) ||
    null;

  // Two-letter initials helper
  const getInitials = (name?: string | null): string => {
    if (!name || isGeneric(name)) return 'P';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  const hasRealWorker = Boolean(
    (displayWorkerName && !isGeneric(displayWorkerName)) ||
    displayWorkerAvatar ||
    (effectiveWorkerId && effectiveWorkerId.length > 0 && effectiveWorkerId !== CANONICAL_FALLBACK_UUIDS.WORKER_DEFAULT)
  );

  const isProfessionalAssigned =
    currentStatus !== 'PENDING'
      ? Boolean(hasRealWorker || effectiveWorkerId || displayWorkerName)
      : Boolean(hasRealWorker || (displayWorkerName && !isGeneric(displayWorkerName)));

  // Determine active step index (0 to 3)
  let activeStepIndex = 0;
  if (currentStatus === 'ACCEPTED') activeStepIndex = 1;
  else if (currentStatus === 'IN_PROGRESS') activeStepIndex = 2;
  else if (currentStatus === 'COMPLETED_BY_WORKER') activeStepIndex = 2; // awaiting customer final confirmation
  else if (currentStatus === 'COMPLETED' || currentStatus === 'AUTO_COMPLETED' || currentStatus === 'RESOLVED') {
    activeStepIndex = 3;
  }

  // Confirm completion
  const handleConfirmJob = () => {
    if (isConfirming || confirmInFlight.current) return;
    showAlert(
      'Confirm completion',
      `Did the worker finish the job? Please confirm that you paid Rs. ${booking.estimated_total.toLocaleString()} in cash.`,
      [
        { text: 'Not yet', style: 'cancel' },
        {
          text: 'Yes, job done and paid',
          onPress: async () => {
            if (confirmInFlight.current) return;
            confirmInFlight.current = true;
            try {
              await confirmCompletion(booking.id);
              // Status only flips once the refetched backend state says so.
              await refetch();
              showAlert('Booking completed', 'Thanks for using Tasklync.');
            } catch (err: any) {
              const errorMessage =
                err?.message ||
                err?.response?.data?.error?.message ||
                "Couldn't confirm completion. Please try again.";
              showAlert('Completion not confirmed', errorMessage);
              refetch();
            } finally {
              confirmInFlight.current = false;
            }
          },
        },
      ]
    );
  };

  // Dispute submission
  const handleOpenDispute = async () => {
    if (disputeReason.trim().length < 10) {
      showAlert('Add a few more details', 'Please describe the issue in at least 10 characters.');
      return;
    }
    try {
      const urls = evidenceUrl.trim() ? [evidenceUrl.trim()] : undefined;
      await openDispute({ id: booking.id, reason: disputeReason, evidenceUrls: urls });
      setDisputeModalVisible(false);
      setDisputeReason('');
      setEvidenceUrl('');
      showAlert('Report received', 'Our support team will contact you soon.');
      refetch();
    } catch (err: any) {
      showAlert("Couldn't submit report", err?.message || 'Please try again.');
    }
  };

  // Call: opens the phone's dialer with the number filled in; the customer presses call themselves.
  // An agency booking dials the technician it dispatched, otherwise the booked worker. Never the chat.
  const handleCall = () => {
    const now = Date.now();
    if (now < callLock.current) return; // ignore rapid repeat taps
    callLock.current = now + 1500;

    const raw = (isCompanyBooking && assignedTechnicianPhone) || displayPhone || trackData?.worker_phone || booking?.worker_phone;
    const number = toDialableNumber(raw);
    if (!number) {
      const expected = booking.status === 'ACCEPTED' || booking.status === 'IN_PROGRESS';
      showAlert(
        'Phone number not available',
        expected
          ? "We don't have a phone number for this worker. You can send them a message in chat."
          : 'You can call the worker after they accept your booking.',
      );
      return;
    }
    Linking.openURL(`tel:${number}`).catch(() => {
      showAlert("Couldn't open the dialer", `This device can't make calls. The number is ${number}.`);
    });
  };

  // Open Maps
  const handleOpenMaps = () => {
    if (!booking.job_site_location) return;
    const { lat, lng } = booking.job_site_location;
    const url = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
    Linking.openURL(url).catch(() => {});
  };

  // Dynamic semantic badge configuration
  
  const hasBottomActions =
    currentStatus === 'COMPLETED_BY_WORKER' ||
    currentStatus === 'PENDING' ||
    isAwaitingReassignment ||
    currentStatus === 'ACCEPTED' ||
    currentStatus === 'COMPLETED' ||
    currentStatus === 'AUTO_COMPLETED' ||
    currentStatus === 'RESOLVED' ||
    currentStatus === 'DISPUTED';

  const getStatusBadge = () => {
    switch (currentStatus) {
      case 'PENDING':
        return {
          label: isCompanyBooking ? 'Pending Confirmation' : 'Pending',
          bg: colors.warningLight,
          text: colors.warningMedium,
        };
      case 'ACCEPTED':
        return {
          label: isCompanyBooking ? 'Agency Confirmed' : 'Confirmed',
          bg: colors.primaryBorderSubtle,
          text: colors.textGreen,
        };
      case 'IN_PROGRESS':
        return {
          label: 'Service in progress',
          bg: colors.infoLight,
          text: colors.textInfo,
        };
      case 'COMPLETED_BY_WORKER':
        return {
          label: 'Action required',
          bg: colors.warningLight,
          text: colors.textWarningMedium,
        };
      case 'COMPLETED':
      case 'AUTO_COMPLETED':
      case 'RESOLVED':
        return {
          label: 'Completed',
          bg: colors.primaryBorderSubtle,
          text: colors.textGreen,
        };
      case 'CANCELLED':
        return {
          label: 'Cancelled',
          bg: colors.dangerLight,
          text: colors.dangerMedium,
        };
      case 'REJECTED':
        return {
          label: 'Declined',
          bg: colors.dangerLight,
          text: colors.dangerMedium,
        };
      case 'EXPIRED':
        return {
          label: 'No response',
          bg: colors.warningLight,
          text: colors.warningMedium,
        };
      case 'DISPUTED':
        return {
          label: 'Under review',
          bg: colors.dangerLight,
          text: palette.red700,
        };
      default:
        return {
          label: 'Status updated',
          bg: colors.borderLight,
          text: colors.textSecondary,
        };
    }
  };

  // Headline & Subtitle based on status
  const getStatusText = () => {
    switch (currentStatus) {
      case 'PENDING':
        return {
          title: isCompanyBooking ? 'Waiting for the agency' : 'Waiting for confirmation',
          subtitle: isCompanyBooking
            ? `${agencyName || 'The agency'} is reviewing your booking.`
            : displayWorkerName
              ? `${displayWorkerName} will confirm your booking shortly.`
              : "We'll notify you as soon as your booking is confirmed.",
        };
      case 'ACCEPTED':
        return {
          title: isCompanyBooking ? 'Agency accepted your booking' : 'Worker assigned',
          subtitle: isCompanyBooking
            ? `You will see the worker's details once ${agencyName || 'the agency'} sends someone.`
            : `${displayWorkerName || 'Worker'} confirmed your booking.`,
        };
      case 'IN_PROGRESS':
        return {
          title: 'Job in progress',
          subtitle: isCompanyBooking
            ? `The worker from ${agencyName || 'the agency'} is at your place.`
            : 'The worker is working on your job now.',
        };
      case 'COMPLETED_BY_WORKER':
        return {
          title: 'Work Marked Complete',
          subtitle: 'Please inspect the completed work and confirm to pay cash.',
        };
      case 'COMPLETED':
      case 'AUTO_COMPLETED':
      case 'RESOLVED':
        return {
          title: 'Booking Completed',
          subtitle: 'Thank you for choosing TaskLync.',
        };
      case 'CANCELLED':
        return {
          title: 'Booking Cancelled',
          subtitle: booking.cancellation_reason || 'This booking has been cancelled.',
        };
      case 'REJECTED':
        return {
          title: 'Booking Declined',
          subtitle: `${displayWorkerName || 'The professional'} could not take this booking. Our support team can assign another professional for the same time and price, or you can cancel at no charge.`,
        };
      case 'EXPIRED':
        return {
          title: 'No response from the professional',
          subtitle: `${displayWorkerName || 'The professional'} did not respond in time. Our support team can assign another professional for the same time and price, or you can cancel at no charge.`,
        };
      case 'DISPUTED':
        return {
          title: 'Issue Reported',
          subtitle: 'Our customer support team is actively reviewing your case.',
        };
      default:
        return {
          title: 'Booking Status Updated',
          subtitle: 'Live details below.',
        };
    }
  };

  const statusBadge = getStatusBadge();
  const statusInfo = getStatusText();

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ThemedStatusBar />

      {/* 1. Top Lightweight Navigation Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.headerBtn}
          onPress={() => router.back()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ArrowLeftIcon size={20} color={colors.iconPrimary} />
        </TouchableOpacity>

        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle}>Booking Details</Text>
          <TouchableOpacity
            style={[styles.idButton, copied && styles.idButtonCopied]}
            onPress={handleCopyId}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel="Copy booking reference ID"
          >
            {copied ? (
              <View style={styles.copiedRow}>
                <CheckIcon size={10} color={colors.textGreen} strokeWidth={3} />
                <Text style={styles.idTextCopied}>Copied</Text>
              </View>
            ) : (
              <View style={styles.idRow}>
                <Text style={styles.idText}>#{booking.id.slice(0, 8).toUpperCase()}</Text>
                <CopyIcon size={10} color={colors.iconSecondary} />
              </View>
            )}
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={styles.headerBtn}
          onPress={() => refetch()}
          disabled={isRefetching}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Refresh booking details"
        >
          {isRefetching ? (
            <ActivityIndicator size="small" color={colors.primaryDark} />
          ) : (
            <RefreshIcon size={18} color={colors.iconSecondary} />
          )}
        </TouchableOpacity>
      </View>

      <View style={styles.container}>
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: hasBottomActions ? 32 : Math.max(insets.bottom, 16) + 24 },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <CustomRefreshControl refreshing={isRefetching} onRefresh={refetch} />
          }
        >
          {/* Live Technician Reassignment Slide-down Alert */}
          {reassignedAlert && (
            <TechnicianReassignedBanner
              newTechnicianName={reassignedAlert.newName}
              reason={reassignedAlert.reason}
              onDismiss={() => setReassignedAlert(null)}
            />
          )}

          {/* 2. Booking Status & Progress Card */}
          <View style={styles.card}>
            {currentStatus !== 'PENDING' ? (
              <View style={[styles.statusBadge, { backgroundColor: statusBadge.bg }]}>
                <Text style={[styles.statusBadgeText, { color: statusBadge.text }]}>
                  {statusBadge.label}
                </Text>
              </View>
            ) : null}
            <Text style={styles.statusTitle}>{statusInfo.title}</Text>
            <Text style={styles.statusSubtitle}>{statusInfo.subtitle}</Text>

            {/* Worker on the way: distance / ETA from the server, or an honest tracking state */}
            {currentStatus === 'ACCEPTED' && (trackData || trackError) ? (
              <Text style={styles.statusMeta} accessibilityLiveRegion="polite">
                {trackData?.distance_to_site_m !== undefined
                  ? `Your worker is about ${formatWorkerDistance(trackData.distance_to_site_m)} away${trackData.eta_minutes !== undefined ? ` · about ${trackData.eta_minutes} min (estimate)` : ''}`
                  : trackingStatus === 'OUTSIDE_WINDOW'
                    ? 'Live tracking opens closer to your scheduled booking time.'
                    : trackingStatus === 'STALE'
                      ? 'Worker location update is stale.'
                      : trackingStatus === 'UNAVAILABLE'
                        ? 'Worker location temporarily unavailable.'
                        : "Connecting to worker's location..."}
              </Text>
            ) : null}

            {/* Countdown timer if pending with expiration */}
            {currentStatus === 'PENDING' && booking.expires_at && (
              <View style={styles.countdownWrap}>
                <BookingCountdown expiresAt={booking.expires_at} status={currentStatus} />
              </View>
            )}

            {/* 3. Milestone Progress Stepper */}
            {!isTerminal && (
              <View style={styles.stepperWrap}>
                <View style={styles.stepperRow}>
                  {TRACK_STEPS.map((step, idx) => {
                    const isCompletedStatus =
                      currentStatus === 'COMPLETED' ||
                      currentStatus === 'AUTO_COMPLETED' ||
                      currentStatus === 'RESOLVED';
                    const isDone = activeStepIndex > idx || isCompletedStatus;
                    const isCurrent = activeStepIndex === idx && !isDone;
                    const isLast = idx === TRACK_STEPS.length - 1;

                    return (
                      <View key={step.key} style={styles.stepColumn}>
                        <View style={styles.stepVisualContainer}>
                          {idx > 0 && (
                            <View
                              style={[
                                styles.connectorHalf,
                                styles.connectorLeft,
                                (activeStepIndex >= idx || isCompletedStatus) && styles.connectorActive,
                              ]}
                            />
                          )}
                          {!isLast && (
                            <View
                              style={[
                                styles.connectorHalf,
                                styles.connectorRight,
                                (activeStepIndex > idx || isCompletedStatus) && styles.connectorActive,
                              ]}
                            />
                          )}
                          <View
                            style={[
                              styles.nodeCircle,
                              isDone && styles.nodeCircleDone,
                              isCurrent && styles.nodeCircleCurrent,
                            ]}
                          >
                            {isDone ? (
                              <CheckIcon size={11} color={colors.pureWhite} strokeWidth={3} />
                            ) : null}
                          </View>
                        </View>

                        <Text
                          style={[
                            styles.stepLabel,
                            isDone && styles.stepLabelDone,
                            isCurrent && styles.stepLabelCurrent,
                          ]}
                          numberOfLines={1}
                        >
                          {step.label}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            )}
          </View>

          {/* Post-Booking Review Prompt (if finished & eligible) */}
          <BookingReviewPrompt bookingId={booking.id} workerId={booking.worker_id} />

          {/* Contextual Job Start Verification: OTP & QR Code (Active when ACCEPTED) */}
          <BookingVerificationSection
            bookingId={booking.id}
            status={currentStatus}
          />

          {/* 3. Service Details Card */}
          {(bookedCategory || bookedServices.length > 0 || customRequestDescription) && (
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionLabel} numberOfLines={1} accessibilityRole="header">
                {bookedServices.length > 1 ? 'Services' : 'Service'}
              </Text>
              <View style={styles.card}>
                {bookedCategory ? (
                  <Text style={styles.serviceCategoryText} numberOfLines={1}>
                    {bookedCategory}
                  </Text>
                ) : null}

                {bookedServices.map((svc, idx) => (
                  <View key={svc.key} style={[styles.serviceRow, idx > 0 && styles.serviceRowSpaced]}>
                    <Text style={styles.serviceName} numberOfLines={2}>
                      {svc.name}
                    </Text>
                    {svc.quantity > 1 ? (
                      <View style={styles.serviceQtyPill}>
                        <Text style={styles.serviceQtyText}>×{svc.quantity}</Text>
                      </View>
                    ) : null}
                  </View>
                ))}

                {customRequestDescription ? (
                  <View style={[styles.customRequestBlock, bookedServices.length === 0 && styles.customRequestBlockFirst]}>
                    <Text style={styles.customRequestLabel}>Custom service request</Text>
                    <Text style={styles.customRequestText} selectable>
                      {customRequestDescription}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          )}

          {/* 4. Company Dispatched Technician Card OR Individual Assigned Worker */}
          {isCompanyBooking ? (
            <View style={styles.sectionBlock}>
              <DispatchedTechnicianCard
                companyName={agencyName}
                technicianName={assignedTechnicianName}
                technicianPhone={assignedTechnicianPhone}
                technicianPhoto={assignedTechnicianPhoto}
                bookingId={booking.id}
                onContactSupportOffice={() =>
                  router.push({
                    pathname: `/booking/${booking.id}/chat`,
                    params: {
                      workerName: agencyName || 'Agency Support',
                      companyName: agencyName || undefined,
                      workerAvatar: booking.provider_avatar_url || displayWorkerAvatar,
                      workerPhone: displayPhone,
                      categoryName: displayCategory,
                      workerId: effectiveWorkerId,
                      isCompany: 'true',
                    },
                  } as any)
                }
              />
            </View>
          ) : (
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionLabel} accessibilityRole="header">
                Assigned worker
              </Text>
              <View style={styles.card}>

              {isProfessionalAssigned ? (
                <View style={styles.workerRow}>
                  <WorkerProfileLink
                    workerId={effectiveWorkerId}
                    workerName={displayWorkerName}
                    size={WORKER_AVATAR_SIZE}
                  >
                    {displayWorkerAvatar && !avatarError ? (
                      <ExpoImage
                        source={{ uri: displayWorkerAvatar }}
                        style={styles.avatar}
                        contentFit="cover"
                        transition={200}
                        cachePolicy="memory-disk"
                        onError={() => setAvatarError(true)}
                      />
                    ) : (
                      <View style={styles.avatarFallback}>
                        <Text style={styles.avatarInitial}>
                          {getInitials(displayWorkerName)}
                        </Text>
                      </View>
                    )}
                  </WorkerProfileLink>

                  <View style={styles.workerInfo}>
                    <Text style={styles.workerName} numberOfLines={1}>
                      {displayWorkerName || 'Service Worker'}
                    </Text>
                    <View style={styles.workerMetaRow}>
                      <Text style={styles.workerCategory} numberOfLines={1}>
                        {displayCategory}
                      </Text>
                      {displayRating !== null ? (
                        <>
                          <View style={styles.metaDot} />
                          <StarIcon size={11} color={colors.starFilled} fill={colors.starFilled} />
                          <Text style={styles.workerRatingText}>{displayRating.toFixed(1)}</Text>
                          {typeof displayReviewCount === 'number' && displayReviewCount > 0 ? (
                            <Text style={styles.workerReviewCount}>({displayReviewCount})</Text>
                          ) : null}
                        </>
                      ) : null}
                    </View>
                  </View>

                  {/* Direct Action Icons: Chat & Call (neutral surfaces; icon colour carries the meaning) */}
                  <View style={styles.workerActions}>
                    <Pressable
                      style={({ pressed }) => [styles.iconActionBtn, pressed && styles.iconActionBtnPressed]}
                      onPress={() =>
                        router.push({
                          pathname: `/booking/${booking.id}/chat`,
                          params: {
                            workerName: displayWorkerName || 'Service Worker',
                            workerAvatar: displayWorkerAvatar,
                            workerPhone: displayPhone,
                            categoryName: displayCategory,
                            workerId: effectiveWorkerId,
                          },
                        } as any)
                      }
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      accessibilityRole="button"
                      accessibilityLabel="Chat with worker"
                    >
                      <ChatIcon size={18} color={colors.iconPrimary} strokeWidth={1.9} />
                    </Pressable>

                    <Pressable
                      style={({ pressed }) => [styles.iconActionBtn, pressed && styles.iconActionBtnPressed]}
                      onPress={handleCall}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      accessibilityRole="button"
                      accessibilityLabel="Call worker"
                    >
                      <PhoneIcon size={18} color={colors.iconPrimary} strokeWidth={1.9} />
                    </Pressable>
                  </View>
                </View>
              ) : (
                <View style={styles.unassignedBox}>
                  <ClockIcon size={16} color={colors.iconSecondary} />
                  <Text style={styles.unassignedText}>
                    Matching a verified worker nearby...
                  </Text>
                </View>
              )}
              </View>
            </View>
          )}

          {/* 5. Service Location Card */}
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionLabel} accessibilityRole="header">
                Service location
              </Text>
              {booking.job_site_location && (
                <Pressable
                  style={({ pressed }) => [styles.mapLink, pressed && styles.mapLinkPressed]}
                  onPress={handleOpenMaps}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="View location on Google Maps"
                >
                  <Text style={styles.mapLinkText}>View on map</Text>
                  <ExternalLinkIcon size={12} color={colors.textSecondary} strokeWidth={2} />
                </Pressable>
              )}
            </View>

            <View style={styles.card}>
              {bookingSite ? (
                <View style={styles.mapPreviewWrap}>
                  {/* Unmount inline MapView while full-screen modal is open so Android never holds two PROVIDER_GOOGLE MapViews simultaneously. */}
                  {!routeModalVisible ? (
                    <BookingRouteMap
                      compact
                      customerLocation={bookingSite}
                      workerLocation={liveWorkerLocation}
                      customerLabel={(booking.address_text || '').split(',')[0]?.trim() || 'Your location'}
                      workerLabel={liveWorkerLocation ? (isCompanyBooking ? assignedTechnicianName || agencyName : displayWorkerName) || 'Worker' : undefined}
                      polyline={bookingRoute?.coordinates}
                    />
                  ) : null}
                  {/* Transparent overlay guarantees reliable tap on Android native MapView */}
                  <Pressable
                    onPress={() => setRouteModalVisible(true)}
                    style={StyleSheet.absoluteFill}
                    accessibilityRole="button"
                    accessibilityLabel="Open live route map between worker and your location"
                  />
                </View>
              ) : null}

              <View style={styles.locationRow}>
                <View style={styles.locationIconWrap}>
                  <LocationIcon size={18} color={colors.textPrimary} strokeWidth={1.9} />
                </View>
                <Text style={styles.addressText} numberOfLines={4}>
                  {booking.address_text || 'Address on record'}
                </Text>
              </View>

              {bookingSite ? (
                <Pressable
                  onPress={() => setRouteModalVisible(true)}
                  style={({ pressed }) => [styles.routeBtn, pressed && styles.routeBtnPressed]}
                  accessibilityRole="button"
                  accessibilityLabel="View route and directions"
                >
                  <NavigationIcon size={16} color={colors.pureWhite} strokeWidth={2.2} />
                  <Text style={styles.routeBtnText}>
                    {currentStatus === 'ACCEPTED' && liveWorkerLocation
                      ? 'Track route live'
                      : 'View route'}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          {/* 6. Payment Summary Card */}
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionLabel} accessibilityRole="header">
              Payment summary
            </Text>
            <View style={styles.card}>

            {getBookingSavings(booking).hasDiscount ? (
              /* Original price, the exact coupon / offer, its value and amount, fee: all from the stored snapshot. */
              <PriceSummaryRows
                compact
                rows={buildPriceSummaryRows({
                  originalAmount: booking.subtotal_before_discount ?? booking.base_price,
                  baseAmount: booking.base_price,
                  platformFee: booking.platform_fee,
                  platformFeePercent: booking.customer_fee_percent,
                  taxAmount: booking.tax_amount,
                  taxLabel: booking.tax_label,
                  taxPercent: booking.tax_percent,
                  discount: {
                    name: getBookingSavings(booking).rowLabel,
                    valueLabel: getBookingSavings(booking).valueLabel,
                    amount: bookingItemDiscount(booking) || getBookingSavings(booking).amount,
                  },
                })}
              />
            ) : (
              /* Service amount = stored total - stored fee - stored tax: the booking's own snapshot, never repriced. */
              <PriceSummaryRows
                compact
                rows={buildPriceSummaryRows({
                  originalAmount:
                    Math.round((booking.estimated_total - booking.platform_fee - (booking.tax_amount ?? 0)) * 100) / 100,
                  baseAmount: booking.base_price,
                  platformFee: booking.platform_fee,
                  platformFeePercent: booking.customer_fee_percent,
                  taxAmount: booking.tax_amount,
                  taxLabel: booking.tax_label,
                  taxPercent: booking.tax_percent,
                })}
              />
            )}

            <View style={styles.billDivider} />

            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Total payable</Text>
              <Text style={styles.totalValue}>
                Rs. {booking.estimated_total.toLocaleString()}
              </Text>
            </View>

            <View style={styles.codRow}>
              <View style={styles.codIconWrap}>
                <CashIcon size={18} color={colors.textPrimary} strokeWidth={1.9} />
              </View>
              <View style={styles.codTextCol}>
                <Text style={styles.codTitle}>Cash on Delivery</Text>
                <Text style={styles.codNote}>
                  Pay directly to your worker after the job is completed.
                </Text>
              </View>
            </View>
            </View>
          </View>

          {/* 7. Dispute State Card (rendered strictly ONLY when genuine dispute record exists) */}
          <BookingDisputeCard
            dispute={activeDispute}
            bookingId={booking.id}
            onContactSupport={() => router.push('/profile/support' as any)}
          />
        </ScrollView>

        {/* 8. Bottom Action Footer (Clean & Full-Width, respects safe areas) */}
        {hasBottomActions && (
          <View
            style={[
              styles.bottomBar,
              { paddingBottom: insets.bottom > 0 ? insets.bottom + 14 : 20 },
            ]}
          >
            {/* Completed by worker -> Confirm or Dispute */}
            {needsCustomerConfirmation && (
              <View style={styles.actionColumn}>
                <Text style={styles.confirmHint}>
                  Please inspect the completed work before confirming. Once confirmed, your
                  booking will be marked as completed.
                </Text>
                {/* Note: no flex:1 here — in a column container it collapses the button to 0 height. */}
                <TouchableOpacity
                  style={[styles.confirmBtn, isConfirming && styles.confirmBtnDisabled]}
                  onPress={handleConfirmJob}
                  disabled={isConfirming}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Confirm Completion"
                  accessibilityState={{ disabled: isConfirming, busy: isConfirming }}
                >
                  {isConfirming ? (
                    <ActivityIndicator size="small" color={colors.pureWhite} />
                  ) : (
                    <Text style={styles.primaryBtnText}>Confirm completion</Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.textActionBtn}
                  onPress={() => router.push(`/booking/${booking.id}/dispute` as any)}
                  disabled={isConfirming}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel="Report an Issue"
                >
                  <Text style={styles.textActionBtnText}>Report an issue</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Declined / no response -> support can assign another professional (never automatic) */}
            {isAwaitingReassignment && (
              <Pressable
                style={({ pressed }) => [styles.secondaryBtn, pressed && styles.secondaryBtnPressed]}
                onPress={() => router.push('/profile/support' as any)}
                accessibilityRole="button"
                accessibilityLabel="Contact support to assign another professional"
              >
                <Text style={styles.secondaryBtnText}>Contact support</Text>
              </Pressable>
            )}

            {/* Pending, Accepted, Declined or No response -> Subtle Cancel Action */}
            {(currentStatus === 'PENDING' || currentStatus === 'ACCEPTED' || isAwaitingReassignment) && (
              <Pressable
                style={({ pressed }) => [styles.secondaryBtn, pressed && styles.secondaryBtnPressed]}
                onPress={() => setCancelModalVisible(true)}
                disabled={cancelModalVisible}
                accessibilityRole="button"
                accessibilityLabel="Cancel Booking"
                accessibilityState={{ disabled: cancelModalVisible }}
              >
                <Text style={styles.secondaryBtnText}>Cancel booking</Text>
              </Pressable>
            )}

            {/* Completed -> Invoice & Review actions */}
            {(currentStatus === 'COMPLETED' ||
              currentStatus === 'AUTO_COMPLETED' ||
              currentStatus === 'RESOLVED') && (
              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() => router.push(`/booking/${booking.id}/invoice` as any)}
                  accessibilityRole="button"
                  accessibilityLabel="View Receipt"
                >
                  <DocumentIcon size={16} color={colors.pureWhite} />
                  <Text style={styles.primaryBtnText}>View receipt</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.outlineBtn}
                  onPress={() => router.push(`/booking/${booking.id}/review` as any)}
                  accessibilityRole="button"
                  accessibilityLabel="Rate Service"
                >
                  <StarIcon size={16} color={colors.iconPrimary} />
                  <Text style={styles.outlineBtnText}>Rate service</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Disputed -> Contact Support */}
            {currentStatus === 'DISPUTED' && (
              <Pressable
                style={({ pressed }) => [styles.secondaryBtn, pressed && styles.secondaryBtnPressed]}
                onPress={() => router.push('/profile/support' as any)}
                accessibilityRole="button"
                accessibilityLabel="Contact Support"
              >
                <Text style={styles.secondaryBtnText}>Contact support</Text>
              </Pressable>
            )}
          </View>
        )}

        {/* Live Route & Directions Modal (mounted only while open — single active MapView on Android) */}
        {routeModalVisible ? (
          <BookingRouteModal
            visible={routeModalVisible}
            onClose={() => setRouteModalVisible(false)}
            bookingStatus={currentStatus}
            trackingStatus={trackingStatus}
            updatedSecondsAgo={updatedSecondsAgo}
            customerLocation={isValidLatLng(booking.job_site_location) ? booking.job_site_location : null}
            customerAddress={booking.address_text || 'Service address'}
            workerLocation={
              typeof trackData?.worker_latitude === 'number' && typeof trackData?.worker_longitude === 'number'
                ? { lat: trackData.worker_latitude, lng: trackData.worker_longitude }
                : null
            }
            workerName={isCompanyBooking ? assignedTechnicianName || agencyName : displayWorkerName}
            workerCategory={displayCategory}
            workerAvatar={isCompanyBooking ? assignedTechnicianPhoto : displayWorkerAvatar}
            onCallWorker={isProfessionalAssigned || (isCompanyBooking && assignedTechnicianPhone) ? handleCall : undefined}
            onRefreshTracking={() => {
              refetchTrack();
            }}
          />
        ) : null}

        {/* Cancellation Modal */}
        <BookingCancelModal
          visible={cancelModalVisible}
          booking={booking}
          onClose={() => setCancelModalVisible(false)}
          onCancelled={() => {
            setCancelModalVisible(false);
            refetch();
          }}
        />

        {/* Dispute Modal */}
        <AppDialog
          visible={disputeModalVisible}
          tone="warning"
          title="Report a problem"
          message="Tell us what went wrong with your booking."
          onRequestClose={() => setDisputeModalVisible(false)}
          actions={[
            { label: 'Cancel', onPress: () => setDisputeModalVisible(false), variant: 'secondary', disabled: isSubmittingDispute },
            { label: 'Submit', onPress: handleOpenDispute, variant: 'primary', loading: isSubmittingDispute },
          ]}
        >
          <TextInput
            style={styles.modalInput}
            placeholder="What happened? (at least 10 characters)"
            placeholderTextColor={colors.placeholder}
            value={disputeReason}
            onChangeText={setDisputeReason}
            multiline
            numberOfLines={3}
          />
        </AppDialog>
      </View>
    </SafeAreaView>
  );
}

/**
 * Booking Details design language
 *   Page   colors.bgApp (soft neutral)        Cards  colors.cardRaised, radius 16, padding 16, no border/shadow
 *   Insets colors.bgHover, radius 12           Text   textPrimary / textSecondary / textMuted
 *   Green is reserved for progress, the payable amount and the single primary CTA.
 * Every colour is a theme token, so Dark mode gets its own layered charcoal surfaces automatically.
 */
const CARD_RADIUS = checkoutRadius.card;
const INSET_RADIUS = checkoutRadius.md;

const createStyles = (theme: AppTheme) => {
  const { colors, palette } = theme;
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

  // 1. Navigation header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: checkoutSpace.md,
    paddingVertical: 10,
    backgroundColor: c.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleWrap: {
    flex: 1,
    alignItems: 'center',
    marginHorizontal: 8,
  },
  headerTitle: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.3,
    color: c.textPrimary,
  },
  idButton: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: c.bg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  idButtonCopied: {
    backgroundColor: colors.primaryTint,
    borderColor: colors.primaryBorder,
  },
  idRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  idText: {
    fontFamily: 'Inter-Medium',
    fontSize: 11.5,
    lineHeight: 15,
    letterSpacing: 0.4,
    color: c.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  copiedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  idTextCopied: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 11.5,
    lineHeight: 15,
    color: colors.textGreen,
  },

  // Scroll
  scrollView: {
    flex: 1,
    backgroundColor: c.bg,
  },
  scrollContent: {
    paddingHorizontal: checkoutSpace.xl,
    paddingTop: checkoutSpace.lg,
    paddingBottom: checkoutSpace.xxl,
    gap: checkoutSpace.lg,
  },

  // Unified Checkout-style section block & white bordered card
  sectionBlock: {
    gap: checkoutSpace.sm,
  },
  card: {
    backgroundColor: c.surface,
    borderRadius: CARD_RADIUS,
    borderWidth: 1,
    borderColor: c.border,
    padding: checkoutSpace.lg,
  },
  sectionLabel: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 13,
    lineHeight: 18,
    color: c.textSecondary,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },

  // 2. Status & horizontal progress tracker
  statusSection: {
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 22,
    backgroundColor: colors.cardRaised,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    gap: 6,
    marginBottom: 10,
  },
  statusBadgeText: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 11.5,
    letterSpacing: 0.1,
  },
  statusTitle: {
    fontFamily: 'Inter-Bold',
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.4,
    color: colors.textPrimary,
  },
  statusSubtitle: {
    fontFamily: 'Inter-Regular',
    fontSize: 14,
    lineHeight: 20,
    color: colors.neutralInkSecondary,
    marginTop: 4,
  },
  statusMeta: {
    fontFamily: 'Inter-Medium',
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.textPrimary,
    marginTop: 8,
  },
  countdownWrap: {
    marginTop: 14,
  },
  stepperWrap: {
    marginTop: 20,
    paddingTop: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  stepColumn: {
    flex: 1,
    alignItems: 'center',
    minWidth: 0,
  },
  stepVisualContainer: {
    width: '100%',
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  connectorHalf: {
    position: 'absolute',
    top: 9,
    height: 2,
    backgroundColor: c.border,
  },
  connectorLeft: {
    left: 0,
    right: '50%',
  },
  connectorRight: {
    left: '50%',
    right: 0,
  },
  connectorActive: {
    backgroundColor: colors.primaryDark,
  },
  nodeCircle: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: c.surface,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  nodeCircleDone: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
    borderWidth: 0,
  },
  nodeCircleCurrent: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
    borderWidth: 0,
  },
  stepLabel: {
    fontFamily: 'Inter-Regular',
    fontSize: 11.5,
    lineHeight: 15,
    letterSpacing: -0.1,
    color: c.textTertiary,
    textAlign: 'center',
  },
  stepLabelDone: {
    fontFamily: 'Inter-Medium',
    color: c.textSecondary,
  },
  stepLabelCurrent: {
    fontFamily: 'Inter-SemiBold',
    color: c.textPrimary,
  },

  // 3. Service details
  serviceCategoryText: {
    fontFamily: 'Inter-Regular',
    fontSize: 13.5,
    lineHeight: 18,
    color: colors.neutralInkSecondary,
    marginTop: 6,
  },
  serviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 10,
  },
  serviceRowSpaced: {
    marginTop: 8,
  },
  serviceName: {
    flex: 1,
    fontFamily: 'Inter-SemiBold',
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.2,
    color: colors.textPrimary,
  },
  serviceQtyPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: colors.neutralFill,
  },
  serviceQtyText: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 12,
    color: colors.textSecondary,
  },
  customRequestBlock: {
    marginTop: 14,
    padding: 14,
    borderRadius: INSET_RADIUS,
    backgroundColor: colors.neutralFill,
  },
  customRequestBlockFirst: {
    marginTop: 10,
  },
  customRequestLabel: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 11,
    color: colors.neutralInkSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  customRequestText: {
    fontFamily: 'Inter-Regular',
    fontSize: 14,
    lineHeight: 21,
    color: colors.textPrimary,
  },

  // 4. Assigned worker
  workerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: WORKER_AVATAR_SIZE,
    height: WORKER_AVATAR_SIZE,
    borderRadius: WORKER_AVATAR_SIZE / 2,
    backgroundColor: colors.neutralFill,
  },
  avatarFallback: {
    width: WORKER_AVATAR_SIZE,
    height: WORKER_AVATAR_SIZE,
    borderRadius: WORKER_AVATAR_SIZE / 2,
    backgroundColor: colors.neutralFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 16,
    color: colors.textPrimary,
  },
  workerInfo: {
    flex: 1,
    minWidth: 0,
    marginLeft: 14,
    marginRight: 10,
  },
  workerName: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: -0.2,
    color: colors.textPrimary,
  },
  workerMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
    gap: 4,
  },
  workerCategory: {
    flexShrink: 1,
    fontFamily: 'Inter-Regular',
    fontSize: 13.5,
    lineHeight: 18,
    color: colors.neutralInkSecondary,
  },
  metaDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: colors.neutralInkTertiary,
    marginHorizontal: 3,
  },
  workerRatingText: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  workerReviewCount: {
    fontFamily: 'Inter-Regular',
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.neutralInkSecondary,
  },
  workerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconActionBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.neutralFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconActionBtnPressed: {
    backgroundColor: colors.neutralFillPressed,
  },
  unassignedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: INSET_RADIUS,
    backgroundColor: colors.neutralFill,
    gap: 10,
  },
  unassignedText: {
    flex: 1,
    fontFamily: 'Inter-Regular',
    fontSize: 13.5,
    color: colors.neutralInkSecondary,
  },

  // 5. Service location
  mapLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginVertical: -4,
    marginRight: -8,
    borderRadius: 8,
  },
  mapLinkPressed: {
    backgroundColor: colors.neutralFill,
  },
  mapLinkText: {
    fontFamily: 'Inter-Medium',
    fontSize: 13,
    color: colors.textSecondary,
  },
  mapPreviewWrap: {
    height: 176,
    borderRadius: INSET_RADIUS,
    overflow: 'hidden',
    backgroundColor: colors.neutralFill,
    marginBottom: 14,
    position: 'relative',
  },
  routeBtn: {
    marginTop: 14,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.buttonPrimary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  routeBtnPressed: {
    backgroundColor: colors.buttonPrimaryPressed,
  },
  routeBtnText: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 14,
    color: colors.pureWhite,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  locationIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.neutralFill,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  addressText: {
    flex: 1,
    minWidth: 0,
    fontFamily: 'Inter-Medium',
    fontSize: 15,
    lineHeight: 21,
    color: colors.textPrimary,
  },

  // 6. Payment summary
  billRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 5,
  },
  billLabel: {
    flex: 1,
    fontFamily: 'Inter-Regular',
    fontSize: 14,
    color: colors.neutralInkSecondary,
  },
  billValue: {
    fontFamily: 'Inter-Medium',
    fontSize: 14,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  billDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginTop: 12,
    marginBottom: 14,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  totalLabel: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 15.5,
    color: colors.textPrimary,
  },
  totalValue: {
    fontFamily: 'Inter-Bold',
    fontSize: 20,
    letterSpacing: -0.3,
    color: colors.primaryDark,
    fontVariant: ['tabular-nums'],
  },
  codRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 16,
    padding: 14,
    borderRadius: INSET_RADIUS,
    backgroundColor: colors.neutralFill,
  },
  codIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: colors.cardRaised,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  codTextCol: {
    flex: 1,
    minWidth: 0,
  },
  codTitle: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 14,
    lineHeight: 19,
    color: colors.textPrimary,
  },
  codNote: {
    fontFamily: 'Inter-Regular',
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.neutralInkSecondary,
    marginTop: 2,
  },

  // 7. Bottom actions
  bottomBar: {
    backgroundColor: colors.cardRaised,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 10,
  },
  actionColumn: {
    gap: 10,
  },
  confirmHint: {
    fontFamily: 'Inter-Regular',
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.neutralInkSecondary,
    textAlign: 'center',
    paddingHorizontal: 4,
  },
  confirmBtn: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.buttonPrimary,
    minHeight: 52,
    borderRadius: 12,
  },
  confirmBtnDisabled: {
    opacity: 0.6,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 12,
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: layout.iconGap,
    paddingHorizontal: 14,
    backgroundColor: colors.buttonPrimary,
    height: 50,
    borderRadius: 12,
  },
  primaryBtnText: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 14.5,
    color: colors.pureWhite,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  outlineBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: layout.iconGap,
    paddingHorizontal: 14,
    backgroundColor: colors.cardRaised,
    borderWidth: 1,
    borderColor: colors.border,
    height: 50,
    borderRadius: 12,
  },
  outlineBtnText: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 14.5,
    color: colors.textPrimary,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  secondaryBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.cardRaised,
    borderWidth: 1,
    borderColor: colors.border,
    height: 50,
    borderRadius: 12,
  },
  secondaryBtnPressed: {
    backgroundColor: colors.neutralFill,
  },
  secondaryBtnText: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 15,
    color: colors.textPrimary,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  textActionBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
  },
  textActionBtnText: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 13,
    color: colors.dangerMedium,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },

  // Dispute modal
  modalOverlay: {
    flex: 1,
    backgroundColor: palette.overlay,
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: colors.modalBackground,
    borderRadius: CARD_RADIUS,
    padding: 20,
  },
  modalTitle: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 16,
    color: colors.textPrimary,
    marginBottom: 4,
  },
  modalSub: {
    fontFamily: 'Inter-Regular',
    fontSize: 13,
    color: colors.neutralInkSecondary,
    marginBottom: 12,
  },
  modalInput: {
    fontFamily: 'Inter-Regular',
    backgroundColor: colors.neutralFill,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    color: colors.textPrimary,
    textAlignVertical: 'top',
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 14,
  },
  modalCancel: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 13,
    color: colors.neutralInkSecondary,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  modalSubmit: {
    backgroundColor: colors.buttonPrimary,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSubmitText: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 13,
    color: colors.pureWhite,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },

  // Loading
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    fontFamily: 'Inter-Medium',
    fontSize: 13.5,
    color: c.textSecondary,
    marginTop: 10,
  },
});
};
