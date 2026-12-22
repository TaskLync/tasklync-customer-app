/**
 * BookingRouteMap (Native) — mirrors the Worker App's OrderNavigationMap UI.
 * Displays the customer's service location, live worker position (when shared),
 * and the real Google Routes API v2 road-following polyline + alternatives.
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import MapView, { PROVIDER_DEFAULT, PROVIDER_GOOGLE, Polyline, Region } from 'react-native-maps';
import { ExpandIcon, LocationOffIcon, MyLocationIcon } from '../ui/Icon/icons';
import { WorkerLiveMarker, CustomerPinMarker } from './BookingMapMarkers.native';
import { DARK_MAP_STYLE, LIGHT_MAP_STYLE } from '../../design/mapStyles';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import { nativeMapAvailability } from '../../utils/mapsAvailability';
import { haversineMeters, isValidLatLng, LatLng, MapCoordinate } from '../../utils/polyline';

export interface BookingRouteMapProps {
  customerLocation: LatLng | null;
  workerLocation: LatLng | null;
  customerLabel?: string | undefined;
  workerLabel?: string | undefined;
  polyline?: MapCoordinate[] | undefined;
  alternativePolylines?: MapCoordinate[][] | undefined;
  bottomPadding?: number | undefined;
  topOffset?: number | undefined;
  /** Compact non-interactive inline preview mode for Booking Details. */
  compact?: boolean | undefined;
}

const ROUTE_CORE_COLOR = '#1A73E8';
const ROUTE_CASING_COLOR = '#174EA6';
const ALT_ROUTE_CORE_COLOR = '#93B4E8';
const ALT_ROUTE_CASING_COLOR = '#64748B';
const MIN_DUAL_LABEL_DISTANCE_M = 30;
const COUNTRY_OVERVIEW: Region = {
  latitude: 30.3753,
  longitude: 69.3451,
  latitudeDelta: 14,
  longitudeDelta: 14,
};

function sanitizeCoords(coords: MapCoordinate[] | undefined): MapCoordinate[] {
  if (!Array.isArray(coords)) return [];
  return coords.filter(
    (p) =>
      p &&
      Number.isFinite(p.latitude) &&
      Number.isFinite(p.longitude) &&
      Math.abs(p.latitude) <= 90 &&
      Math.abs(p.longitude) <= 180
  );
}

const MAP_AVAILABILITY = nativeMapAvailability(
  Platform.OS,
  Constants.expoConfig?.extra?.googleMapsKey || Constants.expoConfig?.android?.config?.googleMaps?.apiKey
);

export const BookingRouteMap = memo(function BookingRouteMap({
  customerLocation,
  workerLocation,
  customerLabel,
  workerLabel,
  polyline,
  alternativePolylines = [],
  bottomPadding = 180,
  topOffset = 128,
  compact = false,
}: BookingRouteMapProps) {
  const { colors, isDark } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const mapRef = useRef<MapView | null>(null);
  const [isMapReady, setIsMapReady] = useState(false);
  const hasLayoutRef = useRef(false);
  const hasFittedRouteRef = useRef(false);
  const hasFittedWorkerRef = useRef(false);
  const hasInitialFittedRef = useRef(false);
  const userInteractedRef = useRef(false);

  const isCustomerValid = isValidLatLng(customerLocation);
  const isWorkerValid = isValidLatLng(workerLocation);
  const safePolyline = useMemo(() => sanitizeCoords(polyline), [polyline]);
  const safeAltPolylines = useMemo(
    () =>
      (Array.isArray(alternativePolylines) ? alternativePolylines : [])
        .map((c) => sanitizeCoords(c))
        .filter((c) => c.length > 1),
    [alternativePolylines]
  );
  const hasRealRoute = safePolyline.length > 1;

  const markersTooClose =
    isCustomerValid &&
    isWorkerValid &&
    haversineMeters(customerLocation!, workerLocation!) < MIN_DUAL_LABEL_DISTANCE_M;

  const resolvedWorkerLabel = !markersTooClose && workerLabel ? workerLabel : undefined;

  const initialRegion: Region = isCustomerValid
    ? {
        latitude: customerLocation!.lat,
        longitude: customerLocation!.lng,
        // Street + building zoom so Google Maps POIs, hostels, shops & road names are immediately legible.
        latitudeDelta: compact ? 0.005 : 0.015,
        longitudeDelta: compact ? 0.005 : 0.015,
      }
    : isWorkerValid
      ? {
          latitude: workerLocation!.lat,
          longitude: workerLocation!.lng,
          latitudeDelta: compact ? 0.005 : 0.015,
          longitudeDelta: compact ? 0.005 : 0.015,
        }
      : COUNTRY_OVERVIEW;

  const fitBounds = useCallback((): boolean => {
    if (!mapRef.current || !isMapReady || !hasLayoutRef.current) return false;
    const pts: MapCoordinate[] = [];
    if (hasRealRoute) {
      pts.push(...safePolyline);
    } else {
      if (isWorkerValid && workerLocation) {
        pts.push({ latitude: workerLocation.lat, longitude: workerLocation.lng });
      }
      if (isCustomerValid && customerLocation) {
        pts.push({ latitude: customerLocation.lat, longitude: customerLocation.lng });
      }
    }

    if (pts.length === 0) return false;

    try {
      if (pts.length >= 2) {
        mapRef.current.fitToCoordinates(pts, {
          edgePadding: compact
            ? { top: 36, right: 36, bottom: 28, left: 36 }
            : {
                top: Math.max(topOffset + 24, 100),
                right: 56,
                bottom: Math.max(bottomPadding + 28, 210),
                left: 56,
              },
          animated: !compact,
        });
        return true;
      } else if (pts[0]) {
        mapRef.current.animateToRegion(
          {
            latitude: pts[0].latitude,
            longitude: pts[0].longitude,
            latitudeDelta: compact ? 0.006 : 0.012,
            longitudeDelta: compact ? 0.006 : 0.012,
          },
          compact ? 0 : 450
        );
        return true;
      }
      return false;
    } catch {
      // Android Maps SDK throws if called before the view has a non-zero layout or during teardown.
      return false;
    }
  }, [
    isMapReady,
    hasRealRoute,
    safePolyline,
    isWorkerValid,
    isCustomerValid,
    workerLocation,
    customerLocation,
    compact,
    topOffset,
    bottomPadding,
  ]);

  useEffect(() => {
    if (!isMapReady || userInteractedRef.current) return;
    if (hasRealRoute && !hasFittedRouteRef.current) {
      const t = setTimeout(() => {
        if (fitBounds()) {
          hasFittedRouteRef.current = true;
          hasFittedWorkerRef.current = true;
          hasInitialFittedRef.current = true;
        }
      }, 220);
      return () => clearTimeout(t);
    }
    if (isWorkerValid && isCustomerValid && !hasFittedWorkerRef.current) {
      const t = setTimeout(() => {
        if (fitBounds()) {
          hasFittedWorkerRef.current = true;
          hasInitialFittedRef.current = true;
        }
      }, 240);
      return () => clearTimeout(t);
    }
    if (!hasInitialFittedRef.current && (isCustomerValid || isWorkerValid)) {
      const t = setTimeout(() => {
        if (fitBounds()) {
          hasInitialFittedRef.current = true;
        }
      }, 280);
      return () => clearTimeout(t);
    }
  }, [isMapReady, hasRealRoute, isCustomerValid, isWorkerValid, fitBounds]);

  // Reset fit flags if route/worker disappears so the next real update re-frames cleanly.
  useEffect(() => {
    if (!hasRealRoute) hasFittedRouteRef.current = false;
  }, [hasRealRoute]);
  useEffect(() => {
    if (!isWorkerValid) hasFittedWorkerRef.current = false;
  }, [isWorkerValid]);

  const handleFitRoutePress = useCallback(() => {
    userInteractedRef.current = false;
    fitBounds();
  }, [fitBounds]);

  const handleRecenterCustomer = useCallback(() => {
    if (!mapRef.current || !isCustomerValid || !customerLocation || !hasLayoutRef.current) return;
    userInteractedRef.current = true;
    try {
      mapRef.current.animateToRegion(
        {
          latitude: customerLocation.lat,
          longitude: customerLocation.lng,
          latitudeDelta: 0.008,
          longitudeDelta: 0.008,
        },
        450
      );
    } catch {
      // Ignore camera calls during teardown.
    }
  }, [isCustomerValid, customerLocation]);

  if (!MAP_AVAILABILITY.available) {
    return (
      <View style={[styles.fallback, compact && styles.fallbackCompact]}>
        <LocationOffIcon size={compact ? 20 : 28} color={colors.iconSecondary} />
        <Text style={styles.fallbackText}>Map preview unavailable on this build</Text>
      </View>
    );
  }

  return (
    <View style={styles.container} pointerEvents={compact ? 'none' : 'auto'}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : PROVIDER_DEFAULT}
        customMapStyle={isDark ? DARK_MAP_STYLE : LIGHT_MAP_STYLE}
        userInterfaceStyle={isDark ? 'dark' : 'light'}
        initialRegion={initialRegion}
        onMapReady={() => setIsMapReady(true)}
        onPanDrag={() => {
          if (!compact) userInteractedRef.current = true;
        }}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          hasLayoutRef.current = width > 0 && height > 0;
          if (hasLayoutRef.current && isMapReady && !userInteractedRef.current && !hasFittedRouteRef.current && (hasRealRoute || (!hasInitialFittedRef.current && (isCustomerValid || isWorkerValid)))) {
            if (fitBounds()) {
              hasInitialFittedRef.current = true;
              if (hasRealRoute) {
                hasFittedRouteRef.current = true;
                hasFittedWorkerRef.current = true;
              }
            }
          }
        }}
        showsUserLocation={false}
        showsMyLocationButton={false}
        showsCompass={false}
        showsBuildings={true}
        showsIndoors={false}
        toolbarEnabled={false}
        minZoomLevel={5}
        maxZoomLevel={20}
        scrollEnabled={!compact}
        zoomEnabled={!compact}
        rotateEnabled={!compact}
        pitchEnabled={!compact}
      >
        {!compact &&
          safeAltPolylines.map((altCoords, idx) => (
            <Polyline
              key={`alt-casing-${idx}`}
              coordinates={altCoords}
              strokeColor={ALT_ROUTE_CASING_COLOR}
              strokeWidth={6.5}
              lineCap="round"
              lineJoin="round"
              zIndex={1}
            />
          ))}
        {!compact &&
          safeAltPolylines.map((altCoords, idx) => (
            <Polyline
              key={`alt-core-${idx}`}
              coordinates={altCoords}
              strokeColor={ALT_ROUTE_CORE_COLOR}
              strokeWidth={4.5}
              lineCap="round"
              lineJoin="round"
              zIndex={2}
            />
          ))}

        {hasRealRoute && (
          <Polyline
            key="route-casing"
            coordinates={safePolyline}
            strokeColor={ROUTE_CASING_COLOR}
            strokeWidth={compact ? 5 : 8}
            lineCap="round"
            lineJoin="round"
            zIndex={4}
          />
        )}
        {hasRealRoute && (
          <Polyline
            key="route-core"
            coordinates={safePolyline}
            strokeColor={ROUTE_CORE_COLOR}
            strokeWidth={compact ? 3 : 5}
            lineCap="round"
            lineJoin="round"
            zIndex={5}
          />
        )}

        {isWorkerValid && workerLocation && (
          <WorkerLiveMarker
            coordinate={{ latitude: workerLocation.lat, longitude: workerLocation.lng }}
            label={resolvedWorkerLabel}
          />
        )}

        {isCustomerValid && customerLocation && (
          <CustomerPinMarker
            coordinate={{ latitude: customerLocation.lat, longitude: customerLocation.lng }}
            label={customerLabel}
          />
        )}
      </MapView>

      {!compact && (
        <View style={[styles.controlsWrap, { bottom: bottomPadding + 14 }]}>
          {isCustomerValid && (
            <Pressable
              onPress={handleRecenterCustomer}
              accessibilityRole="button"
              accessibilityLabel="Center on your location"
              style={({ pressed }) => [styles.controlBtn, pressed && styles.controlBtnPressed]}
            >
              <MyLocationIcon size={20} color={ROUTE_CORE_COLOR} strokeWidth={2.2} />
            </Pressable>
          )}
          <Pressable
            onPress={handleFitRoutePress}
            accessibilityRole="button"
            accessibilityLabel="Fit entire route on map"
            style={({ pressed }) => [styles.controlBtn, pressed && styles.controlBtnPressed]}
          >
            <ExpandIcon size={18} color={colors.textPrimary} strokeWidth={2.2} />
          </Pressable>
        </View>
      )}
    </View>
  );
});

const createStyles = ({ colors }: AppTheme) =>
  StyleSheet.create({
    container: {
      width: '100%',
      height: '100%',
      position: 'relative',
      backgroundColor: colors.bgSubtle,
    },
    fallback: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.bgSubtle,
      padding: 16,
    },
    fallbackCompact: {
      flexDirection: 'row',
      minHeight: 112,
    },
    fallbackText: {
      fontSize: 13,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    controlsWrap: {
      position: 'absolute',
      right: 16,
      gap: 10,
      zIndex: 20,
    },
    controlBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.bgCard,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.14,
      shadowRadius: 5,
      elevation: 4,
    },
    controlBtnPressed: {
      backgroundColor: colors.bgHover,
      transform: [{ scale: 0.96 }],
    },
  });
