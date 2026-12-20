import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { AlertCircleIcon, CheckIcon, EditIcon } from '../ui/Icon/icons';
import { Address, ReverseGeocodeResult } from '../../types/address.types';
import { composeAddressLine, type AddressDetailsInput } from '../../utils/addressDetails';
import { sanitizeAddressToken } from '../../utils/addressSelect';
import { findNearbySavedAddress } from '../../utils/address';
import { fontFamily, radius } from '../../design';
import { validateServiceArea, SERVICE_UNAVAILABLE_MESSAGE } from '../../config/serviceArea.config';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import { FloatingAddressInput } from './FloatingAddressInput';
import { showAlert } from '../feedback/AppAlert';

/** The single address field ("House no. & street") is stored in `street`. */
export const ADDRESS_INPUT_MAX = 100;

export interface AddressConfirmSheetProps {
  reverseGeocodeResult: ReverseGeocodeResult | null;
  isGeocoding: boolean;
  geocodingError?: string | null | undefined;
  /** Retry reverse geocoding for the current pin coordinates when lookup failed. */
  onRetryGeocode?: (() => void) | undefined;
  savedAddresses?: Address[] | undefined;
  currentAddressId?: string | null | undefined;
  isEditMode?: boolean | undefined;
  initialLabel?: string | undefined;
  /** House / street / block parts of the address being edited (or of a restored draft). */
  initialDetails?: AddressDetailsInput | undefined;
  /** Called on every edit (the screen keeps it as an unsaved draft). */
  onDetailsChange?: ((details: AddressDetailsInput, label: string) => void) | undefined;
  isSaving?: boolean | undefined;
  /** Resolve true ONLY once the backend confirmed the save. */
  onSaveAddress: (data: AddressConfirmPayload) => Promise<boolean> | boolean | void;
  onDeleteAddress?: (() => void) | undefined;
  /** Changes whenever the customer drags the map: the sheet steps out of the way. */
  collapseKey?: number | undefined;
  /** Height of the collapsed sheet (incl. safe area) so the screen can size the map above it. */
  onCollapsedHeightChange?: ((height: number) => void) | undefined;
  /** Opens the dedicated location-search bottom sheet when tapping the selected address area. */
  onOpenSearch?: (() => void) | undefined;
  /** Disable KeyboardAvoidingView when the top map search input owns the keyboard so the sheet stays anchored at the bottom. */
  disableKeyboardAvoid?: boolean | undefined;
  /** Called when the sheet's optional street input gains/loses focus so the parent can allow keyboard avoidance only then. */
  onStreetInputFocus?: (() => void) | undefined;
  onStreetInputBlur?: (() => void) | undefined;
}

export interface AddressConfirmPayload {
  label: string;
  custom_label?: string | undefined;
  address_line: string;
  city: string;
  country?: string | undefined;
  lat: number;
  lng: number;
  /**
   * Detail columns to write. Only what changed is included; an empty string clears a column
   * (user-service stores '' as NULL). Landmark / directions are never touched by this screen.
   */
  details: Partial<Record<keyof AddressDetailsInput, string>>;
  /** Geocoder text for this pin at confirm time (audit trail). */
  geocoded_address?: string | undefined;
}

const PRESET_LABELS = ['Home', 'Office', 'Other'] as const;
const SPRING = { damping: 24, stiffness: 260, mass: 0.8 };

const norm = (s: string | null | undefined) => (s ?? '').trim().replace(/\s+/g, ' ');

/** "House 12, Street 4, Block B" from the separate parts older addresses were saved with. */
export function joinStreetParts(d: Partial<AddressDetailsInput> | null | undefined): string {
  const out: string[] = [];
  for (const part of [d?.house_unit, d?.street, d?.block_phase].map(norm)) {
    if (part && !out.some((o) => o.toLowerCase().includes(part.toLowerCase()))) out.push(part);
  }
  return out.join(', ');
}

const PLUS_CODE_ONLY_RE = /^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}$/i;
const PLUS_CODE_LEADING_RE = /^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}[\s,]+/i;

function stripPlusCode(s: string | null | undefined): string {
  const t = norm(s);
  if (!t || PLUS_CODE_ONLY_RE.test(t)) return '';
  return t.replace(PLUS_CODE_LEADING_RE, '').trim();
}

/** Primary line ("Jinnah Hall A UAF" / "Street 4, Madina Town") + secondary line ("Jail Road, Faisalabad, Punjab"). */
function splitAddress(result: ReverseGeocodeResult): { primary: string; secondary: string } {
  if (result.source === 'coordinates') {
    return { primary: 'Pinned location', secondary: `${result.lat.toFixed(5)}, ${result.lng.toFixed(5)}` };
  }

  const explicitName = sanitizeAddressToken(stripPlusCode(result.name));
  const explicitStreet = sanitizeAddressToken(stripPlusCode(result.street));
  const explicitArea = sanitizeAddressToken(stripPlusCode(result.area));
  const explicitCity = sanitizeAddressToken(stripPlusCode(result.city));
  const explicitRegion = sanitizeAddressToken(stripPlusCode(result.region));

  if (explicitName) {
    const secondaryParts: string[] = [];
    for (const part of [explicitStreet, explicitArea, explicitCity, explicitRegion]) {
      if (!part) continue;
      if (part.toLowerCase() === explicitName.toLowerCase()) continue;
      if (secondaryParts.some((s) => s.toLowerCase() === part.toLowerCase())) continue;
      secondaryParts.push(part);
    }
    if (secondaryParts.length === 0) {
      const cleanedLine = stripPlusCode(result.address_line || result.formatted_address);
      for (const seg of cleanedLine.split(',').map((p) => sanitizeAddressToken(stripPlusCode(p)))) {
        if (!seg || seg.toLowerCase() === explicitName.toLowerCase()) continue;
        if (secondaryParts.some((s) => s.toLowerCase() === seg.toLowerCase())) continue;
        secondaryParts.push(seg);
      }
    }
    return { primary: explicitName, secondary: secondaryParts.join(', ') };
  }

  const cleanedLine = stripPlusCode(result.address_line || result.formatted_address);
  const parts = cleanedLine
    .split(',')
    .map((p) => sanitizeAddressToken(stripPlusCode(p)))
    .filter(Boolean);
  if (parts.length === 0) {
    return { primary: explicitCity || 'Pinned location', secondary: explicitRegion };
  }
  if (parts.length === 1) {
    const sec = [explicitCity && explicitCity.toLowerCase() !== parts[0]!.toLowerCase() ? explicitCity : '', explicitRegion]
      .filter(Boolean)
      .join(', ');
    return { primary: parts[0]!, secondary: sec };
  }
  const head = result.source === 'search' ? 1 : parts.length > 3 ? 2 : 1;
  const secondaryParts = parts.slice(head);
  if (explicitRegion && !secondaryParts.some((p) => p.toLowerCase() === explicitRegion.toLowerCase())) {
    secondaryParts.push(explicitRegion);
  }
  return { primary: parts.slice(0, head).join(', '), secondary: secondaryParts.join(', ') };
}

function sanitizeStreetCandidate(value: string | null | undefined, city?: string | null): string {
  const cleaned = sanitizeAddressToken(stripPlusCode(value)).slice(0, ADDRESS_INPUT_MAX);
  if (!cleaned || cleaned === 'Pinned location') return '';
  const normalizedCity = norm(city).toLowerCase();
  if (normalizedCity && cleaned.toLowerCase() === normalizedCity) return '';
  return cleaned;
}

export const AddressConfirmSheet: React.FC<AddressConfirmSheetProps> = ({
  reverseGeocodeResult,
  isGeocoding,
  geocodingError,
  onRetryGeocode,
  savedAddresses = [],
  currentAddressId,
  isEditMode = false,
  initialLabel = 'Home',
  initialDetails,
  onDetailsChange,
  isSaving = false,
  onSaveAddress,
  onDeleteAddress,
  collapseKey,
  onCollapsedHeightChange,
  onOpenSearch,
  disableKeyboardAvoid = false,
  onStreetInputFocus,
  onStreetInputBlur,
}) => {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 12) + 8;

  // ── Form: one address field + a label ──
  const initialInput = useMemo(() => sanitizeStreetCandidate(joinStreetParts(initialDetails)), [initialDetails]);
  const [houseStreet, setHouseStreet] = useState<string>(initialInput);
  const [label, setLabel] = useState<string>(initialLabel);
  const [saved, setSaved] = useState(false);
  // Track whether the user manually typed since the last location update so manual edits aren't clobbered.
  const inputTouchedRef = useRef(false);
  const lastAutofillKeyRef = useRef<string | null>(null);
  const inputRef = useRef<TextInput>(null);

  // Edit mode / draft: the address can arrive after mount (cold start) — apply it until the customer types.
  useEffect(() => {
    if (!inputTouchedRef.current && initialInput) {
      setHouseStreet(initialInput);
    }
  }, [initialInput]);
  useEffect(() => {
    setLabel(initialLabel);
  }, [initialLabel]);

  // Auto-prefill Street Name/Number whenever the pin moves to a new location.
  // Keep building/landmark `name` separate from `street`, sanitize garbage tokens like "No",
  // and clear stale text if the new location genuinely has no verified street.
  useEffect(() => {
    if (!reverseGeocodeResult || isGeocoding) return;
    if (reverseGeocodeResult.source === 'coordinates') return;

    const verifiedStreet = sanitizeStreetCandidate(reverseGeocodeResult.street, reverseGeocodeResult.city);
    const hasNamedPlace = !!sanitizeAddressToken(reverseGeocodeResult.name);
    // Only fall back to the first address segment for the street field when there is NO separate named building
    // (otherwise the building name stays in the heading, and Street Name/Number holds verified street or remains empty).
    const derivedFallback = hasNamedPlace
      ? ''
      : sanitizeStreetCandidate(splitAddress(reverseGeocodeResult).primary, reverseGeocodeResult.city);
    const candidate = verifiedStreet || derivedFallback;
    const coordKey = `${reverseGeocodeResult.lat.toFixed(5)}:${reverseGeocodeResult.lng.toFixed(5)}`;
    const key = `${coordKey}:${candidate}`;

    // First geocode received in Edit mode when a saved street already exists: keep the saved value.
    if (lastAutofillKeyRef.current === null && isEditMode && norm(initialInput)) {
      lastAutofillKeyRef.current = key;
      return;
    }

    if (lastAutofillKeyRef.current === key) return;
    const prevCoordKey = lastAutofillKeyRef.current ? lastAutofillKeyRef.current.split(':').slice(0, 2).join(':') : null;
    lastAutofillKeyRef.current = key;

    // Reset manual-edit guard and stale street value when the pin genuinely resolves to a new location.
    if (prevCoordKey !== coordKey || !inputTouchedRef.current) {
      inputTouchedRef.current = false;
      setHouseStreet(candidate);
      onDetailsChange?.(
        { house_unit: '', street: candidate, block_phase: '', area: '', landmark: '', instructions: '' },
        label
      );
    }
  }, [reverseGeocodeResult, isGeocoding, isEditMode, initialInput, label, onDetailsChange]);

  const labelOptions = useMemo(() => {
    const custom = !(PRESET_LABELS as readonly string[]).includes(initialLabel) && initialLabel.trim() ? [initialLabel] : [];
    return [...PRESET_LABELS.slice(0, 2), ...custom, 'Other'];
  }, [initialLabel]);

  const emitDraft = useCallback(
    (text: string, nextLabel: string) => {
      onDetailsChange?.(
        { house_unit: '', street: text, block_phase: '', area: '', landmark: '', instructions: '' },
        nextLabel
      );
    },
    [onDetailsChange]
  );

  const handleChangeText = (text: string) => {
    inputTouchedRef.current = true;
    setHouseStreet(text);
    emitDraft(text, label);
  };

  const handleSelectLabel = (next: string) => {
    setLabel(next);
    emitDraft(houseStreet, next);
  };

  // ── Drag between collapsed (address + Save) and expanded (+ label and address field) ──
  // Open expanded by default so Pinned location, Street Name/Number, and label chips are immediately visible.
  // Users can still drag down to collapse or drag the map to step the sheet out of the way.
  const progress = useSharedValue(1);
  const extraHeight = useSharedValue(0);
  const dragStart = useSharedValue(0);
  const [expanded, setExpanded] = useState<boolean>(true);

  const snapTo = useCallback(
    (to: 0 | 1) => {
      progress.value = withSpring(to, SPRING);
      setExpanded(to === 1);
      if (to === 0) Keyboard.dismiss();
    },
    [progress]
  );

  useEffect(() => {
    if (collapseKey === undefined || collapseKey === 0) return;
    if (inputRef.current?.isFocused()) return;
    snapTo(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collapseKey]);

  // JS-thread callback so the Gesture.Pan() worklet never captures `Keyboard` (`KeyboardImpl`),
  // which throws `Error: [Worklets] Cannot copy value of type KeyboardImpl` on Reanimated 4 / Worklets 0.10.
  const handlePanSettled = useCallback((to: 0 | 1) => {
    setExpanded(to === 1);
    if (to === 0) Keyboard.dismiss();
  }, []);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([-8, 8])
        .onStart(() => {
          dragStart.value = progress.value;
        })
        .onUpdate((e) => {
          const range = Math.max(extraHeight.value, 1);
          progress.value = Math.min(1, Math.max(0, dragStart.value - e.translationY / range));
        })
        .onEnd((e) => {
          const to: 0 | 1 = e.velocityY < -400 ? 1 : e.velocityY > 400 ? 0 : progress.value > 0.5 ? 1 : 0;
          progress.value = withSpring(to, SPRING);
          runOnJS(handlePanSettled)(to);
        }),
    [dragStart, extraHeight, handlePanSettled, progress]
  );

  const extraStyle = useAnimatedStyle(() => ({
    height: extraHeight.value > 0 ? progress.value * extraHeight.value : undefined,
    opacity: interpolate(progress.value, [0, 0.6, 1], [0, 0.4, 1], Extrapolation.CLAMP),
  }));

  const onExtraLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (h > 0 && Math.abs(h - extraHeight.value) > 0.5) extraHeight.value = h;
  };

  // Collapsed sheet = header (handle + address) + footer (Save). Both have fixed heights, so the map
  // above never jumps while the customer pans.
  const headerHRef = useRef(0);
  const footerHRef = useRef(0);
  const reportCollapsed = () => {
    if (headerHRef.current > 0 && footerHRef.current > 0) {
      onCollapsedHeightChange?.(Math.round(headerHRef.current + footerHRef.current));
    }
  };
  const onHeaderLayout = (e: LayoutChangeEvent) => {
    headerHRef.current = e.nativeEvent.layout.height;
    reportCollapsed();
  };
  const onFooterLayout = (e: LayoutChangeEvent) => {
    footerHRef.current = e.nativeEvent.layout.height;
    reportCollapsed();
  };

  // ── What the pin points at ──
  const hasPoint =
    !!reverseGeocodeResult && Number.isFinite(reverseGeocodeResult.lat) && Number.isFinite(reverseGeocodeResult.lng);
  const isServiceable = hasPoint ? validateServiceArea({ lat: reverseGeocodeResult!.lat, lng: reverseGeocodeResult!.lng }).isServiceable : true;
  const nearby = hasPoint
    ? findNearbySavedAddress(
        { lat: reverseGeocodeResult!.lat, lng: reverseGeocodeResult!.lng },
        savedAddresses.filter((a) => a && a.id !== currentAddressId),
        15
      )
    : null;
  const lines = reverseGeocodeResult ? splitAddress(reverseGeocodeResult) : null;
  const verifiedPlaceName = reverseGeocodeResult ? sanitizeAddressToken(reverseGeocodeResult.name) : '';
  const verifiedStreetName = reverseGeocodeResult ? sanitizeAddressToken(reverseGeocodeResult.street) : '';
  const isCityOnlyFallback =
    !!reverseGeocodeResult &&
    reverseGeocodeResult.source !== 'coordinates' &&
    reverseGeocodeResult.source !== 'search' &&
    !verifiedPlaceName &&
    !verifiedStreetName &&
    (reverseGeocodeResult.tier === 'city' ||
      (!!reverseGeocodeResult.city &&
        norm(lines?.primary).toLowerCase() === norm(reverseGeocodeResult.city).toLowerCase()));
  const attribution = null;

  const inputValue = sanitizeAddressToken(houseStreet);
  const inputTooLong = norm(houseStreet).length > ADDRESS_INPUT_MAX;
  const canSave = hasPoint && isServiceable && !isGeocoding && !isSaving && !saved && !inputTooLong;

  const handleSave = async () => {
    if (!canSave || !reverseGeocodeResult) return;
    Keyboard.dismiss();

    const geocodedLine = reverseGeocodeResult.source === 'coordinates' ? '' : reverseGeocodeResult.address_line;
    const area = sanitizeAddressToken(reverseGeocodeResult.area);
    const inputChanged = inputValue !== norm(initialInput);

    let details: AddressConfirmPayload['details'] = {};
    let lineParts: Partial<AddressDetailsInput>;
    if (!isEditMode) {
      details = {
        ...(inputValue ? { street: inputValue } : {}),
        ...(area ? { area } : {}),
        ...(verifiedPlaceName ? { landmark: verifiedPlaceName } : {}),
      };
      lineParts = details;
    } else if (inputChanged) {
      // One field replaces the old house / street / block parts.
      details = {
        street: inputValue,
        house_unit: '',
        block_phase: '',
        ...(verifiedPlaceName && !initialDetails?.landmark ? { landmark: verifiedPlaceName } : {}),
      };
      lineParts = {
        ...(inputValue ? { street: inputValue } : {}),
        ...(initialDetails?.area ? { area: initialDetails.area } : {}),
      };
    } else {
      lineParts = { ...initialDetails };
    }

    const baseLine =
      verifiedPlaceName && (!geocodedLine || !geocodedLine.toLowerCase().includes(verifiedPlaceName.toLowerCase()))
        ? [verifiedPlaceName, geocodedLine].filter(Boolean).join(', ')
        : geocodedLine;

    const finalLabel = label.trim() || 'Home';
    const confirmed = await onSaveAddress({
      label: finalLabel,
      custom_label: (PRESET_LABELS as readonly string[]).includes(finalLabel) ? undefined : finalLabel,
      address_line:
        composeAddressLine(lineParts, baseLine) ||
        verifiedPlaceName ||
        inputValue ||
        reverseGeocodeResult.city ||
        `${reverseGeocodeResult.lat.toFixed(5)}, ${reverseGeocodeResult.lng.toFixed(5)}`,
      city: reverseGeocodeResult.city || '',
      country: reverseGeocodeResult.country || undefined,
      lat: reverseGeocodeResult.lat,
      lng: reverseGeocodeResult.lng,
      details,
      geocoded_address: baseLine || undefined,
    });
    if (confirmed === true) setSaved(true);
  };

  const handleDelete = () => {
    if (!onDeleteAddress) return;
    showAlert('Delete address?', 'This saved address will be removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: onDeleteAddress },
    ]);
  };

  const saveLabel = saved ? 'Saved' : isEditMode ? 'Save changes' : 'Save address';

  const sheetContent = (
    <View style={styles.sheet}>
        {/* Header: handle + where the pin is (drag here to expand / collapse) */}
        <View onLayout={onHeaderLayout}>
          <GestureDetector gesture={pan}>
            <View collapsable={false}>
              <Pressable
                onPress={() => snapTo(expanded ? 0 : 1)}
                style={styles.handleArea}
                accessibilityRole="button"
                accessibilityLabel={expanded ? 'Hide address details' : 'Show address details'}
                hitSlop={8}
              >
                <View style={styles.handle} />
              </Pressable>

              <View style={styles.addressBlock} accessibilityLiveRegion="polite">
                {isGeocoding || !lines ? (
                  <View style={styles.loadingRow}>
                    {isGeocoding ? <ActivityIndicator size="small" color={colors.neutralInkSecondary} /> : null}
                    <Text style={styles.secondaryLine} numberOfLines={2} maxFontSizeMultiplier={1.3}>
                      {isGeocoding ? 'Finding the address…' : geocodingError || 'Move the map to place the pin'}
                    </Text>
                    {!isGeocoding && geocodingError && onRetryGeocode ? (
                      <Pressable
                        onPress={onRetryGeocode}
                        hitSlop={8}
                        style={({ pressed }) => [styles.changeBtn, pressed && { opacity: 0.75 }]}
                        accessibilityRole="button"
                        accessibilityLabel="Retry finding address"
                      >
                        <Text style={styles.changeBtnText} maxFontSizeMultiplier={1.2}>
                          Retry
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : (
                  <View style={styles.addressHeaderRow}>
                    <Pressable
                      onPress={onOpenSearch}
                      disabled={!onOpenSearch}
                      style={styles.addressCopyPress}
                      accessibilityRole={onOpenSearch ? 'button' : 'text'}
                      accessibilityLabel={onOpenSearch ? `${lines.primary}. Tap to search a different location` : lines.primary}
                    >
                      <Text style={styles.primaryLine} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                        {lines.primary}
                      </Text>
                      {lines.secondary ? (
                        <Text style={styles.secondaryLine} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                          {lines.secondary}
                        </Text>
                      ) : null}
                    </Pressable>
                    {onOpenSearch ? (
                      <Pressable
                        onPress={onOpenSearch}
                        hitSlop={8}
                        style={({ pressed }) => [styles.changeBtn, pressed && { opacity: 0.75 }]}
                        accessibilityRole="button"
                        accessibilityLabel="Search or change location"
                      >
                        <EditIcon size={13} color={colors.primaryDark} strokeWidth={2.2} />
                        <Text style={styles.changeBtnText} maxFontSizeMultiplier={1.2}>
                          Change
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                )}
                {!isServiceable ? (
                  <Text style={styles.errorLine} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                    {SERVICE_UNAVAILABLE_MESSAGE}
                  </Text>
                ) : nearby && !isGeocoding ? (
                  <Text style={styles.noteLine} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                    Already saved here as {nearby.label}
                  </Text>
                ) : (reverseGeocodeResult?.approximate || isCityOnlyFallback) && !isGeocoding ? (
                  <View style={styles.approxHintPill}>
                    <AlertCircleIcon size={13} color={colors.neutralInkSecondary} strokeWidth={2.2} />
                    <Text style={styles.approxHintText} numberOfLines={2} maxFontSizeMultiplier={1.3}>
                      {isCityOnlyFallback
                        ? 'City-level match — move the pin or search for your building'
                        : 'Approximate area — drag the map pin to your exact gate/street'}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          </GestureDetector>
        </View>

        {/* Expanded part: optional floating Street Name/Number input */}
        <Animated.View style={[styles.extraClip, extraStyle]} pointerEvents={expanded ? 'auto' : 'none'}>
          <View onLayout={onExtraLayout} style={styles.extra}>
            <FloatingAddressInput
              ref={inputRef}
              label="Street Name/Number (Optional)"
              value={houseStreet}
              placeholder={verifiedPlaceName && !houseStreet ? 'Street details unavailable' : undefined}
              placeholderTextColor={colors.neutralInkTertiary}
              onChangeText={handleChangeText}
              onFocus={() => {
                snapTo(1);
                onStreetInputFocus?.();
              }}
              onBlur={() => {
                onStreetInputBlur?.();
              }}
              hasError={inputTooLong}
              surfaceBackgroundColor={colors.neutralBg}
              maxLength={ADDRESS_INPUT_MAX + 20}
              autoCapitalize="words"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={handleSave}
              accessibilityLabel="Street Name/Number (Optional)"
              accessibilityHint="Optional. Helps the professional find your door"
              maxFontSizeMultiplier={1.3}
            />
            {inputTooLong ? (
              <Text style={styles.errorLine} maxFontSizeMultiplier={1.3}>
                Keep it under {ADDRESS_INPUT_MAX} characters
              </Text>
            ) : null}

            <View style={styles.labelRow} accessibilityRole="radiogroup" accessibilityLabel="Save as">
              {labelOptions.map((opt) => {
                const selected = label === opt;
                return (
                  <Pressable
                    key={opt}
                    onPress={() => handleSelectLabel(opt)}
                    style={[styles.labelChip, selected && styles.labelChipSelected]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                  >
                    <Text style={[styles.labelChipText, selected && styles.labelChipTextSelected]} maxFontSizeMultiplier={1.3}>
                      {opt}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {attribution ? (
              <Text style={styles.attribution} maxFontSizeMultiplier={1.2}>
                {attribution}
              </Text>
            ) : null}

            {isEditMode && onDeleteAddress ? (
              <Pressable onPress={handleDelete} style={styles.deleteButton} accessibilityRole="button" hitSlop={6}>
                <Text style={styles.deleteText} maxFontSizeMultiplier={1.3}>
                  Delete address
                </Text>
              </Pressable>
            ) : null}
            <View style={styles.extraBottomSpace} />
          </View>
        </Animated.View>

        {/* Footer: Save is reachable in every state */}
        <View onLayout={onFooterLayout} style={[styles.footer, { paddingBottom: bottomPad }]}>
          <SaveButton
            label={saveLabel}
            disabled={!canSave}
            busy={isSaving}
            done={saved}
            onPress={handleSave}
            styles={styles}
            spinnerColor={colors.buttonPrimaryText}
          />
        </View>
      </View>
  );

  // When disabled (default when top search owns the keyboard), render a plain View instead of
  // <KeyboardAvoidingView enabled={false}> so RN Android cannot retain stale keyboard frame/padding.
  if (disableKeyboardAvoid) {
    return (
      <View style={styles.keyboardContainer} pointerEvents="box-none">
        {sheetContent}
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior="padding"
      keyboardVerticalOffset={Platform.OS === 'ios' ? 10 : 0}
      style={styles.keyboardContainer}
      pointerEvents="box-none"
    >
      {sheetContent}
    </KeyboardAvoidingView>
  );
};

const SaveButton: React.FC<{
  label: string;
  disabled: boolean;
  busy: boolean;
  done: boolean;
  onPress: () => void;
  styles: ReturnType<typeof createStyles>;
  spinnerColor: string;
}> = ({ label, disabled, busy, done, onPress, styles, spinnerColor }) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    style={({ pressed }) => [styles.saveButton, disabled && !busy && !done && styles.saveButtonDisabled, pressed && styles.saveButtonPressed]}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled, busy }}
  >
    {busy ? (
      <ActivityIndicator size="small" color={spinnerColor} />
    ) : (
      <>
        {done ? <CheckIcon size={18} color={spinnerColor} strokeWidth={2.6} /> : null}
        <Text style={[styles.saveText, disabled && !done && styles.saveTextDisabled]} maxFontSizeMultiplier={1.3}>
          {label}
        </Text>
      </>
    )}
  </Pressable>
);

const createStyles = ({ colors }: AppTheme) =>
  StyleSheet.create({
    keyboardContainer: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 40,
    },
    sheet: {
      backgroundColor: colors.neutralBg,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: -2 },
      shadowOpacity: 0.08,
      shadowRadius: 12,
      elevation: 12,
    },
    handleArea: {
      alignItems: 'center',
      paddingTop: 8,
      paddingBottom: 10,
    },
    handle: {
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.neutralInkTertiary,
    },
    addressBlock: {
      paddingHorizontal: 20,
      paddingBottom: 12,
      height: 78,
      justifyContent: 'center',
    },
    loadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      minHeight: 44,
    },
    primaryLine: {
      fontFamily: fontFamily.jakarta.semiBold,
      fontSize: 17,
      lineHeight: 22,
      color: colors.neutralInk,
    },
    addressHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    addressCopyPress: {
      flex: 1,
    },
    changeBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radius.pill,
      backgroundColor: colors.neutralFill,
    },
    changeBtnText: {
      fontFamily: fontFamily.jakarta.semiBold,
      fontSize: 12,
      color: colors.primaryDark,
    },
    secondaryLine: {
      flexShrink: 1,
      marginTop: 2,
      fontFamily: fontFamily.jakarta.regular,
      fontSize: 14,
      lineHeight: 19,
      color: colors.neutralInkSecondary,
    },
    noteLine: {
      marginTop: 6,
      fontFamily: fontFamily.jakarta.medium,
      fontSize: 13,
      lineHeight: 17,
      color: colors.neutralInkSecondary,
    },
    errorLine: {
      marginTop: 6,
      fontFamily: fontFamily.jakarta.medium,
      fontSize: 13,
      lineHeight: 17,
      color: colors.textDanger,
    },
    approxHintPill: {
      marginTop: 8,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radius.sm,
      backgroundColor: colors.neutralFill,
    },
    approxHintText: {
      flex: 1,
      fontFamily: fontFamily.jakarta.medium,
      fontSize: 12,
      lineHeight: 16,
      color: colors.neutralInkSecondary,
    },
    extraClip: {
      overflow: 'hidden',
    },
    extra: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      paddingHorizontal: 20,
    },
    fieldLabel: {
      fontFamily: fontFamily.jakarta.medium,
      fontSize: 13,
      color: colors.neutralInkSecondary,
      marginBottom: 6,
    },
    input: {
      height: 50,
      borderRadius: radius.md,
      backgroundColor: colors.neutralFill,
      paddingHorizontal: 14,
      fontFamily: fontFamily.jakarta.medium,
      fontSize: 16,
      color: colors.neutralInk,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    inputError: {
      borderColor: colors.borderError,
    },
    labelRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 16,
    },
    labelChip: {
      height: 36,
      paddingHorizontal: 16,
      borderRadius: radius.pill,
      backgroundColor: colors.neutralFill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    labelChipSelected: {
      backgroundColor: colors.neutralInk,
    },
    labelChipText: {
      fontFamily: fontFamily.jakarta.medium,
      fontSize: 14,
      color: colors.neutralInk,
      textAlign: 'center',
      textAlignVertical: 'center',
      includeFontPadding: false,
    },
    labelChipTextSelected: {
      color: colors.neutralOnInk,
    },
    attribution: {
      marginTop: 10,
      fontFamily: fontFamily.jakarta.regular,
      fontSize: 11,
      color: colors.neutralInkSecondary,
    },
    footer: {
      paddingHorizontal: 20,
      paddingTop: 4,
    },
    extraBottomSpace: {
      height: 16,
    },
    saveButton: {
      height: 52,
      borderRadius: radius.md,
      backgroundColor: colors.buttonPrimary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    saveButtonPressed: {
      backgroundColor: colors.buttonPrimaryPressed,
    },
    saveButtonDisabled: {
      backgroundColor: colors.buttonPrimaryDisabled,
    },
    saveText: {
      fontFamily: fontFamily.jakarta.semiBold,
      fontSize: 16,
      color: colors.buttonPrimaryText,
      textAlign: 'center',
      textAlignVertical: 'center',
      includeFontPadding: false,
    },
    saveTextDisabled: {
      color: colors.buttonPrimaryDisabledText,
    },
    deleteButton: {
      alignSelf: 'flex-start',
      paddingVertical: 10,
      marginTop: 8,
    },
    deleteText: {
      fontFamily: fontFamily.jakarta.medium,
      fontSize: 14,
      color: colors.textDanger,
    },
  });
