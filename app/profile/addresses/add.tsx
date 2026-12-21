import { useState, useRef, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, Pressable, Keyboard, ActivityIndicator, Dimensions, Platform, StatusBar, BackHandler } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AddressPickerMap,
  AddressPickerMapRef,
  type RegionChangeMeta,
} from '../../../src/components/address/AddressPickerMap';
import { MapErrorBoundary } from '../../../src/components/address/MapErrorBoundary';
import { RouteErrorBoundary } from '../../../src/components/feedback/RouteErrorBoundary';

export { RouteErrorBoundary as ErrorBoundary };
import { InlineMapSearch } from '../../../src/components/address/InlineMapSearch';
import { UseMyLocationButton } from '../../../src/components/address/UseMyLocationButton';
import { AddressConfirmSheet, type AddressConfirmPayload } from '../../../src/components/address/AddressConfirmSheet';

import { useAddresses } from '../../../src/hooks/useAddresses';
import { useReverseGeocode } from '../../../src/hooks/useReverseGeocode';
import { usePlacesAutocomplete } from '../../../src/hooks/usePlacesAutocomplete';
import { useCurrentLocation } from '../../../src/hooks/useCurrentLocation';
import { useLocationStore, ADDRESS_DRAFT_MAX_AGE_MS } from '../../../src/store/location.store';
import { useBookingDraftStore } from '../../../src/store/bookingDraft.store';
import { useAuthStore } from '../../../src/store/auth.store';
import { useUIStore } from '../../../src/store/ui.store';
import { locationService } from '../../../src/services/location/location.service';
import { createRequestGate } from '../../../src/utils/requestGate';
import { pinShiftMeters, distanceM } from '../../../src/utils/locationConfidence';
import {
  deriveLocationSource,
  detailsFromAddress,
  PIN_ADJUST_THRESHOLD_M,
  type AddressDetailsInput,
  type PinOrigin,
} from '../../../src/utils/addressDetails';
import { toBookingAddress } from '../../../src/utils/activeAddress';
import {
  AREA_DELTA,
  CLOSE_DELTA,
  isUsableMapPoint,
  resolveInitialMapLocation,
  type InitialLocationSource,
} from '../../../src/utils/initialMapLocation';
import { trackLocationEvent } from '../../../src/services/location/locationTelemetry';

import { Address, PlacePrediction, NearbyPoi, MapRegion } from '../../../src/types/address.types';
import { discoverNearbyPois } from '../../../src/services/maps/places.service';
import type { VerifiedLocation } from '../../../src/types/location.types';
import { radius, shadows, fontFamily } from '../../../src/design';
import { validateServiceArea, SERVICE_UNAVAILABLE_MESSAGE } from '../../../src/config/serviceArea.config';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../../src/theme/useAppTheme';
import { ThemedStatusBar } from '../../../src/theme/ThemedStatusBar';
import { showAlert } from '../../../src/components/feedback/AppAlert';

/** How long the screen waits for saved addresses before opening on the next-best point. */
const SAVED_ADDRESSES_WAIT_MS = 1200;
/** Camera events within this window after a programmatic move are not the customer's doing. */
const PROGRAMMATIC_GRACE_MS = 1500;
/** Skip re-animating/re-geocoding Stage-2 GPS refinement when the shift from Stage-1 is negligible. */
const PROGRESSIVE_REFINE_MIN_MOVE_M = 12;
const PROGRESSIVE_REFINE_ACCURACY_IMPROVE_M = 10;
/** Collapsed sheet height before it is measured (handle + address + Save). */
const ESTIMATED_SHEET_HEIGHT = 170;
/** The map runs this far under the sheet's rounded top corners. */
const SHEET_OVERLAP = 20;

interface PinOriginState {
  origin: PinOrigin;
  /** Where GPS / search / the saved address put the pin (null for a manual pan). */
  point: { lat: number; lng: number } | null;
  /** GPS radius when the origin is a GPS fix. */
  accuracy: number | null;
  placeId: string | null;
}

type StartState =
  | { status: 'resolving' }
  | { status: 'none' }
  | { status: 'ready'; region: MapRegion; source: InitialLocationSource | 'search'; strong: boolean };

const PLUS_CODE_ONLY_RE = /^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}$/i;
const PLUS_CODE_LEADING_RE = /^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}[\s,]+/i;

function stripLeadingPlusCode(text: string | null | undefined): string {
  if (!text) return '';
  const trimmed = text.trim();
  if (PLUS_CODE_ONLY_RE.test(trimmed)) return '';
  return trimmed.replace(PLUS_CODE_LEADING_RE, '').trim();
}

/** Preserve the selected Google Places name when `formatted_address` omits it or starts with a Plus Code. */
function composeSelectedPlaceAddress(
  primaryText: string | null | undefined,
  formattedAddress: string | null | undefined
): string {
  const cleanName = stripLeadingPlusCode(primaryText);
  const cleanFormatted = stripLeadingPlusCode(formattedAddress);
  if (!cleanName) return cleanFormatted;
  if (!cleanFormatted) return cleanName;
  if (cleanFormatted.toLowerCase().includes(cleanName.toLowerCase())) return cleanFormatted;
  return `${cleanName}, ${cleanFormatted}`;
}

const regionAt = (lat: number, lng: number, delta: number): MapRegion => ({
  latitude: lat,
  longitude: lng,
  latitudeDelta: delta,
  longitudeDelta: delta,
});

/**
 * Add / Edit Address — map picker.
 *
 * - Opens on the customer's REAL location (see utils/initialMapLocation): the address being edited,
 *   an unsaved draft, their saved address, this session's GPS, or the last position on this phone.
 *   It never opens on an invented point; with no location at all it asks for location / search.
 * - Fixed centre pin with the map moving underneath: the pin, the address shown and the saved
 *   coordinates are always the same point.
 * - Minimal form: the address of the pin, one "House no. & street" field, a label, Save.
 * - Unsaved pin + details survive an app kill (restored for 30 minutes).
 */
export default function AddEditAddressScreen() {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    mode?: string;
    addressId?: string;
    returnToBooking?: string;
    /** 'true': arrived straight from onboarding location-permission — save redirects to Home. */
    fromOnboarding?: string;
    /** 'current': opened from "Use my current location" — start on the live GPS fix. */
    start?: string;
  }>();

  const isEditMode = params.mode === 'edit';
  const editingAddressId = params.addressId;
  const startAtCurrent = params.start === 'current';
  const fromOnboarding = params.fromOnboarding === 'true';

  const {
    addresses,
    isLoading: isAddressesLoading,
    addAddress,
    updateAddress,
    deleteAddress,
    isAdding,
    isUpdating,
  } = useAddresses();
  const { fetchLocation, acquireLocation, verifiedLocation, isFetching: isFetchingGPS, error: gpsError } =
    useCurrentLocation();
  const liveLocation = useLocationStore((s) => s.liveLocation);
  const permissionStatus = useLocationStore((s) => s.permissionStatus);
  const selectedAddress = useLocationStore((s) => s.selectedAddress);
  const setSelectedAddress = useLocationStore((s) => s.setSelectedAddress);
  const setCurrentCity = useLocationStore((s) => s.setCurrentCity);
  const setLastPickedCoords = useLocationStore((s) => s.setLastPickedCoords);
  const setAddressDraft = useLocationStore((s) => s.setAddressDraft);
  const setBookingAddress = useBookingDraftStore((s) => s.setAddress);

  // Unsaved draft from an interrupted session — read once.
  const [restoredDraft] = useState(() => {
    if (isEditMode || startAtCurrent) return null;
    const d = useLocationStore.getState().addressDraft;
    return d && Date.now() - d.at < ADDRESS_DRAFT_MAX_AGE_MS ? d : null;
  });

  const existingAddress: Address | undefined = isEditMode
    ? addresses.find((a) => a.id === editingAddressId)
    : undefined;

  const mapRef = useRef<AddressPickerMapRef | null>(null);
  const [start, setStart] = useState<StartState>({ status: 'resolving' });
  const startRef = useRef<StartState>(start);
  startRef.current = start;
  const [mapBanner, setMapBanner] = useState<string | null>(
    restoredDraft ? 'Restored your unsaved pin.' : null
  );
  const [sheetHeight, setSheetHeight] = useState<number>(ESTIMATED_SHEET_HEIGHT + Math.max(insets.bottom, 12));
  const [collapseKey, setCollapseKey] = useState(0);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [isSheetInputFocused, setIsSheetInputFocused] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [fullScreenHeight, setFullScreenHeight] = useState<number>(() => Dimensions.get('window').height);
  const [searchInputHeight, setSearchInputHeight] = useState(48);
  // Synchronous refs eliminate the Android race where onLayout(shrunk) fires BEFORE keyboardDidShow.
  const isSearchFocusedRef = useRef(false);
  const isSheetInputFocusedRef = useRef(false);
  const keyboardVisibleRef = useRef(false);
  const hasMeasuredFullHeightRef = useRef(false);
  const fullScreenWidthRef = useRef<number>(Dimensions.get('window').width);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (e) => {
      keyboardVisibleRef.current = true;
      setKeyboardHeight(e.endCoordinates?.height ?? 0);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      keyboardVisibleRef.current = false;
      isSearchFocusedRef.current = false;
      isSheetInputFocusedRef.current = false;
      setKeyboardHeight(0);
      setIsSearchFocused(false);
      setIsSheetInputFocused(false);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const {
    result: geocodeResult,
    isLoading: isGeocoding,
    errorMessage: geocodeError,
    triggerGeocode,
    fetchImmediately,
    setResult: setGeocodeResult,
  } = useReverseGeocode({ debounceMs: 280 });

  const {
    query,
    setQuery,
    predictions,
    isLoading: isSearching,
    isError: isSearchError,
    isDegraded: isSearchDegraded,
    recentSearches,
    selectPlace,
    reset: resetSearch,
  } = usePlacesAutocomplete(300);

  // Lazy, granular nearby POI discovery (only fetched while top search is focused with empty query).
  const [nearbyPois, setNearbyPois] = useState<NearbyPoi[]>([]);
  const [isNearbyLoading, setIsNearbyLoading] = useState(false);
  const nearbyAbortRef = useRef<AbortController | null>(null);
  const nearbyGateRef = useRef(createRequestGate());

  useEffect(() => {
    if (!isSearchFocused || query.trim().length > 0) {
      nearbyAbortRef.current?.abort();
      setIsNearbyLoading(false);
      return;
    }
    const anchor =
      useLocationStore.getState().lastPickedCoords ??
      (startRef.current.status === 'ready'
        ? { lat: startRef.current.region.latitude, lng: startRef.current.region.longitude }
        : null);
    if (!anchor) return;

    nearbyAbortRef.current?.abort();
    const controller = new AbortController();
    nearbyAbortRef.current = controller;
    const ticket = nearbyGateRef.current.next();
    setIsNearbyLoading(true);

    discoverNearbyPois(anchor.lat, anchor.lng, {
      radiusM: 250,
      category: 'all',
      signal: controller.signal,
    })
      .then((pois) => {
        if (!nearbyGateRef.current.isLatest(ticket)) return;
        setNearbyPois(pois);
      })
      .catch(() => {
        if (!nearbyGateRef.current.isLatest(ticket)) return;
        setNearbyPois([]);
      })
      .finally(() => {
        if (nearbyGateRef.current.isLatest(ticket)) setIsNearbyLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [isSearchFocused, query]);

  /** True once the customer moved the map / searched / pressed "my location" themselves. */
  const userInteractedRef = useRef<boolean>(Boolean(restoredDraft));
  const selectGateRef = useRef(createRequestGate());
  const isSubmittingRef = useRef(false);
  const pinOriginRef = useRef<PinOriginState>({ origin: 'map', point: null, accuracy: null, placeId: null });
  const draftDetailsRef = useRef<{ details?: AddressDetailsInput; label?: string }>({
    ...(restoredDraft?.details ? { details: restoredDraft.details } : {}),
    ...(restoredDraft?.label ? { label: restoredDraft.label } : {}),
  });
  const setPinOrigin = useCallback((next: PinOriginState) => {
    pinOriginRef.current = next;
  }, []);

  // Programmatic camera moves (opening, GPS, search pick) also fire region events; they are not the
  // customer picking a spot. Covers the map's own first region event as well.
  const programmaticUntilRef = useRef<number>(0);
  const markProgrammatic = useCallback((durationMs: number) => {
    programmaticUntilRef.current = Date.now() + durationMs + PROGRAMMATIC_GRACE_MS;
  }, []);
  const isUserGesture = useCallback(
    (meta?: RegionChangeMeta) =>
      meta?.isGesture === true || (meta?.isGesture === undefined && Date.now() > programmaticUntilRef.current),
    []
  );

  /** Open the map on `region` (or move it there if it is already open). */
  const showRegion = useCallback(
    (region: MapRegion, source: InitialLocationSource | 'search', strong: boolean, duration = 400) => {
      if (startRef.current.status === 'ready') {
        markProgrammatic(duration);
        mapRef.current?.animateToRegion(region, duration);
        setStart({ status: 'ready', region, source, strong: strong || startRef.current.strong });
      } else {
        // First mount: the map's initial region IS this point; its own first events are not gestures.
        markProgrammatic(1000);
        setStart({ status: 'ready', region, source, strong });
      }
      setLastPickedCoords({ lat: region.latitude, lng: region.longitude });
    },
    [markProgrammatic, setLastPickedCoords]
  );

  // ── 1. Decide where the map opens ──
  const [waitedForAddresses, setWaitedForAddresses] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setWaitedForAddresses(true), SAVED_ADDRESSES_WAIT_MS);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (start.status !== 'resolving') return;

    if (isEditMode) {
      if (!existingAddress) {
        // Wait for the saved addresses; if the address is gone, say so instead of opening anywhere.
        if (!isAddressesLoading) {
          setStart({ status: 'none' });
          showAlert('Address not found', 'This address may have been deleted.', [
            { text: 'OK', onPress: () => (router.canGoBack() ? router.back() : router.replace('/profile/addresses')) },
          ]);
        }
        return;
      }
    } else if (
      !fromOnboarding &&
      !restoredDraft &&
      !(startAtCurrent && liveLocation) &&
      !liveLocation &&
      !useLocationStore.getState().currentLocation &&
      isAddressesLoading &&
      !waitedForAddresses
    ) {
      return; // wait briefly only when we have no local location yet
    }

    const initial = resolveInitialMapLocation<Address>({
      editing: existingAddress ?? null,
      draft: restoredDraft,
      savedAddresses: isEditMode ? [] : addresses,
      activeAddressId: selectedAddress?.id ?? null,
      liveGps: liveLocation,
      lastKnown: useLocationStore.getState().currentLocation,
      preferLiveGps: startAtCurrent,
    });
    trackLocationEvent('address_map_start', { source: initial?.source ?? 'none', edit: isEditMode });

    if (!initial) {
      setStart({ status: 'none' });
      return;
    }

    showRegion(regionAt(initial.lat, initial.lng, initial.delta), initial.source, initial.strong, 0);

    if (initial.source === 'editing' && existingAddress) {
      setPinOrigin({ origin: 'saved', point: { lat: initial.lat, lng: initial.lng }, accuracy: null, placeId: existingAddress.place_id ?? null });
      // The saved text describes this exact point: preserve landmark/street/place_id without wiping them.
      setGeocodeResult({
        formatted_address: existingAddress.geocoded_address || existingAddress.address_line,
        address_line: existingAddress.geocoded_address || existingAddress.address_line,
        ...(existingAddress.landmark ? { name: existingAddress.landmark } : {}),
        ...(existingAddress.street ? { street: existingAddress.street } : {}),
        city: existingAddress.city || '',
        country: existingAddress.country || '',
        area: existingAddress.area,
        lat: existingAddress.lat,
        lng: existingAddress.lng,
        ...(existingAddress.place_id ? { place_id: existingAddress.place_id } : {}),
      });
      return;
    }
    if (initial.source === 'gps') {
      setPinOrigin({ origin: 'gps', point: { lat: initial.lat, lng: initial.lng }, accuracy: null, placeId: null });
    } else if (initial.source === 'saved') {
      setPinOrigin({ origin: 'saved', point: { lat: initial.lat, lng: initial.lng }, accuracy: null, placeId: null });
    } else {
      setPinOrigin({ origin: 'map', point: null, accuracy: null, placeId: null });
    }
    if (initial.source === 'last_known') {
      setMapBanner('Showing your last known location. Move the map so the pin is on your door.');
    }
    fetchImmediately(initial.lat, initial.lng);
  }, [
    start.status,
    isEditMode,
    startAtCurrent,
    fromOnboarding,
    existingAddress,
    isAddressesLoading,
    waitedForAddresses,
    restoredDraft,
    addresses,
    selectedAddress?.id,
    liveLocation,
    router,
    showRegion,
    setPinOrigin,
    setGeocodeResult,
    fetchImmediately,
  ]);

  // ── 2. A fresh GPS fix (silent: never prompts). It only moves the map when the opening point was
  // weak (old phone position / nothing) and the customer has not started picking a spot. ──
  useEffect(() => {
    if (isEditMode) return;
    let cancelled = false;
    (async () => {
      try {
        const state = await locationService.checkLocationState();
        if (cancelled || !state.granted || !state.servicesEnabled) return;
        const res = await locationService.acquireFreshGPSPosition({ mayShowUserSettingsDialog: false });
        if (cancelled) return;
        trackLocationEvent('location_acquire', {
          outcome: res.success ? 'ok' : res.error.code,
          accuracy_m: res.success ? res.location.accuracy : res.error.accuracy ?? null,
          precision: res.success ? res.precision ?? 'unknown' : state.precision,
        });
        const s = startRef.current;
        const mayMove = s.status === 'none' || (s.status === 'ready' && !s.strong && !userInteractedRef.current);
        if (!res.success) {
          const approx = res.error.approximateLocation;
          if (approx && mayMove && isUsableMapPoint(approx)) applyApproximate(approx);
          return;
        }
        const coords = { lat: res.location.lat, lng: res.location.lng };
        useLocationStore.getState().setLiveLocation(coords, {
          accuracy: res.location.accuracy,
          timestamp: res.location.timestamp,
        });
        if (!mayMove || !isUsableMapPoint(coords)) return;
        showRegion(regionAt(coords.lat, coords.lng, CLOSE_DELTA), 'gps', true);
        setPinOrigin({ origin: 'gps', point: coords, accuracy: res.location.accuracy, placeId: null });
        setMapBanner(null);
        fetchImmediately(coords.lat, coords.lng, { force: true, accuracyM: res.location.accuracy });
      } catch (err: any) {
        // A convenience: a failure must never take the screen down. Reported, not swallowed.
        if (cancelled) return;
        console.warn('[AddAddress] automatic location failed:', err?.message ?? err);
        trackLocationEvent('location_auto_failed', { reason: String(err?.code ?? err?.message ?? 'unknown').slice(0, 80) });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditMode]);

  useEffect(() => {
    return () => {
      setLastPickedCoords(null);
    };
  }, [setLastPickedCoords]);

  // Onboarding arrival race guard: if the map initially had no cached fix (`start.status === 'none'`)
  // and `startLocationBootstrap` lands `liveLocation` first, open the map on those coordinates immediately.
  useEffect(() => {
    if (!fromOnboarding || start.status !== 'none' || !liveLocation || userInteractedRef.current) return;
    if (!isUsableMapPoint(liveLocation)) return;
    showRegion(regionAt(liveLocation.lat, liveLocation.lng, CLOSE_DELTA), 'gps', true, 0);
    setPinOrigin({ origin: 'gps', point: liveLocation, accuracy: null, placeId: null });
    setMapBanner(null);
    fetchImmediately(liveLocation.lat, liveLocation.lng, { force: true });
  }, [fromOnboarding, start.status, liveLocation, showRegion, setPinOrigin, fetchImmediately]);

  // Hardware back during onboarding routes smoothly to Home instead of leaving the app stranded
  // (there is no previous auth screen because onboarding used router.replace).
  useEffect(() => {
    if (!fromOnboarding || Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isSearchFocusedRef.current || isSheetInputFocusedRef.current) {
        Keyboard.dismiss();
        isSearchFocusedRef.current = false;
        isSheetInputFocusedRef.current = false;
        setIsSearchFocused(false);
        setIsSheetInputFocused(false);
        return true;
      }
      router.replace('/(tabs)' as any);
      useUIStore.getState().showToast({
        type: 'success',
        title: `Welcome, ${useAuthStore.getState().user?.name || 'there'}! 👋`,
      });
      return true;
    });
    return () => sub.remove();
  }, [fromOnboarding, router]);

  /** A low-confidence fix: show the right area, never pre-place the pin as "you are here". */
  const applyApproximate = useCallback(
    (loc: VerifiedLocation) => {
      showRegion(regionAt(loc.lat, loc.lng, loc.accuracy > 500 ? 0.03 : AREA_DELTA), 'last_known', false, 450);
      setPinOrigin({ origin: 'map', point: null, accuracy: null, placeId: null });
      setMapBanner('Approximate location. Move the map so the pin is on your door.');
      fetchImmediately(loc.lat, loc.lng);
    },
    [fetchImmediately, setPinOrigin, showRegion]
  );

  const persistDraft = useCallback(
    (lat: number, lng: number) => {
      if (isEditMode) return;
      setAddressDraft({ lat, lng, at: Date.now(), ...draftDetailsRef.current });
    },
    [isEditMode, setAddressDraft]
  );

  const handleDetailsChange = useCallback(
    (details: AddressDetailsInput, label: string) => {
      draftDetailsRef.current = { details, label };
      const p = useLocationStore.getState().lastPickedCoords;
      if (p) persistDraft(p.lat, p.lng);
    },
    [persistDraft]
  );

  const handleRegionChange = useCallback(
    (_region: MapRegion, meta: RegionChangeMeta) => {
      if (!isUserGesture(meta)) return;
      userInteractedRef.current = true;
      Keyboard.dismiss();
      setIsSearchFocused(false);
      setCollapseKey((k) => k + 1); // the sheet steps out of the way while the customer pans
    },
    [isUserGesture]
  );

  const handleRegionChangeComplete = useCallback(
    (region: MapRegion, meta: RegionChangeMeta) => {
      if (
        !region ||
        !Number.isFinite(region.latitude) ||
        !Number.isFinite(region.longitude) ||
        (Math.abs(region.latitude) < 0.0001 && Math.abs(region.longitude) < 0.0001)
      ) {
        return;
      }
      if (isUserGesture(meta)) {
        userInteractedRef.current = true;
        setMapBanner(null);
      }
      setLastPickedCoords({ lat: region.latitude, lng: region.longitude });
      if (userInteractedRef.current) persistDraft(region.latitude, region.longitude);
      // Do not overwrite an explicitly selected Google Places result or a fresh GPS fix lookup
      // when a programmatic camera settle event fires right after moving the map.
      const origin = pinOriginRef.current;
      const isProgrammaticSettleNearOrigin =
        !isUserGesture(meta) &&
        (origin.origin === 'search' || origin.origin === 'gps') &&
        origin.point !== null &&
        distanceM(origin.point, { lat: region.latitude, lng: region.longitude }) < 25;
      if (isProgrammaticSettleNearOrigin) return;
      // The address always describes the point under the pin.
      triggerGeocode(region.latitude, region.longitude);
    },
    [isUserGesture, persistDraft, setLastPickedCoords, triggerGeocode]
  );

  const handleSelectPrediction = async (prediction: PlacePrediction) => {
    userInteractedRef.current = true;
    Keyboard.dismiss();
    const ticket = selectGateRef.current.next();
    const details = await selectPlace(prediction);
    if (!selectGateRef.current.isLatest(ticket)) return;
    if (!details) {
      showAlert("Couldn't find this address", 'Please place the pin on the map instead.');
      resetSearch();
      return;
    }
    if (!validateServiceArea({ lat: details.lat, lng: details.lng }).isServiceable) {
      showAlert('Outside service area', SERVICE_UNAVAILABLE_MESSAGE);
      resetSearch();
      return;
    }
    showRegion(regionAt(details.lat, details.lng, details.approximate ? 0.01 : CLOSE_DELTA), 'search', true);
    persistDraft(details.lat, details.lng);
    setPinOrigin({
      origin: details.approximate ? 'map' : 'search',
      point: { lat: details.lat, lng: details.lng },
      accuracy: null,
      placeId: details.source === 'google' ? details.place_id : null,
    });
    setMapBanner(details.approximate ? 'Approximate match. Move the map so the pin is on your door.' : null);
    const resolvedLine = composeSelectedPlaceAddress(
      prediction.primary_text,
      details.formatted_address || prediction.description
    );
    const cleanPrimaryName = stripLeadingPlusCode(prediction.primary_text);
    setGeocodeResult({
      formatted_address: resolvedLine,
      address_line: resolvedLine,
      ...(cleanPrimaryName && (!details.city || cleanPrimaryName.toLowerCase() !== details.city.trim().toLowerCase())
        ? { name: cleanPrimaryName }
        : {}),
      city: details.city || '',
      country: details.country || '',
      area: details.area,
      lat: details.lat,
      lng: details.lng,
      source: details.source === 'google' ? 'search' : 'native',
      tier: details.approximate ? 'locality' : 'place',
      approximate: details.approximate,
      ...(details.source === 'google' ? { place_id: details.place_id } : {}),
    });
    resetSearch();
    isSearchFocusedRef.current = false;
    setIsSearchFocused(false);
  };

  const handleSelectNearbyPoi = useCallback(
    (poi: NearbyPoi) => {
      userInteractedRef.current = true;
      Keyboard.dismiss();
      if (!validateServiceArea({ lat: poi.lat, lng: poi.lng }).isServiceable) {
        showAlert('Outside service area', SERVICE_UNAVAILABLE_MESSAGE);
        return;
      }
      const cleanName = stripLeadingPlusCode(poi.name);
      const cleanLine = composeSelectedPlaceAddress(cleanName, poi.formatted_address);
      showRegion(regionAt(poi.lat, poi.lng, CLOSE_DELTA), 'search', true);
      persistDraft(poi.lat, poi.lng);
      setPinOrigin({
        origin: 'search',
        point: { lat: poi.lat, lng: poi.lng },
        accuracy: null,
        placeId: poi.place_id,
      });
      setMapBanner(null);
      setGeocodeResult({
        formatted_address: cleanLine,
        address_line: cleanLine,
        ...(cleanName ? { name: cleanName } : {}),
        city: geocodeResult?.city || '',
        country: geocodeResult?.country || 'Pakistan',
        lat: poi.lat,
        lng: poi.lng,
        source: 'search',
        tier: 'place',
        confidence: 'high',
        place_id: poi.place_id,
      });
      resetSearch();
      isSearchFocusedRef.current = false;
      setIsSearchFocused(false);
    },
    [geocodeResult?.city, geocodeResult?.country, persistDraft, resetSearch, setGeocodeResult, setPinOrigin, showRegion]
  );

  const progressiveSeedRef = useRef<{ lat: number; lng: number; accuracy: number } | null>(null);

  /** Stage-1 progressive GPS: move camera and start reverse-geocoding immediately (< 50 ms) while fresh lock refines. */
  const handleGPSInitialLocation = useCallback(
    (coords: { lat: number; lng: number }, fix: VerifiedLocation) => {
      userInteractedRef.current = true;
      if (!validateServiceArea(coords).isServiceable) return;
      progressiveSeedRef.current = { lat: coords.lat, lng: coords.lng, accuracy: fix.accuracy };
      if (__DEV__) {
        console.info('[LocationPerf] STAGE1_PROGRESSIVE_SHOWN', {
          lat: Number(coords.lat.toFixed(6)),
          lng: Number(coords.lng.toFixed(6)),
          accuracy: fix.accuracy,
        });
      }
      fetchImmediately(coords.lat, coords.lng, { accuracyM: fix.accuracy });
      showRegion(regionAt(coords.lat, coords.lng, CLOSE_DELTA), 'gps', false, 240);
      persistDraft(coords.lat, coords.lng);
      setPinOrigin({ origin: 'gps', point: coords, accuracy: fix.accuracy, placeId: null });
      setMapBanner(null);
    },
    [fetchImmediately, persistDraft, setPinOrigin, showRegion]
  );

  /** "Use my current location" (floating button or the no-location screen). */
  const handleGPSLocationFound = (coords: { lat: number; lng: number }, fix?: VerifiedLocation) => {
    userInteractedRef.current = true; // explicit action: automatic GPS must not move the pin again
    if (!validateServiceArea(coords).isServiceable) {
      showAlert('Outside service area', SERVICE_UNAVAILABLE_MESSAGE);
      return;
    }
    const seed = progressiveSeedRef.current;
    progressiveSeedRef.current = null;
    // Prefer the synchronous fix passed directly from UseMyLocationButton — React state (`verifiedLocation`)
    // may still hold the previous fix or null in the same tick.
    const accuracy =
      typeof fix?.accuracy === 'number' && Number.isFinite(fix.accuracy)
        ? fix.accuracy
        : accuracyOfFix(coords);
    if (__DEV__) {
      console.info('[AddAddress] current_location_selected', {
        lat: Number(coords.lat.toFixed(6)),
        lng: Number(coords.lng.toFixed(6)),
        accuracy,
        timestamp: fix?.timestamp ?? null,
        hadStage1: Boolean(seed),
      });
    }
    // If Stage-1 already centred and geocoded nearly the same point with comparable accuracy, avoid
    // a redundant camera hop and duplicate reverse-geocode request.
    const movedFromSeed = seed ? distanceM(seed, coords) : Number.POSITIVE_INFINITY;
    const accuracyImproved =
      seed && accuracy !== null ? seed.accuracy - accuracy >= PROGRESSIVE_REFINE_ACCURACY_IMPROVE_M : true;
    const needsRefine = !seed || movedFromSeed >= PROGRESSIVE_REFINE_MIN_MOVE_M || accuracyImproved;

    setPinOrigin({ origin: 'gps', point: coords, accuracy, placeId: null });
    setMapBanner(null);
    if (needsRefine) {
      fetchImmediately(coords.lat, coords.lng, { force: true, accuracyM: accuracy });
      showRegion(regionAt(coords.lat, coords.lng, CLOSE_DELTA), 'gps', true, 300);
      persistDraft(coords.lat, coords.lng);
    } else if (startRef.current.status === 'ready') {
      // Promote seed state to strong without moving the camera.
      setStart({ ...startRef.current, strong: true });
    }
  };

  const handleRetryGeocode = useCallback(() => {
    const target =
      useLocationStore.getState().lastPickedCoords ??
      (startRef.current.status === 'ready'
        ? { lat: startRef.current.region.latitude, lng: startRef.current.region.longitude }
        : null);
    if (!target) return;
    fetchImmediately(target.lat, target.lng, { force: true, accuracyM: pinOriginRef.current.accuracy });
  }, [fetchImmediately]);

  function accuracyOfFix(coords: { lat: number; lng: number }): number | null {
    if (!verifiedLocation) return null;
    return distanceM(verifiedLocation, coords) < 1 ? verifiedLocation.accuracy : null;
  }

  const handleApproximateFromButton = (loc: VerifiedLocation) => {
    userInteractedRef.current = true;
    applyApproximate(loc);
  };

  // Save / Update — resolves true ONLY when the backend confirmed the save.
  const handleSaveAddress = async (payload: AddressConfirmPayload): Promise<boolean> => {
    if (!validateServiceArea({ lat: payload.lat, lng: payload.lng }).isServiceable) {
      showAlert('Outside service area', SERVICE_UNAVAILABLE_MESSAGE);
      return false;
    }
    // Double-tap guard (isSaving only flips after the next render).
    if (isSubmittingRef.current) return false;
    isSubmittingRef.current = true;

    const origin = pinOriginRef.current;
    const movedFromOrigin = origin.point ? distanceM(origin.point, payload) : null;
    // Editing without moving the pin keeps the saved point and its provenance exactly as they were.
    const keepSavedPoint =
      isEditMode && origin.origin === 'saved' && movedFromOrigin !== null && movedFromOrigin <= PIN_ADJUST_THRESHOLD_M;
    const locationSource = deriveLocationSource(origin.origin, movedFromOrigin);
    const shiftFromGps = pinShiftMeters(payload, liveLocation);
    const point = keepSavedPoint
      ? {}
      : {
          lat: payload.lat,
          lng: payload.lng,
          location_source: locationSource,
          ...(origin.origin === 'gps' && origin.accuracy !== null && locationSource === 'gps_confirmed'
            ? { gps_accuracy_m: origin.accuracy }
            : {}),
          ...(shiftFromGps !== null ? { pin_shift_m: shiftFromGps } : {}),
          ...(origin.placeId || geocodeResult?.place_id
            ? { place_id: origin.placeId ?? geocodeResult?.place_id }
            : {}),
          ...(payload.geocoded_address ? { geocoded_address: payload.geocoded_address } : {}),
          ...(payload.city ? { city: payload.city } : {}),
          ...(payload.country ? { country: payload.country } : {}),
        };

    try {
      let savedAddressObj: Address;

      if (isEditMode && editingAddressId) {
        const fields = {
          label: payload.label,
          custom_label: payload.custom_label,
          address_line: payload.address_line,
          ...payload.details,
          ...point,
        };
        const updated = await updateAddress({ id: editingAddressId, payload: fields });
        savedAddressObj = updated ?? {
          ...(existingAddress as Address),
          ...fields,
          id: editingAddressId,
          is_default: existingAddress?.is_default ?? false,
        };
        if (selectedAddress?.id === editingAddressId) {
          setSelectedAddress(savedAddressObj);
          setCurrentCity(savedAddressObj.city || payload.city);
        }
        // The booking draft holds its own COPY of the address: refresh it.
        if (useBookingDraftStore.getState().addressId === editingAddressId) {
          setBookingAddress(toBookingAddress(savedAddressObj));
        }
      } else {
        savedAddressObj = await addAddress({
          label: payload.label,
          custom_label: payload.custom_label,
          address_line: payload.address_line,
          city: payload.city,
          country: payload.country,
          lat: payload.lat,
          lng: payload.lng,
          ...payload.details,
          ...point,
          // The server makes the first address the default; the id is always the server's.
          is_default: addresses.length === 0,
        });
        if (params.returnToBooking === 'true') {
          setBookingAddress(toBookingAddress(savedAddressObj));
        }
        setSelectedAddress(savedAddressObj);
        setCurrentCity(savedAddressObj.city || payload.city);
      }

      trackLocationEvent('address_saved', {
        source: keepSavedPoint ? 'unchanged' : locationSource,
        accuracy_m: origin.accuracy,
        pin_shift_m: shiftFromGps,
        has_details: Object.keys(payload.details).length > 0,
        edit: isEditMode,
      });

      setLastPickedCoords(null);
      setAddressDraft(null);

      setTimeout(() => {
        if (fromOnboarding) {
          router.replace('/(tabs)' as any);
          useUIStore.getState().showToast({
            type: 'success',
            title: `Welcome, ${useAuthStore.getState().user?.name || 'there'}! 👋`,
          });
        } else if (router.canGoBack()) {
          router.back();
        } else {
          router.replace(params.returnToBooking === 'true' ? '/(tabs)' : '/profile/addresses');
        }
      }, 450);
      return true;
    } catch (err: any) {
      trackLocationEvent('address_save_failed', {
        reason: err?.isNetworkError ? 'network' : err?.isTimeout ? 'timeout' : String(err?.status ?? 'unknown'),
      });
      // The pin and the typed field stay exactly as they are (and in the persisted draft).
      showAlert(
        'Address not saved',
        err?.isNetworkError || err?.isTimeout
          ? "You're offline or the connection is slow. Your pin is kept. Tap Save again once you're back online."
          : err?.message || "Couldn't save the address. Your pin is kept, so you can try again."
      );
      return false;
    } finally {
      isSubmittingRef.current = false;
    }
  };

  const handleDeleteAddress = async () => {
    if (!editingAddressId) return;
    try {
      await deleteAddress(editingAddressId);
      setLastPickedCoords(null);
      if (router.canGoBack()) router.back();
      else router.replace('/profile/addresses');
    } catch (_err) {
      showAlert("Couldn't delete address", 'Please try again.');
    }
  };

  const isSaving = isAdding || isUpdating;
  const initialDetails = isEditMode
    ? existingAddress
      ? detailsFromAddress(existingAddress)
      : undefined
    : restoredDraft?.details;
  const mapBottom = Math.max(sheetHeight - SHEET_OVERLAP, 0);
  const topInset = Math.max(
    insets.top,
    Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 0
  );
  const effectiveKeyboardReserve =
    keyboardHeight > 0
      ? keyboardHeight
      : isSearchFocused && Platform.OS === 'android'
      ? Math.round(fullScreenHeight * 0.36)
      : 0;
  const maxResultsHeight = Math.max(
    120,
    fullScreenHeight - effectiveKeyboardReserve - topInset - 10 - searchInputHeight - 24
  );
  // Keep the map + bottom address sheet permanently anchored at fullScreenHeight (position: 'absolute')
  // so Android's windowSoftInputMode="resize" never lifts or relayouts the sheet on the UI thread when
  // the top search input opens the keyboard. Only allow normal bottom resizing when the user explicitly
  // focuses the bottom sheet's own optional street input.
  const stageStyle = isSheetInputFocused
    ? styles.stageFullFlex
    : [styles.stageLocked, { height: fullScreenHeight }];

  return (
    <View
      style={styles.container}
      onLayout={(e) => {
        const { height, width } = e.nativeEvent.layout;
        if (height <= 0) return;
        const canMeasure =
          !isSearchFocusedRef.current &&
          !keyboardVisibleRef.current &&
          !isSheetInputFocusedRef.current;
        const orientationChanged = Math.abs(width - fullScreenWidthRef.current) > 2;
        if (orientationChanged) {
          fullScreenWidthRef.current = width;
          if (canMeasure) {
            hasMeasuredFullHeightRef.current = true;
            setFullScreenHeight(height);
          } else {
            hasMeasuredFullHeightRef.current = false;
          }
          return;
        }
        // Accept the first true pre-keyboard container height unconditionally (handles Android 3-button
        // nav bars / edge-to-edge accurately); afterwards NEVER shrink while search/keyboard is active.
        if (canMeasure) {
          if (!hasMeasuredFullHeightRef.current) {
            hasMeasuredFullHeightRef.current = true;
            setFullScreenHeight(height);
          } else {
            setFullScreenHeight((prev) => (height >= prev - 4 ? height : prev));
          }
        }
      }}
    >
      <ThemedStatusBar />

      {/* Permanently absolute-anchored stage: map + GPS button + bottom address sheet */}
      <View
        style={stageStyle}
        pointerEvents={isSearchFocused ? 'none' : 'auto'}
      >
        {/* Map (only once we know a real point) */}
        {start.status === 'ready' ? (
          <View style={[styles.mapArea, { bottom: mapBottom }]}>
            <MapErrorBoundary>
              <AddressPickerMap
                ref={mapRef}
                initialRegion={start.region}
                onRegionChange={handleRegionChange}
                onRegionChangeComplete={handleRegionChangeComplete}
                showsUserLocation={permissionStatus === 'granted'}
                isGeocoding={isGeocoding || isFetchingGPS}
              />
            </MapErrorBoundary>
          </View>
        ) : start.status === 'resolving' ? (
          <View style={styles.placeholder} accessibilityLiveRegion="polite">
            <ActivityIndicator size="small" color={colors.neutralInkSecondary} />
            <Text style={styles.placeholderText} maxFontSizeMultiplier={1.3}>
              Finding your location…
            </Text>
          </View>
        ) : (
          <View style={[styles.placeholder, styles.noLocation, { paddingBottom: Math.max(insets.bottom, 16) + 24 }]}>
            <Text style={styles.noLocationTitle} maxFontSizeMultiplier={1.3}>
              Where should the professional come?
            </Text>
            <Text style={styles.noLocationText} maxFontSizeMultiplier={1.3}>
              Use your current location, or search for your area or street above.
            </Text>
            <View style={styles.noLocationAction}>
              <UseMyLocationButton
                variant="primary"
                onInitialLocation={handleGPSInitialLocation}
                onLocationFound={handleGPSLocationFound}
                onApproximateLocation={handleApproximateFromButton}
                acquireLocation={acquireLocation}
                fetchLocation={fetchLocation}
                isFetching={isFetchingGPS}
                error={gpsError}
              />
            </View>
          </View>
        )}

        {start.status === 'ready' && (
          <>
            <View style={[styles.floatingGPSContainer, { bottom: sheetHeight + 12 }]}>
              <UseMyLocationButton
                onInitialLocation={handleGPSInitialLocation}
                onLocationFound={handleGPSLocationFound}
                onApproximateLocation={handleApproximateFromButton}
                acquireLocation={acquireLocation}
                fetchLocation={fetchLocation}
                isFetching={isFetchingGPS}
                error={gpsError}
              />
            </View>

            <AddressConfirmSheet
              reverseGeocodeResult={geocodeResult}
              isGeocoding={isGeocoding || isFetchingGPS}
              geocodingError={geocodeError}
              onRetryGeocode={handleRetryGeocode}
              savedAddresses={addresses}
              currentAddressId={editingAddressId}
              isEditMode={isEditMode}
              initialLabel={existingAddress?.label || restoredDraft?.label || 'Home'}
              initialDetails={initialDetails}
              onDetailsChange={handleDetailsChange}
              isSaving={isSaving}
              onSaveAddress={handleSaveAddress}
              onDeleteAddress={isEditMode ? handleDeleteAddress : undefined}
              collapseKey={collapseKey}
              onCollapsedHeightChange={setSheetHeight}
              disableKeyboardAvoid={!isSheetInputFocused}
              onStreetInputFocus={() => {
                isSearchFocusedRef.current = false;
                setIsSearchFocused(false);
                isSheetInputFocusedRef.current = true;
                setIsSheetInputFocused(true);
              }}
              onStreetInputBlur={() => {
                isSheetInputFocusedRef.current = false;
                setIsSheetInputFocused(false);
              }}
            />
          </>
        )}
      </View>

      {/* Tap-outside backdrop while top search is active (closes keyboard & results without moving the pin) */}
      {isSearchFocused && (
        <Pressable
          style={styles.searchBackdrop}
          onPress={() => {
            Keyboard.dismiss();
            isSearchFocusedRef.current = false;
            setIsSearchFocused(false);
          }}
          accessibilityLabel="Dismiss search"
        />
      )}

      {/* Top: Direct inDrive-inspired search input strictly inside safe area insets */}
      <View
        style={[
          styles.topSafeArea,
          {
            paddingTop: topInset + 10,
            paddingLeft: Math.max(insets.left, 16),
            paddingRight: Math.max(insets.right, 16),
          },
        ]}
        pointerEvents="box-none"
      >
        <InlineMapSearch
          query={query}
          onChangeQuery={setQuery}
          onClearQuery={resetSearch}
          predictions={predictions}
          recentSearches={recentSearches}
          nearbyPois={nearbyPois}
          isNearbyLoading={isNearbyLoading}
          onSelectNearbyPoi={handleSelectNearbyPoi}
          isLoading={isSearching}
          isError={isSearchError}
          isDegraded={isSearchDegraded}
          isFocused={isSearchFocused}
          onFocus={() => {
            isSheetInputFocusedRef.current = false;
            setIsSheetInputFocused(false);
            isSearchFocusedRef.current = true;
            setIsSearchFocused(true);
          }}
          onBlur={() => {
            // Keep focused state cleared on keyboard hide; short delay lets result taps land first.
          }}
          onSelectPrediction={handleSelectPrediction}
          maxResultsHeight={maxResultsHeight}
          onInputLayout={setSearchInputHeight}
        />

        {Boolean(mapBanner) && !isSearchFocused && start.status === 'ready' && (
          <View style={styles.mapBanner} pointerEvents="none" accessibilityLiveRegion="polite">
            <Text style={styles.mapBannerText} maxFontSizeMultiplier={1.3}>
              {mapBanner}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

const createStyles = ({ colors }: AppTheme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.neutralBg,
      overflow: 'hidden',
    },
    stageFullFlex: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
    },
    stageLocked: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
    },
    searchBackdrop: {
      ...StyleSheet.absoluteFill,
      backgroundColor: 'rgba(0,0,0,0.08)',
      zIndex: 28,
    },
    mapArea: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
    },
    placeholder: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      backgroundColor: colors.neutralFill,
    },
    placeholderText: {
      fontFamily: fontFamily.jakarta.medium,
      fontSize: 14,
      color: colors.neutralInkSecondary,
    },
    noLocation: {
      justifyContent: 'flex-end',
      alignItems: 'stretch',
      paddingHorizontal: 24,
      backgroundColor: colors.neutralBg,
      gap: 0,
    },
    noLocationTitle: {
      fontFamily: fontFamily.jakarta.bold,
      fontSize: 22,
      lineHeight: 28,
      color: colors.neutralInk,
    },
    noLocationText: {
      marginTop: 8,
      fontFamily: fontFamily.jakarta.regular,
      fontSize: 15,
      lineHeight: 21,
      color: colors.neutralInkSecondary,
    },
    noLocationAction: {
      marginTop: 24,
    },
    topSafeArea: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      zIndex: 50,
      elevation: 50,
    },
    topBarRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    backButton: {
      width: 44,
      height: 44,
      borderRadius: radius.circle,
      backgroundColor: colors.neutralBg,
      alignItems: 'center',
      justifyContent: 'center',
      ...shadows.sm,
    },
    backButtonPressed: {
      backgroundColor: colors.neutralFillPressed,
    },
    searchWrap: {
      flex: 1,
    },
    searchResultsContainer: {
      marginTop: 6,
      paddingHorizontal: 2,
      zIndex: 40,
      elevation: 40,
    },
    mapBanner: {
      alignSelf: 'center',
      marginTop: 10,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: radius.pill,
      backgroundColor: colors.neutralInk,
      maxWidth: '100%',
    },
    mapBannerText: {
      fontFamily: fontFamily.jakarta.medium,
      fontSize: 13,
      lineHeight: 17,
      color: colors.neutralOnInk,
      textAlign: 'center',
    },
    floatingGPSContainer: {
      position: 'absolute',
      right: 16,
      zIndex: 25,
    },
  });
