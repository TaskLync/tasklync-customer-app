import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { BuildingIcon, StarIcon, UserIcon } from '../../ui/Icon/icons';
import { WorkerInfo } from '../../../store/cart.store';
import { fontFamily } from '../../../design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../../theme/useAppTheme';
import { WorkerProfileLink } from '../../worker/WorkerProfileLink';
import { checkoutRadius, checkoutSpace, getCheckoutColors } from '../checkout/checkoutTokens';

const AVATAR_SIZE = 48;

export interface SummaryWorkerRowProps {
  worker: WorkerInfo | null;
}

/**
 * Compact worker identity card (Uber/Airbnb style):
 * circular avatar, worker name as primary text, category below.
 */
export const SummaryWorkerRow: React.FC<SummaryWorkerRowProps> = ({ worker }) => {
  const theme = useAppTheme();
  const c = getCheckoutColors(theme);
  const styles = useThemedStyles(createStyles);

  if (!worker) return null;

  const isCompany = Boolean(worker.isCompany || worker.providerType === 'COMPANY' || worker.businessName);
  const workerName = isCompany ? worker.businessName || worker.name : worker.name;
  const rating = typeof worker.avgRating === 'number' && worker.avgRating > 0 ? worker.avgRating : null;
  const category = worker.category || null;

  return (
    <View style={styles.card}>
      <WorkerProfileLink workerId={worker.id} isCompany={isCompany} workerName={workerName} size={AVATAR_SIZE}>
        {worker.avatarUrl ? (
          <Image source={{ uri: worker.avatarUrl }} style={styles.avatar} contentFit="cover" transition={200} />
        ) : (
          <View style={[styles.avatar, styles.avatarPlaceholder]}>
            {isCompany ? (
              <BuildingIcon size={20} color={c.textSecondary} strokeWidth={1.9} />
            ) : (
              <UserIcon size={20} color={c.textSecondary} strokeWidth={1.9} />
            )}
          </View>
        )}
      </WorkerProfileLink>

      <View style={styles.infoContainer}>
        <Text style={styles.nameText} numberOfLines={1}>
          {workerName}
        </Text>
        {category || rating !== null ? (
          <View style={styles.metaRow}>
            {category ? (
              <Text style={styles.metaText} numberOfLines={1}>
                {category}
              </Text>
            ) : null}
            {category && rating !== null ? <Text style={styles.dot}>·</Text> : null}
            {rating !== null ? (
              <View style={styles.ratingGroup} accessibilityLabel={`Rating ${rating.toFixed(1)}`}>
                <StarIcon size={12} color={c.textPrimary} fill={c.textPrimary} />
                <Text style={styles.ratingText}>{rating.toFixed(1)}</Text>
              </View>
            ) : null}
          </View>
        ) : null}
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
    avatarPlaceholder: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    infoContainer: {
      flex: 1,
      minWidth: 0,
      justifyContent: 'center',
    },
    nameText: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 16,
      lineHeight: 22,
      letterSpacing: -0.2,
      color: c.textPrimary,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 2,
    },
    metaText: {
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
