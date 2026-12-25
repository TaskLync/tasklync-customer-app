import { ExpoConfig, ConfigContext } from 'expo/config';

// Maps SDK key for the native map only (restrict it to the Android package + SHA-1 and the iOS
// bundle id in Google Cloud). Provided by the environment / EAS environment variables — never
// committed. Geocoding & Places are called through the backend proxy, so the app needs no
// web-service key (audit LOC-003).
// Prefer GOOGLE_MAPS_KEY (Customer App's own EAS secret) so it never accidentally inherits the Worker App's key
// when both apps share the same Expo project.
const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_KEY || process.env.EXPO_PUBLIC_GOOGLE_MAPS_KEY || '';

// Without this key the Android Google Maps SDK crashes the app natively the moment a map is shown
// (Add Address). `.env` is git-ignored, so EAS cloud builds do NOT get it: the key must be stored as an
// EAS environment variable (expo.dev → Project → Environment variables, or
// `eas env:create --name GOOGLE_MAPS_KEY --value <key> --visibility sensitive --environment production`
// and the same for `preview` / `development`). A cloud Android build without it fails here instead
// of shipping an APK that crashes. Local runs only warn (the app disables the map gracefully).
if (!GOOGLE_MAPS_API_KEY.trim()) {
  const message =
    '[app.config] GOOGLE_MAPS_KEY is not set: the Android map (Add Address) will be disabled. ' +
    'Set it in .env for local builds and as an EAS environment variable for cloud builds.';
  if (process.env.EAS_BUILD === 'true' && process.env.EAS_BUILD_PLATFORM === 'android') {
    throw new Error(message);
  }
  console.warn(message);
}

/** TaskLync brand green (#16A34A, the app's `primaryDark`): launcher icon, splash and Android accent. */
const BRAND_GREEN = '#16A34A';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Tasklync',
  slug: 'tasklync-org',
  owner: 'uzairsarwars-team',
  version: '1.0.0',
  scheme: 'tasklync',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  userInterfaceStyle: 'automatic',
  // Android `colorPrimary`. Without it Expo writes its template default (#023c69).
  primaryColor: BRAND_GREEN,
  // The launch splash is configured on the `expo-splash-screen` plugin below. SDK 57 no longer reads a
  // top-level `splash` key, so it must not be reintroduced here (it would silently do nothing).
  ios: {
    bundleIdentifier: 'com.tasklync.user',
    supportsTablet: false,
    // Universal Links: requires https://tasklync.pk/.well-known/apple-app-site-association
    associatedDomains: ['applinks:tasklync.pk'],
    infoPlist: {
      // Foreground ("While Using") only — the app never tracks location in the background (audit LOC-021).
      NSLocationWhenInUseUsageDescription:
        'Tasklync uses your location while you use the app to find nearby professionals and to place your service address on the map.',
      NSCameraUsageDescription: 'Tasklync needs access to your camera to take profile photos.',
      NSPhotoLibraryUsageDescription: 'Tasklync needs access to your photo library to select profile photos.',
      NSPhotoLibraryAddUsageDescription: 'Tasklync needs access to save photos.',
    },
  },
  android: {
    package: 'com.tasklync.user',
    versionCode: 1,
    googleServicesFile: './google-services.json',
    // 'resize' (default): Android resizes the root window when the keyboard opens.
    // This allows chat message lists to adapt dynamically, keeps the ChatHeader pinned,
    // and pairs cleanly with KeyboardAvoidingView behavior=undefined on Android without double-adjustment.
    softwareKeyboardLayoutMode: 'resize',
    // Verified App Links: requires https://tasklync.pk/.well-known/assetlinks.json (see deployment/deep-linking).
    // Only entity pages open the app; the rest of tasklync.pk (terms, privacy, ...) stays in the browser.
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: true,
        data: ['/worker', '/company'].map((pathPrefix) => ({
          scheme: 'https',
          host: 'tasklync.pk',
          pathPrefix,
        })),
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ],
    adaptiveIcon: {
      foregroundImage: './assets/images/android-icon-foreground.png',
      // Android 13+ themed (monochrome) launcher icons use this silhouette instead of a generated one.
      monochromeImage: './assets/images/android-icon-monochrome.png',
      backgroundColor: BRAND_GREEN,
    },
    config: {
      googleMaps: {
        apiKey: GOOGLE_MAPS_API_KEY,
      },
    },
    permissions: [
      'ACCESS_COARSE_LOCATION',
      'ACCESS_FINE_LOCATION',
      'CAMERA',
      'RECEIVE_BOOT_COMPLETED',
      'VIBRATE',
      'POST_NOTIFICATIONS',
      'WAKE_LOCK',
    ],
    // Play Store compliance: prevent Expo plugins from merging broad media/storage/mic permissions.
    // Image/video picking uses Android's system Photo Picker (no READ_MEDIA_* required on Android 13+),
    // and the camera is only used for photos (no microphone/audio recording).
    blockedPermissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.READ_MEDIA_IMAGES',
      'android.permission.READ_MEDIA_VIDEO',
      'android.permission.READ_MEDIA_AUDIO',
      'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
    ],
  },
  plugins: [
    'expo-router',
    './plugins/withTransparentNavigationBar',
    // Chat photo "Save to gallery": write-only access (iOS "Add Photos Only", string set in infoPlist above).
    // Photos only on Android 13+ (no video / audio media permissions); the app never reads the gallery.
    [
      'expo-media-library',
      {
        isAccessMediaLocationEnabled: false,
        granularPermissions: ['photo'],
      },
    ],
    'expo-font',
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          'Tasklync uses your location while you use the app to find nearby professionals and to place your service address on the map.',
        // `false` removes the "Always" usage strings (expo-location plugin → IOSConfig.Permissions).
        locationAlwaysAndWhenInUsePermission: false,
        locationAlwaysPermission: false,
        isIosBackgroundLocationEnabled: false,
        isAndroidBackgroundLocationEnabled: false,
      },
    ],
    [
      'expo-camera',
      {
        cameraPermission: 'Allow $(PRODUCT_NAME) to access your camera.',
        recordAudioAndroid: false,
      },
    ],
    [
      'expo-notifications',
      {
        // Android small icon (status bar + shade). Dedicated asset: the white TL silhouette spans 20dp of the
        // 24dp canvas. Do NOT reuse the adaptive-icon monochrome — its 66% launcher safe-zone padding made the
        // mark ~10dp wide. Regenerate with `node scripts/generate-notification-icon.js`.
        icon: './assets/images/notification-icon.png',
        // Shade accent: Android 12+ draws the small icon inside a circle of this color (same green as the
        // launcher icon background), giving the white-TL-on-green badge. Must stay equal to BRAND_GREEN.
        color: BRAND_GREEN,
        defaultChannel: 'tasklync_general_notifications',
        sounds: [
          './assets/sounds/message_receive.wav',
          './assets/sounds/message_send.wav',
        ],
      },
    ],
    'expo-secure-store',
    'expo-image',
    [
      // Must be configured: listed without options this plugin is a no-op, and the APK then ships the
      // native template's placeholder `splashscreen_logo` as the launch window background (the
      // non-TaskLync graphic seen on Android 11 and older / slower devices).
      'expo-splash-screen',
      {
        backgroundColor: BRAND_GREEN,
        image: './assets/images/splash-icon.png',
        resizeMode: 'contain',
        // dp. The TL mark fills ~80% x 56% of the source, so its diagonal (~156dp) stays inside the
        // 192dp circle Android 12+ shows on the 288dp splash canvas: no clipping of the T or L corners.
        imageWidth: 160,
      },
    ],
    'expo-status-bar',
    'expo-web-browser',
    'expo-asset',
  ],
  experiments: {
    typedRoutes: true,
  },
 
  extra: {
    apiBaseUrl: process.env.API_BASE_URL,
    googleMapsKey: GOOGLE_MAPS_API_KEY,
     "eas": {
      "projectId": "b6518834-f5c8-4c18-9cfa-33a2fc8453d4"

            }
  },
 
});
