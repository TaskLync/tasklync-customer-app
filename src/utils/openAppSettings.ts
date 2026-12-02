import { Linking, Platform } from 'react-native';
import { showAlert } from '../components/feedback/AppAlert';

/**
 * Opens this app's system settings page (to turn on location, notifications, ...).
 *  - iOS:     the app's page in Settings ("app-settings:")
 *  - Android: Linking.openSettings()
 *  - Web:     browsers have no app settings page and react-native-web's Linking has no openSettings()
 *             (calling it throws "openSettings is not a function"), so explain where to allow it.
 * Never throws.
 */
export function openAppSettings(webHint = "Allow this site's permission in your browser's site settings, then try again."): void {
  try {
    if (Platform.OS === 'ios') {
      Linking.openURL('app-settings:').catch(() => {});
    } else if (Platform.OS === 'android' && typeof Linking.openSettings === 'function') {
      Linking.openSettings().catch(() => {});
    } else {
      showAlert('Open your browser settings', webHint, undefined, { type: 'info' });
    }
  } catch {
    // Settings could not be opened: nothing else to do.
  }
}
