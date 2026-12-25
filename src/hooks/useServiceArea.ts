import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useCustomerCoords } from './useCustomerCoords';
import { useLocationStore } from '../store/location.store';
import { useAuthStore, isSessionState } from '../store/auth.store';
import { apiClient } from '../services/api/client';
import { roundCoordForQuery } from '../utils/locationUtils';
import { sanitizeAddressToken } from '../utils/addressSelect';
import {
  validateServiceArea,
  SERVICE_UNAVAILABLE_MESSAGE,
} from '../config/serviceArea.config';

interface BackendServiceAreaResponse {
  success: boolean;
  data?: {
    serviceable: boolean;
    code: string | null;
    message: string | null;
    service_area: {
      slug: string;
      name: string;
      province: string | null;
      country: string;
    } | null;
  };
}

export interface ServiceAreaState {
  /** Active evaluated coordinates (selected address takes priority over GPS). */
  coords: { lat: number; lng: number } | null;
  /** True when valid coordinates are known AND fall inside Faisalabad. */
  isServiceable: boolean;
  /** True ONLY when valid coordinates are known AND fall outside Faisalabad. */
  isOutsideServiceArea: boolean;
  /** True when no valid location has been acquired/selected yet. */
  isLocationUnknown: boolean;
  /** Authoritative error message when unavailable. */
  errorMessage: string | null;
  /** Concise human-readable label for the selected area (e.g. "Chak 257 GB"). */
  selectedLocationLabel: string | null;
  /** True while confirming against the backend PostGIS endpoint. */
  isCheckingBackend: boolean;
}

function formatAreaLabel(
  locationMode: 'gps' | 'address',
  selectedAddress: {
    area?: string | null | undefined;
    landmark?: string | null | undefined;
    street?: string | null | undefined;
    address_line?: string | null | undefined;
    city?: string | null | undefined;
  } | null,
  currentAddress: {
    address_line?: string | null | undefined;
    formatted_address?: string | null | undefined;
    city?: string | null | undefined;
  } | null,
  currentCity: string | null,
): string | null {
  const clean = (v?: string | null) => {
    const s = sanitizeAddressToken(v);
    if (!s || s.toLowerCase() === 'pakistan' || s.toLowerCase() === 'punjab') return '';
    return s;
  };

  if (locationMode === 'address' && selectedAddress) {
    const area = clean(selectedAddress.area);
    const city = clean(selectedAddress.city);
    const firstLineSeg = clean(selectedAddress.address_line)
      .split(',')
      .map((p) => clean(p))
      .find(Boolean);
    return area || city || firstLineSeg || clean(selectedAddress.landmark) || clean(selectedAddress.street) || null;
  }

  const gpsCity = clean(currentCity) || clean(currentAddress?.city);
  if (gpsCity) return gpsCity;
  const firstGpsSeg = clean(currentAddress?.address_line || currentAddress?.formatted_address)
    .split(',')
    .map((p) => clean(p))
    .find(Boolean);
  return firstGpsSeg || null;
}

/**
 * Single source of truth for service-area eligibility in the Customer App.
 *
 * - Evaluates the customer's selected service address (or GPS when no address is picked).
 * - Uses the mirrored Faisalabad urban polygon for instant zero-flash UI gating.
 * - Cross-checks against the authoritative backend PostGIS endpoint
 *   (`GET /api/v1/bookings/address/service-area`) whenever signed in, so future
 *   service-area polygon updates in PostgreSQL take effect automatically.
 */
export function useServiceArea(): ServiceAreaState {
  const coords = useCustomerCoords();
  const locationMode = useLocationStore((s) => s.locationMode);
  const selectedAddress = useLocationStore((s) => s.selectedAddress);
  const currentAddress = useLocationStore((s) => s.currentAddress);
  const currentCity = useLocationStore((s) => s.currentCity);
  const isSignedIn = useAuthStore((s) => isSessionState(s.authState));

  const localCheck = useMemo(() => (coords ? validateServiceArea(coords) : null), [coords]);

  const roundedLat = coords ? roundCoordForQuery(coords.lat) : undefined;
  const roundedLng = coords ? roundCoordForQuery(coords.lng) : undefined;

  const backendQuery = useQuery({
    queryKey: ['service-area', roundedLat, roundedLng],
    queryFn: async ({ signal }) => {
      const res = await apiClient.get<BackendServiceAreaResponse>('/bookings/address/service-area', {
        params: { lat: coords!.lat, lng: coords!.lng },
        signal,
      });
      return res.data?.data ?? null;
    },
    enabled: Boolean(isSignedIn && coords),
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    retry: 1,
  });

  const selectedLocationLabel = useMemo(
    () => formatAreaLabel(locationMode, selectedAddress, currentAddress, currentCity),
    [locationMode, selectedAddress, currentAddress, currentCity],
  );

  if (!coords || !localCheck) {
    return {
      coords: null,
      isServiceable: true,
      isOutsideServiceArea: false,
      isLocationUnknown: true,
      errorMessage: null,
      selectedLocationLabel,
      isCheckingBackend: false,
    };
  }

  // Backend PostGIS answer wins once received; local polygon provides instant gating before response or offline.
  const serviceable =
    backendQuery.data !== undefined && backendQuery.data !== null
      ? Boolean(backendQuery.data.serviceable)
      : localCheck.isServiceable;

  return {
    coords,
    isServiceable: serviceable,
    isOutsideServiceArea: !serviceable,
    isLocationUnknown: false,
    errorMessage: serviceable ? null : (backendQuery.data?.message || SERVICE_UNAVAILABLE_MESSAGE),
    selectedLocationLabel,
    isCheckingBackend: Boolean(isSignedIn && backendQuery.isLoading),
  };
}
