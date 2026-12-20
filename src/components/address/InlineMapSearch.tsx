import React, { useCallback, useMemo, useRef } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  ListRenderItem,
  Pressable,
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
import type { PlacePrediction } from '../../types/address.types';
import { fontFamily } from '../../design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

export interface InlineMapSearchProps {
  query: string;
  onChangeQuery: (text: string) => void;
  onClearQuery: () => void;
  predictions: PlacePrediction[];
  recentSearches: PlacePrediction[];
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
 * Direct, inDrive-inspired top map search input with inline autocomplete dropdown.
 *
 * - Minimal light-grey surface using TaskLync's existing tokens (`neutralFill`), moderate 13dp radius.
 * - No extra modal, no separate search screen, no nested popup card.
 * - Renders results directly underneath inside a bounded, keyboard-safe scrollable FlatList.
 */
export const InlineMapSearch: React.FC<InlineMapSearchProps> = ({
  query,
  onChangeQuery,
  onClearQuery,
  predictions,
  recentSearches,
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
  const showRecents = isFocused && cleanQuery.length === 0 && recentSearches.length > 0;
  const showDropdown = isFocused && (isQueryActive || showRecents);
  const items = useMemo(
    () => (isQueryActive ? predictions : showRecents ? recentSearches : []),
    [isQueryActive, predictions, showRecents, recentSearches]
  );

  const hasGoogleResults = isQueryActive && predictions.some((p) => p.source === 'google');

  const handleClear = useCallback(() => {
    onClearQuery();
    inputRef.current?.focus();
  }, [onClearQuery]);

  const handleSelect = useCallback(
    (item: PlacePrediction) => {
      Keyboard.dismiss();
      inputRef.current?.blur();
      onSelectPrediction(item);
    },
    [onSelectPrediction]
  );

  const keyExtractor = useCallback(
    (item: PlacePrediction, index: number) => item.place_id || `${item.description}-${index}`,
    []
  );

  const renderItem: ListRenderItem<PlacePrediction> = useCallback(
    ({ item, index }) => {
      const primary = item.primary_text || item.description;
      const secondary = item.secondary_text || '';
      const isLast = index === items.length - 1;
      return (
        <Pressable
          onPress={() => handleSelect(item)}
          style={({ pressed }) => [styles.resultRow, !isLast && styles.resultDivider, pressed && styles.resultRowPressed]}
          accessibilityRole="button"
          accessibilityLabel={`${primary}${secondary ? `, ${secondary}` : ''}`}
        >
          <View style={styles.resultIconWrap}>
            {showRecents ? (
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
        </Pressable>
      );
    },
    [cleanQuery, colors.neutralInkSecondary, handleSelect, isQueryActive, items.length, showRecents, styles]
  );

  const boundedMaxHeight = Math.max(120, Math.min(maxResultsHeight, 340));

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
          {isLoading && isQueryActive && items.length === 0 ? (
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
                  : 'No locations found'}
              </Text>
            </View>
          ) : (
            <FlatList
              data={items}
              keyExtractor={keyExtractor}
              renderItem={renderItem}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="none"
              showsVerticalScrollIndicator={false}
              initialNumToRender={6}
              maxToRenderPerBatch={8}
              windowSize={5}
              removeClippedSubviews={false}
              ListHeaderComponent={
                showRecents ? (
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
    sectionLabel: {
      paddingHorizontal: 14,
      paddingTop: 10,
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
