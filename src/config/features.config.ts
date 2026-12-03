/**
 * Feature switches, read from EXPO_PUBLIC_* values in .env (or the EAS build environment).
 * Expo bakes them in at build time: after changing one, restart with `npx expo start -c` or make a new build.
 * Each must be referenced as process.env.EXPO_PUBLIC_<NAME> literally, or Expo will not inline it.
 */
const isOn = (value: string | undefined): boolean => (value ?? '').trim().toLowerCase() === 'true';

/**
 * Demand surge (higher price when few workers are nearby). Off by default.
 * Off: the bill never shows a separate "Surge / demand" line; the server's service charge is shown as one amount.
 * Keep it in step with booking-service DEMAND_SURGE_ENABLED, which decides whether surge is charged at all.
 */
export const DEMAND_SURGE_ENABLED = isOn(process.env.EXPO_PUBLIC_DEMAND_SURGE_ENABLED);
