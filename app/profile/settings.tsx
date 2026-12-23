import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Linking } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import {
  ArrowLeftIcon,
  DocumentIcon,
  InfoIcon,
  MoonIcon,
  ShieldCheckIcon,
} from '../../src/components/ui/Icon/icons';

import { useNotificationPreferences } from '../../src/hooks/useNotificationPreferences';
import {
  SettingsSection,
  SettingsRow,
  ThemeToggle,
  NotificationPreferenceGroup,
  AppVersionRow,
} from '../../src/components/settings';
import { fontFamily, fontSize, spacing } from '../../src/design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../src/theme/useAppTheme';
import { ThemedStatusBar } from '../../src/theme/ThemedStatusBar';
import { useThemeStore } from '../../src/store/theme.store';

/**
 * SettingsScreen (Uber / Foodpanda / Careem Minimalist Standard)
 *
 * Architecture & UX:
 * 1. Three clearly segregated grouped cards: Appearance, Notifications, and About & Legal.
 * 2. Visual Hierarchy: Clean typography, uniform 18px neutral icons, and aligned dividers.
 * 3. Modern Segmented Controls: Pill-style active state with consistent dimensions.
 * 4. Notification Switches: Tasklync Switch (white thumb, brand-green ON track, animated), full row touch target.
 * 5. Full Persistence: MMKV storage cache + background sync with graceful error handling.
 */
export default function SettingsScreen() {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const themePreference = useThemeStore((s) => s.preference);
  const setThemePreference = useThemeStore((s) => s.setPreference);
  const { preferences, togglePreference } = useNotificationPreferences();

  const handleBack = () => {
    router.back();
  };

  const handleOpenLegal = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch (_e) {}
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <ThemedStatusBar />

      {/* Screen Header */}
      <View style={styles.header}>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={handleBack}
          style={styles.backButton}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ArrowLeftIcon size={20} color={colors.iconPrimary} strokeWidth={2} />
        </TouchableOpacity>

        <Text style={styles.headerTitle} maxFontSizeMultiplier={1.3}>
          App Settings
        </Text>

        <View style={styles.headerRightSpacer} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + 40 },
        ]}
      >
        {/* 1. Appearance: follows the device by default */}
        <SettingsSection title="Appearance">
          <SettingsRow
            label="Theme"
            icon={<MoonIcon size={18} color={colors.iconSecondary} />}
            rightElement={<ThemeToggle value={themePreference} onChange={setThemePreference} />}
          />
        </SettingsSection>

        {/* 2. Notifications Section */}
        <SettingsSection title="Notifications">
          <NotificationPreferenceGroup
            preferences={preferences}
            onToggle={togglePreference}
          />
        </SettingsSection>

        {/* 3. About & Legal Section */}
        <SettingsSection title="About & Legal">
          <SettingsRow
            label="Terms of service"
            icon={<DocumentIcon size={18} color={colors.iconSecondary} />}
            showChevron={true}
            onPress={() => handleOpenLegal('https://tasklync.pk/terms')}
          />

          <SettingsRow
            label="Privacy policy"
            icon={<ShieldCheckIcon size={18} color={colors.iconSecondary} />}
            showChevron={true}
            onPress={() => handleOpenLegal('https://tasklync.pk/privacy')}
          />

          <AppVersionRow
            version={`v${Constants.expoConfig?.version ?? '1.0.0'}`}
            buildNumber={Constants.nativeBuildVersion ? `Build ${Constants.nativeBuildVersion}` : 'Production'}
            icon={<InfoIcon size={18} color={colors.iconSecondary} />}
          />
        </SettingsSection>
      </ScrollView>
    </View>
  );
}

const createStyles = ({ colors, palette }: AppTheme) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgApp,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm + 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.gray200,
    backgroundColor: palette.white,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.gray100,
  },
  headerTitle: {
    fontFamily: fontFamily.poppins.semiBold,
    fontSize: fontSize.h4 + 1,
    color: colors.textPrimary,
  },
  headerRightSpacer: {
    width: 36,
  },
  scrollContent: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.base,
  },
});
