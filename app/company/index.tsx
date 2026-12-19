import { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  FlatList,
  TextInput,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import {
  BuildingIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  LocationIcon,
  SearchIcon,
  StarIcon,
} from '../../src/components/ui/Icon/icons';
import { useCompanies } from '../../src/hooks/useCompanies';
import { WorkerNearby } from '../../src/types/worker.types';
import { CompanyBadge } from '../../src/components/company/CompanyBadge';
import { CustomRefreshControl } from '../../src/components/feedback/CustomRefreshControl';
import { EmptyState } from '../../src/components/feedback/EmptyState';
import { SkeletonCompanyCard, COMPANY_CARD_LOGO, COMPANY_CARD_LOGO_RADIUS } from '../../src/components/company/SkeletonCompanyCard';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../src/theme/useAppTheme';
import { ThemedStatusBar } from '../../src/theme/ThemedStatusBar';

/**
 * Service Companies ("See all").
 *
 * Minimal, borderless layout on a clean neutral canvas:
 *   - borderless search field (searchFieldBg) and borderless chips (neutralFill / inverse pair);
 *   - borderless cards (cardRaised): a whisper of shadow in Light, a lifted surface in Dark;
 *   - every text line in the card can shrink and truncates with an ellipsis, so nothing ever
 *     leaves the card (the old rating row was a non-shrinking row and long locations overflowed).
 * All colours come from theme tokens, so Light and Dark are both first-class.
 */

/** Initials for the logo fallback, e.g. "FixIt Pro" -> "FP". */
function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.trim().substring(0, 2).toUpperCase();
}

const MAX_VISIBLE_CATEGORIES = 3;

export default function AllCompaniesScreen() {
  const { colors, companyTokens } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const { companies, isLoading, isError, refetch } = useCompanies({ limit: 30 });
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  };

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/' as any);
    }
  };

  const handleCompanyPress = useCallback(
    (company: WorkerNearby) => {
      router.push({
        pathname: '/company/[id]',
        params: { id: company.id },
      } as any);
    },
    [router]
  );

  // Unique categories across all companies (strictly verified companies only)
  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    companies
      .filter((c) => c.isCompany === true || c.providerType === 'COMPANY')
      .forEach((c) => {
        c.categories?.forEach((cat) => set.add(cat));
      });
    return ['ALL', ...Array.from(set)];
  }, [companies]);

  // Filtered companies based on search and category
  const filteredCompanies = useMemo(() => {
    return companies.filter((company) => {
      // STRICT GUARANTEE: Never render individual solo workers in companies screen
      if (!company.isCompany && company.providerType !== 'COMPANY') {
        return false;
      }

      const name = (company.businessName || company.name || '').toLowerCase();
      const query = searchQuery.trim().toLowerCase();
      const matchesSearch = !query || name.includes(query) || company.categories.some((c) => c.toLowerCase().includes(query));

      const matchesCategory =
        selectedCategory === 'ALL' ||
        company.categories.some((c) => c.toLowerCase() === selectedCategory.toLowerCase());

      return matchesSearch && matchesCategory;
    });
  }, [companies, searchQuery, selectedCategory]);

  const renderCompanyCard = useCallback(
    ({ item }: { item: WorkerNearby }) => {
      const displayName = item.businessName || item.name || 'Company';
      // Real data only: the distance label, else the city. Nothing is shown when neither is known.
      const location = item.distanceLabel?.trim() || item.city?.trim() || '';
      const hasRating = item.totalReviews > 0 || item.avgRating > 0;
      const categories = item.categories ?? [];
      const extraCategories = categories.length - MAX_VISIBLE_CATEGORIES;

      const a11y = [
        displayName,
        item.ntnNumber ? 'NTN verified' : 'registered agency',
        item.fleetSize ? `${item.fleetSize}+ technicians` : null,
        hasRating ? `rated ${item.avgRating.toFixed(1)} from ${item.totalReviews} reviews` : null,
        location || null,
      ]
        .filter(Boolean)
        .join(', ');

      return (
        <Pressable
          style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
          onPress={() => handleCompanyPress(item)}
          accessibilityRole="button"
          accessibilityLabel={a11y}
          accessibilityHint="Opens the company profile"
        >
          <View style={styles.cardHeader}>
            {/* Rounded-square logo (same shape language as the home row) */}
            <View style={styles.logo}>
              {item.avatarUrl ? (
                <Image source={{ uri: item.avatarUrl }} style={styles.logoImage} contentFit="cover" transition={150} />
              ) : (
                <View style={styles.logoFallback}>
                  <BuildingIcon size={18} color={companyTokens.colors.verifiedBlue} />
                  <Text style={styles.logoFallbackText}>{initialsOf(displayName)}</Text>
                </View>
              )}
            </View>

            {/* Identity column: minWidth 0 lets every child shrink instead of pushing past the card */}
            <View style={styles.info}>
              <Text style={styles.companyName} numberOfLines={1}>
                {displayName}
              </Text>

              <View style={[styles.metaRow, styles.metaRowWrap]}>
                <CompanyBadge
                  variant="micro"
                  label={item.ntnNumber ? 'NTN Verified' : 'Registered Agency'}
                  style={styles.badge}
                />
                {item.fleetSize ? (
                  <Text style={styles.metaText} numberOfLines={1}>
                    {item.fleetSize}+ technicians
                  </Text>
                ) : null}
              </View>

              {hasRating || location ? (
                <View style={styles.metaRow}>
                  {hasRating ? (
                    <View style={styles.rating}>
                      <StarIcon
                        size={12}
                        color={companyTokens.colors.ratingGold}
                        fill={companyTokens.colors.ratingGold}
                      />
                      <Text style={styles.ratingValue}>{item.avgRating.toFixed(1)}</Text>
                      <Text style={styles.reviewCount}>({item.totalReviews})</Text>
                    </View>
                  ) : null}
                  {hasRating && location ? <View style={styles.dot} /> : null}
                  {location ? (
                    <View style={styles.location}>
                      <LocationIcon size={12} color={colors.iconSecondary} />
                      <Text style={styles.locationText} numberOfLines={1} ellipsizeMode="tail">
                        {location}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>

            <ChevronRightIcon size={18} color={colors.iconSecondary} style={styles.chevron} />
          </View>

          {categories.length > 0 ? (
            <View style={styles.categories}>
              {categories.slice(0, MAX_VISIBLE_CATEGORIES).map((cat, idx) => (
                <View key={`cat-${idx}`} style={styles.categoryPill}>
                  <Text style={styles.categoryText} numberOfLines={1}>
                    {cat}
                  </Text>
                </View>
              ))}
              {extraCategories > 0 ? (
                <View style={styles.categoryPill}>
                  <Text style={styles.categoryText}>+{extraCategories}</Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </Pressable>
      );
    },
    [styles, colors, companyTokens, handleCompanyPress]
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ThemedStatusBar />

      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={handleBack}
          style={({ pressed }) => [styles.backButton, pressed && styles.backButtonPressed]}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <ChevronLeftIcon size={22} color={colors.iconPrimary} />
        </Pressable>
        <View style={styles.headerTitleGroup}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            Service Companies
          </Text>
          <Text style={styles.headerSubtitle} numberOfLines={1}>
            Vetted corporate partners with doorstep guarantee
          </Text>
        </View>
      </View>

      {/* Borderless search */}
      <View style={styles.searchBarWrapper}>
        <View style={styles.searchBar}>
          <SearchIcon size={18} color={colors.iconSecondary} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search company or service"
            placeholderTextColor={colors.placeholder}
            value={searchQuery}
            onChangeText={setSearchQuery}
            returnKeyType="search"
            autoCorrect={false}
            selectionColor={colors.buttonPrimary}
            accessibilityLabel="Search companies"
          />
          {searchQuery.length > 0 && (
            <Pressable
              onPress={() => setSearchQuery('')}
              hitSlop={10}
              style={styles.clearButton}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <CloseIcon size={12} color={colors.textInverse} strokeWidth={2.6} />
            </Pressable>
          )}
        </View>
      </View>

      {/* Category filter chips */}
      {availableCategories.length > 1 && (
        <View style={styles.filterBar}>
          <FlatList
            data={availableCategories}
            horizontal
            showsHorizontalScrollIndicator={false}
            keyExtractor={(item) => item}
            contentContainerStyle={styles.filterContent}
            renderItem={({ item }) => {
              const isSelected = selectedCategory.toLowerCase() === item.toLowerCase();
              return (
                <Pressable
                  style={({ pressed }) => [
                    styles.chip,
                    isSelected ? styles.chipSelected : pressed && styles.chipPressed,
                  ]}
                  onPress={() => setSelectedCategory(item)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                >
                  <Text style={[styles.chipText, isSelected && styles.chipTextSelected]} numberOfLines={1}>
                    {item === 'ALL' ? 'All Providers' : item}
                  </Text>
                </Pressable>
              );
            }}
          />
        </View>
      )}

      {/* Content */}
      <View style={styles.listContainer}>
        {isLoading && !refreshing ? (
          <View style={styles.loadingContainer}>
            {Array.from({ length: 4 }).map((_, i) => (
              <SkeletonCompanyCard key={`skel-card-${i}`} />
            ))}
          </View>
        ) : isError && filteredCompanies.length === 0 ? (
          <View style={styles.errorContainer}>
            <EmptyState
              title="Couldn't load companies"
              subtitle="Please check your connection and tap to retry"
              actionLabel="Retry"
              onAction={refetch}
            />
          </View>
        ) : filteredCompanies.length === 0 ? (
          <View style={styles.emptyContainer}>
            <EmptyState
              title="No companies found"
              subtitle={
                searchQuery
                  ? `No service companies matching "${searchQuery}"`
                  : 'Check back soon for new service partners in your area'
              }
              {...(searchQuery ? { actionLabel: 'Clear search', onAction: () => setSearchQuery('') } : {})}
            />
          </View>
        ) : (
          <FlatList
            data={filteredCompanies}
            renderItem={renderCompanyCard}
            keyExtractor={(item) => item.id}
            extraData={styles}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: Math.max(insets.bottom + 20, 40) },
            ]}
            refreshControl={<CustomRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const SCREEN_PADDING = 16;
const CARD_PADDING = 16;

const createStyles = ({ colors, companyTokens, isDark }: AppTheme) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.neutralBg,
    },

    // ── Header ──
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: SCREEN_PADDING,
      paddingTop: 8,
      paddingBottom: 14,
    },
    backButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.searchFieldBg,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 12,
    },
    backButtonPressed: { backgroundColor: colors.neutralFillPressed },
    headerTitleGroup: {
      flex: 1,
      minWidth: 0,
    },
    headerTitle: {
      fontFamily: 'Poppins-Bold',
      fontSize: 20,
      lineHeight: 26,
      color: colors.neutralInk,
      letterSpacing: -0.3,
    },
    headerSubtitle: {
      fontFamily: 'PlusJakartaSans-Regular',
      fontSize: 12.5,
      lineHeight: 17,
      color: colors.neutralInkSecondary,
      marginTop: 1,
    },

    // ── Search (borderless) ──
    searchBarWrapper: {
      paddingHorizontal: SCREEN_PADDING,
      marginBottom: 12,
    },
    searchBar: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.searchFieldBg,
      borderRadius: 14,
      borderCurve: 'continuous',
      paddingHorizontal: 14,
      height: 46,
      gap: 10,
    },
    searchInput: {
      flex: 1,
      minWidth: 0,
      fontFamily: 'PlusJakartaSans-Medium',
      fontSize: 14.5,
      color: colors.neutralInk,
      paddingVertical: 0,
      ...Platform.select({ web: { outlineStyle: 'none' } as object, default: {} }),
    },
    clearButton: {
      width: 18,
      height: 18,
      borderRadius: 9,
      backgroundColor: colors.iconSecondary,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // ── Filter chips (borderless pills) ──
    filterBar: {
      marginBottom: 14,
    },
    filterContent: {
      paddingHorizontal: SCREEN_PADDING,
      gap: 8,
    },
    chip: {
      height: 34,
      paddingHorizontal: 16,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.neutralFill,
    },
    chipPressed: { backgroundColor: colors.neutralFillPressed },
    // Inverse pair: dark charcoal + white in Light, light chip + dark text in Dark.
    chipSelected: { backgroundColor: colors.inverseSurface },
    chipText: {
      fontFamily: 'PlusJakartaSans-Medium',
      fontSize: 13,
      lineHeight: 17,
      color: colors.textSecondary, // AA on neutralFill in both themes
      textAlign: 'center',
      textAlignVertical: 'center',
      includeFontPadding: false,
    },
    chipTextSelected: {
      fontFamily: 'PlusJakartaSans-SemiBold',
      color: colors.textInverse,
    },

    // ── List ──
    listContainer: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: SCREEN_PADDING,
      paddingTop: 2,
      gap: 12,
    },
    loadingContainer: {
      paddingHorizontal: SCREEN_PADDING,
      paddingTop: 2,
      gap: 12,
    },

    // ── Card (borderless) ──
    card: {
      backgroundColor: colors.cardRaised,
      borderRadius: 18,
      borderCurve: 'continuous',
      padding: CARD_PADDING,
      // Light: a whisper of shadow lifts the white card off the white canvas.
      // Dark: no shadow (it reads as a smudge); the lifted cardRaised surface separates it.
      ...(isDark
        ? {}
        : Platform.select({
            ios: {
              shadowColor: colors.black,
              shadowOpacity: 0.06,
              shadowRadius: 14,
              shadowOffset: { width: 0, height: 4 },
            },
            android: { elevation: 2, shadowColor: colors.black },
            web: { boxShadow: '0 4px 16px rgba(17, 19, 24, 0.06)' } as object,
            default: {},
          })),
    },
    cardPressed: {
      transform: [{ scale: 0.985 }],
      opacity: 0.94,
    },
    cardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    logo: {
      width: COMPANY_CARD_LOGO,
      height: COMPANY_CARD_LOGO,
      borderRadius: COMPANY_CARD_LOGO_RADIUS,
      borderCurve: 'continuous',
      backgroundColor: colors.searchFieldBg,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 14,
    },
    logoImage: {
      width: '100%',
      height: '100%',
    },
    logoFallback: {
      width: '100%',
      height: '100%',
      backgroundColor: companyTokens.colors.verifiedBlueTint,
      alignItems: 'center',
      justifyContent: 'center',
    },
    logoFallbackText: {
      fontFamily: 'PlusJakartaSans-Bold',
      fontSize: 10,
      color: companyTokens.colors.verifiedBlueDark,
      marginTop: 1,
      letterSpacing: 0.4,
    },
    info: {
      flex: 1,
      minWidth: 0,
    },
    companyName: {
      fontFamily: 'Poppins-SemiBold',
      fontSize: 15.5,
      lineHeight: 21,
      color: colors.neutralInk,
      letterSpacing: -0.15,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 5,
      minWidth: 0,
    },
    // Badge + technicians: on narrow phones the technicians count moves to its own line instead of
    // being squeezed into an ellipsis.
    metaRowWrap: {
      flexWrap: 'wrap',
      rowGap: 4,
    },
    badge: {
      flexShrink: 0,
      marginRight: 8,
    },
    metaText: {
      flexShrink: 1,
      minWidth: 0,
      fontFamily: 'PlusJakartaSans-Medium',
      fontSize: 12,
      lineHeight: 16,
      color: colors.neutralInkSecondary,
    },
    rating: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      flexShrink: 0,
    },
    ratingValue: {
      fontFamily: 'PlusJakartaSans-Bold',
      fontSize: 12.5,
      lineHeight: 16,
      color: colors.neutralInk,
    },
    reviewCount: {
      fontFamily: 'PlusJakartaSans-Regular',
      fontSize: 12,
      lineHeight: 16,
      color: colors.neutralInkSecondary,
    },
    dot: {
      width: 3,
      height: 3,
      borderRadius: 1.5,
      backgroundColor: colors.neutralInkTertiary,
      marginHorizontal: 7,
      flexShrink: 0,
    },
    // The location takes whatever width is left and truncates with an ellipsis.
    location: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
    },
    locationText: {
      flexShrink: 1,
      minWidth: 0,
      fontFamily: 'PlusJakartaSans-Regular',
      fontSize: 12,
      lineHeight: 16,
      color: colors.neutralInkSecondary,
    },
    chevron: {
      marginLeft: 8,
      flexShrink: 0,
    },

    // ── Category pills (borderless, no divider) ──
    categories: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginTop: 14,
    },
    categoryPill: {
      maxWidth: '100%',
      height: 26,
      paddingHorizontal: 10,
      borderRadius: 8,
      justifyContent: 'center',
      backgroundColor: colors.neutralFill,
    },
    categoryText: {
      fontFamily: 'PlusJakartaSans-Medium',
      fontSize: 11.5,
      lineHeight: 15,
      color: colors.neutralInkSecondary,
    },

    // ── States ──
    emptyContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: 24,
    },
    errorContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: 24,
    },
  });
