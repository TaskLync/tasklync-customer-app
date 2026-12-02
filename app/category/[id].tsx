import { useState, useRef } from 'react';
import { StyleSheet, View, Text, Pressable, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeftIcon } from '../../src/components/ui/Icon/icons';
import { typography } from '@design/typography';
import { useCategoryById } from '@hooks/useCategories';
import { CategoryFilterBar, CategoryWorkersList, DistanceSheetContent } from '@components/category';
import { BottomSheet, BottomSheetRef } from '@components/layout/BottomSheet';
import { FilterSheetContent } from '@components/search/FilterSheetContent';
import { FilterState, SortOption, DEFAULT_FILTERS } from '../../src/types/search.types';

import { formatCategoryName } from '../../src/utils/formatters';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../src/theme/useAppTheme';
import { ThemedStatusBar } from '../../src/theme/ThemedStatusBar';

export default function CategoryScreen() {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const categoryId = Array.isArray(id) ? id[0] : id;

  // Fetch Category info (for formatted display title)
  const { category } = useCategoryById(categoryId || '');

  // Screen States
  const [sortBy, setSortBy] = useState<SortOption>('relevance');
  const [filters, setFilters] = useState<FilterState>({
    ...DEFAULT_FILTERS,
    categories: categoryId ? [categoryId] : [],
    radius: 10000,
  });

  const filterSheetRef = useRef<BottomSheetRef>(null);
  const distanceSheetRef = useRef<BottomSheetRef>(null);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/' as any);
    }
  };

  const handleSortChange = (newSort: SortOption) => {
    setSortBy(newSort);
    setFilters((prev) => ({ ...prev, sortBy: newSort }));
  };

  const handleRemoveFilter = (key: keyof FilterState) => {
    setFilters((prev) => {
      const updated = { ...prev };
      if (key === 'minRating') updated.minRating = 0;
      if (key === 'maxRate') updated.maxRate = 0;
      if (key === 'minRate') updated.minRate = 0;
      if (key === 'available') updated.available = 'any';
      if (key === 'radius') updated.radius = 10000;
      return updated;
    });
  };

  // Base state for this screen: Reset in the sheet returns here (keeps the category).
  const categoryDefaults: FilterState = {
    ...DEFAULT_FILTERS,
    categories: categoryId ? [categoryId] : [],
    radius: 10000,
  };
  // Remount per open: the sheet's draft starts from the applied filters every time.
  const [filterSheetKey, setFilterSheetKey] = useState(0);
  const handleOpenFilters = () => {
    setFilterSheetKey((k) => k + 1);
    filterSheetRef.current?.open();
  };

  const handleOpenDistance = () => {
    distanceSheetRef.current?.open();
  };

  const handleApplyFilters = (newFilters: FilterState) => {
    setFilters(newFilters);
    setSortBy(newFilters.sortBy);
    filterSheetRef.current?.close();
  };

  const handleApplyDistance = (newRadius: number, newSort: SortOption) => {
    setFilters((prev) => ({ ...prev, radius: newRadius, sortBy: newSort }));
    setSortBy(newSort);
    distanceSheetRef.current?.close();
  };

  const handleResetDistance = () => {
    setFilters((prev) => ({ ...prev, radius: 10000, sortBy: 'relevance' }));
    setSortBy('relevance');
    distanceSheetRef.current?.close();
  };

  const categoryName = category?.name || formatCategoryName(categoryId, 'Category', 'title');

  return (
    <SafeAreaView style={styles.safeContainer} edges={['top', 'bottom', 'left', 'right']}>
      <ThemedStatusBar />

      {/* Custom Header */}
      <View style={styles.header}>
        <Pressable
          onPress={handleBack}
          style={styles.backButton}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <ChevronLeftIcon
            size={24}
            color={colors.iconPrimary}
          />
        </Pressable>
        <Text
          style={styles.headerTitle}
          numberOfLines={1}
        >
          {categoryName}
        </Text>
        <View style={styles.headerRightPlaceholder} />
      </View>

      {/* Filter Bar */}
      <CategoryFilterBar
        sortBy={sortBy}
        onSortChange={handleSortChange}
        activeFilters={filters}
        onRemoveFilter={handleRemoveFilter}
        onOpenFilters={handleOpenFilters}
        onOpenDistance={handleOpenDistance}
      />

      {/* Content Area - Category Workers List */}
      <View style={styles.content}>
        <CategoryWorkersList
          categoryId={categoryId || ''}
          sortBy={sortBy}
          onSortChange={handleSortChange}
          minRate={filters.minRate}
          maxRate={filters.maxRate}
          minRating={filters.minRating}
          radius={filters.radius || 10000}
        />
      </View>

      {/* Filters Bottom Sheet */}
      <BottomSheet
        ref={filterSheetRef}
        snapPoints={['85%']}
        contentPadding={false}
      >
        {/* This list is solo workers only and has no availability signal: those sections are hidden. */}
        <FilterSheetContent
          key={filterSheetKey}
          filters={filters}
          defaultFilters={categoryDefaults}
          onApply={handleApplyFilters}
          showCategories={false}
          showProviderType={false}
          showAvailability={false}
        />
      </BottomSheet>

      {/* Distance & Coverage Bottom Sheet */}
      <BottomSheet
        ref={distanceSheetRef}
        snapPoints={['55%']}
        contentPadding={false}
      >
        <DistanceSheetContent
          currentRadius={filters.radius || 10000}
          currentSort={sortBy}
          onApply={handleApplyDistance}
          onReset={handleResetDistance}
        />
      </BottomSheet>
    </SafeAreaView>
  );
}

const createStyles = ({ colors }: AppTheme) => StyleSheet.create({
  safeContainer: {
    flex: 1,
    backgroundColor: colors.bgApp,
  },
  header: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.bgApp,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: typography.fontFamily.poppins.semiBold,
    fontSize: 18,
    color: colors.textPrimary,
    textAlign: 'center',
    flex: 1,
  },
  headerRightPlaceholder: {
    width: 40,
  },
  content: {
    flex: 1,
  },
});
