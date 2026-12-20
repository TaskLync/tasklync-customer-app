import React, { useCallback, useMemo, useRef } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  ListRenderItem,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  AlertCircleIcon,
  CloseIcon,
  HistoryIcon,
  LocationIcon,
  LocationOffIcon,
  SearchIcon,
} from '../ui/Icon/icons';
import type { NearbyPoi, NearbyPoiCategory, PlacePrediction } from '../../types/address.types';
import { fontFamily } from '../../design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

export interface InlineMapSearchProps {
  query: string;
  onChangeQuery: (text: string) => void;
  onClearQuery: () => void;
  predictions: PlacePrediction[];
  recentSearches: PlacePrediction[];
  /** Optional granular nearby POIs around the current map pin (shown when focused with empty query). */
  nearbyPois?: NearbyPoi[] | undefined;
  isNearbyLoading?: boolean | undefined;
  nearbyCategory?: NearbyPoiCategory | undefined;
  onChangeNearbyCategory?: ((cat: NearbyPoiCategory) => void) | undefined;
  onSelectNearbyPoi?: ((poi: NearbyPoi) => void) | undefined;
  isLoading: boolean;
  isError: boolean;
  isDegraded: boolean;
  isFocused: boolean;
  onFocus: () => void;
  onBlur: () => void;
  onSelectPrediction: (prediction: PlacePrediction) => void;
  /** Maximum height available between the search input and the top of the keyboard. */
  maxResultsHeight: number;
  /** Measure bottom edge of the search input so parent can bound results above keyboard. */
  onInputLayout?: ((height: number) => void) | undefined;
}

const NEARBY_CHIPS: Array<{ key: NearbyPoiCategory; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'food', label: 'Food' },
  { key: 'restroom', label: 'Restroom' },
  { key: 'shop', label: 'Shop' },
  { key: 'health', label: 'Health' },
  { key: 'atm', label: 'ATM' },
];

function formatDistance(meters: number | undefined): string | null {
  if (typeof meters !== 'number' || !Number.isFinite(meters) || meters < 0) return null;
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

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
  return (
    <>
      {text.slice(0, idx)}
      <Text style={[baseStyle, highlightStyle]}>{text.slice(idx, idx + clean.length)}</Text>
      {text.slice(idx + clean.length)}
    </>
  );
}

/**
 * Direct, inDrive-inspired top map search input with inline autocomplete & granular nearby POI discovery.
 *
 * - Minimal light-grey surface using TaskLync's existing tokens (`neutralFill`), moderate 13dp radius.
 * - Focused + empty query: compact nearby category chips + real granular Google POIs around the pin
 *   (buildings, entrances, canteens, shops, restrooms, ATMs) with exact distance, plus recent searches.
 * - Active typing: live Google Places suggestions with distance cue & matched-text highlighting.
 */
export const InlineMapSearch: React.FC<InlineMapSearchProps> = ({
  query,
  onChangeQuery,
  onClearQuery,
  predictions,
  recentSearches,
  nearbyPois = [],
  isNearbyLoading = false,
  nearbyCategory = 'all',
  onChangeNearbyCategory,
  onSelectNearbyPoi,
  isLoading,
  isError,
  isDegraded,
  isFocused,
  onFocus,
  onBlur,
  onSelectPrediction,
  maxResultsHeight,
  onInputLayout,
}) => {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const inputRef = useRef<TextInput | null>(null);

  const cleanQuery = query.trim();
  const isQueryActive = cleanQuery.length >= 2;
  const showNearbyPanel = isFocused && cleanQuery.length === 0 && Boolean(onSelectNearbyPoi);
  const showRecentsOnly = !showNearbyPanel && isFocused && cleanQuery.length === 0 && recentSearches.length > 0;
  const showDropdown = isFocused && (isQueryActive || showNearbyPanel || showRecentsOnly);

  const items = useMemo(
    () => (isQueryActive ? predictions : showRecentsOnly ? recentSearches : []),
    [isQueryActive, predictions, showRecentsOnly, recentSearches]
  );

  const hasGoogleResults =
    (isQueryActive && predictions.some((p) => p.source === 'google')) ||
    (showNearbyPanel && nearbyPois.length > 0);

  const handleClear = useCallback(() => {
    onClearQuery();
    inputRef.current?.focus();
  }, [onClearQuery]);

  const handleSelectPrediction = useCallback(
    (item: PlacePrediction) => {
      Keyboard.dismiss();
      inputRef.current?.blur();
      onSelectPrediction(item);
    },
    [onSelectPrediction]
  );

  const handleSelectPoi = useCallback(
    (poi: NearbyPoi) => {
      Keyboard.dismiss();
      inputRef.current?.blur();
      onSelectNearbyPoi?.(poi);
    },
    [onSelectNearbyPoi]
  );

  const keyExtractor = useCallback(
    (item: PlacePrediction, index: number) => item.place_id || `${item.description}-${index}`,
    []
  );

  const renderPredictionItem: ListRenderItem<PlacePrediction> = useCallback(
    ({ item, index }) => {
      const primary = item.primary_text || item.description;
      const secondary = item.secondary_text || '';
      const distLabel = formatDistance(item.distance_m);
      const isLast = index === items.length - 1;
      return (
        <Pressable
          onPress={() => handleSelectPrediction(item)}
          style={({ pressed }) => [styles.resultRow, !isLast && styles.resultDivider, pressed && styles.resultRowPressed]}
          accessibilityRole="button"
          accessibilityLabel={`${primary}${secondary ? `, ${secondary}` : ''}`}
        >
          <View style={styles.resultIconWrap}>
            {showRecentsOnly ? (
              <HistoryIcon size={17} color={colors.neutralInkSecondary} strokeWidth={2} />
            ) : (
              <LocationIcon size={17} color={colors.neutralInkSecondary} strokeWidth={2} />
            )}
          </View>
          <View style={styles.resultTextWrap}>
            <Text style={styles.resultPrimary} numberOfLines={1} maxFontSizeMultiplier={1.25}>
              {isQueryActive
                ? renderHighlightedText(primary, cleanQuery, styles.resultPrimary, styles.resultPrimaryMatch)
                : primary}
            </Text>
            {secondary ? (
              <Text style={styles.resultSecondary} numberOfLines={1} maxFontSizeMultiplier={1.2}>
                {secondary}
              </Text>
            ) : null}
          </View>
          {distLabel ? (
            <Text style={styles.distanceBadge} maxFontSizeMultiplier={1.15}>
              {distLabel}
            </Text>
          ) : null}
        </Pressable>
      );
    },
    [cleanQuery, colors.neutralInkSecondary, handleSelectPrediction, isQueryActive, items.length, showRecentsOnly, styles]
  );

  const renderNearbyItem: ListRenderItem<NearbyPoi> = useCallback(
    ({ item, index }) => {
      const isLast = index === nearbyPois.length - 1;
      const distLabel = formatDistance(item.distance_m);
      return (
        <Pressable
          onPress={() => handleSelectPoi(item)}
          style={({ pressed }) => [styles.resultRow, !isLast && styles.resultDivider, pressed && styles.resultRowPressed]}
          accessibilityRole="button"
          accessibilityLabel={`${item.name}${item.formatted_address ? `, ${item.formatted_address}` : ''}`}
        >
          <View style={styles.resultIconWrap}>
            <LocationIcon size={17} color={colors.neutralInkSecondary} strokeWidth={2} />
          </View>
          <View style={styles.resultTextWrap}>
            <Text style={styles.resultPrimary} numberOfLines={1} maxFontSizeMultiplier={1.25}>
              {item.name}
            </Text>
            {item.formatted_address ? (
              <Text style={styles.resultSecondary} numberOfLines={1} maxFontSizeMultiplier={1.2}>
                {item.formatted_address}
              </Text>
            ) : null}
          </View>
          {distLabel ? (
            <Text style={styles.distanceBadge} maxFontSizeMultiplier={1.15}>
              {distLabel}
            </Text>
          ) : null}
        </Pressable>
      );
    },
    [colors.neutralInkSecondary, handleSelectPoi, nearbyPois.length, styles]
  );

  const boundedMaxHeight = Math.max(120, Math.min(maxResultsHeight, 360));

  return (
    <View style={styles.container}>
      <View
        style={styles.inputBox}
        onLayout={(e) => onInputLayout?.(e.nativeEvent.layout.height)}
      >
        <SearchIcon size={18} color={colors.neutralInkSecondary} strokeWidth={2.2} />
        <TextInput
          ref={inputRef}
          style={styles.input}
          value={query}
          onChangeText={onChangeQuery}
          onFocus={onFocus}
          onBlur={onBlur}
          placeholder="Search location or building"
          placeholderTextColor={colors.neutralInkTertiary}
          autoCapitalize="words"
          autoCorrect={false}
          returnKeyType="search"
          clearButtonMode="never"
          maxFontSizeMultiplier={1.3}
          accessibilityRole="search"
          accessibilityLabel="Search location or building"
        />
        {isLoading && isQueryActive ? (
          <ActivityIndicator size="small" color={colors.neutralInkSecondary} style={styles.trailingSlot} />
        ) : query.length > 0 ? (
          <Pressable
            onPress={handleClear}
            hitSlop={10}
            style={styles.clearBtn}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
          >
            <CloseIcon size={16} color={colors.neutralInkSecondary} strokeWidth={2.2} />
          </Pressable>
        ) : null}
      </View>

      {showDropdown && (
        <View style={[styles.dropdown, { maxHeight: boundedMaxHeight }]}>
          {showNearbyPanel ? (
            <>
              {onChangeNearbyCategory ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={styles.chipsRow}
                >
                  {NEARBY_CHIPS.map((chip) => {
                    const active = nearbyCategory === chip.key;
                    return (
                      <Pressable
                        key={chip.key}
                        onPress={() => onChangeNearbyCategory(chip.key)}
                        style={[styles.chip, active && styles.chipActive]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <Text
                          style={[styles.chipText, active && styles.chipTextActive]}
                          maxFontSizeMultiplier={1.2}
                        >
                          {chip.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}

              {isNearbyLoading ? (
                <View style={styles.stateRow}>
                  <ActivityIndicator size="small" color={colors.neutralInkSecondary} />
                  <Text style={styles.stateText} maxFontSizeMultiplier={1.25}>
                    Finding nearby places…
                  </Text>
                </View>
              ) : nearbyPois.length > 0 ? (
                <FlatList
                  data={nearbyPois}
                  keyExtractor={(item) => item.place_id}
                  renderItem={renderNearbyItem}
                  keyboardShouldPersistTaps="handled"
                  keyboardDismissMode="none"
                  showsVerticalScrollIndicator={false}
                  initialNumToRender={8}
                  maxToRenderPerBatch={10}
                  windowSize={5}
                  ListHeaderComponent={
                    <Text style={styles.sectionLabel} maxFontSizeMultiplier={1.2}>
                      Nearby places
                    </Text>
                  }
                  ListFooterComponent={
                    hasGoogleResults ? (
                      <View style={styles.attributionRow}>
                        <Text style={styles.attributionText} maxFontSizeMultiplier={1.1}>
                          Powered by Google
                        </Text>
                      </View>
                    ) : null
                  }
                />
              ) : (
                <View style={styles.stateRow}>
                  <LocationOffIcon size={17} color={colors.neutralInkSecondary} strokeWidth={2} />
                  <Text style={styles.stateText} maxFontSizeMultiplier={1.25}>
                    No listed places here. Drag the map pin to save an exact custom spot.
                  </Text>
                </View>
              )}
            </>
          ) : isLoading && isQueryActive && items.length === 0 ? (
            <View style={styles.stateRow}>
              <ActivityIndicator size="small" color={colors.neutralInkSecondary} />
              <Text style={styles.stateText} maxFontSizeMultiplier={1.25}>
                Searching…
              </Text>
            </View>
          ) : !isLoading && isError && isQueryActive ? (
            <View style={styles.stateRow}>
              <AlertCircleIcon size={17} color={colors.neutralInkSecondary} strokeWidth={2} />
              <Text style={styles.stateText} maxFontSizeMultiplier={1.25}>
                Couldn't load suggestions. Check your connection.
              </Text>
            </View>
          ) : !isLoading && !isError && isQueryActive && predictions.length === 0 ? (
            <View style={styles.stateRow}>
              <LocationOffIcon size={17} color={colors.neutralInkSecondary} strokeWidth={2} />
              <Text style={styles.stateText} maxFontSizeMultiplier={1.25}>
                {isDegraded
                  ? 'Search is limited right now. Move the map pin directly.'
                  : 'No listed places found. Drag the pin to save this exact spot.'}
              </Text>
            </View>
          ) : (
            <FlatList
              data={items}
              keyExtractor={keyExtractor}
              renderItem={renderPredictionItem}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="none"
              showsVerticalScrollIndicator={false}
              initialNumToRender={6}
              maxToRenderPerBatch={8}
              windowSize={5}
              removeClippedSubviews={false}
              ListHeaderComponent={
                showRecentsOnly ? (
                  <Text style={styles.sectionLabel} maxFontSizeMultiplier={1.2}>
                    Recent searches
                  </Text>
                ) : null
              }
              ListFooterComponent={
                hasGoogleResults ? (
                  <View style={styles.attributionRow}>
                    <Text style={styles.attributionText} maxFontSizeMultiplier={1.1}>
                      Powered by Google
                    </Text>
                  </View>
                ) : null
              }
            />
          )}
        </View>
      )}
    </View>
  );
};

const createStyles = ({ colors }: AppTheme) =>
  StyleSheet.create({
    container: {
      width: '100%',
    },
    inputBox: {
      height: 48,
      borderRadius: 13,
      backgroundColor: colors.neutralFill,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      elevation: 3,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.08,
      shadowRadius: 4,
    },
    input: {
      flex: 1,
      marginLeft: 10,
      marginRight: 6,
      paddingVertical: 0,
      fontFamily: fontFamily.jakarta.medium,
      fontSize: 15,
      color: colors.neutralInk,
    },
    trailingSlot: {
      marginLeft: 4,
    },
    clearBtn: {
      width: 28,
      height: 28,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dropdown: {
      marginTop: 8,
      borderRadius: 14,
      backgroundColor: colors.neutralBg,
      overflow: 'hidden',
      elevation: 4,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.1,
      shadowRadius: 8,
    },
    chipsRow: {
      paddingHorizontal: 12,
      paddingTop: 10,
      paddingBottom: 6,
      gap: 8,
      flexDirection: 'row',
      alignItems: 'center',
    },
    chip: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 10,
      backgroundColor: colors.neutralFill,
    },
    chipActive: {
      backgroundColor: colors.neutralInk,
    },
    chipText: {
      fontFamily: fontFamily.jakarta.medium,
      fontSize: 12,
      color: colors.neutralInk,
    },
    chipTextActive: {
      color: colors.neutralOnInk,
    },
    sectionLabel: {
      paddingHorizontal: 14,
      paddingTop: 8,
      paddingBottom: 4,
      fontFamily: fontFamily.jakarta.semiBold,
      fontSize: 12,
      color: colors.neutralInkSecondary,
    },
    resultRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 12,
      minHeight: 54,
    },
    resultRowPressed: {
      backgroundColor: colors.neutralFill,
    },
    resultDivider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.divider,
    },
    resultIconWrap: {
      width: 28,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 10,
    },
    resultTextWrap: {
      flex: 1,
    },
    resultPrimary: {
      fontFamily: fontFamily.jakarta.medium,
      fontSize: 15,
      lineHeight: 20,
      color: colors.neutralInk,
    },
    resultPrimaryMatch: {
      fontFamily: fontFamily.jakarta.bold,
      color: colors.neutralInk,
    },
    resultSecondary: {
      marginTop: 2,
      fontFamily: fontFamily.jakarta.regular,
      fontSize: 13,
      lineHeight: 17,
      color: colors.neutralInkSecondary,
    },
    distanceBadge: {
      marginLeft: 8,
      fontFamily: fontFamily.jakarta.medium,
      fontSize: 12,
      color: colors.neutralInkSecondary,
    },
    stateRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      paddingVertical: 16,
    },
    stateText: {
      flex: 1,
      fontFamily: fontFamily.jakarta.regular,
      fontSize: 14,
      color: colors.neutralInkSecondary,
    },
    attributionRow: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      alignItems: 'flex-end',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.divider,
    },
    attributionText: {
      fontFamily: fontFamily.jakarta.medium,
      fontSize: 11,
      color: colors.neutralInkTertiary,
    },
  });
