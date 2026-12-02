/**
 * Whether the native address-picker map can be mounted safely. Pure (no React Native imports) so it
 * is unit-testable.
 *
 * Android uses the Google Maps SDK (PROVIDER_GOOGLE). If the build has no
 * `com.google.android.geo.API_KEY` (Expo only writes it when `android.config.googleMaps.apiKey` is
 * non-empty), creating the MapView throws `IllegalStateException: API key not found` on the native
 * side and the whole app dies. A JS error boundary cannot catch that, so the map must not be mounted.
 *
 * iOS uses Apple Maps (PROVIDER_DEFAULT) and needs no key.
 */
export type MapsPlatform = 'android' | 'ios' | 'web' | string;

export type NativeMapAvailability =
  | { available: true }
  | { available: false; reason: 'missing_api_key' };

export function nativeMapAvailability(platform: MapsPlatform, apiKey: unknown): NativeMapAvailability {
  if (platform !== 'android') return { available: true };
  const key = typeof apiKey === 'string' ? apiKey.trim() : '';
  return key ? { available: true } : { available: false, reason: 'missing_api_key' };
}
