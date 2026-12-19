import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  Keyboard,
  ActivityIndicator,
} from 'react-native';
import {
  AlertCircleIcon,
  BriefcaseIcon,
  DeleteIcon,
  HistoryIcon,
  HomeIcon,
  LocationIcon,
  LocationOffIcon,
  NavigationIcon,
} from '../ui/Icon/icons';
import { Address, PlacePrediction } from '../../types/address.types';
import { fontFamily, radius, fontSize, shadows, layout } from '../../design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

export interface AddressSearchResultsListProps {
  predictions: PlacePrediction[];
  recentSearches: PlacePrediction[];
  query: string;
  onSelectPrediction: (prediction: PlacePrediction) => void;
  onClearRecentSearches?: (() => void) | undefined;
  isLoading?: boolean | undefined;
  isError?: boolean | undefined;
  /** True when no real place provider (Google Places) is reachable and search fell back to device geocoding. */
  isDegraded?: boolean | undefined;
  /** Optional customer saved addresses shown above recent searches when the query is empty. */
  savedAddresses?: Address[] | undefined;
  onSelectSavedAddress?: ((address: Address) => void) | undefined;
  /** Optional city used to bias autocomplete results (e.g., "Faisalabad"). */
  biasCity?: string | null | undefined;
}

/** Split secondary text like "Faisalabad, Punjab, Pakistan" into area/region + a highlighted city label. */
function splitCityHint(secondaryText: string): { prefix: string; city: string | null } {
  const parts = secondaryText
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return { prefix: '', city: null };
  // Drop trailing country name when there is a more specific city/region before it.
  const withoutCountry =
    parts.length > 1 && parts[parts.length - 1]!.toLowerCase() === 'pakistan'
      ? parts.slice(0, -1)
      : parts;
  if (withoutCountry.length === 1) {
    return { prefix: '', city: withoutCountry[0]! };
  }
  const city = withoutCountry[0]!;
  const rest = withoutCountry.slice(1).join(', ');
  return { prefix: rest, city };
}

/** Highlight matched query substring inside `text` so duplicate localities stand out immediately. */
function renderHighlightedText(
  text: string,
  query: string,
  baseStyle: object,
  highlightStyle: object
) {
  const clean = query.trim();
  if (clean.length < 2) return text;
  const idx = text.toLowerCase().indexOf(clean.toLowerCase());
  if (idx === -1) return text;
  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + clean.length);
  const after = text.slice(idx + clean.length);
  return (
    <>
      {before}
      <Text style={[baseStyle, highlightStyle]}>{match}</Text>
      {after}
    </>
  );
}

function SavedAddressIcon({ label, color }: { label: string; color: string }) {
  const lower = label.trim().toLowerCase();
  if (lower === 'home') return <HomeIcon size={16} color={color} strokeWidth={2} />;
  if (lower === 'office' || lower === 'work') return <BriefcaseIcon size={16} color={color} strokeWidth={2} />;
  return <LocationIcon size={16} color={color} strokeWidth={2} />;
}

export const AddressSearchResultsList: React.FC<AddressSearchResultsListProps> = ({
  predictions,
  recentSearches,
  query,
  onSelectPrediction,
  onClearRecentSearches,
  isLoading = false,
  isError = false,
  isDegraded = false,
  savedAddresses = [],
  onSelectSavedAddress,
  biasCity,
}) => {
  const { colors, palette } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const cleanQuery = query.trim();
  const hasSaved = Boolean(onSelectSavedAddress && savedAddresses.length > 0);
  const isShowingEmptyStateShortcuts = cleanQuery.length === 0 && (hasSaved || recentSearches.length > 0);
  const isShowingRecents = cleanQuery.length === 0 && recentSearches.length > 0;
  const isQueryActive = cleanQuery.length >= 2;
  const cleanBiasCity = biasCity?.trim() || null;

  if (!isShowingEmptyStateShortcuts && !isQueryActive) {
    return null;
  }

  const itemsToRender = isShowingRecents ? recentSearches : predictions;
  const showDegradedBanner =
    isQueryActive &&
    !isLoading &&
    !isError &&
    isDegraded &&
    predictions.length > 0 &&
    predictions.every((p) => p.approximate);

  const handleSelect = (item: PlacePrediction) => {
    Keyboard.dismiss();
    onSelectPrediction(item);
  };

  const handleSelectSaved = (address: Address) => {
    Keyboard.dismiss();
    onSelectSavedAddress?.(address);
  };

  return (
    <View style={styles.card}>
      {/* Subtle city/area bias cue */}
      {Boolean(cleanBiasCity) && (isQueryActive || isShowingEmptyStateShortcuts) && (
        <View style={styles.biasBar}>
          <NavigationIcon size={11} color={colors.primaryDark} strokeWidth={2.2} />
          <Text style={styles.biasText} numberOfLines={1} maxFontSizeMultiplier={1.2}>
            Showing results near{' '}
            <Text style={styles.biasCityText}>{cleanBiasCity}</Text>
          </Text>
        </View>
      )}

      {isLoading && isQueryActive && (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="small" color={colors.primaryDark} />
          <Text style={styles.stateText} maxFontSizeMultiplier={1.3}>
            Searching addresses...
          </Text>
        </View>
      )}

      {!isLoading && isError && isQueryActive && (
        <View style={styles.errorContainer}>
          <AlertCircleIcon size={18} color={palette.danger} />
          <Text style={styles.stateText} maxFontSizeMultiplier={1.3}>
            Couldn't search places. Check your connection and try again.
          </Text>
        </View>
      )}

      {!isLoading && !isError && isQueryActive && predictions.length === 0 && (
        <View style={styles.emptyContainer}>
          <View style={[styles.emptyIconWrap, isDegraded && styles.emptyIconWrapWarning]}>
            {isDegraded ? (
              <AlertCircleIcon size={20} color={palette.warning ?? palette.gray600} strokeWidth={2} />
            ) : (
              <LocationOffIcon size={20} color={colors.iconSecondary} strokeWidth={2} />
            )}
          </View>
          <Text style={styles.emptyTitle} maxFontSizeMultiplier={1.3}>
            {isDegraded ? 'Search is limited right now' : 'No addresses found'}
          </Text>
          <Text style={styles.emptySubtext} maxFontSizeMultiplier={1.3}>
            {isDegraded
              ? 'Drag the map to place the pin on your exact door, or try searching a wider area or city name.'
              : 'Try searching for a nearby area, street, or major landmark.'}
          </Text>
        </View>
      )}

      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        style={styles.scrollList}
      >
        {/* Saved Addresses shortcut (above Recent Searches when input is empty) */}
        {cleanQuery.length === 0 && hasSaved && (
          <View style={isShowingRecents ? styles.sectionDivider : undefined}>
            <View style={styles.sectionHeader}>
              <View style={styles.recentsTitleRow}>
                <HomeIcon size={13} color={colors.primaryDark} strokeWidth={2.2} />
                <Text style={styles.recentsTitle} maxFontSizeMultiplier={1.3}>
                  Saved Addresses
                </Text>
              </View>
            </View>
            {savedAddresses.slice(0, 3).map((address, index) => {
              const displayLabel = address.custom_label?.trim() || address.label || 'Saved';
              const isLast = index === Math.min(savedAddresses.length, 3) - 1;
              return (
                <Pressable
                  key={`saved_${address.id}`}
                  onPress={() => handleSelectSaved(address)}
                  style={({ pressed }) => [
                    styles.resultRow,
                    pressed && styles.resultRowPressed,
                    !isLast && styles.resultRowBorder,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`${displayLabel}, ${address.address_line}`}
                  accessibilityHint="Moves the map pin to this saved address"
                >
                  <View style={[styles.iconCircle, styles.savedIconCircle]}>
                    <SavedAddressIcon label={displayLabel} color={colors.primaryDark} />
                  </View>
                  <View style={styles.textColumn}>
                    <View style={styles.titleRow}>
                      <Text
                        style={styles.primaryText}
                        numberOfLines={1}
                        maxFontSizeMultiplier={1.3}
                      >
                        {displayLabel}
                      </Text>
                      {Boolean(address.city) && (
                        <View style={styles.cityChip}>
                          <Text style={styles.cityChipText} numberOfLines={1} maxFontSizeMultiplier={1.1}>
                            {address.city}
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text
                      style={styles.secondaryText}
                      numberOfLines={1}
                      maxFontSizeMultiplier={1.3}
                    >
                      {address.address_line}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

        {/* Recent Searches header */}
        {isShowingRecents && (
          <View style={styles.recentsHeader}>
            <View style={styles.recentsTitleRow}>
              <HistoryIcon size={14} color={colors.iconSecondary} strokeWidth={2} />
              <Text style={styles.recentsTitle} maxFontSizeMultiplier={1.3}>
                Recent Searches
              </Text>
            </View>
            {onClearRecentSearches && (
              <Pressable
                onPress={() => {
                  onClearRecentSearches();
                }}
                style={styles.clearBtn}
                accessibilityRole="button"
                accessibilityLabel="Clear recent search history"
              >
                <DeleteIcon size={13} color={colors.iconSecondary} />
                <Text style={styles.clearText} maxFontSizeMultiplier={1.3}>
                  Clear
                </Text>
              </Pressable>
            )}
          </View>
        )}

        {/* Predictions or Recent Searches */}
        {(isShowingRecents || isQueryActive) &&
          itemsToRender.slice(0, 5).map((item, index) => {
            const isLast = index === Math.min(itemsToRender.length, 5) - 1;
            const a11yLabel = `${item.primary_text}, ${item.secondary_text || ''}`;
            const cityHint =
              !isShowingRecents && !item.approximate && item.secondary_text
                ? splitCityHint(item.secondary_text)
                : null;

            return (
              <Pressable
                key={item.place_id || `${index}_${item.primary_text}`}
                onPress={() => handleSelect(item)}
                style={({ pressed }) => [
                  styles.resultRow,
                  pressed && styles.resultRowPressed,
                  !isLast && styles.resultRowBorder,
                ]}
                accessibilityRole="button"
                accessibilityLabel={a11yLabel}
                accessibilityHint="Selects this location on the map"
              >
                <View style={styles.iconCircle}>
                  {isShowingRecents ? (
                    <HistoryIcon size={16} color={colors.iconSecondary} />
                  ) : (
                    <LocationIcon size={16} color={colors.iconSecondary} />
                  )}
                </View>

                <View style={styles.textColumn}>
                  <View style={styles.titleRow}>
                    <Text
                      style={[styles.primaryText, styles.titleFlex]}
                      numberOfLines={1}
                      maxFontSizeMultiplier={1.3}
                    >
                      {isShowingRecents
                        ? item.primary_text
                        : renderHighlightedText(
                            item.primary_text,
                            cleanQuery,
                            styles.primaryText,
                            styles.primaryTextHighlight
                          )}
                    </Text>
                    {Boolean(cityHint?.city) && (
                      <View style={styles.cityChip}>
                        <Text style={styles.cityChipText} numberOfLines={1} maxFontSizeMultiplier={1.1}>
                          {cityHint!.city}
                        </Text>
                      </View>
                    )}
                    {Boolean(item.approximate) && !isShowingRecents && (
                      <View style={styles.approxChip}>
                        <Text style={styles.approxChipText} maxFontSizeMultiplier={1.1}>
                          Approx
                        </Text>
                      </View>
                    )}
                  </View>
                  {Boolean(item.secondary_text) && (
                    <Text
                      style={styles.secondaryText}
                      numberOfLines={1}
                      maxFontSizeMultiplier={1.3}
                    >
                      {cityHint?.city
                        ? cityHint.prefix || item.secondary_text
                        : item.secondary_text}
                    </Text>
                  )}
                </View>
              </Pressable>
            );
          })}
      </ScrollView>

      {/* Google Places terms: attribution when results are shown (iOS shows them over Apple Maps). */}
      {!isShowingRecents && itemsToRender.some((p) => p.source === 'google') && (
        <Text style={styles.attributionText} maxFontSizeMultiplier={1.2}>
          Powered by Google
        </Text>
      )}
      {showDegradedBanner && (
        <Text style={styles.degradedFooterText} maxFontSizeMultiplier={1.2}>
          Search is limited right now — results show approximate areas. Drag the map pin to your exact door.
        </Text>
      )}
    </View>
  );
};

const createStyles = ({ colors, palette }: AppTheme) => StyleSheet.create({
  biasBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: palette.gray50,
    borderBottomWidth: 1,
    borderBottomColor: palette.gray100,
  },
  biasText: {
    fontFamily: fontFamily.jakarta.regular,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textMuted,
    flex: 1,
  },
  biasCityText: {
    fontFamily: fontFamily.jakarta.semiBold,
    color: colors.textSecondary,
  },
  attributionText: {
    fontFamily: fontFamily.jakarta.regular,
    fontSize: 10,
    lineHeight: 14,
    color: colors.textMuted,
    paddingHorizontal: 14,
    paddingVertical: 6,
    textAlign: 'right',
  },
  degradedFooterText: {
    fontFamily: fontFamily.jakarta.medium,
    fontSize: 11,
    lineHeight: 15,
    color: palette.gray600,
    backgroundColor: palette.gray50,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: palette.gray100,
  },
  card: {
    backgroundColor: palette.white,
    borderRadius: radius.lg,
    overflow: 'hidden',
    marginTop: 8,
    maxHeight: 340,
    ...shadows.lg,
    borderWidth: 1,
    borderColor: palette.gray200,
  },
  sectionDivider: {
    borderBottomWidth: 6,
    borderBottomColor: palette.gray50,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: palette.gray100,
  },
  recentsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: palette.gray100,
  },
  recentsTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  recentsTitle: {
    fontFamily: fontFamily.jakarta.semiBold,
    fontSize: 11,
    lineHeight: 15,
    color: palette.gray600,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: layout.iconGapCompact,
    paddingVertical: 2,
    paddingHorizontal: 6,
  },
  clearText: {
    fontFamily: fontFamily.jakarta.medium,
    fontSize: 12,
    color: palette.gray500,
  },
  scrollList: {
    maxHeight: 280,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 11,
    minHeight: 52,
  },
  resultRowPressed: {
    backgroundColor: palette.gray50,
  },
  resultRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: palette.gray100,
  },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: palette.iceGray,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  savedIconCircle: {
    backgroundColor: palette.green50,
  },
  textColumn: {
    flex: 1,
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  titleFlex: {
    flexShrink: 1,
  },
  primaryText: {
    fontFamily: fontFamily.jakarta.medium,
    fontSize: 14,
    lineHeight: 18,
    color: colors.textPrimary,
  },
  primaryTextHighlight: {
    fontFamily: fontFamily.jakarta.bold,
    color: colors.primaryDark,
  },
  cityChip: {
    backgroundColor: palette.gray100,
    borderRadius: radius.sm ?? 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    maxWidth: 110,
  },
  cityChipText: {
    fontFamily: fontFamily.jakarta.semiBold,
    fontSize: 10,
    lineHeight: 13,
    color: palette.gray700 ?? colors.textSecondary,
  },
  approxChip: {
    backgroundColor: palette.gray100,
    borderRadius: radius.sm ?? 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  approxChipText: {
    fontFamily: fontFamily.jakarta.semiBold,
    fontSize: 10,
    lineHeight: 13,
    color: palette.gray600,
  },
  secondaryText: {
    fontFamily: fontFamily.jakarta.regular,
    fontSize: fontSize.caption,
    lineHeight: 16,
    color: colors.textMuted,
    marginTop: 2,
  },
  loadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  stateText: {
    fontFamily: fontFamily.jakarta.regular,
    fontSize: fontSize.body2,
    color: colors.textSecondary,
    flex: 1,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 22,
  },
  emptyIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: palette.gray100,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  emptyIconWrapWarning: {
    backgroundColor: palette.gray100,
  },
  emptyTitle: {
    fontFamily: fontFamily.jakarta.semiBold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  emptySubtext: {
    fontFamily: fontFamily.jakarta.regular,
    fontSize: fontSize.caption,
    lineHeight: 16,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 4,
  },
});
