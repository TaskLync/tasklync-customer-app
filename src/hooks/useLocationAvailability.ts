import { useCallback, useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { useLocationStore } from '../store/location.store';
import { useCustomerCoords } from './useCustomerCoords';
import { locationService } from '../services/location/location.service';
import { startLocationBootstrap } from '../services/location/locationBootstrap';
import {
  deriveLocationAvailability,
  isLocationGuidance,
  shouldStartLocating,
  type LocationAvailability,
} from '../utils/locationAvailability';

/** Self-healing starts are rate limited app-wide (many components use this hook at once). */
const AUTO_START_MIN_GAP_MS = 10_000;
let lastAutoStartAt = 0;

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

  // Self-healing 1: access is usable but nothing has a position and nothing is looking for one
  // (e.g. the only run started before "Allow" was tapped). Start locating — never wait forever.
  useEffect(() => {
    if (!shouldStartLocating(availability, isLocating)) return;
    const now = Date.now();
    if (now - lastAutoStartAt < AUTO_START_MIN_GAP_MS) return;
    lastAutoStartAt = now;
    void startLocationBootstrap();
  }, [availability, isLocating]);

  // Self-healing 2: before trusting "Allow location" / "Open Settings" / "Turn on location", read
  // the OS once for this screen. A stale store value then corrects itself (and, if access turns
  // out to be granted, self-healing 1 starts locating). One cheap, deduplicated read; no dialog.
  const verifiedGuidanceRef = useRef(false);
  const showsGuidance = isLocationGuidance(availability);
  useEffect(() => {
    if (!showsGuidance || verifiedGuidanceRef.current) return;
    verifiedGuidanceRef.current = true;
    void locationService
      .checkLocationState()
      .then((s) => useLocationStore.getState().applyPermissionState(s))
      .catch(() => {});
  }, [showsGuidance]);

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
