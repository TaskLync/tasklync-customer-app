import { FC } from 'react';
import { StyleSheet, View, Text } from 'react-native';
import { Image } from 'expo-image';
import { StarIcon, UserIcon, BuildingIcon } from '../ui/Icon/icons';
import { WorkerInfo } from '../../store/cart.store';
import { VerifiedBadge } from '../worker/VerifiedBadge';
import { WorkerProfileLink } from '../worker/WorkerProfileLink';
import { fontFamily } from '../../design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import {
  checkoutRadius,
  checkoutSpace,
  getCheckoutColors,
} from '../booking/checkout/checkoutTokens';

const AVATAR_SIZE = 48;

interface CartWorkerCardProps {
  worker: WorkerInfo | null;
}

export const CartWorkerCard: FC<CartWorkerCardProps> = ({ worker }) => {
  const theme = useAppTheme();
  const c = getCheckoutColors(theme);
  const styles = useThemedStyles(createStyles);

  if (!worker) return null;

  const isCompany = Boolean(worker.isCompany || worker.providerType === 'COMPANY' || worker.businessName);
  const workerName = isCompany ? worker.businessName || worker.name : worker.name;
  const rating = typeof worker.avgRating === 'number' && worker.avgRating > 0 ? worker.avgRating : null;

  return (
    <View style={styles.card}>
      <WorkerProfileLink
        workerId={worker.id}
        isCompany={isCompany}
        workerName={workerName}
        size={AVATAR_SIZE}
      >
        {worker.avatarUrl ? (
          <Image
            source={{ uri: worker.avatarUrl }}
            style={styles.avatar}
            contentFit="cover"
            transition={200}
          />
        ) : (
          <View style={styles.avatarFallback}>
            {isCompany ? (
              <BuildingIcon size={20} color={c.textSecondary} strokeWidth={1.9} />
            ) : (
              <UserIcon size={20} color={c.textSecondary} strokeWidth={1.9} />
            )}
          </View>
        )}
      </WorkerProfileLink>

      <View style={styles.infoContainer}>
        <View style={styles.nameRow}>
          <Text style={styles.workerName} numberOfLines={1}>
            {workerName}
          </Text>
          {Boolean(worker.isVerified) && (
            <VerifiedBadge size="xs" showLabel={false} style={styles.badgeMargin} />
          )}
        </View>

        <View style={styles.metaRow}>
          {worker.category ? (
            <Text style={styles.categoryText} numberOfLines={1}>
              {worker.category}
            </Text>
          ) : null}
          {worker.category && rating !== null ? <Text style={styles.dot}>·</Text> : null}
          {rating !== null ? (
            <View style={styles.ratingGroup}>
              <StarIcon size={12} color={c.textPrimary} fill={c.textPrimary} />
              <Text style={styles.ratingText}>{rating.toFixed(1)}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
};

const createStyles = (theme: AppTheme) => {
  const c = getCheckoutColors(theme);
  return StyleSheet.create({
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.surface,
      borderRadius: checkoutRadius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: checkoutSpace.lg,
      gap: checkoutSpace.md + 2,
    },
    avatar: {
      width: AVATAR_SIZE,
      height: AVATAR_SIZE,
      borderRadius: AVATAR_SIZE / 2,
      backgroundColor: c.surfaceMuted,
    },
    avatarFallback: {
      width: AVATAR_SIZE,
      height: AVATAR_SIZE,
      borderRadius: AVATAR_SIZE / 2,
      backgroundColor: c.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    infoContainer: {
      flex: 1,
      minWidth: 0,
    },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    workerName: {
      flexShrink: 1,
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 16,
      lineHeight: 22,
      letterSpacing: -0.2,
      color: c.textPrimary,
    },
    badgeMargin: {
      marginLeft: 6,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 2,
    },
    categoryText: {
      flexShrink: 1,
      fontFamily: fontFamily.inter.regular,
      fontSize: 13.5,
      lineHeight: 18,
      color: c.textSecondary,
    },
    dot: {
      marginHorizontal: 6,
      fontSize: 13,
      color: c.textTertiary,
    },
    ratingGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    ratingText: {
      fontFamily: fontFamily.inter.medium,
      fontSize: 13,
      lineHeight: 18,
      color: c.textPrimary,
    },
  });
};
