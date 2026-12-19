import { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeftIcon,
  CameraIcon,
  CloseIcon,
  ImageIcon,
  LockIcon,
} from '../../src/components/ui/Icon/icons';
import * as ImagePicker from 'expo-image-picker';

import { BottomSheet } from '../../src/components/layout/BottomSheet';
import { FloatingLabelInput } from '../../src/components/ui/Input/FloatingLabelInput';
import {
  checkoutRadius,
  checkoutSpace,
  getCheckoutColors,
} from '../../src/components/booking/checkout/checkoutTokens';
import { useCurrentUser, useUpdateProfile, useUploadAvatar, useUpdatePreferences } from '../../src/hooks/useProfile';
import { useEditProfileForm } from '../../src/hooks/useEditProfileForm';
import { AvatarUploadRing } from '../../src/components/profile/AvatarUploadRing';
import { PreferenceToggleRow } from '../../src/components/profile/PreferenceToggleRow';
import { fontFamily, radius, spacing } from '../../src/design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../src/theme/useAppTheme';
import { ThemedStatusBar } from '../../src/theme/ThemedStatusBar';
import { showAlert } from '../../src/components/feedback/AppAlert';

export default function EditProfileScreen() {
  const theme = useAppTheme();
  const { colors } = theme;
  const c = getCheckoutColors(theme);
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const { user } = useCurrentUser();
  const { updateProfile, isUpdating } = useUpdateProfile();
  const { uploadAvatar, uploadProgress, isUploading } = useUploadAvatar();
  const { updatePreferences } = useUpdatePreferences();

  const {
    name,
    setName,
    email,
    setEmail,
    isDirty,
    canSave,
  } = useEditProfileForm(user);

  const [avatarUri, setAvatarUri] = useState<string | null>(user?.avatar_url || null);
  const [photoSheetVisible, setPhotoSheetVisible] = useState<boolean>(false);

  // Unsaved Changes Guard
  const handleBackPress = useCallback(() => {
    if (isDirty) {
      showAlert(
        'Discard changes?',
        'You have unsaved changes. Leave without saving?',
        [
          { text: 'Keep editing', style: 'cancel' },
          {
            text: 'Discard',
            style: 'destructive',
            onPress: () => router.back(),
          },
        ]
      );
    } else {
      router.back();
    }
  }, [isDirty, router]);

  // Handle Save
  const handleSave = async () => {
    if (!canSave || isUpdating) return;

    try {
      await updateProfile({
        name: name.trim(),
        email: email.trim() || undefined,
      });

      router.back();
    } catch (err: any) {
      showAlert("Couldn't update profile", err?.message || 'Please try again.');
    }
  };

  // Handle Photo Picker
  const handlePickPhoto = async (source: 'camera' | 'gallery') => {
    setPhotoSheetVisible(false);

    try {
      let result: ImagePicker.ImagePickerResult;

      if (source === 'camera') {
        const { granted } = await ImagePicker.requestCameraPermissionsAsync();
        if (!granted) {
          showAlert('Camera access needed', 'Allow camera access in Settings to take a profile photo.');
          return;
        }
        result = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.8,
        });
      } else {
        const { granted } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!granted) {
          showAlert('Photo access needed', 'Allow photo access in Settings to choose a profile photo.');
          return;
        }
        result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.8,
        });
      }

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const selectedLocalUri = result.assets[0].uri;
      setAvatarUri(selectedLocalUri);

      const newAvatarUrl = await uploadAvatar(selectedLocalUri);
      setAvatarUri(newAvatarUrl);
    } catch (_err) {
      // Handled in hook
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flexOne}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.container, { paddingTop: Math.max(insets.top, 12) }]}>
        <ThemedStatusBar />

        {/* Navigation Header */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={handleBackPress}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <ArrowLeftIcon size={22} color={c.textPrimary} />
          </TouchableOpacity>

          <Text style={styles.headerTitle}>Edit Profile</Text>

          <TouchableOpacity
            activeOpacity={0.8}
            style={[
              styles.saveButton,
              canSave ? styles.saveButtonActive : styles.saveButtonDisabled,
            ]}
            onPress={handleSave}
            disabled={!canSave || isUpdating}
            accessibilityRole="button"
            accessibilityLabel="Save Profile Changes"
          >
            {isUpdating ? (
              <ActivityIndicator size="small" color={c.onAccent} />
            ) : (
              <Text
                style={[
                  styles.saveButtonText,
                  canSave ? styles.saveTextActive : styles.saveTextDisabled,
                ]}
              >
                Save
              </Text>
            )}
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 24 },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* 1. Avatar Section */}
          <View style={styles.avatarSection}>
            <AvatarUploadRing
              imageUri={avatarUri || user?.avatar_url}
              name={name || user?.name}
              progress={uploadProgress}
              size={92}
              showEditBadge={!isUploading}
              onPress={() => setPhotoSheetVisible(true)}
            />
            <Text style={styles.avatarHintText}>
              {isUploading ? 'Uploading photo...' : 'Tap photo to change'}
            </Text>
          </View>

          {/* 2. Personal Information Section (Floating-Label Inputs) */}
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionLabel} accessibilityRole="header">
              Personal information
            </Text>

            <View style={styles.formCard}>
              {/* Full Name Floating-Label Input */}
              <FloatingLabelInput
                label="Full Name"
                value={name}
                onChangeText={setName}
                autoCapitalize="words"
                surfaceBackgroundColor={c.surface}
                accessibilityLabel="Full Name"
              />

              {/* Phone Number (Floating Notch Border — Verified & Read-Only) */}
              <View style={styles.phoneFieldWrap}>
                <View style={styles.phoneFieldBox}>
                  <View style={styles.phoneLabelNotch}>
                    <Text style={styles.phoneLabelText} numberOfLines={1}>
                      Phone Number
                    </Text>
                  </View>
                  <Text style={styles.phoneValueText} numberOfLines={1}>
                    {user?.phone || '+92 300 0000000'}
                  </Text>
                  <LockIcon size={15} color={c.textTertiary} strokeWidth={1.9} />
                </View>
                <Text style={styles.fieldNote}>
                  Verified and linked to account security.
                </Text>
              </View>

              {/* Email Address Floating-Label Input */}
              <FloatingLabelInput
                label="Email Address (Optional)"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                surfaceBackgroundColor={c.surface}
                accessibilityLabel="Email Address (Optional)"
              />
            </View>
          </View>

          {/* 3. Redesigned Preferences Section */}
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionLabel} accessibilityRole="header">
              Preferences
            </Text>

            <View style={styles.preferencesCard}>
              <PreferenceToggleRow
                label="Display language"
                subtitle="App interface language"
                options={[
                  { label: 'English', value: 'en' },
                  { label: 'اردو', value: 'ur' },
                ]}
                selectedValue={user?.preferred_language || 'en'}
                onSelect={(val) => updatePreferences({ preferred_language: val as any })}
              />

              <PreferenceToggleRow
                label="Currency"
                subtitle="Estimates and invoices"
                options={[
                  { label: 'PKR', value: 'PKR' },
                  { label: 'USD', value: 'USD' },
                ]}
                selectedValue={user?.preferred_currency || 'PKR'}
                onSelect={(val) => updatePreferences({ preferred_currency: val as any })}
                isLast
              />
            </View>
          </View>
        </ScrollView>

        {/* Photo Selection BottomSheet */}
        <BottomSheet
          visible={photoSheetVisible}
          onClose={() => setPhotoSheetVisible(false)}
          snapPoints={['auto']}
          contentPadding={true}
        >
          <View style={styles.photoSheetContent}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Change Profile Photo</Text>
              <TouchableOpacity
                style={styles.sheetCloseBtn}
                onPress={() => setPhotoSheetVisible(false)}
              >
                <CloseIcon size={20} color={colors.iconSecondary} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              activeOpacity={0.75}
              style={styles.sheetOption}
              onPress={() => handlePickPhoto('camera')}
            >
              <View style={styles.optionIconCircle}>
                <CameraIcon size={20} color={colors.iconPrimary} />
              </View>
              <View style={styles.optionTextCol}>
                <Text style={styles.optionTitle}>Take New Photo</Text>
                <Text style={styles.optionSubtitle}>Open camera to capture image</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.75}
              style={[styles.sheetOption, { borderBottomWidth: 0 }]}
              onPress={() => handlePickPhoto('gallery')}
            >
              <View style={styles.optionIconCircle}>
                <ImageIcon size={20} color={colors.iconPrimary} />
              </View>
              <View style={styles.optionTextCol}>
                <Text style={styles.optionTitle}>Choose from Library</Text>
                <Text style={styles.optionSubtitle}>Select from your photos</Text>
              </View>
            </TouchableOpacity>
          </View>
        </BottomSheet>
      </View>
    </KeyboardAvoidingView>
  );
}

const createStyles = (theme: AppTheme) => {
  const { colors, isDark } = theme;
  const c = getCheckoutColors(theme);
  const idleBorder = isDark ? colors.border : '#DADFDA';

  return StyleSheet.create({
    flexOne: {
      flex: 1,
    },
    container: {
      flex: 1,
      backgroundColor: c.bg,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: checkoutSpace.lg,
      paddingVertical: 10,
      backgroundColor: c.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    backButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerTitle: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 17,
      lineHeight: 22,
      letterSpacing: -0.3,
      color: c.textPrimary,
    },
    saveButton: {
      paddingHorizontal: 16,
      height: 34,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      minWidth: 64,
    },
    saveButtonActive: {
      backgroundColor: c.accent,
    },
    saveButtonDisabled: {
      backgroundColor: c.disabledBg,
    },
    saveButtonText: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 13.5,
      textAlign: 'center',
      includeFontPadding: false,
    },
    saveTextActive: {
      color: c.onAccent,
    },
    saveTextDisabled: {
      color: c.disabledText,
    },
    scrollView: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: checkoutSpace.xl,
      paddingTop: checkoutSpace.lg,
      gap: checkoutSpace.xl,
    },
    avatarSection: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: checkoutSpace.sm,
      gap: checkoutSpace.sm,
    },
    avatarHintText: {
      fontFamily: fontFamily.inter.medium,
      fontSize: 13,
      color: c.textSecondary,
    },
    sectionBlock: {
      gap: checkoutSpace.sm,
    },
    sectionLabel: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 13,
      lineHeight: 18,
      color: c.textSecondary,
    },
    formCard: {
      backgroundColor: c.surface,
      borderRadius: checkoutRadius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: checkoutSpace.lg,
      gap: checkoutSpace.lg,
    },
    phoneFieldWrap: {
      paddingTop: 6,
    },
    phoneFieldBox: {
      height: 54,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: idleBorder,
      backgroundColor: c.surface,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      position: 'relative',
      gap: 10,
    },
    phoneLabelNotch: {
      position: 'absolute',
      top: -9,
      left: 10,
      paddingHorizontal: 5,
      backgroundColor: c.surface,
      zIndex: 2,
    },
    phoneLabelText: {
      fontFamily: fontFamily.inter.regular,
      fontSize: 12.5,
      lineHeight: 16,
      color: c.textSecondary,
      includeFontPadding: false,
    },
    phoneValueText: {
      flex: 1,
      fontFamily: fontFamily.inter.medium,
      fontSize: 16,
      color: c.textSecondary,
      fontVariant: ['tabular-nums'],
    },
    fieldNote: {
      fontFamily: fontFamily.inter.regular,
      fontSize: 12,
      lineHeight: 16,
      color: c.textTertiary,
      marginTop: 6,
      marginLeft: 4,
    },
    preferencesCard: {
      backgroundColor: c.surface,
      borderRadius: checkoutRadius.card,
      borderWidth: 1,
      borderColor: c.border,
      overflow: 'hidden',
    },
    photoSheetContent: {
      paddingBottom: spacing.md,
    },
    sheetHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.md,
    },
    sheetTitle: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 18,
      color: c.textPrimary,
    },
    sheetCloseBtn: {
      padding: 4,
    },
    sheetOption: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    optionIconCircle: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: c.bg,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: spacing.md,
    },
    optionTextCol: {
      flex: 1,
    },
    optionTitle: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 15,
      color: c.textPrimary,
      marginBottom: 2,
    },
    optionSubtitle: {
      fontFamily: fontFamily.inter.regular,
      fontSize: 13,
      color: c.textSecondary,
    },
  });
};
