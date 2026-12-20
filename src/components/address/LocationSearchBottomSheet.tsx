import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AlertCircleIcon,
  ArrowLeftIcon,
  BriefcaseIcon,
  CloseIcon,
  HistoryIcon,
  HomeIcon,
  LocationIcon,
  LocationOffIcon,
  SearchIcon,
} from '../ui/Icon/icons';
import { Address, PlacePrediction } from '../../types/address.types';
import { fontFamily, radius } from '../../design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

export interface LocationSearchBottomSheetProps {
  visible: boolean;
  query: string;
  onChangeQuery: (text: string) => void;
  onClearQuery: () => void;
  predictions: PlacePrediction[];
  recentSearches: PlacePrediction[];
  savedAddresses: Address[];
  isLoading: boolean;
  isError: boolean;
  isDegraded: boolean;
  /** Optional city bias passed by parent (kept for API compatibility). */
  biasCity?: string | null;
  onClose: () => void;
  onSelectPrediction: (prediction: PlacePrediction) => void;
  onSelectSavedAddress: (address: Address) => void;
  onClearRecentSearches: () => void;
}

function splitCityHint(secondaryText: string): { prefix: string; city: string | null } {
  const parts = secondaryText
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return { prefix: '', city: null };
  const withoutCountry =
    parts.length > 1 && parts[parts.length - 1]!.toLowerCase() === 'pakistan'
      ? parts.slice(0, -1)
      : parts;
  if (withoutCountry.length === 1) return { prefix: '', city: withoutCountry[0]! };
  return { prefix: withoutCountry.slice(1).join(', '), city: withoutCountry[0]! };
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

function SavedAddressIcon({ label, color }: { label: string; color: string }) {
  const lower = label.trim().toLowerCase();
  if (lower === 'home') return <HomeIcon size={17} color={color} strokeWidth={2} />;
  if (lower === 'office' || lower === 'work') return <BriefcaseIcon size={17} color={color} strokeWidth={2} />;
  return <LocationIcon size={17} color={color} strokeWidth={2} />;
}

/**
 * Unified, minimalist, monochromatic Location Search Bottom Sheet (Uber / Foodpanda / Booking.com style).
 *
 * - Single flat bottom sheet: NO nested results card, NO inner popup, NO floating shadows inside.
 * - Strict Black / White / Grey palette adapting cleanly to both Light Mode and Dark Mode.
 * - State A (empty search): Saved addresses + Recent searches directly in the sheet.
 * - State B (active search): Live Google Places suggestions immediately below the input.
 * - Explicitly tracks Android keyboard height so content always scrolls cleanly above the keyboard.
 */
export const LocationSearchBottomSheet: React.FC<LocationSearchBottomSheetProps> = ({
  visible,
  query,
  onChangeQuery,
  onClearQuery,
  predictions,
  recentSearches,
  savedAddresses,
  isLoading,
  isError,
  isDegraded,
  onClose,
  onSelectPrediction,
  onSelectSavedAddress,
  onClearRecentSearches,
}) => {
  const { colors, isDark } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const inputRef = useRef<TextInput | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(e.endCoordinates?.height ?? 0);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(() => {
      inputRef.current?.focus();
    }, 160);
    return () => clearTimeout(t);
  }, [visible]);

  const handleClose = () => {
    Keyboard.dismiss();
    onClose();
  };

  const handleClear = () => {
    onClearQuery();
    inputRef.current?.focus();
  };

  const handlePickPrediction = (prediction: PlacePrediction) => {
    Keyboard.dismiss();
    onSelectPrediction(prediction);
    onClose();
  };

  const handlePickSaved = (address: Address) => {
    Keyboard.dismiss();
    onSelectSavedAddress(address);
    onClose();
  };

  const cleanQuery = query.trim();
  const isQueryActive = cleanQuery.length >= 2;
  const hasSaved = savedAddresses.length > 0;
  const hasRecents = recentSearches.length > 0;

  const bottomPadding =
    keyboardHeight > 0
      ? Platform.OS === 'android'
        ? keyboardHeight + 8
        : 8
      : Math.max(insets.bottom, 16);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <View style={styles.backdrop}>
        {/* Subtle dimmed top peek of the map — tap to dismiss */}
        <Pressable
          style={[styles.topPeek, { height: Math.max(insets.top + 28, 56) }]}
          onPress={handleClose}
          accessibilityRole="button"
          accessibilityLabel="Close search and return to map"
        />

        <KeyboardAvoidingView
          style={styles.sheetWrap}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.sheet, { paddingBottom: bottomPadding }]}>
            <View style={styles.handleWrap}>
              <View style={styles.handle} />
            </View>

            {/* Minimalist Header */}
            <View style={styles.header}>
              <Pressable
                onPress={handleClose}
                hitSlop={10}
                style={({ pressed }) => [styles.backBtn, pressed && styles.rowPressed]}
                accessibilityRole="button"
                accessibilityLabel="Close location search"
              >
                <ArrowLeftIcon size={20} color={colors.neutralInk} strokeWidth={2.3} />
              </Pressable>
              <Text style={styles.headerTitle} maxFontSizeMultiplier={1.3}>
                Search location
              </Text>
              <View style={styles.headerSpacer} />
            </View>

            {/* Integrated Rounded Search Input */}
            <View style={styles.searchWrap}>
              <View style={styles.searchBox}>
                <SearchIcon size={18} color={colors.neutralInkSecondary} strokeWidth={2.1} />
                <TextInput
                  ref={inputRef}
                  style={styles.input}
                  value={query}
                  onChangeText={onChangeQuery}
                  placeholder="Search for an area, street or building"
                  placeholderTextColor={colors.neutralInkTertiary}
                  keyboardAppearance={isDark ? 'dark' : 'light'}
                  autoCapitalize="words"
                  autoCorrect={false}
                  returnKeyType="search"
                  clearButtonMode="never"
                  maxFontSizeMultiplier={1.3}
                  accessibilityRole="search"
                  accessibilityLabel="Search for an area, street or building"
                />
                {isLoading && isQueryActive ? (
                  <ActivityIndicator size="small" color={colors.neutralInk} />
                ) : query.length > 0 ? (
                  <Pressable
                    onPress={handleClear}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel="Clear search text"
                  >
                    <View style={styles.clearCircle}>
                      <CloseIcon size={12} color={colors.neutralInk} strokeWidth={2.4} />
                    </View>
                  </Pressable>
                ) : null}
              </View>
            </View>

            {/* Unified Scrollable Content Area (NO nested card) */}
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {/* STATE B: Active Search — Live Place Suggestions */}
              {isQueryActive ? (
                <>
                  {isLoading && predictions.length === 0 ? (
                    <View style={styles.stateRow}>
                      <ActivityIndicator size="small" color={colors.neutralInk} />
                      <Text style={styles.stateRowText} maxFontSizeMultiplier={1.3}>
                        Searching locations…
                      </Text>
                    </View>
                  ) : null}

                  {!isLoading && isError ? (
                    <View style={styles.emptyBox}>
                      <View style={styles.emptyIconCircle}>
                        <AlertCircleIcon size={20} color={colors.neutralInk} strokeWidth={2} />
                      </View>
                      <Text style={styles.emptyTitle} maxFontSizeMultiplier={1.3}>
                        Couldn&apos;t load suggestions
                      </Text>
                      <Text style={styles.emptySubtitle} maxFontSizeMultiplier={1.3}>
                        Check your internet connection and try again.
                      </Text>
                    </View>
                  ) : null}

                  {!isLoading && !isError && predictions.length === 0 ? (
                    <View style={styles.emptyBox}>
                      <View style={styles.emptyIconCircle}>
                        <LocationOffIcon size={20} color={colors.neutralInkSecondary} strokeWidth={2} />
                      </View>
                      <Text style={styles.emptyTitle} maxFontSizeMultiplier={1.3}>
                        {isDegraded ? 'Search is limited right now' : 'No locations found'}
                      </Text>
                      <Text style={styles.emptySubtitle} maxFontSizeMultiplier={1.3}>
                        {isDegraded
                          ? 'Return to the map to place the pin manually, or search a wider area name.'
                          : 'Try searching for a nearby street, colony, or building.'}
                      </Text>
                    </View>
                  ) : null}

                  {predictions.map((item, index) => {
                    const isLast = index === predictions.length - 1;
                    const cityHint =
                      !item.approximate && item.secondary_text
                        ? splitCityHint(item.secondary_text)
                        : null;

                    return (
                      <Pressable
                        key={item.place_id || `${index}_${item.primary_text}`}
                        onPress={() => handlePickPrediction(item)}
                        style={({ pressed }) => [
                          styles.row,
                          pressed && styles.rowPressed,
                          !isLast && styles.rowDivider,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={`${item.primary_text}, ${item.secondary_text || ''}`}
                      >
                        <View style={styles.iconCircle}>
                          <LocationIcon size={17} color={colors.neutralInk} strokeWidth={2} />
                        </View>
                        <View style={styles.textCol}>
                          <View style={styles.titleRow}>
                            <Text
                              style={[styles.primaryText, styles.titleFlex]}
                              numberOfLines={1}
                              maxFontSizeMultiplier={1.3}
                            >
                              {renderHighlightedText(
                                item.primary_text,
                                cleanQuery,
                                styles.primaryText,
                                styles.primaryTextMatch
                              )}
                            </Text>
                            {cityHint?.city ? (
                              <Text style={styles.cityLabel} numberOfLines={1} maxFontSizeMultiplier={1.1}>
                                {cityHint.city}
                              </Text>
                            ) : item.approximate ? (
                              <Text style={styles.cityLabel} maxFontSizeMultiplier={1.1}>
                                Approx
                              </Text>
                            ) : null}
                          </View>
                          {Boolean(item.secondary_text) ? (
                            <Text
                              style={styles.secondaryText}
                              numberOfLines={2}
                              maxFontSizeMultiplier={1.3}
                            >
                              {cityHint?.city
                                ? cityHint.prefix || item.secondary_text
                                : item.secondary_text}
                            </Text>
                          ) : null}
                        </View>
                      </Pressable>
                    );
                  })}

                  {predictions.some((p) => p.source === 'google') ? (
                    <Text style={styles.attribution} maxFontSizeMultiplier={1.2}>
                      Powered by Google
                    </Text>
                  ) : isDegraded && predictions.length > 0 ? (
                    <Text style={styles.attribution} maxFontSizeMultiplier={1.2}>
                      Approximate results — adjust the map pin to your exact door.
                    </Text>
                  ) : null}
                </>
              ) : (
                /* STATE A: Empty Search — Saved Addresses & Recent Searches directly inside main sheet */
                <>
                  {hasSaved ? (
                    <View style={styles.section}>
                      <Text style={styles.sectionTitle} maxFontSizeMultiplier={1.3}>
                        Saved addresses
                      </Text>
                      {savedAddresses.map((address, index) => {
                        const displayLabel = address.custom_label?.trim() || address.label || 'Saved';
                        const isLast = index === savedAddresses.length - 1;
                        return (
                          <Pressable
                            key={`saved_${address.id}`}
                            onPress={() => handlePickSaved(address)}
                            style={({ pressed }) => [
                              styles.row,
                              pressed && styles.rowPressed,
                              !isLast && styles.rowDivider,
                            ]}
                            accessibilityRole="button"
                            accessibilityLabel={`${displayLabel}, ${address.address_line}`}
                          >
                            <View style={styles.iconCircle}>
                              <SavedAddressIcon label={displayLabel} color={colors.neutralInk} />
                            </View>
                            <View style={styles.textCol}>
                              <View style={styles.titleRow}>
                                <Text
                                  style={[styles.primaryText, styles.titleFlex]}
                                  numberOfLines={1}
                                  maxFontSizeMultiplier={1.3}
                                >
                                  {displayLabel}
                                </Text>
                                {Boolean(address.city) ? (
                                  <Text style={styles.cityLabel} numberOfLines={1} maxFontSizeMultiplier={1.1}>
                                    {address.city}
                                  </Text>
                                ) : null}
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
                  ) : null}

                  {hasRecents ? (
                    <View style={styles.section}>
                      <View style={styles.sectionHeaderRow}>
                        <Text style={styles.sectionTitle} maxFontSizeMultiplier={1.3}>
                          Recent searches
                        </Text>
                        <Pressable
                          onPress={onClearRecentSearches}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel="Clear recent searches"
                        >
                          <Text style={styles.clearAction} maxFontSizeMultiplier={1.2}>
                            Clear
                          </Text>
                        </Pressable>
                      </View>
                      {recentSearches.slice(0, 5).map((item, index) => {
                        const isLast = index === Math.min(recentSearches.length, 5) - 1;
                        return (
                          <Pressable
                            key={item.place_id || `recent_${index}_${item.primary_text}`}
                            onPress={() => handlePickPrediction(item)}
                            style={({ pressed }) => [
                              styles.row,
                              pressed && styles.rowPressed,
                              !isLast && styles.rowDivider,
                            ]}
                            accessibilityRole="button"
                            accessibilityLabel={`${item.primary_text}, ${item.secondary_text || ''}`}
                          >
                            <View style={styles.iconCircle}>
                              <HistoryIcon size={17} color={colors.neutralInkSecondary} strokeWidth={2} />
                            </View>
                            <View style={styles.textCol}>
                              <Text
                                style={styles.primaryText}
                                numberOfLines={1}
                                maxFontSizeMultiplier={1.3}
                              >
                                {item.primary_text}
                              </Text>
                              {Boolean(item.secondary_text) ? (
                                <Text
                                  style={styles.secondaryText}
                                  numberOfLines={1}
                                  maxFontSizeMultiplier={1.3}
                                >
                                  {item.secondary_text}
                                </Text>
                              ) : null}
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}

                  {!hasSaved && !hasRecents ? (
                    <View style={styles.emptyBox}>
                      <Text style={styles.emptyTitle} maxFontSizeMultiplier={1.3}>
                        Find your exact location
                      </Text>
                      <Text style={styles.emptySubtitle} maxFontSizeMultiplier={1.3}>
                        Type an area, street, or building name to see matching places.
                      </Text>
                    </View>
                  ) : null}
                </>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
};

const createStyles = ({ colors, isDark }: AppTheme) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.36)',
    },
    topPeek: {
      width: '100%',
    },
    sheetWrap: {
      flex: 1,
    },
    sheet: {
      flex: 1,
      backgroundColor: colors.neutralBg,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      overflow: 'hidden',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: -3 },
      shadowOpacity: isDark ? 0.4 : 0.1,
      shadowRadius: 12,
      elevation: 20,
    },
    handleWrap: {
      alignItems: 'center',
      paddingTop: 10,
      paddingBottom: 4,
    },
    handle: {
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.neutralInkTertiary,
      opacity: 0.45,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingTop: 4,
      paddingBottom: 10,
    },
    backBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerTitle: {
      fontFamily: fontFamily.jakarta.semiBold,
      fontSize: 17,
      lineHeight: 22,
      color: colors.neutralInk,
    },
    headerSpacer: {
      width: 40,
    },
    searchWrap: {
      paddingHorizontal: 20,
      paddingBottom: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    searchBox: {
      height: 48,
      borderRadius: radius.pill,
      backgroundColor: colors.neutralFill,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      gap: 10,
    },
    input: {
      flex: 1,
      fontFamily: fontFamily.jakarta.medium,
      fontSize: 15,
      color: colors.neutralInk,
      paddingVertical: 0,
    },
    clearCircle: {
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    scroll: {
      flex: 1,
    },
    scrollContent: {
      paddingBottom: 20,
    },
    section: {
      paddingTop: 18,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingRight: 20,
    },
    sectionTitle: {
      fontFamily: fontFamily.jakarta.semiBold,
      fontSize: 13,
      lineHeight: 18,
      color: colors.neutralInkSecondary,
      paddingHorizontal: 20,
      marginBottom: 4,
    },
    clearAction: {
      fontFamily: fontFamily.jakarta.medium,
      fontSize: 13,
      lineHeight: 18,
      color: colors.neutralInk,
      marginBottom: 4,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 20,
      paddingVertical: 14,
      gap: 14,
      minHeight: 60,
    },
    rowPressed: {
      backgroundColor: colors.neutralFill,
    },
    rowDivider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    iconCircle: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.neutralFill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    textCol: {
      flex: 1,
      justifyContent: 'center',
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    titleFlex: {
      flexShrink: 1,
    },
    primaryText: {
      fontFamily: fontFamily.jakarta.medium,
      fontSize: 15,
      lineHeight: 20,
      color: colors.neutralInk,
    },
    primaryTextMatch: {
      fontFamily: fontFamily.jakarta.bold,
      color: colors.neutralInk,
    },
    cityLabel: {
      fontFamily: fontFamily.jakarta.medium,
      fontSize: 12,
      lineHeight: 16,
      color: colors.neutralInkSecondary,
    },
    secondaryText: {
      fontFamily: fontFamily.jakarta.regular,
      fontSize: 13,
      lineHeight: 18,
      color: colors.neutralInkSecondary,
      marginTop: 2,
    },
    stateRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 20,
      paddingVertical: 20,
    },
    stateRowText: {
      fontFamily: fontFamily.jakarta.regular,
      fontSize: 14,
      color: colors.neutralInkSecondary,
    },
    emptyBox: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 32,
      paddingVertical: 44,
    },
    emptyIconCircle: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: colors.neutralFill,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 12,
    },
    emptyTitle: {
      fontFamily: fontFamily.jakarta.semiBold,
      fontSize: 15,
      lineHeight: 20,
      color: colors.neutralInk,
      textAlign: 'center',
    },
    emptySubtitle: {
      fontFamily: fontFamily.jakarta.regular,
      fontSize: 13,
      lineHeight: 18,
      color: colors.neutralInkSecondary,
      textAlign: 'center',
      marginTop: 6,
    },
    attribution: {
      fontFamily: fontFamily.jakarta.regular,
      fontSize: 11,
      lineHeight: 15,
      color: colors.neutralInkTertiary,
      textAlign: 'right',
      paddingHorizontal: 20,
      paddingTop: 12,
    },
  });
