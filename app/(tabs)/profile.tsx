import { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Linking, Platform } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { LogoutIcon } from '../../src/components/ui/Icon/icons';

import { useCurrentUser } from '../../src/hooks/useProfile';
import { useCustomerStats } from '../../src/hooks/useCustomerStats';
import { useLogout } from '../../src/hooks/useLogout';
import { useDeleteAccount } from '../../src/hooks/useDeleteAccount';
import { PROFILE_MENU_SECTIONS } from '../../src/config/profileMenu.config';
import { ProfileMenuItemConfig } from '../../src/types/user.types';
import { ProfileHeader } from '../../src/components/profile/ProfileHeader';
import { ProfileStatsRow } from '../../src/components/profile/ProfileStatsRow';
import { ProfileMenuSection } from '../../src/components/profile/ProfileMenuSection';
import { LogoutConfirmSheet, showNativeLogoutActionSheet } from '../../src/components/feedback/LogoutConfirmSheet';
import { DeleteAccountSheet } from '../../src/components/feedback/DeleteAccountSheet';
import { DeleteAccountReason } from '../../src/types/moderation.types';
import { fontFamily } from '../../src/design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../src/theme/useAppTheme';
import { ThemedStatusBar } from '../../src/theme/ThemedStatusBar';

/**
 * ProfileScreen (Day 35, 37 & 38 Profile & Account Control Hub)
 *
 * Implements Principal-level React Native & UX Architecture:
 * - Instant cached loads (5-min staleTime) with background refetch
 * - Data-driven menu sections (Serial Position & Hick's Law)
 * - Standalone routine Log Out row with calm 2-option sheet
 * - High-Friction 2-Step Delete Account flow with Peak-End goodbye screen
 */
export default function ProfileScreen() {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const { user, isRefetching, refetch } = useCurrentUser();
  const stats = useCustomerStats();
  // Live COUNT from booking-service; if that call fails, the server's own counter from /users/me (still real data).
  const completedBookings = stats.completedBookings ?? (stats.isError ? user?.stats?.completed_bookings : undefined);

  // Bookings can finish while away (worker marks done, auto-confirm): refresh the count whenever the tab is shown.
  const refetchStats = stats.refetch;
  useFocusEffect(
    useCallback(() => {
      void refetchStats();
    }, [refetchStats])
  );

  const handleRefresh = useCallback(() => {
    void refetch();
    void refetchStats();
  }, [refetch, refetchStats]);
  const { logout, isLoggingOut } = useLogout();
  const { deleteAccount, isDeleting } = useDeleteAccount();

  const [logoutModalVisible, setLogoutModalVisible] = useState<boolean>(false);
  const [deleteSheetVisible, setDeleteSheetVisible] = useState<boolean>(false);

  const handleTriggerLogout = () => {
    const handledByNativeIOS = showNativeLogoutActionSheet(() => logout());
    if (!handledByNativeIOS) {
      setLogoutModalVisible(true);
    }
  };

  // Handle menu item interactions
  const handleMenuItemPress = useCallback(
    async (item: ProfileMenuItemConfig) => {
      if (item.route) {
        router.push(item.route as any);
        return;
      }

      if (item.action === 'logout') {
        handleTriggerLogout();
        return;
      }

      if (item.action === 'delete_account') {
        setDeleteSheetVisible(true);
        return;
      }

      if (item.action === 'contact_support') {
        router.push('/profile/support' as any);
        return;
      }

      if (item.action === 'rate_app') {
        const androidStoreUrl = 'market://details?id=com.tasklync.user';
        const androidWebFallback = 'https://play.google.com/store/apps/details?id=com.tasklync.user';
        if (Platform.OS === 'android') {
          try {
            await Linking.openURL(androidStoreUrl);
          } catch {
            Linking.openURL(androidWebFallback).catch(() => {});
          }
        }
        return;
      }

      if (item.action === 'open_link' && item.externalUrl) {
        try {
          await Linking.openURL(item.externalUrl);
        } catch {}
      }
    },
    [router]
  );

  const handleConfirmDelete = async (reason?: DeleteAccountReason) => {
    await deleteAccount(reason);
  };

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top, 12) }]}>
      <ThemedStatusBar />

      {/* Screen Header Bar */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>My Profile</Text>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 100 },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Profile Header Anchor */}
        <ProfileHeader
          user={user}
          onEditPress={() => router.push('/profile/edit' as any)}
        />

        {/* 2. Stats Summary Row */}
        <ProfileStatsRow
          completedBookings={completedBookings}
          isLoading={stats.isLoading}
          isError={stats.isError && completedBookings === undefined}
          onRetry={() => void refetchStats()}
          onPress={() => router.push('/profile/booking-history' as any)}
        />

        {/* 3. Data-Driven Menu Sections */}
        {PROFILE_MENU_SECTIONS.map((section) => (
          <ProfileMenuSection
            key={section.id}
            section={section}
            onPressItem={handleMenuItemPress}
          />
        ))}

        {/* 4. Standalone Log Out Card (Cohesive with menu cards, distinct danger tone) */}
        <TouchableOpacity
          activeOpacity={0.75}
          style={styles.logoutCard}
          onPress={handleTriggerLogout}
          accessibilityRole="button"
          accessibilityLabel="Log out of Tasklync"
        >
          <View style={styles.logoutIconContainer}>
            <LogoutIcon size={18} color={colors.textDanger} strokeWidth={2.2} />
          </View>
          <Text style={styles.logoutCardText}>Log Out</Text>
        </TouchableOpacity>

        {/* 5. Version & Security Footer */}
        <View style={styles.footerNote}>
          <Text style={styles.versionText}>
            Tasklync v{Constants.expoConfig?.version ?? '1.0.0'}
            {Constants.nativeBuildVersion ? ` (Build ${Constants.nativeBuildVersion})` : ''}
          </Text>
        </View>
      </ScrollView>

      {/* Confirmation Dialogs */}
      <LogoutConfirmSheet
        visible={logoutModalVisible}
        onConfirm={async () => {
          setLogoutModalVisible(false);
          await logout();
        }}
        onCancel={() => setLogoutModalVisible(false)}
        isLoading={isLoggingOut}
      />

      <DeleteAccountSheet
        visible={deleteSheetVisible}
        onClose={() => setDeleteSheetVisible(false)}
        onDeleteAccount={handleConfirmDelete}
        isLoading={isDeleting}
      />
    </View>
  );
}

const createStyles = ({ colors }: AppTheme) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgApp,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 14,
    backgroundColor: colors.bgApp,
  },
  headerTitle: {
    fontFamily: fontFamily.jakarta.bold,
    fontSize: 24,
    color: colors.textPrimary,
    letterSpacing: -0.5,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 4,
  },
  logoutCard: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 54,
    paddingVertical: 14,
    marginTop: 4,
    marginBottom: 16,
  },
  logoutIconContainer: {
    width: 28,
    alignItems: 'flex-start',
    justifyContent: 'center',
    marginRight: 10,
  },
  logoutCardText: {
    fontFamily: fontFamily.jakarta.semiBold,
    fontSize: 14.5,
    color: colors.textDanger,
    letterSpacing: -0.2,
  },
  footerNote: {
    alignItems: 'center',
    paddingVertical: 12,
    gap: 4,
  },
  versionText: {
    fontFamily: fontFamily.jakarta.medium,
    fontSize: 12,
    color: colors.textMuted,
  },
  copyText: {
    fontFamily: fontFamily.jakarta.regular,
    fontSize: 11,
    color: colors.textDisabled,
  },
});
