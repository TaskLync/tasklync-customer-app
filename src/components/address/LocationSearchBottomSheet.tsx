import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeftIcon, CloseIcon, SearchIcon } from '../ui/Icon/icons';
import { AddressSearchResultsList } from './AddressSearchResultsList';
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
  biasCity: string | null;
  onClose: () => void;
  onSelectPrediction: (prediction: PlacePrediction) => void;
  onSelectSavedAddress: (address: Address) => void;
  onClearRecentSearches: () => void;
}

/**
 * Dedicated minimalist Location Search Bottom Sheet (Foodpanda / Uber / Grab UX).
 *
 * - Keeps the map screen clean and distraction-free until the customer taps the address area.
 * - Tracks Android keyboard height explicitly so suggestions remain cleanly scrollable above the
 *   keyboard across all Android versions (including edge-to-edge Android 15+).
 * - Reuses the existing `AddressSearchResultsList` and `usePlacesAutocomplete` state — zero duplication.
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
  biasCity,
  onClose,
  onSelectPrediction,
  onSelectSavedAddress,
  onClearRecentSearches,
}) => {
  const { colors, palette, isDark } = useAppTheme();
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
        {/* Dimmed top peek area — tap to return to map */}
        <Pressable
          style={[styles.topPeek, { height: Math.max(insets.top + 32, 60) }]}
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
                style={({ pressed }) => [styles.backBtn, pressed && styles.backBtnPressed]}
                accessibilityRole="button"
                accessibilityLabel="Close location search"
              >
                <ArrowLeftIcon size={20} color={colors.neutralInk} strokeWidth={2.3} />
              </Pressable>
              <Text style={styles.title} maxFontSizeMultiplier={1.3}>
                Search location
              </Text>
              <View style={styles.headerSpacer} />
            </View>

            {/* Prominent Rounded Search Input */}
            <View style={styles.inputRow}>
              <View style={styles.searchBox}>
                <SearchIcon size={18} color={colors.iconSecondary} strokeWidth={2.2} />
                <TextInput
                  ref={inputRef}
                  style={styles.input}
                  value={query}
                  onChangeText={onChangeQuery}
                  placeholder="Search for an area, street or building"
                  placeholderTextColor={palette.gray400}
                  keyboardAppearance={isDark ? 'dark' : 'light'}
                  autoCapitalize="words"
                  autoCorrect={false}
                  returnKeyType="search"
                  clearButtonMode="never"
                  maxFontSizeMultiplier={1.3}
                  accessibilityRole="search"
                  accessibilityLabel="Search for an area, street or building"
                />
                {isLoading ? (
                  <ActivityIndicator size="small" color={colors.primaryDark} />
                ) : query.length > 0 ? (
                  <Pressable
                    onPress={handleClear}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel="Clear search text"
                  >
                    <View style={styles.clearCircle}>
                      <CloseIcon size={12} color={colors.iconPrimary} strokeWidth={2.5} />
                    </View>
                  </Pressable>
                ) : null}
              </View>
            </View>

            {/* Live Suggestions / Saved Addresses / Recent Searches */}
            <View style={styles.resultsWrap}>
              <AddressSearchResultsList
                predictions={predictions}
                recentSearches={recentSearches}
                savedAddresses={savedAddresses}
                query={query}
                isLoading={isLoading}
                isError={isError}
                isDegraded={isDegraded}
                biasCity={biasCity}
                onSelectPrediction={handlePickPrediction}
                onSelectSavedAddress={handlePickSaved}
                onClearRecentSearches={onClearRecentSearches}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
};

const createStyles = ({ colors, palette, isDark }: AppTheme) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(15, 23, 42, 0.34)',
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
      shadowColor: palette.black,
      shadowOffset: { width: 0, height: -4 },
      shadowOpacity: 0.14,
      shadowRadius: 16,
      elevation: 24,
    },
    handleWrap: {
      alignItems: 'center',
      paddingTop: 10,
      paddingBottom: 6,
    },
    handle: {
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.neutralInkTertiary,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingTop: 4,
      paddingBottom: 12,
    },
    backBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    backBtnPressed: {
      backgroundColor: colors.neutralFill,
    },
    title: {
      fontFamily: fontFamily.jakarta.semiBold,
      fontSize: 17,
      lineHeight: 22,
      color: colors.neutralInk,
    },
    headerSpacer: {
      width: 40,
    },
    inputRow: {
      paddingHorizontal: 16,
      paddingBottom: 10,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : palette.gray100,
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
      backgroundColor: isDark ? colors.border : palette.gray200,
      alignItems: 'center',
      justifyContent: 'center',
    },
    resultsWrap: {
      flex: 1,
      paddingHorizontal: 12,
    },
  });
