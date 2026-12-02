import { SeeAllLink } from '../ui/Button/SeeAllLink';
import React, { useCallback, useState, useMemo } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronDownIcon } from '../ui/Icon/icons';

import { WorkerListRow, WorkerListRowSkeleton } from '../worker/WorkerListRow';
import { SkeletonGroup } from '../ui/Skeleton/Skeleton';
import { useInfiniteWorkers } from '../../hooks/useInfiniteWorkers';
import { WorkerNearby } from '../../types/worker.types';
import { typography } from '../../design/typography';
import { layout } from '../../design/spacing';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

// ─── Constants ────────────────────────────────────────────────────────────────
const INITIAL_VISIBLE_COUNT = 6;
const PAGE_LIMIT = 20;

interface AllWorkersSectionProps {
  /** Optional category filter to scope the list */
  category?: string;
}

// ─── Component ─────────────────────────────────────────────────────────────────
export const AllWorkersSection: React.FC<AllWorkersSectionProps> = ({ category }) => {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();

  const workerParams = useMemo(() => {
    const p: Parameters<typeof useInfiniteWorkers>[0] = { limit: PAGE_LIMIT };
    if (category) p.category = category;
    return p;
  }, [category]);

  const {
    workers: individualWorkers, // the hook already returns de-duplicated individual workers only
    total,
    isLoading,
    isLoadingMore,
    isLoadMoreError,
    reachedPageCap,
    hasNextPage,
    loadMore,
    retryLoadMore,
    isError,
    refetch,
  } = useInfiniteWorkers(workerParams);

  // Rendered inline inside the home ScrollView ("Show more" instead of a nested list).
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_COUNT);

  const handleShowMore = useCallback(() => {
    const nextVisible = visibleCount + PAGE_LIMIT;
    setVisibleCount(nextVisible);
    if (nextVisible >= individualWorkers.length && hasNextPage && !isLoadingMore) {
      loadMore();
    }
  }, [visibleCount, individualWorkers.length, hasNextPage, isLoadingMore, loadMore]);

  const handleSeeAll = useCallback(() => {
    router.push('/(tabs)/explore' as any);
  }, [router]);

  const visibleWorkers: WorkerNearby[] = useMemo(
    () => individualWorkers.slice(0, visibleCount),
    [individualWorkers, visibleCount]
  );
  const hasMoreToShow =
    visibleCount < individualWorkers.length || (!!hasNextPage && !isLoadingMore && !isLoadMoreError);
  // `total` is the backend count; never show fewer than what is already on screen.
  const workerCount = Math.max(total || 0, individualWorkers.length);

  const header = (
    <View style={styles.header}>
      <View style={styles.headerText}>
        <Text style={styles.title}>All Workers</Text>
        {!isLoading && workerCount > 0 && (
          <Text style={styles.subtitle}>
            {workerCount.toLocaleString()} {workerCount === 1 ? 'worker' : 'workers'} available
          </Text>
        )}
      </View>
      <SeeAllLink onPress={handleSeeAll} accessibilityLabel="See all workers" />
    </View>
  );

  if (isLoading) {
    return (
      <View style={styles.section}>
        {header}
        <SkeletonGroup style={styles.list} accessibilityLabel="Loading workers">
          {Array.from({ length: INITIAL_VISIBLE_COUNT }).map((_, i) => (
            <WorkerListRowSkeleton key={`skel-${i}`} isLast={i === INITIAL_VISIBLE_COUNT - 1} />
          ))}
        </SkeletonGroup>
      </View>
    );
  }

  // A failed load must not look like "no workers": keep the section with a retry.
  if (isError && individualWorkers.length === 0) {
    return (
      <View style={styles.section}>
        {header}
        <View style={styles.errorRow}>
          <Text style={styles.errorText}>Couldn't load workers.</Text>
          <Pressable onPress={() => refetch()} hitSlop={8} accessibilityRole="button" accessibilityLabel="Try loading workers again">
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  // A genuinely empty result: NearbyWorkersList already shows the home empty state; don't duplicate it.
  if (individualWorkers.length === 0) {
    return null;
  }

  return (
    <View style={styles.section}>
      {header}

      <View style={styles.list}>
        {visibleWorkers.map((worker, i) => (
          <WorkerListRow
            key={worker.id}
            worker={worker}
            isLast={i === visibleWorkers.length - 1 && !isLoadingMore}
          />
        ))}
        {isLoadingMore && (
          <SkeletonGroup accessibilityLabel="Loading more workers">
            <WorkerListRowSkeleton />
            <WorkerListRowSkeleton isLast />
          </SkeletonGroup>
        )}
      </View>

      {isLoadMoreError && visibleCount >= individualWorkers.length && (
        <View style={styles.errorRow}>
          <Text style={styles.errorText}>Couldn't load more workers.</Text>
          <Pressable
            onPress={retryLoadMore}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Try loading more workers again"
          >
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      )}

      {hasMoreToShow && !isLoadingMore && (
        <Pressable
          onPress={handleShowMore}
          style={({ pressed }) => [styles.showMore, pressed && styles.showMorePressed]}
          accessibilityRole="button"
          accessibilityLabel="Show more workers"
        >
          <Text style={styles.showMoreLabel}>Show more workers</Text>
          <ChevronDownIcon size={16} color={colors.iconPrimary} strokeWidth={2.2} />
        </Pressable>
      )}

      {!hasMoreToShow && !isLoadingMore && !isLoadMoreError && reachedPageCap && (
        <Pressable onPress={handleSeeAll} accessibilityRole="link" hitSlop={8}>
          <Text style={styles.endText}>
            Showing the top {individualWorkers.length.toLocaleString()} workers. Search to find others.
          </Text>
        </Pressable>
      )}

      {!hasMoreToShow && !isLoadingMore && !isLoadMoreError && !reachedPageCap &&
        individualWorkers.length > INITIAL_VISIBLE_COUNT && (
        <Text style={styles.endText}>You've seen all workers</Text>
      )}
    </View>
  );
};

// ─── Styles ───────────────────────────────────────────────────────────────────
const createStyles = ({ colors }: AppTheme) => StyleSheet.create({
  section: {
    marginBottom: 24,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: layout.screenPaddingH,
    paddingVertical: 12,
  },
  errorText: {
    fontFamily: typography.fontFamily.jakarta.regular,
    fontSize: 14,
    color: colors.textSecondary,
  },
  retryText: {
    fontFamily: typography.fontFamily.jakarta.semiBold,
    fontSize: 14,
    color: colors.primaryDark,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingH,
    marginBottom: 4,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: typography.fontFamily.poppins.bold,
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.3,
    color: colors.textPrimary,
  },
  subtitle: {
    fontFamily: typography.fontFamily.jakarta.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.textSecondary,
    marginTop: 2,
  },
  seeAll: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 24,
    marginLeft: 12,
  },
  seeAllText: {
    fontFamily: typography.fontFamily.jakarta.semiBold,
    fontSize: 13.5,
    color: colors.primaryDark,
  },
  pressedText: {
    opacity: 0.6,
  },
  list: {
    backgroundColor: colors.bgCard,
  },
  showMore: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginHorizontal: layout.screenPaddingH,
    marginTop: 8,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.bgSection,
  },
  showMorePressed: {
    backgroundColor: colors.bgHover,
  },
  showMoreLabel: {
    fontFamily: typography.fontFamily.jakarta.semiBold,
    fontSize: 14,
    color: colors.textPrimary,
  },
  endText: {
    fontFamily: typography.fontFamily.jakarta.regular,
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 16,
  },
});
