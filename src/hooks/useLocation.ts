import { useState, useEffect, useCallback, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { useLocationStore } from '../store/location.store';
import { locationService, LocationPermissionState } from '../services/location/location.service';
import { Coordinates } from '../types/location.types';
import { Address } from '../types/address.types';
import { validateServiceArea } from '../config/serviceArea.config';
import { resolveCurrentAddress, addressMatchesLocation } from '../services/location/currentAddress';
import { startLocationBootstrap, refreshLocationIfNeeded } from '../services/location/locationBootstrap';

export interface UseLocationOptions {
  autoFetch?: boolean;
  enableHighAccuracy?: boolean;
}

export const useLocation = (options?: UseLocationOptions) => {
  const { autoFetch = true, enableHighAccuracy = false } = options || {};

  // Fine-grained selectors prevent unnecessary re-renders across the tree
  const permissionStatus = useLocationStore((s) => s.permissionStatus);
  const isServicesEnabled = useLocationStore((s) => s.isServicesEnabled);
  const currentLocation = useLocationStore((s) => s.currentLocation);
  const liveLocation = useLocationStore((s) => s.liveLocation);
  const currentCity = useLocationStore((s) => s.currentCity);
  const currentAddress = useLocationStore((s) => s.currentAddress);
  const locationMode = useLocationStore((s) => s.locationMode);
  const selectedAddress = useLocationStore((s) => s.selectedAddress);
  const isLocating = useLocationStore((s) => s.isLocating);

  const [error, setError] = useState<string | null>(null);
  const isFetchingRef = useRef(false);
  const hasAutoFetchedRef = useRef(false);

  /**
   * Acquire fresh GPS position, perform reverse geocode, and update store
   */
  const getCurrentPosition = useCallback(
    async (force = false): Promise<Coordinates | null> => {
      const store = useLocationStore.getState();

      if (isFetchingRef.current && !force) {
        return store.currentLocation;
      }

      // Only show loading indicator if we don't already have a resolved position,
      // or if the user explicitly triggered a forced refresh
      const hasExistingLocation = Boolean(store.currentLocation);
      if (!hasExistingLocation || force) {
        store.setIsLocating(true);
      }

      isFetchingRef.current = true;
      setError(null);

      try {
        if (!force) {
          // Shared, deduplicated pipeline (permission read → instant OS-cached fix → fresh GPS fix +
          // address resolution), all off the UI's critical path. It records permission & errors.
          await startLocationBootstrap();
          return useLocationStore.getState().currentLocation;
        }

        const state = await locationService.checkLocationState();
        store.applyPermissionState(state);

        if (!state.granted) {
          setError('Location permission has not been granted.');
          return store.currentLocation;
        }

        if (!state.servicesEnabled) {
          setError('Location services are turned off on your device.');
          store.setLocationError('SERVICES_DISABLED');
          return store.currentLocation;
        }

        store.setLocationError(null);
        const freshResult = await locationService.acquireFreshGPSPosition();
        if (freshResult.success) {
          const coords: Coordinates = {
            lat: freshResult.location.lat,
            lng: freshResult.location.lng,
          };
          store.setLiveLocation(coords, {
            accuracy: freshResult.location.accuracy,
            timestamp: freshResult.location.timestamp,
          });

          // Resolve the readable address in the background with the real GPS accuracy radius
          void resolveCurrentAddress(coords, freshResult.location.accuracy);

          return coords;
        }
        setError(freshResult.error.userMessage);
        const code = freshResult.error.code;
        if (code === 'PERMISSION_DENIED' || code === 'PERMISSION_BLOCKED') {
          store.applyPermissionState(await locationService.checkLocationState());
        } else {
          store.setLocationError(
            code === 'SERVICES_DISABLED' || code === 'TIMEOUT' || code === 'LOW_ACCURACY' ||
              code === 'APPROXIMATE_PERMISSION' || code === 'MOCK_DETECTED'
              ? code
              : 'UNKNOWN'
          );
        }
        return null;
      } catch (err: any) {
        console.warn('[useLocation] Failed to fetch position:', err);
        setError(err?.message || "Couldn't get your location");
        if (force) {
          return null;
        }
        return store.currentLocation;
      } finally {
        store.setIsLocating(false);
        isFetchingRef.current = false;
      }
    },
    [enableHighAccuracy]
  );

  /**
   * Request permission and initiate location lock if granted
   */
  const requestLocation = useCallback(async (): Promise<LocationPermissionState> => {
    const result = await locationService.requestPermission();
    useLocationStore.getState().applyPermissionState(result);

    if (result.granted && result.servicesEnabled) {
      await getCurrentPosition(true);
    }

    return result;
  }, [getCurrentPosition]);

  /**
   * Switch to GPS mode and fetch fresh coordinates
   */
  const refreshLocation = useCallback(async (): Promise<Coordinates | null> => {
    // Switch away from the customer's chosen saved address ONLY once a fresh fix exists: a failed
    // attempt (indoors, permission, timeout) must not leave them with no location at all.
    const coords = await getCurrentPosition(true);
    if (coords) {
      const store = useLocationStore.getState();
      store.setSelectedAddress(null);
      store.setLocationMode('gps');
    }
    return coords;
  }, [getCurrentPosition]);

  /**
   * Select a saved delivery address (switches locationMode to 'address')
   */
  const selectAddress = useCallback(
    (addr: Address) => {
      const store = useLocationStore.getState();
      store.setSelectedAddress(addr);
      store.setLocationMode('address');
      if (addr.city) {
        store.setCurrentCity(addr.city);
      }
    },
    []
  );

  // Derive active coordinates & label based on locationMode
  const activeCoordinates: Coordinates | null =
    locationMode === 'address' &&
    selectedAddress &&
    !isNaN(Number(selectedAddress.lat)) &&
    !isNaN(Number(selectedAddress.lng))
      ? { lat: Number(selectedAddress.lat), lng: Number(selectedAddress.lng) }
      : currentLocation;

  // Readable address for the live/cached GPS position — only if it was resolved for THIS position.
  const resolvedGpsAddress = addressMatchesLocation(currentAddress, currentLocation) ? currentAddress : null;

  // Labels never invent a place: resolved text, else the stored city, else a neutral state label.
  const gpsCity = resolvedGpsAddress?.city || currentCity || '';
  const displayCity: string =
    locationMode === 'address' && selectedAddress
      ? selectedAddress.city || selectedAddress.address_line || 'Saved Address'
      : gpsCity
      ? gpsCity
      : currentLocation
      ? 'Current Location'
      : isLocating
      ? 'Locating...'
      : 'Select location';

  const displayAddressLine: string =
    locationMode === 'address' && selectedAddress
      ? selectedAddress.address_line || selectedAddress.landmark || selectedAddress.city || 'Saved Address'
      : resolvedGpsAddress
      ? resolvedGpsAddress.name || resolvedGpsAddress.address_line
      : currentLocation
      ? 'Current Location'
      : isLocating
      ? 'Locating...'
      : 'Select location';

  // Keep the readable address in step with the GPS position (cold start from cache, moved device).
  // Only instances that own location fetching drive this; lookups are cached/deduplicated anyway.
  const gpsLat = currentLocation?.lat;
  const gpsLng = currentLocation?.lng;
  const gpsAccuracy = useLocationStore((s) => s.locationFix?.accuracy ?? undefined);
  useEffect(() => {
    if (!autoFetch || locationMode !== 'gps') return;
    if (typeof gpsLat !== 'number' || typeof gpsLng !== 'number') return;
    void resolveCurrentAddress({ lat: gpsLat, lng: gpsLng }, gpsAccuracy);
  }, [autoFetch, locationMode, gpsLat, gpsLng, gpsAccuracy]);

  // Mount: read the real OS permission once (deduplicated across instances), and — for the instance
  // that owns fetching — start the location pipeline. Only owning instances listen for foreground:
  // every return to the app re-reads permission/GPS (Settings changes, revocation, GPS toggled) and
  // refreshes the position when it is missing, just recovered, failed or old.
  useEffect(() => {
    let isMounted = true;

    if (autoFetch && !hasAutoFetchedRef.current) {
      hasAutoFetchedRef.current = true;
      if (useLocationStore.getState().locationMode === 'gps') {
        void startLocationBootstrap(); // reads + records permission itself
      } else {
        void locationService.checkLocationState().then((s) => {
          if (isMounted) useLocationStore.getState().applyPermissionState(s);
        });
      }
    } else if (!useLocationStore.getState().permissionChecked) {
      void locationService.checkLocationState().then((s) => {
        if (isMounted) useLocationStore.getState().applyPermissionState(s);
      });
    }

    if (!autoFetch) {
      return () => {
        isMounted = false;
      };
    }

    let lastState: AppStateStatus = AppState.currentState;
    const subscription = AppState.addEventListener('change', (next: AppStateStatus) => {
      const resumed = next === 'active' && lastState !== 'active';
      lastState = next;
      if (resumed && isMounted) void refreshLocationIfNeeded();
    });

    return () => {
      isMounted = false;
      subscription.remove();
    };
  }, [autoFetch]);

  const serviceAreaValidation = activeCoordinates
    ? validateServiceArea(activeCoordinates)
    : null;

  return {
    location: activeCoordinates,
    gpsLocation: currentLocation,
    /** Verified GPS fix from this session, or null. Safe to show as "you are here". */
    liveLocation,
    cityName: displayCity,
    displayAddressLine,
    /** True when displayAddressLine is a resolved street/place address (not a neutral placeholder). */
    hasResolvedAddress: locationMode === 'address' ? Boolean(selectedAddress?.address_line) : Boolean(resolvedGpsAddress),
    locationMode,
    selectedAddress,
    permissionStatus,
    isPermissionGranted: permissionStatus === 'granted',
    isPermissionDenied: permissionStatus === 'denied',
    isServicesEnabled,
    isLocating,
    isServiceable: serviceAreaValidation ? serviceAreaValidation.isServiceable : true,
    serviceAreaValidation,
    error,
    getCurrentPosition,
    requestLocation,
    refreshLocation,
    selectAddress,
    openSettings: locationService.openSettings,
    checkLocationState: locationService.checkLocationState,
  };
};
