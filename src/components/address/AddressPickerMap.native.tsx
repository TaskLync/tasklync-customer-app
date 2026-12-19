import {
  forwardRef,
  useImperativeHandle,
  useRef,
  useState,
  useCallback,
  useEffect,
} from 'react';
import {
  View,
  Text,
  StyleSheet,
  Platform,
  Pressable,
  AccessibilityInfo,
  ActivityIndicator,
  InteractionManager,
} from 'react-native';
import { createMMKV } from 'react-native-mmkv';
import MapView, { PROVIDER_GOOGLE, PROVIDER_DEFAULT } from 'react-native-maps';
import Constants from 'expo-constants';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { LocationOffIcon } from '../ui/Icon/icons';
import { MapRegion } from '../../types/address.types';
import { DARK_MAP_STYLE, LIGHT_MAP_STYLE } from '../../design/mapStyles';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import { fontFamily } from '../../design';
import { trackLocationEvent } from '../../services/location/locationTelemetry';
import { nativeMapAvailability } from '../../utils/mapsAvailability';
import { createMapCrashGuard } from '../../utils/mapCrashGuard';

const guardStorage = createMMKV({ id: 'tasklync_map_crash_guard' });
const mapCrashGuard = createMapCrashGuard({
  getString: (k) => guardStorage.getString(k),
  set: (k, v) => guardStorage.set(k, v),
  remove: (k) => {
    guardStorage.remove(k);
  },
});

export interface AddressPickerMapRef {
  animateToRegion: (region: MapRegion, duration?: number) => void;
  getMapRef: () => MapView | null;
}

/** Whether a camera move came from the customer's finger (false/undefined for programmatic moves). */
export interface RegionChangeMeta {
  isGesture?: boolean | undefined;
}

export interface AddressPickerMapProps {
  /**
   * Where the map opens. Required: the picker never invents a starting point (the old default was
   * the Faisalabad Clock Tower). The screen mounts the map only once it knows a real point.
   */
  initialRegion: MapRegion;
  onRegionChange?: ((region: MapRegion, meta: RegionChangeMeta) => void) | undefined;
  onRegionChangeComplete: (region: MapRegion, meta: RegionChangeMeta) => void;
  /**
   * Show the platform "you are here" dot (with its accuracy circle) so the customer can see how
   * far the pin is from their real position. Only when location permission is granted.
   */
  showsUserLocation?: boolean | undefined;
  /** True while reverse-geocoding the point under the pin (shows live status in pin tooltip). */
  isGeocoding?: boolean | undefined;
}

/**
 * Decided once per app launch from the config baked into this build. Without a Google Maps key the
 * Android Maps SDK crashes the whole app natively when a MapView is created ("API key not found"),
 * so the map is not mounted at all in that case (see utils/mapsAvailability).
 */
const MAP_AVAILABILITY = nativeMapAvailability(
  Platform.OS,
  Constants.expoConfig?.extra?.googleMapsKey || Constants.expoConfig?.android?.config?.googleMaps?.apiKey
);
let reportedUnavailable = false;
/** No tiles after this long usually means no connectivity / key or billing problem. */
const MAP_LOAD_TIMEOUT_MS = 12_000;

function isValidRegion(region: MapRegion | null | undefined): region is MapRegion {
  return (
    !!region &&
    typeof region.latitude === 'number' &&
    typeof region.longitude === 'number' &&
    typeof region.latitudeDelta === 'number' &&
    typeof region.longitudeDelta === 'number' &&
    Number.isFinite(region.latitude) &&
    Number.isFinite(region.longitude) &&
    Number.isFinite(region.latitudeDelta) &&
    Number.isFinite(region.longitudeDelta) &&
    region.latitude >= -90 &&
    region.latitude <= 90 &&
    region.longitude >= -180 &&
    region.longitude <= 180 &&
    region.latitudeDelta > 0 &&
    region.longitudeDelta > 0
  );
}

export const AddressPickerMap = forwardRef<AddressPickerMapRef, AddressPickerMapProps>(
  (
    {
      initialRegion,
      onRegionChange,
      onRegionChangeComplete,
      showsUserLocation = false,
      isGeocoding = false,
    },
    ref
  ) => {
    const { colors, isDark } = useAppTheme();
    const styles = useThemedStyles(createStyles);
    const mapRef = useRef<MapView | null>(null);
    const isMapReadyRef = useRef<boolean>(false);
    const [isMapReady, setIsMapReady] = useState(false);
    // Defer native MapView creation until after the navigation/Modal transition finishes.
    // On Android Fabric, mounting a SurfaceView/GoogleMap mid-transition while a Modal is still
    // dismissing can trigger a native WindowManager / SurfaceMountingManager crash.
    const [canMountMap, setCanMountMap] = useState(false);
    useEffect(() => {
      let cancelled = false;
      const task = InteractionManager.runAfterInteractions(() => {
        if (!cancelled) setCanMountMap(true);
      });
      return () => {
        cancelled = true;
        task.cancel();
      };
    }, []);
    // Crash-loop breaker (release builds only): if the previous attempt to open the native map never
    // reached onMapReady, the process died inside the Maps SDK. Don't walk into the same crash again
    // on every tap; record it and let the customer retry explicitly. Never swallows a JS error.
    const [safeMode, setSafeMode] = useState<boolean>(() => {
      if (__DEV__ || !MAP_AVAILABILITY.available) return false;
      const res = mapCrashGuard.begin();
      if (res.safeMode) {
        trackLocationEvent('map_native_crash_suspected', { count: res.suspectedCrashes });
      }
      return res.safeMode;
    });
    const handleRetryMap = useCallback(() => {
      mapCrashGuard.retry();
      setSafeMode(false);
    }, []);
    const [tilesFailed, setTilesFailed] = useState(false);
    const loadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Tiles never loading must be explained, not shown as a blank map. The pin, search and "use my
    // location" keep working; the overlay disappears as soon as the map renders.
    useEffect(() => {
      if (!MAP_AVAILABILITY.available) {
        // Never silent: this is a build/configuration fault, reported once per launch.
        if (!reportedUnavailable) {
          reportedUnavailable = true;
          console.error(
            '[AddressPickerMap] Google Maps API key is missing from this Android build; the map is disabled to avoid a native crash. ' +
              'Set GOOGLE_MAPS_KEY as an EAS environment variable and rebuild.'
          );
          trackLocationEvent('map_unavailable', { reason: MAP_AVAILABILITY.reason });
        }
        return;
      }
      loadTimerRef.current = setTimeout(() => {
        if (isMountedRef.current) {
          setTilesFailed(true);
          trackLocationEvent('map_load_timeout', { ms: MAP_LOAD_TIMEOUT_MS });
        }
      }, MAP_LOAD_TIMEOUT_MS);
      return () => {
        if (loadTimerRef.current) clearTimeout(loadTimerRef.current);
      };
    }, []);

    const handleMapLoaded = useCallback(() => {
      if (loadTimerRef.current) clearTimeout(loadTimerRef.current);
      setTilesFailed(false);
    }, []);
    const pendingAnimateRegionRef = useRef<{ region: MapRegion; duration: number } | null>(null);
    const isDraggingRef = useRef<boolean>(false);
    const [isDragging, setIsDragging] = useState(false);
    const isMountedRef = useRef<boolean>(true);
    const [reduceMotion, setReduceMotion] = useState(false);

    // Reanimated values for Uber/Ola-style pin lift, bounce, shadow, dot & landing ripple
    const pinTranslateY = useSharedValue(0);
    const pinScale = useSharedValue(1);
    const innerDotScale = useSharedValue(1);
    const shadowScale = useSharedValue(1);
    const shadowOpacity = useSharedValue(0.28);
    const rippleScale = useSharedValue(0.5);
    const rippleOpacity = useSharedValue(0);
    const tooltipOpacity = useSharedValue(1);
    const tooltipTranslateY = useSharedValue(0);

    useEffect(() => {
      isMountedRef.current = true;
      let isLocalMounted = true;
      AccessibilityInfo.isReduceMotionEnabled()
        .then((enabled) => {
          if (isLocalMounted) setReduceMotion(enabled);
        })
        .catch(() => {
          if (isLocalMounted) setReduceMotion(false);
        });

      return () => {
        isMountedRef.current = false;
        isLocalMounted = false;
      };
    }, []);

    const handleMapReady = useCallback(() => {
      isMapReadyRef.current = true;
      if (!__DEV__) mapCrashGuard.markReady();
      setIsMapReady(true);
      if (pendingAnimateRegionRef.current && mapRef.current) {
        const { region, duration } = pendingAnimateRegionRef.current;
        pendingAnimateRegionRef.current = null;
        try {
          mapRef.current.animateToRegion(region, duration);
        } catch (_e) {
          // Guard against race conditions
        }
      }
    }, []);

    useImperativeHandle(ref, () => ({
      animateToRegion: (region: MapRegion, duration = 400) => {
        if (isValidRegion(region)) {
          if (!MAP_AVAILABILITY.available) return;
          // Clamp duration > 0 to avoid Android Maps SDK native animation crashes when duration=0.
          const safeDuration = Math.max(50, Math.round(duration));
          if (!isMapReadyRef.current) {
            pendingAnimateRegionRef.current = { region, duration: safeDuration };
            return;
          }
          try {
            mapRef.current?.animateToRegion(region, safeDuration);
          } catch (_e) {
            // Guard against native view detach races
          }
        }
      },
      getMapRef: () => mapRef.current,
    }));

    const handleRegionChange = useCallback(
      (region: MapRegion, details?: RegionChangeMeta) => {
        if (!isMountedRef.current) return;
        if (!isDraggingRef.current) {
          isDraggingRef.current = true;
          setIsDragging(true);
          if (reduceMotion) {
            pinTranslateY.value = -10;
            pinScale.value = 1.04;
            innerDotScale.value = 0.8;
            shadowScale.value = 0.55;
            shadowOpacity.value = 0.14;
            tooltipOpacity.value = 0.9;
            tooltipTranslateY.value = -4;
          } else {
            pinTranslateY.value = withTiming(-16, { duration: 150, easing: Easing.out(Easing.cubic) });
            pinScale.value = withTiming(1.06, { duration: 150, easing: Easing.out(Easing.cubic) });
            innerDotScale.value = withTiming(0.75, { duration: 150 });
            shadowScale.value = withTiming(0.55, { duration: 150 });
            shadowOpacity.value = withTiming(0.14, { duration: 150 });
            tooltipOpacity.value = withTiming(0.88, { duration: 120 });
            tooltipTranslateY.value = withTiming(-5, { duration: 150, easing: Easing.out(Easing.cubic) });
          }
        }
        if (
          onRegionChange &&
          typeof region?.latitude === 'number' &&
          !isNaN(region.latitude) &&
          typeof region?.longitude === 'number' &&
          !isNaN(region.longitude)
        ) {
          onRegionChange(region, { isGesture: details?.isGesture });
        }
      },
      [
        innerDotScale,
        onRegionChange,
        pinScale,
        pinTranslateY,
        reduceMotion,
        shadowOpacity,
        shadowScale,
        tooltipOpacity,
        tooltipTranslateY,
      ]
    );

    const handleRegionChangeComplete = useCallback(
      (region: MapRegion, details?: RegionChangeMeta) => {
        if (!isMountedRef.current) return;
        isDraggingRef.current = false;
        setIsDragging(false);
        if (reduceMotion) {
          pinTranslateY.value = 0;
          pinScale.value = 1.0;
          innerDotScale.value = 1.0;
          shadowScale.value = 1.0;
          shadowOpacity.value = 0.28;
          tooltipOpacity.value = 1;
          tooltipTranslateY.value = 0;
        } else {
          // Signature tactile spring landing bounce + subtle expanding ground ripple
          pinTranslateY.value = withSpring(0, { damping: 14, stiffness: 320, mass: 0.7 });
          pinScale.value = withSpring(1.0, { damping: 14, stiffness: 320, mass: 0.7 });
          innerDotScale.value = withSpring(1.0, { damping: 14, stiffness: 320 });
          shadowScale.value = withSpring(1.0, { damping: 14, stiffness: 320 });
          shadowOpacity.value = withTiming(0.28, { duration: 180 });
          tooltipOpacity.value = withTiming(1, { duration: 160 });
          tooltipTranslateY.value = withSpring(0, { damping: 16, stiffness: 300 });
          // Ground ripple ring pulse
          rippleScale.value = 0.45;
          rippleOpacity.value = 0.55;
          rippleScale.value = withTiming(2.8, { duration: 600, easing: Easing.out(Easing.cubic) });
          rippleOpacity.value = withTiming(0, { duration: 600, easing: Easing.out(Easing.cubic) });
        }
        if (
          typeof region?.latitude === 'number' &&
          !isNaN(region.latitude) &&
          typeof region?.longitude === 'number' &&
          !isNaN(region.longitude) &&
          (Math.abs(region.latitude) > 0.0001 || Math.abs(region.longitude) > 0.0001)
        ) {
          onRegionChangeComplete(region, { isGesture: details?.isGesture });
        }
      },
      [
        innerDotScale,
        onRegionChangeComplete,
        pinScale,
        pinTranslateY,
        reduceMotion,
        rippleOpacity,
        rippleScale,
        shadowOpacity,
        shadowScale,
        tooltipOpacity,
        tooltipTranslateY,
      ]
    );

    const pinAnimatedStyle = useAnimatedStyle(() => ({
      transform: [
        { translateY: pinTranslateY.value },
        { scale: pinScale.value },
      ],
    }));

    const innerDotAnimatedStyle = useAnimatedStyle(() => ({
      transform: [{ scale: innerDotScale.value }],
    }));

    const shadowAnimatedStyle = useAnimatedStyle(() => ({
      transform: [{ scale: shadowScale.value }],
      opacity: shadowOpacity.value,
    }));

    const rippleAnimatedStyle = useAnimatedStyle(() => ({
      transform: [{ scale: rippleScale.value }],
      opacity: rippleOpacity.value,
    }));

    const tooltipAnimatedStyle = useAnimatedStyle(() => ({
      opacity: tooltipOpacity.value,
      transform: [{ translateY: tooltipTranslateY.value }],
    }));

    if (safeMode) {
      return (
        <View style={[styles.container, styles.unavailable]} accessibilityLiveRegion="polite">
          <View style={styles.unavailableIcon}>
            <LocationOffIcon size={28} color={colors.iconSecondary} strokeWidth={2} />
          </View>
          <Text style={styles.unavailableTitle} maxFontSizeMultiplier={1.3}>
            The map didn&apos;t start last time
          </Text>
          <Text style={styles.unavailableText} maxFontSizeMultiplier={1.3}>
            You can still search for your area above or tap &quot;Use my location&quot; and save your address. Or try the map again.
          </Text>
          <Pressable
            onPress={handleRetryMap}
            style={({ pressed }) => [styles.retryBtn, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
            accessibilityLabel="Try the map again"
          >
            <Text style={styles.retryBtnText} maxFontSizeMultiplier={1.3}>
              Try map again
            </Text>
          </Pressable>
        </View>
      );
    }

    if (!MAP_AVAILABILITY.available || !isValidRegion(initialRegion)) {
      // The screen stays fully usable: search and "Use my location" still set the address.
      return (
        <View style={[styles.container, styles.unavailable]} accessibilityLiveRegion="polite">
          <View style={styles.unavailableIcon}>
            <LocationOffIcon size={28} color={colors.iconSecondary} strokeWidth={2} />
          </View>
          <Text style={styles.unavailableTitle} maxFontSizeMultiplier={1.3}>
            Map isn&apos;t available right now
          </Text>
          <Text style={styles.unavailableText} maxFontSizeMultiplier={1.3}>
            Search for your area or street above, or tap &quot;Use my location&quot;. You can still save your address.
          </Text>
        </View>
      );
    }

    return (
      <View style={styles.container}>
        {/* Native Map View — mounted after transition finishes to avoid Android Fabric surface races */}
        {canMountMap ? (
          <MapView
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : PROVIDER_DEFAULT}
            mapType="standard"
            customMapStyle={isDark ? DARK_MAP_STYLE : LIGHT_MAP_STYLE}
            userInterfaceStyle={isDark ? 'dark' : 'light'}
            initialRegion={initialRegion}
            onMapReady={handleMapReady}
            onMapLoaded={handleMapLoaded}
            onRegionChange={handleRegionChange}
            onRegionChangeComplete={handleRegionChangeComplete}
            showsUserLocation={isMapReady && showsUserLocation}
            showsMyLocationButton={false}
            showsCompass={false}
            showsBuildings={true}
            showsIndoors={false}
            toolbarEnabled={false}
            rotateEnabled={false}
            pitchEnabled={false}
            loadingEnabled
          />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.mapBootPlaceholder]}>
            <ActivityIndicator size="small" color={colors.iconSecondary} />
          </View>
        )}

        {tilesFailed && (
          <View style={styles.tilesFailedOverlay} pointerEvents="none" accessibilityLiveRegion="polite">
            <Text style={styles.tilesFailedTitle} maxFontSizeMultiplier={1.3}>
              Map couldn&apos;t load
            </Text>
            <Text style={styles.tilesFailedText} maxFontSizeMultiplier={1.3}>
              Check your internet connection. You can still search for your area or use your location. The pin
              in the centre is what will be saved.
            </Text>
          </View>
        )}

        {/* Award-Winning Floating Center Pin (Uber / Ola / Careem style) */}
        <View style={styles.centerPinContainer} pointerEvents="none">
          {/* Exact-center ground anchor layer (never moves — millimeter accuracy) */}
          <View style={styles.groundLayer}>
            {/* Expanding landing pulse ring */}
            <Animated.View style={[styles.groundRipple, rippleAnimatedStyle]} />
            {/* Soft animated drop shadow */}
            <Animated.View style={[styles.pinGroundShadow, shadowAnimatedStyle]} />
            {/* Fixed precision anchor dot */}
            <View style={styles.groundAnchorDot} />
          </View>

          {/* Animated lifting pin + dynamic tooltip pill */}
          <Animated.View style={[styles.pinAssembly, pinAnimatedStyle]}>
            <Animated.View style={[styles.tooltipWrap, tooltipAnimatedStyle]}>
              <View style={styles.tooltipPill}>
                {isDragging ? (
                  <Text style={styles.tooltipText} maxFontSizeMultiplier={1.2}>
                    Drop pin here
                  </Text>
                ) : isGeocoding ? (
                  <View style={styles.tooltipLoadingRow}>
                    <ActivityIndicator size="small" color={colors.neutralOnInk} style={styles.tooltipSpinner} />
                    <Text style={styles.tooltipText} maxFontSizeMultiplier={1.2}>
                      Locating…
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.tooltipText} maxFontSizeMultiplier={1.2}>
                    Service here
                  </Text>
                )}
              </View>
              <View style={styles.tooltipCaret} />
            </Animated.View>

            {/* Sculpted brand-green circular pin head with white halo ring */}
            <View style={styles.pinHeadOuter}>
              <View style={styles.pinHeadInner}>
                <Animated.View style={[styles.pinInnerDot, innerDotAnimatedStyle]} />
              </View>
            </View>
            {/* Precision tapered stem connecting head to exact center anchor */}
            <View style={styles.pinStem} />
          </Animated.View>
        </View>
      </View>
    );
  }
);

AddressPickerMap.displayName = 'AddressPickerMap';

const createStyles = ({ palette, colors }: AppTheme) => StyleSheet.create({
  tilesFailedOverlay: {
    position: 'absolute',
    left: 24,
    right: 24,
    top: '30%',
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.bottomSheetBackground,
    borderWidth: 1,
    borderColor: palette.gray200,
    zIndex: 5,
  },
  tilesFailedTitle: {
    fontFamily: fontFamily.jakarta.semiBold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.textPrimary,
    marginBottom: 4,
  },
  tilesFailedText: {
    fontFamily: fontFamily.jakarta.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  container: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  unavailable: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    // Keep the message clear of the search bar (top) and the confirm sheet (bottom).
    paddingTop: 40,
    paddingBottom: 220,
    backgroundColor: colors.background,
  },
  unavailableIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.iconSurface,
    marginBottom: 14,
  },
  unavailableTitle: {
    fontFamily: fontFamily.poppins.semiBold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: 6,
  },
  unavailableText: {
    fontFamily: fontFamily.jakarta.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: 16,
    height: 44,
    paddingHorizontal: 22,
    borderRadius: 22,
    backgroundColor: colors.buttonPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryBtnText: {
    fontFamily: fontFamily.jakarta.semiBold,
    fontSize: 14,
    color: colors.buttonPrimaryText,
  },
  map: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  mapBootPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  centerPinContainer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  groundLayer: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  groundRipple: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.primaryDark,
  },
  pinGroundShadow: {
    position: 'absolute',
    width: 18,
    height: 7,
    borderRadius: 4,
    backgroundColor: palette.black,
  },
  groundAnchorDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: colors.primaryDark,
    borderWidth: 1.5,
    borderColor: palette.pureWhite,
    shadowColor: palette.black,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 2,
    elevation: 3,
  },
  // Pin stem tip sits mathematically at 50% vertical center regardless of tooltip text height / font scale.
  pinAssembly: {
    position: 'absolute',
    bottom: '50%',
    alignItems: 'center',
  },
  tooltipWrap: {
    alignItems: 'center',
    marginBottom: 4,
  },
  tooltipPill: {
    backgroundColor: colors.neutralInk,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    shadowColor: palette.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.24,
    shadowRadius: 8,
    elevation: 8,
  },
  tooltipLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  tooltipSpinner: {
    transform: [{ scale: 0.65 }],
    marginVertical: -4,
    marginHorizontal: -3,
  },
  tooltipText: {
    fontFamily: fontFamily.jakarta.semiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.1,
    color: colors.neutralOnInk,
  },
  tooltipCaret: {
    width: 0,
    height: 0,
    borderLeftWidth: 5,
    borderRightWidth: 5,
    borderTopWidth: 5,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: colors.neutralInk,
    marginTop: -0.5,
  },
  pinHeadOuter: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: palette.pureWhite,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: palette.black,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 10,
  },
  pinHeadInner: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinInnerDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: palette.pureWhite,
  },
  pinStem: {
    width: 3,
    height: 18,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    backgroundColor: colors.neutralInk,
    marginTop: -2,
    shadowColor: palette.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 4,
  },
});
