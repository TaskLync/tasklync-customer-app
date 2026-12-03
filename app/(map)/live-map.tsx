import { useCallback, useMemo, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, Text, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { LocationIcon } from '../../src/components/ui/Icon/icons';
import {
  validateServiceArea,
  SERVICE_UNAVAILABLE_MESSAGE,
} from '../../src/config/serviceArea.config';
import { LocationRequiredState } from '../../src/components/location/LocationRequiredState';
import { useLocation } from '../../src/hooks/useLocation';
import { useLocationAvailability } from '../../src/hooks/useLocationAvailability';
import { useLocationStore } from '../../src/store/location.store';
import { useMapFilterStore } from '../../src/store/mapFilter.store';
import { useNearbyWorkers } from '../../src/hooks/useNearbyWorkers';
import { useMapCamera } from '../../src/hooks/useMapCamera';
import { useMarkerSelection } from '../../src/hooks/useMarkerSelection';
import { WorkerNearby } from '../../src/types/worker.types';
import { Coordinates } from '../../src/types/location.types';
import { getCategoryMeta } from '../../src/components/map/WorkerMarkerBadge';

import { MapCanvas } from '../../src/components/map/MapCanvas';
import { MapTopBar } from '../../src/components/map/MapTopBar';
import { MapControls } from '../../src/components/map/MapControls';
import { MapBottomPanel } from '../../src/components/map/MapBottomPanel';
import { MapPanelHeader } from '../../src/components/map/MapPanelHeader';
import { MapWorkerList } from '../../src/components/map/MapWorkerList';
import { fontFamily, radius, shadows } from '../../src/design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../src/theme/useAppTheme';
import { ThemedStatusBar } from '../../src/theme/ThemedStatusBar';
import { showAlert } from '../../src/components/feedback/AppAlert';

export default function LiveMapScreen() {
  const theme = useAppTheme();
  const { palette } = theme;
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const {
    location: activeLocation,
    liveLocation,
    isPermissionGranted,
    isServicesEnabled,
    requestLocation,
    refreshLocation,
    openSettings,
  } = useLocation({ autoFetch: true });
  // Only act on permission once it was read this session (the persisted value can be stale).
  const permissionChecked = useLocationStore((s) => s.permissionChecked);
  const canAskAgain = useLocationStore((s) => s.canAskAgain);
  const { requestPermission, enableServices } = useLocationAvailability();
  const { selectedCategory, resetFilter } = useMapFilterStore();

  const {
    mapRef,
    hasPannedAway,
    flyTo,
    recenter,
    zoomIn,
    zoomOut,
    onRegionChangeComplete,
  } = useMapCamera();

  const { selectedId, selectWorker } = useMarkerSelection();

  // Fetch nearby workers synced with active category filter
  const { workers, isLoading } = useNearbyWorkers({
    ...(selectedCategory ? { category: selectedCategory } : {}),
    ...(activeLocation?.lat !== undefined ? { lat: activeLocation.lat } : {}),
    ...(activeLocation?.lng !== undefined ? { lng: activeLocation.lng } : {}),
    radius: 5000, // 5km search radius
    limit: 20,
  });

  // Handle marker selection (pin tap -> fly to pin & select card)
  const handleSelectMarker = useCallback(
    (worker: WorkerNearby) => {
      selectWorker(worker.id);
      const lat = worker.lat ?? (worker as any).latitude;
      const lng = worker.lng ?? (worker as any).longitude;
      if (lat && lng) {
        flyTo({ lat, lng }, true);
      }
    },
    [selectWorker, flyTo]
  );

  // Handle card press (card tap -> fly camera to marker & select)
  const handlePressCard = useCallback(
    (worker: WorkerNearby) => {
      selectWorker(worker.id);
      const lat = worker.lat ?? (worker as any).latitude;
      const lng = worker.lng ?? (worker as any).longitude;
      if (lat && lng) {
        flyTo({ lat, lng }, true);
      }
    },
    [selectWorker, flyTo]
  );

  // Handle book CTA button tap -> navigate to worker detail
  const handleBookWorker = useCallback(
    (worker: WorkerNearby) => {
      router.push(`/worker/${worker.id}`);
    },
    [router]
  );

  // Category label meta for panel header display
  const categoryLabel = useMemo(() => {
    if (!selectedCategory) return null;
    return getCategoryMeta(selectedCategory, theme).label;
  }, [selectedCategory, theme]);

  const handleRegionChange = useCallback(
    (region: any) => {
      onRegionChangeComplete(region, activeLocation);
    },
    [onRegionChangeComplete, activeLocation]
  );

  // Follow the customer's position (e.g. a saved address picked from the top bar). Always their REAL
  // point, also outside the service area — the map never jumps to a city centre they are not in.
  const prevActiveLocationRef = useRef<Coordinates | null>(null);
  useEffect(() => {
    if (activeLocation) {
      const prev = prevActiveLocationRef.current;
      if (!prev || prev.lat !== activeLocation.lat || prev.lng !== activeLocation.lng) {
        prevActiveLocationRef.current = activeLocation;
        recenter(activeLocation);
      }
    }
  }, [activeLocation, recenter]);
  const isOutsideServiceArea = Boolean(activeLocation && !validateServiceArea(activeLocation).isServiceable);

  const [isRecentering, setIsRecentering] = useState(false);

  const handleRecenter = useCallback(async () => {
    if (isRecentering) return;
    setIsRecentering(true);

    try {
      if (!isPermissionGranted) {
        const res = await requestLocation();
        if (!res.granted) {
          if (!res.canAskAgain) {
            openSettings();
          }
          return;
        }
      }

      if (!isServicesEnabled) {
        openSettings();
        return;
      }

      const freshCoords = await refreshLocation();
      if (freshCoords) {
        const validation = validateServiceArea(freshCoords);
        // Their real position either way; outside the area they are told, not moved.
        recenter(freshCoords, undefined, 'street');
        if (!validation.isServiceable) {
          showAlert('Outside service area', SERVICE_UNAVAILABLE_MESSAGE);
        }
      } else {
        showAlert(
          "Couldn't get your location",
          "Couldn't get an accurate location. Check your GPS signal and try again."
        );
      }
    } catch (_err) {
      showAlert(
        "Couldn't get your location",
        'Please try again.'
      );
    } finally {
      setIsRecentering(false);
    }
  }, [
    isRecentering,
    isPermissionGranted,
    isServicesEnabled,
    requestLocation,
    openSettings,
    refreshLocation,
    recenter,
  ]);

  // Location is required: without it the screen asks for it (allow / settings / GPS / address)
  // instead of showing a map of a place the customer is not in.
  if (!activeLocation) {
    return (
      <View style={styles.screenContainer}>
        <ThemedStatusBar />
        <LocationRequiredState
          title="See professionals near you"
          onEnterAddress={() => router.push('/profile/addresses/add' as any)}
        />
        <MapTopBar showSearchBar={false} />
      </View>
    );
  }

  return (
    <View style={styles.screenContainer}>
      <ThemedStatusBar />

      {/* 1. Full-screen map canvas */}
      <MapCanvas
        mapRef={mapRef}
        userLocation={liveLocation}
        searchCenter={activeLocation}
        workers={workers}
        selectedId={selectedId}
        onSelectWorker={handleSelectMarker}
        onRegionChangeComplete={handleRegionChange}
        radiusMeters={5000}
      />

      {/* 2. Floating Top Header & Category Filter Chips */}
      <MapTopBar showSearchBar={true} />

      {isOutsideServiceArea && (
        <View style={styles.locationBanner} accessibilityLiveRegion="polite">
          <Text style={styles.locationBannerText}>{SERVICE_UNAVAILABLE_MESSAGE}</Text>
        </View>
      )}

      {/* Floating Permission Warning Pill */}
      {!isOutsideServiceArea && permissionChecked && (!isPermissionGranted || !isServicesEnabled) && (
        <Pressable
          style={styles.locationBanner}
          onPress={() => {
            if (!isPermissionGranted) {
              if (canAskAgain) void requestPermission();
              else openSettings();
            } else {
              void enableServices();
            }
          }}
          accessibilityRole="button"
          accessibilityLabel="Location disabled. Tap to enable"
        >
          <LocationIcon size={13} color={palette.pureWhite} />
          <Text style={styles.locationBannerText}>
            {!isServicesEnabled
              ? 'GPS is turned off. Tap to open settings'
              : 'Enable location to find nearby workers'}
          </Text>
          <Text style={styles.locationBannerAction}>Turn On</Text>
        </Pressable>
      )}

      {/* 3. Right-edge floating map controls stack (Recenter + Zoom) */}
      <MapControls
        onZoomIn={zoomIn}
        onZoomOut={zoomOut}
        onRecenter={handleRecenter}
        showRecenter={hasPannedAway || !activeLocation}
        isRecentering={isRecentering}
        style={styles.mapControlsPosition}
      />

      {/* 4. Bottom Draggable Panel containing Worker List */}
      <MapBottomPanel>
        <MapPanelHeader
          count={workers.length}
          isLoading={isLoading}
          categoryLabel={categoryLabel}
        />
        <MapWorkerList
          workers={workers}
          isLoading={isLoading}
          selectedId={selectedId}
          onSelectWorker={handlePressCard}
          onBookWorker={handleBookWorker}
          onResetFilters={resetFilter}
        />
      </MapBottomPanel>
    </View>
  );
}

const createStyles = ({ colors, palette }: AppTheme) => StyleSheet.create({
  screenContainer: {
    flex: 1,
    backgroundColor: colors.bgApp,
  },
  locationBanner: {
    position: 'absolute',
    top: 132,
    alignSelf: 'center',
    zIndex: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.inverseSurface,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    ...shadows.md,
  },
  locationBannerText: {
    fontFamily: fontFamily.jakarta.medium,
    fontSize: 11,
    color: colors.textInverse,
  },
  locationBannerAction: {
    fontFamily: fontFamily.jakarta.bold,
    fontSize: 11,
    color: palette.green400,
    marginLeft: 2,
  },
  mapControlsPosition: {
    position: 'absolute',
    right: 16,
    bottom: 230, // Elevated above bottom sheet collapsed snap height
    zIndex: 15,
  },
});
