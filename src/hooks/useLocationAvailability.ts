import { useCallback, useRef } from 'react';
import { Platform } from 'react-native';
import { useLocationStore } from '../store/location.store';
import { useCustomerCoords } from './useCustomerCoords';
import { locationService } from '../services/location/location.service';
import { startLocationBootstrap } from '../services/location/locationBootstrap';
import { deriveLocationAvailability, type LocationAvailability } from '../utils/locationAvailability';

export interface UseLocationAvailabilityReturn {
  availability: LocationAvailability;
  /** permission-needed: shows the OS dialog, then locates if granted. */
  requestPermission: () => Promise<void>;
  /** permission-blocked (or iOS services-off): opens the app's system settings. */
  openSettings: () => void;
  /** services-off: Android system "turn on location" dialog, else Settings; locates once on. */
  enableServices: () => Promise<void>;
  /** unavailable: runs the location pipeline again. */
  retry: () => void;
}

/**
 * Location state for location-dependent UI plus the one correct action for each state.
 * State comes from the shared store (written by the location pipeline), so every screen agrees.
 */
export function useLocationAvailability(): UseLocationAvailabilityReturn {
  const coords = useCustomerCoords();
  const permissionChecked = useLocationStore((s) => s.permissionChecked);
  const permissionStatus = useLocationStore((s) => s.permissionStatus);
  const canAskAgain = useLocationStore((s) => s.canAskAgain);
  const servicesEnabled = useLocationStore((s) => s.isServicesEnabled);
  const isLocating = useLocationStore((s) => s.isLocating);
  const locationError = useLocationStore((s) => s.locationError);

  const availability = deriveLocationAvailability({
    hasCoordinates: coords !== null,
    permissionChecked,
    permissionStatus,
    canAskAgain,
    servicesEnabled,
    isLocating,
    locationError,
  });

  // A double tap must not open two system dialogs.
  const busyRef = useRef(false);
  const once = useCallback(async (fn: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      await fn();
    } catch {
      // actions never throw into UI code
    } finally {
      busyRef.current = false;
    }
  }, []);

  const requestPermission = useCallback(
    () =>
      once(async () => {
        const result = await locationService.requestPermission();
        useLocationStore.getState().applyPermissionState(result);
        if (result.granted) void startLocationBootstrap();
      }),
    [once]
  );

  const enableServices = useCallback(
    () =>
      once(async () => {
        if (Platform.OS !== 'android') {
          // No in-app dialog on iOS / web: Settings is the only way. The foreground re-check
          // locates automatically when the customer comes back with GPS on.
          locationService.openSettings();
          return;
        }
        // Android system dialog; if dismissed, stay on the guidance (the customer said no).
        if (await locationService.promptEnableServices()) void startLocationBootstrap();
      }),
    [once]
  );

  const retry = useCallback(() => {
    void startLocationBootstrap();
  }, []);

  return {
    availability,
    requestPermission,
    openSettings: locationService.openSettings,
    enableServices,
    retry,
  };
}
