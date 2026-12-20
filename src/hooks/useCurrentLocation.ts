import { useState, useCallback, useRef, useEffect } from 'react';
import { useLocationStore } from '../store/location.store';
import { locationService, LocationPermissionState } from '../services/location/location.service';
import {
  Coordinates,
  FreshLocationOptions,
  FreshLocationResult,
  LocationError,
  VerifiedLocation,
} from '../types/location.types';

export interface UseCurrentLocationReturn {
  currentLocation: Coordinates | null;
  verifiedLocation: VerifiedLocation | null;
  accuracy: number | null;
  permissionStatus: 'granted' | 'denied' | 'undetermined';
  isPermissionGranted: boolean;
  isPermissionDenied: boolean;
  isFetching: boolean;
  error: LocationError | null;
  errorMessage: string | null;
  fetchLocation: (options?: FreshLocationOptions) => Promise<Coordinates | null>;
  acquireLocation: (options?: FreshLocationOptions) => Promise<FreshLocationResult>;
  requestPermission: () => Promise<boolean>;
  checkPermission: () => Promise<LocationPermissionState>;
  openSettings: () => void;
  clearError: () => void;
}

export function useCurrentLocation(): UseCurrentLocationReturn {
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [error, setError] = useState<LocationError | null>(null);
  const [verifiedLocation, setVerifiedLocation] = useState<VerifiedLocation | null>(null);

  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const permissionStatus = useLocationStore((s) => s.permissionStatus);
  const applyPermissionState = useLocationStore((s) => s.applyPermissionState);
  const currentLocation = useLocationStore((s) => s.currentLocation);
  const setLiveLocation = useLocationStore((s) => s.setLiveLocation);

  const checkPermission = useCallback(async (): Promise<LocationPermissionState> => {
    try {
      const state = await locationService.checkLocationState();
      if (isMountedRef.current) {
        applyPermissionState(state);
      }
      return state;
    } catch {
      return {
        status: 'undetermined' as any,
        granted: false,
        canAskAgain: true,
        servicesEnabled: false,
        precision: 'unknown',
        // Placeholder for the caller only; never applied to the store.
        seq: 0,
      };
    }
  }, [applyPermissionState]);

  const requestPermission = useCallback(async (): Promise<boolean> => {
    try {
      const result = await locationService.requestPermission();
      if (isMountedRef.current) {
        applyPermissionState(result);
      }
      return result.granted;
    } catch {
      // A failed dialog call is not a denial: record what the OS actually holds.
      const actual = await locationService.checkLocationState();
      if (isMountedRef.current) applyPermissionState(actual);
      return actual.granted;
    }
  }, [applyPermissionState]);

  const clearError = useCallback(() => {
    if (isMountedRef.current) {
      setError(null);
    }
  }, []);

  /**
   * Acquire fresh, high-confidence GPS coordinates.
   * Returns rich result with typed error details if failed.
   */
  const acquireLocation = useCallback(
    async (options?: FreshLocationOptions): Promise<FreshLocationResult> => {
      if (isMountedRef.current) {
        setIsFetching(true);
        setError(null);
      }

      try {
        // First verify permission
        const state = await locationService.checkLocationState();
        if (isMountedRef.current) {
          applyPermissionState(state);
        }

        if (!state.granted) {
          const granted = await requestPermission();
          if (!granted) {
            const permError: LocationError = {
              code: state.canAskAgain ? 'PERMISSION_DENIED' : 'PERMISSION_BLOCKED',
              message: 'Location permission was denied',
              userMessage: state.canAskAgain
                ? 'Location permission is required to detect your current position.'
                : 'Location permission is permanently disabled. Please enable it in Settings.',
              canAskAgain: state.canAskAgain,
            };
            if (isMountedRef.current) {
              setError(permError);
            }
            return { success: false, error: permError };
          }
        }

        const freshResult = await locationService.acquireFreshGPSPosition(options);

        if (!isMountedRef.current) {
          return freshResult;
        }

        if (freshResult.success) {
          setVerifiedLocation(freshResult.location);
          setLiveLocation(
            {
              lat: freshResult.location.lat,
              lng: freshResult.location.lng,
            },
            {
              accuracy: freshResult.location.accuracy,
              timestamp: freshResult.location.timestamp,
            }
          );
          setError(null);
          return freshResult;
        } else {
          setError(freshResult.error);
          return freshResult;
        }
      } catch (err: any) {
        const fallbackError: LocationError = {
          code: 'UNKNOWN',
          message: err?.message || 'Failed to acquire fresh GPS location.',
          userMessage: "Couldn't get your location. Please try again.",
        };
        if (isMountedRef.current) {
          setError(fallbackError);
        }
        return { success: false, error: fallbackError };
      } finally {
        if (isMountedRef.current) {
          setIsFetching(false);
        }
      }
    },
    [requestPermission, setLiveLocation, applyPermissionState]
  );

  /**
   * Convenience fetcher returning Coordinates or null
   */
  const fetchLocation = useCallback(
    async (options?: FreshLocationOptions): Promise<Coordinates | null> => {
      const result = await acquireLocation(options);
      if (result.success) {
        return {
          lat: result.location.lat,
          lng: result.location.lng,
        };
      }
      return null;
    },
    [acquireLocation]
  );

  return {
    currentLocation,
    verifiedLocation,
    accuracy: verifiedLocation?.accuracy ?? null,
    permissionStatus,
    isPermissionGranted: permissionStatus === 'granted',
    isPermissionDenied: permissionStatus === 'denied',
    isFetching,
    error,
    errorMessage: error?.userMessage || error?.message || null,
    fetchLocation,
    acquireLocation,
    requestPermission,
    checkPermission,
    openSettings: locationService.openSettings,
    clearError,
  };
}
