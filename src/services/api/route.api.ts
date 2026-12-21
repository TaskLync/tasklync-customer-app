/**
 * Road-following driving directions via the backend Google Routes API v2 proxy
 * (`GET /api/v1/bookings/address/route`). Never exposes a web-service API key
 * in the app and never invents a straight-line fallback.
 */

import { apiClient } from './client';
import { decodePolyline, LatLng, MapCoordinate } from '../../utils/polyline';

export interface RouteAlternative {
  distanceMeters: number;
  durationSeconds: number;
  coordinates: MapCoordinate[];
}

export interface DrivingRouteResult {
  distanceMeters: number;
  durationSeconds: number;
  coordinates: MapCoordinate[];
  alternatives: RouteAlternative[];
}

export const routeApi = {
  async fetchDrivingRoute(
    origin: LatLng,
    destination: LatLng
  ): Promise<DrivingRouteResult | null> {
    const response = await apiClient.get<any>('/bookings/address/route', {
      params: {
        origin_lat: origin.lat,
        origin_lng: origin.lng,
        dest_lat: destination.lat,
        dest_lng: destination.lng,
      },
      timeout: 10_000,
    });

    const envelope = response.data?.data ?? response.data;
    const raw = envelope?.route ?? envelope;
    if (!raw || typeof raw !== 'object' || typeof raw.polyline !== 'string' || !raw.polyline) {
      return null;
    }

    const coordinates = decodePolyline(raw.polyline);
    if (coordinates.length < 2) {
      return null;
    }

    const distanceMeters = Number(raw.distance_m);
    const durationSeconds = Number(raw.duration_in_traffic_s ?? raw.duration_s);
    if (!Number.isFinite(distanceMeters) || !Number.isFinite(durationSeconds)) {
      return null;
    }

    const rawAlts: any[] = Array.isArray(raw.alternatives) ? raw.alternatives : [];
    const alternatives: RouteAlternative[] = rawAlts
      .map((alt) => {
        const coords = decodePolyline(alt?.polyline);
        const d = Number(alt?.distance_m);
        const t = Number(alt?.duration_in_traffic_s ?? alt?.duration_s);
        if (coords.length < 2 || !Number.isFinite(d) || !Number.isFinite(t)) return null;
        return { distanceMeters: d, durationSeconds: t, coordinates: coords };
      })
      .filter((x): x is RouteAlternative => x !== null);

    return {
      distanceMeters,
      durationSeconds,
      coordinates,
      alternatives,
    };
  },
};
