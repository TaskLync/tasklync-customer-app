import { View, StyleSheet, Pressable } from 'react-native';
import { BookingDetails } from '../../types/booking.types';
import { BookingStatusBadge } from './BookingStatusBadge';
import { BookingWorkerRow } from './BookingWorkerRow';
import { BookingServiceMeta } from './BookingServiceMeta';
import { BookingPriceTag } from './BookingPriceTag';
import { BookingCountdown } from './BookingCountdown';
import { BookingActions } from './BookingActions';
import { useRouter, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { DiscountSummaryRow } from '../offers/DiscountSummaryRow';
import { showAlert } from '../feedback/AppAlert';
import { getBookAgainHref } from '../../utils/workerProfileRoute';
import { pushOnce } from '../../utils/navigationGuard';
import { prefetchWorkerProfile } from '../../hooks/useWorkerProfile';
import { useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

interface BookingCardProps {
  booking: BookingDetails;
}

export function BookingCard({ booking }: BookingCardProps) {
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const queryClient = useQueryClient();

  const isCompany = Boolean(
    booking.is_company ||
    booking.provider_type === 'COMPANY'
  );

  const displayName =
    (isCompany
      ? (booking.provider_name || (booking as any).business_name || booking.worker_name)
      : (booking.worker_name || booking.provider_name)) ?? undefined;

  const displayAvatar =
    (isCompany
      ? (booking.provider_avatar_url || booking.worker_avatar_url)
      : (booking.worker_avatar_url || booking.provider_avatar_url)) ?? undefined;

  const handlePress = () => {
    router.push(`/booking/${booking.id}` as any);
  };

  const handleAction = (action: string) => {
    switch (action) {
      case 'track':
        router.push(`/booking/${booking.id}` as any);
        break;
      case 'message':
        router.push({
          pathname: `/booking/${booking.id}/chat`,
          params: {
            workerName: displayName,
            companyName: isCompany ? displayName : undefined,
            workerAvatar: displayAvatar,
            workerPhone: booking.worker_phone,
            categoryName: booking.category_name,
            workerId: booking.worker_id,
            isCompany: isCompany ? 'true' : 'false',
          },
        } as any);
        break;
      case 'review':
        router.push(`/booking/${booking.id}/review` as any);
        break;
      case 'dispute':
        router.push(`/booking/${booking.id}/dispute` as any);
        break;
      case 'invoice':
        router.push(`/booking/${booking.id}/invoice` as any);
        break;
      case 'book_again': {
        // Same provider again: open the profile of the worker / agency this booking was with.
        const href = getBookAgainHref(booking);
        if (!href) {
          showAlert(
            'Worker not available',
            "We couldn't find the worker from this booking. You can choose another worker.",
            [
              { text: 'Not now', style: 'cancel' },
              { text: 'Find a worker', onPress: () => router.push('/(tabs)/explore' as any) },
            ],
          );
          break;
        }
        // Warm the cache the worker profile screen reads, so it opens with data instead of a refetch.
        if (href.pathname === '/worker/[id]') prefetchWorkerProfile(queryClient, href.params.id);
        pushOnce(() => router.push(href as unknown as Href));
        break;
      }
      default:
        router.push(`/booking/${booking.id}` as any);
        break;
    }
  };

  return (
    <Pressable
      style={({ pressed }) => [
        styles.card,
        pressed && styles.cardPressed
      ]}
      onPress={handlePress}
      accessibilityRole="button"
    >
      <View style={styles.header}>
        <BookingStatusBadge status={booking.status} />
        <View style={styles.priceColumn}>
          <BookingPriceTag amount={booking.estimated_total} currency={booking.currency} />
          {/* A cancelled / declined / expired booking realises no saving (yet). */}
          {booking.status !== 'CANCELLED' && booking.status !== 'REJECTED' && booking.status !== 'EXPIRED' && (
            <DiscountSummaryRow booking={booking} variant="tag" />
          )}
        </View>
      </View>

      <BookingWorkerRow
        workerId={booking.worker_id}
        workerName={displayName}
        categoryName={booking.category_name}
        workerAvatarUrl={displayAvatar}
        isCompany={isCompany}
        assignedWorkerName={booking.assigned_worker_name || (booking as any).assignee?.name}
      />

      <BookingServiceMeta scheduledAt={booking.scheduled_at} />
      
      {booking.status === 'PENDING' && (
        <BookingCountdown expiresAt={booking.expires_at} status={booking.status} />
      )}

      <BookingActions status={booking.status} onAction={handleAction} />
    </Pressable>
  );
}

const createStyles = ({ colors }: AppTheme) => StyleSheet.create({
  // Rounded card on the grey list canvas. Pressed = soft neutral fill on the same rounded surface
  // (no opacity fade or ripple, so nothing flashes white or leaks past the corners).
  card: {
    backgroundColor: colors.cardRaised,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderLight,
    padding: 16,
    marginBottom: 12,
  },
  cardPressed: {
    backgroundColor: colors.bgHover,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
    width: '100%',
  },
  priceColumn: {
    alignItems: 'flex-end',
  },
});
