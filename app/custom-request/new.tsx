import { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  Modal,
  Pressable,
  BackHandler,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import {
  AlertCircleIcon,
  ArrowLeftIcon,
  CalendarIcon,
  CameraIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  CloseIcon,
  CloudUploadIcon,
  ImageIcon,
  LocationIcon,
  PlusIcon,
  ShieldCheckIcon,
  StarIcon,
  VideoIcon,
} from '../../src/components/ui/Icon/icons';

import { fontFamily, layout } from '../../src/design';
import { WorkerAvatar } from '../../src/components/worker/WorkerAvatar';
import { WorkerProfileLink } from '../../src/components/worker/WorkerProfileLink';
import { SkeletonCircle, SkeletonGroup, SkeletonText } from '../../src/components/ui/Skeleton';
import { useWorkerProfile } from '../../src/hooks/useWorkerProfile';
import { isAgencyProvider, providerTypeHint } from '../../src/utils/providerHint';
import { useAddresses } from '../../src/hooks/useAddresses';
import { useLocationStore } from '../../src/store/location.store';
import { validateServiceArea, SERVICE_UNAVAILABLE_MESSAGE } from '../../src/config/serviceArea.config';
import { AddAddressBottomSheet, AddAddressBottomSheetRef } from '../../src/components/address/AddAddressBottomSheet';
import { useCustomRequestMediaUpload } from '../../src/hooks/custom-requests/useCustomRequestMediaUpload';
import { useCreateCustomRequest } from '../../src/hooks/custom-requests/useCreateCustomRequest';
import { resolveBookingLocation } from '../../src/utils/activeAddress';
import { CreateCustomRequestDto, CustomServiceRequestMediaInput } from '../../src/types/customRequest.types';
import { QuoteDateSheet } from '../../src/components/customRequest/QuoteDateSheet';
import { QuoteTimeSheet } from '../../src/components/customRequest/QuoteTimeSheet';
import {
  formatPreferredTime,
  formatQuoteDate,
  isTimeInPast,
  validateQuoteSchedule,
  type PreferredTime,
} from '../../src/utils/quoteSchedule';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../src/theme/useAppTheme';
import { showAlert } from '../../src/components/feedback/AppAlert';
const PRO_AVATAR_SIZE = 52;

// Normalized address interface supporting all address structures in the app
interface NormalizedAddress {
  id: string;
  label: string;
  street: string;
  city: string;
  latitude: number;
  longitude: number;
  is_default?: boolean;
}

export default function NewCustomRequestScreen() {
  const { colors, palette } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ workerId?: string; categoryId?: string; providerType?: string }>();
  const workerId = params.workerId || '';
  const initialCategoryId = params.categoryId || '';
  // Set by the agency (company) profile. The server still verifies it against the real account.
  const openedFromAgencyProfile = params.providerType === 'COMPANY';

  const addAddressSheetRef = useRef<AddAddressBottomSheetRef>(null);

  // Flow Step: exactly 1 (Describe Problem) or 2 (Location & Availability)
  const [step, setStep] = useState<1 | 2>(1);

  // Screen 1: Problem state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [focusedField, setFocusedField] = useState<'title' | 'description' | null>(null);

  // ── Keyboard: keep "Describe the issue" above the keyboard ───────────────────────
  // Root cause of the field being hidden: Expo SDK 57 runs Android edge-to-edge, where the window is
  // NOT resized for the keyboard (adjustResize has no effect), and this screen's KeyboardAvoidingView
  // had behavior=undefined on Android, so nothing moved; the absolutely positioned bottom bar also
  // covered the lowest part of the form. Now one KeyboardAvoidingView (behavior 'padding' on both
  // platforms) shrinks the form + bottom bar, and the ScrollView reveals the description field from
  // layout events only (focus, viewport resize, field growth): no timers, no fixed keyboard heights.
  const step1ScrollRef = useRef<ScrollView>(null);
  const scrollY = useRef(0);
  const viewportH = useRef(0);
  const descriptionFrame = useRef({ y: 0, height: 0 });
  const descriptionFocused = useRef(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvt, () => setKeyboardVisible(true));
    const hide = Keyboard.addListener(hideEvt, () => setKeyboardVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  /**
   * Smallest scroll that shows the whole description field (label + box + a little air). When the field is
   * taller than the visible area, its bottom wins: that is where the caret is while typing.
   */
  const revealDescription = useCallback(() => {
    if (!descriptionFocused.current || viewportH.current <= 0) return;
    const { y, height } = descriptionFrame.current;
    const gap = 16;
    const minY = y + height + gap - viewportH.current; // field bottom just above the visible bottom
    const maxY = y - gap;                               // field top just below the visible top
    const current = scrollY.current;
    const target = minY > maxY ? minY : Math.min(Math.max(current, minY), maxY);
    if (Math.abs(target - current) > 1) {
      step1ScrollRef.current?.scrollTo({ y: Math.max(0, target), animated: true });
    }
  }, []);

  // Screen 2: Location & Availability state
  const [selectedAddress, setSelectedAddress] = useState<NormalizedAddress | null>(null);
  // Requested schedule (a request, not a reservation): Pakistan calendar date + exact start time.
  const [preferredDate, setPreferredDate] = useState<string | null>(null); // YYYY-MM-DD
  const [preferredTime, setPreferredTime] = useState<PreferredTime | null>(null);

  // Modals
  const [mediaPickerVisible, setMediaPickerVisible] = useState(false);
  const [addressPickerVisible, setAddressPickerVisible] = useState(false);
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [timePickerVisible, setTimePickerVisible] = useState(false);
  // Synchronous double-submit latch (isPending only flips on the next render).
  const submitting = useRef(false);

  // Errors
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  // Worker query
  const { worker, isLoading: isWorkerLoading } = useWorkerProfile(workerId);

  // Agency (company) vs individual worker. The profile mapper defaults to INDIVIDUAL when the endpoint
  // omits the type, so "agency" is trusted from either signal, but "individual" is never asserted.
  const isAgency = isAgencyProvider({ openedFromAgencyProfile, profileProviderType: worker?.provider_type });
  const providerDisplayName = isAgency ? worker?.business_name || worker?.name : worker?.name;

  // Addresses query & location store
  const { addresses } = useAddresses();
  const storeSelectedAddress = useLocationStore((s) => s.selectedAddress);

  // Media upload hook
  const {
    slots,
    pickFromCamera,
    pickFromGallery,
    removeSlot,
    retrySlot,
    isUploadingAny,
    hasErrors,
    firstErrorMessage,
    totalCount,
    maxCount,
  } = useCustomRequestMediaUpload();

  // Create Request Mutation
  const createMutation = useCreateCustomRequest();

  // Handle hardware back on Android: return from Step 2 to Step 1 seamlessly
  useEffect(() => {
    const handleHardwareBack = () => {
      if (step === 2) {
        setStep(1);
        return true;
      }
      return false;
    };

    const subscription = BackHandler.addEventListener('hardwareBackPress', handleHardwareBack);
    return () => subscription.remove();
  }, [step]);

  // Initialize selected address from the saved default / first saved address / the app's active
  // saved address. A custom request needs a confirmed, SAVED address: a raw GPS point with the text
  // "<city>, Pakistan" gave the worker no street at all (audit LOC-013), so there is no GPS default.
  useEffect(() => {
    if (selectedAddress) return;

    const defaultAddr = addresses.find((a) => a.is_default) || addresses[0] || storeSelectedAddress;
    if (defaultAddr && Number.isFinite(defaultAddr.lat) && Number.isFinite(defaultAddr.lng)) {
      setSelectedAddress({
        id: defaultAddr.id,
        label: defaultAddr.label || 'Home',
        street: defaultAddr.address_line || '',
        city: defaultAddr.city || '',
        latitude: defaultAddr.lat,
        longitude: defaultAddr.lng,
        is_default: Boolean(defaultAddr.is_default),
      });
    }
  }, [addresses, storeSelectedAddress, selectedAddress]);

  // Back navigation handler
  const handleNavBack = () => {
    if (step === 2) {
      setStep(1);
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/' as any);
    }
  };

  // A time chosen for today can be invalidated by a later date change: drop it instead of sending it.
  const handleSelectDate = (date: string) => {
    setPreferredDate(date);
    setValidationErrors((e) => ({ ...e, date: '', time: '' }));
    if (preferredTime && isTimeInPast(date, preferredTime)) setPreferredTime(null);
  };

  // Step 1 Validation
  const handleContinueToStep2 = () => {
    const errors: Record<string, string> = {};

    const trimmedTitle = title.trim();
    if (!trimmedTitle || trimmedTitle.length < 5) {
      errors.title = 'Please enter a title (at least 5 characters).';
    } else if (trimmedTitle.length > 150) {
      errors.title = 'Title cannot exceed 150 characters.';
    }

    const trimmedDesc = description.trim();
    if (!trimmedDesc || trimmedDesc.length < 10) {
      errors.description = 'Please describe the issue in detail (at least 10 characters).';
    } else if (trimmedDesc.length > 3000) {
      errors.description = 'Description cannot exceed 3,000 characters.';
    }

    if (hasErrors) {
      errors.media = 'One or more attachments failed to upload. Please retry or remove them.';
    }

    if (isUploadingAny) {
      errors.media = 'Please wait for your attachments to finish uploading.';
    }

    setValidationErrors(errors);

    if (Object.keys(errors).length === 0) {
      setStep(2);
    }
  };

  // Step 2 Submission
  const handleSubmit = async () => {
    const errors: Record<string, string> = {};

    // The job site must be one of the customer's SAVED, map-confirmed addresses. No demo address,
    // no placeholder id, no auto-created "<city>, Pakistan" default, no dev-only bypass of the
    // service area (audit LOC-007/013/025). The backend re-reads point, text and directions from it.
    const location = resolveBookingLocation(selectedAddress?.id, selectedAddress);
    if (!location.ok) {
      errors.address =
        location.reason === 'UNSAVED_ADDRESS'
          ? 'Please confirm your address on the map first.'
          : 'Please select a service address.';
    } else if (!validateServiceArea({ lat: location.lat, lng: location.lng }).isServiceable) {
      errors.address = SERVICE_UNAVAILABLE_MESSAGE;
    }

    // Re-checked at submit: the screen may have been open while the chosen time went by.
    const scheduleProblem = validateQuoteSchedule(preferredDate, preferredTime);
    if (scheduleProblem) errors[scheduleProblem.field] = scheduleProblem.message;

    if (Object.keys(errors).length > 0 || !location.ok || !selectedAddress) {
      setValidationErrors(errors);
      return;
    }

    if (!workerId) {
      showAlert('Choose a worker', 'Select a worker to send your request to.');
      return;
    }

    const categoryId = initialCategoryId || worker?.categories?.[0] || 'general';
    const currentAddr: NormalizedAddress = selectedAddress;
    const addressText = `${currentAddr.street}${
      currentAddr.city && !currentAddr.street.includes(currentAddr.city) ? `, ${currentAddr.city}` : ''
    }`;
    const resolvedAddressId = location.addressId;

    // Media payload formatted cleanly
    const formattedMedia: CustomServiceRequestMediaInput[] = slots
      .filter((s) => s.status === 'success' && s.uploadedUrl && s.cloudinaryPublicId)
      .map((s) => {
        const item: CustomServiceRequestMediaInput = {
          media_type: s.mediaType,
          media_url: s.uploadedUrl!,
          cloudinary_public_id: s.cloudinaryPublicId!,
        };
        if (typeof s.fileSizeBytes === 'number') {
          item.file_size_bytes = s.fileSizeBytes;
        }
        return item;
      });

    const payload: CreateCustomRequestDto = {
      worker_id: workerId,
      ...(providerTypeHint({ openedFromAgencyProfile, profileProviderType: worker?.provider_type })
        ? { provider_type: 'COMPANY' as const }
        : {}),
      category_id: categoryId,
      title: title.trim(),
      description: description.trim(),
      address_id: resolvedAddressId,
      address_text: addressText,
      latitude: location.lat,
      longitude: location.lng,
    };

    // Exactly what the customer saw: the calendar date string and "9:30 AM" (shown to the worker as-is).
    if (preferredDate) payload.preferred_date = preferredDate;
    if (preferredTime) payload.preferred_time_slot = formatPreferredTime(preferredTime);

    if (formattedMedia.length > 0) {
      payload.media = formattedMedia;
    }

    if (submitting.current || createMutation.isPending) return;
    submitting.current = true;
    createMutation.mutate(payload, {
      onSettled: () => {
        submitting.current = false;
      },
    });
  };

  // Check if ratings are meaningful (avoid "0.0 (0 reviews)")
  const hasMeaningfulReviews = Boolean(
    worker && (worker.totalReviews ?? 0) > 0 && (worker.avgRating ?? 0) > 0
  );


  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      {/* 1. Compact Top Navigation Bar */}
      <View style={styles.navBar}>
        <TouchableOpacity
          onPress={handleNavBack}
          style={styles.navBackButton}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ArrowLeftIcon size={20} color={colors.iconPrimary} strokeWidth={2.2} />
        </TouchableOpacity>

        <View style={styles.navCenter}>
          <Text style={styles.navTitle}>Request a Quote</Text>
        </View>

        <View style={styles.stepBadge}>
          <Text style={styles.stepBadgeText}>{step} of 2</Text>
        </View>

        {/* Minimal 2-segment progress line */}
        <View style={styles.progressBarTrack}>
          <View
            style={[
              styles.progressBarFill,
              { width: step === 1 ? '50%' : '100%' },
            ]}
          />
        </View>
      </View>

      {/* Form + bottom bar only: the bottom sheets / modals below keep their own keyboard handling.
          keyboardVerticalOffset stays 0: this view's frame.y is measured from the SafeAreaView, which
          starts at the top of the window (top inset applied as padding), so it is already in screen terms. */}
      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior="padding"
        keyboardVerticalOffset={0}
      >
        {/* ========================================================================= */}
        {/* SCREEN 1: Describe Your Problem                                           */}
        {/* ========================================================================= */}
        {step === 1 && (
          <ScrollView
            ref={step1ScrollRef}
            style={styles.scroll}
            contentContainerStyle={[styles.scrollContent, styles.scrollContentEnd]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            scrollEventThrottle={32}
            onScroll={(e) => {
              scrollY.current = e.nativeEvent.contentOffset.y;
            }}
            onLayout={(e) => {
              // The visible height changes when the keyboard opens or closes: re-check the focused field.
              viewportH.current = e.nativeEvent.layout.height;
              revealDescription();
            }}
          >
            {/* 2. Professional Summary (Compact horizontal row) */}
            {isWorkerLoading ? (
              <View style={styles.proRow}>
                <SkeletonGroup style={styles.proSkeleton} accessibilityLabel="Loading worker">
                  <SkeletonCircle size={52} />
                  <View style={styles.proMeta}>
                    <SkeletonText fontSize={14} lineHeight={20} width="55%" />
                    <SkeletonText fontSize={12} lineHeight={16} width="42%" style={styles.proSkeletonSub} />
                  </View>
                </SkeletonGroup>
              </View>
            ) : worker ? (
              <View style={styles.proRow}>
                <WorkerProfileLink
                  workerId={workerId}
                  isCompany={isAgency}
                  workerName={providerDisplayName || worker.name}
                  size={PRO_AVATAR_SIZE}
                >
                  <WorkerAvatar
                    uri={worker.avatarUrl || (worker as any)?.avatar || (worker as any)?.avatar_url}
                    name={providerDisplayName || worker.name}
                    size={PRO_AVATAR_SIZE}
                  />
                </WorkerProfileLink>
                <View style={styles.proMeta}>
                  <View style={styles.proNameLine}>
                    <Text style={styles.proName} numberOfLines={1}>
                      {providerDisplayName || worker.name}
                    </Text>
                    {isAgency && (
                      <View style={styles.verifiedTag}>
                        <Text style={styles.verifiedTagText}>Agency</Text>
                      </View>
                    )}
                    {worker.isVerified && (
                      <View style={styles.verifiedTag}>
                        <ShieldCheckIcon size={12} color={palette.green700} />
                        <Text style={styles.verifiedTagText}>Verified</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.proSubtext} numberOfLines={1}>
                    {worker.categories?.[0] || 'Home Services'} • {worker.city || 'Faisalabad'}
                  </Text>
                  {/* Rating displayed ONLY when meaningful reviews exist */}
                  {hasMeaningfulReviews && (
                    <View style={styles.proRatingRow}>
                      <StarIcon size={12} color={palette.amber500} fill={palette.amber500} />
                      <Text style={styles.proRatingText}>
                        {worker.avgRating.toFixed(1)} ({worker.totalReviews})
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            ) : null}

            {isAgency && worker ? (
              <Text style={styles.agencyNotice}>
                This request goes to {providerDisplayName || 'this agency'}. The agency reviews it, sends you a price,
                and assigns a technician once you accept.
              </Text>
            ) : null}

            {/* 3. Problem Title */}
            <View style={styles.fieldGroup}>
              <View style={styles.labelHeader}>
                <Text style={styles.fieldLabel}>What do you need help with?</Text>
                {title.length > 50 && (
                  <Text style={styles.charCounter}>{title.length}/150</Text>
                )}
              </View>
              <TextInput
                style={[
                  styles.inputBase,
                  focusedField === 'title' && styles.inputFocused,
                  Boolean(validationErrors.title) && styles.inputError,
                ]}
                placeholder="e.g. Circuit breaker keeps tripping"
                placeholderTextColor={palette.gray400}
                value={title}
                onChangeText={(text) => {
                  setTitle(text);
                  if (validationErrors.title) {
                    setValidationErrors((prev) => ({ ...prev, title: '' }));
                  }
                }}
                onFocus={() => setFocusedField('title')}
                onBlur={() => setFocusedField(null)}
                maxLength={150}
                returnKeyType="next"
              />
              {validationErrors.title ? (
                <View style={styles.inlineErrorRow}>
                  <AlertCircleIcon size={13} color={palette.red500} />
                  <Text style={styles.inlineErrorText}>{validationErrors.title}</Text>
                </View>
              ) : null}
            </View>

            {/* 4. Detailed Description */}
            <View
              style={styles.fieldGroup}
              onLayout={(e) => {
                // Also fires when the multiline box grows while typing: keep its bottom in view.
                const { y, height } = e.nativeEvent.layout;
                descriptionFrame.current = { y, height };
                revealDescription();
              }}
            >
              <View style={styles.labelHeader}>
                <Text style={styles.fieldLabel}>Describe the issue</Text>
                {description.length > 200 && (
                  <Text style={styles.charCounter}>{description.length}/3000</Text>
                )}
              </View>
              <TextInput
                style={[
                  styles.textAreaBase,
                  focusedField === 'description' && styles.inputFocused,
                  Boolean(validationErrors.description) && styles.inputError,
                ]}
                placeholder="Tell us what's happening and when it started..."
                placeholderTextColor={palette.gray400}
                value={description}
                onChangeText={(text) => {
                  setDescription(text);
                  if (validationErrors.description) {
                    setValidationErrors((prev) => ({ ...prev, description: '' }));
                  }
                }}
                onFocus={() => {
                  descriptionFocused.current = true;
                  setFocusedField('description');
                  // Keyboard already open (e.g. coming from the title field): reveal now. Otherwise the
                  // viewport resize that follows the keyboard triggers it via onLayout.
                  revealDescription();
                }}
                onBlur={() => {
                  descriptionFocused.current = false;
                  setFocusedField(null);
                }}
                scrollEnabled
                maxLength={3000}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
              />
              {validationErrors.description ? (
                <View style={styles.inlineErrorRow}>
                  <AlertCircleIcon size={13} color={palette.red500} />
                  <Text style={styles.inlineErrorText}>{validationErrors.description}</Text>
                </View>
              ) : null}
            </View>

            {/* 5. Optional Media Attachment */}
            <View style={styles.fieldGroup}>
              <View style={styles.labelHeader}>
                <Text style={styles.fieldLabel}>Add photos or video (optional)</Text>
                {totalCount > 0 && (
                  <Text style={styles.charCounter}>
                    {totalCount}/{maxCount}
                  </Text>
                )}
              </View>

              {/* When no media attached: compact Add Media trigger */}
              {totalCount === 0 ? (
                <TouchableOpacity
                  style={styles.compactAddMediaButton}
                  onPress={() => setMediaPickerVisible(true)}
                  activeOpacity={0.7}
                >
                  <CloudUploadIcon size={18} color={palette.green600} />
                  <Text style={styles.compactAddMediaText}>Add media</Text>
                </TouchableOpacity>
              ) : (
                /* Thumbnails list with inline remove & compact add button */
                <View style={styles.mediaRow}>
                  {slots.map((slot) => (
                    <View key={slot.id} style={styles.mediaThumbWrap}>
                      <Image
                        source={{ uri: slot.localUri }}
                        style={styles.mediaThumbImage}
                        contentFit="cover"
                      />

                      {slot.mediaType === 'VIDEO' && slot.status !== 'uploading' && (
                        <View style={styles.mediaVideoBadge}>
                          <VideoIcon size={10} color={palette.pureWhite} />
                        </View>
                      )}

                      {slot.status === 'success' && (
                        <View style={styles.mediaSuccessBadge}>
                          <CheckIcon size={10} color={palette.pureWhite} strokeWidth={3} />
                        </View>
                      )}

                      {slot.status === 'uploading' && (
                        <View style={styles.mediaUploadingOverlay}>
                          <ActivityIndicator size="small" color={palette.pureWhite} />
                          <Text style={styles.mediaProgressText}>{slot.progress}%</Text>
                        </View>
                      )}

                      {slot.status === 'error' && (
                        <TouchableOpacity
                          style={styles.mediaErrorOverlay}
                          onPress={() => retrySlot(slot.id)}
                        >
                          <AlertCircleIcon size={16} color={palette.pureWhite} />
                          <Text style={styles.mediaRetryText}>Retry</Text>
                        </TouchableOpacity>
                      )}

                      <TouchableOpacity
                        style={styles.mediaRemoveBtn}
                        onPress={() => removeSlot(slot.id)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        accessibilityLabel="Remove media"
                      >
                        <CloseIcon size={12} color={palette.pureWhite} strokeWidth={2.5} />
                      </TouchableOpacity>
                    </View>
                  ))}

                  {totalCount < maxCount && (
                    <TouchableOpacity
                      style={styles.mediaInlineAddTile}
                      onPress={() => setMediaPickerVisible(true)}
                      disabled={isUploadingAny}
                      activeOpacity={0.7}
                    >
                      <PlusIcon size={18} color={palette.green600} />
                      <Text style={styles.mediaInlineAddText}>Add</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}

              {validationErrors.media || firstErrorMessage ? (
                <View style={styles.inlineErrorRow}>
                  <AlertCircleIcon size={13} color={palette.red500} />
                  <Text style={styles.inlineErrorText}>
                    {validationErrors.media || firstErrorMessage}
                  </Text>
                </View>
              ) : null}
            </View>
          </ScrollView>
        )}

        {/* ========================================================================= */}
        {/* SCREEN 2: Location & Availability                                         */}
        {/* ========================================================================= */}
        {step === 2 && (
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[styles.scrollContent, styles.scrollContentEnd]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
          >
            {/* 2. Service Address */}
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Service address</Text>

              <View style={styles.addressRow}>
                <View style={styles.addressPinWrap}>
                  <LocationIcon size={18} color={colors.iconPrimary} />
                </View>

                <View style={styles.addressTextColumn}>
                  {selectedAddress ? (
                    <>
                      <Text style={styles.addressLabelText} numberOfLines={1}>
                        {selectedAddress.label || 'Home'}
                      </Text>
                      <Text style={styles.addressDetailText} numberOfLines={2}>
                        {selectedAddress.street}
                        {selectedAddress.city ? `, ${selectedAddress.city}` : ''}
                      </Text>
                    </>
                  ) : (
                    <Text style={styles.addressPlaceholderText}>
                      Select service address
                    </Text>
                  )}
                </View>

                <TouchableOpacity
                  style={styles.changeAddressAction}
                  onPress={() => {
                    if (addresses.length > 0) {
                      setAddressPickerVisible(true);
                    } else {
                      addAddressSheetRef.current?.open();
                    }
                  }}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <Text style={styles.changeAddressText}>Change</Text>
                </TouchableOpacity>
              </View>

              {validationErrors.address ? (
                <View style={styles.inlineErrorRow}>
                  <AlertCircleIcon size={13} color={palette.red500} />
                  <Text style={styles.inlineErrorText}>{validationErrors.address}</Text>
                </View>
              ) : null}
            </View>

            {/* 3. Requested schedule: a date (required) and an exact preferred start time */}
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Date</Text>
              <Pressable
                onPress={() => setDatePickerVisible(true)}
                style={({ pressed }) => [
                  styles.pickerField,
                  validationErrors.date ? styles.pickerFieldError : null,
                  pressed && styles.pickerFieldPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={preferredDate ? `Date, ${formatQuoteDate(preferredDate)}. Change` : "Choose date"}
              >
                <CalendarIcon size={18} color={colors.iconPrimary} />
                <Text style={[styles.pickerValue, !preferredDate && styles.pickerPlaceholder]} numberOfLines={1}>
                  {preferredDate ? formatQuoteDate(preferredDate) : "Choose date"}
                </Text>
                <ChevronRightIcon size={18} color={colors.iconSecondary} />
              </Pressable>
              {validationErrors.date ? (
                <View style={styles.inlineErrorRow}>
                  <AlertCircleIcon size={13} color={palette.red500} />
                  <Text style={styles.inlineErrorText}>{validationErrors.date}</Text>
                </View>
              ) : null}
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>
                Preferred time <Text style={styles.fieldLabelOptional}>(optional)</Text>
              </Text>
              <Pressable
                onPress={() => setTimePickerVisible(true)}
                style={({ pressed }) => [
                  styles.pickerField,
                  validationErrors.time ? styles.pickerFieldError : null,
                  pressed && styles.pickerFieldPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={preferredTime ? `Preferred time, ${formatPreferredTime(preferredTime)}. Change` : "Select time"}
              >
                <ClockIcon size={18} color={colors.iconPrimary} />
                <Text style={[styles.pickerValue, !preferredTime && styles.pickerPlaceholder]} numberOfLines={1}>
                  {preferredTime ? formatPreferredTime(preferredTime) : "Select time"}
                </Text>
                <ChevronRightIcon size={18} color={colors.iconSecondary} />
              </Pressable>
              {validationErrors.time ? (
                <View style={styles.inlineErrorRow}>
                  <AlertCircleIcon size={13} color={palette.red500} />
                  <Text style={styles.inlineErrorText}>{validationErrors.time}</Text>
                </View>
              ) : null}
            </View>

            {/* Reassurance notice banner */}
            <View style={styles.noticeRow}>
              <ShieldCheckIcon size={16} color={palette.green600} />
              <Text style={styles.noticeText}>
                The worker will review your request and send an itemized quote before confirming.
              </Text>
            </View>
          </ScrollView>
        )}
        {/* 6. Bottom Action: in the layout flow (not overlaid), so it sits above the keyboard and never covers a field */}
        <View
          style={[
            styles.bottomBar,
            // Keyboard open: it covers the system navigation area, so only a small clearance is needed.
            { paddingBottom: keyboardVisible ? 12 : insets.bottom > 0 ? insets.bottom + 14 : 20 },
          ]}
        >
          {step === 1 ? (
            <TouchableOpacity
              style={styles.primaryButton}
              onPress={handleContinueToStep2}
              activeOpacity={0.85}
            >
              <Text style={styles.primaryButtonText}>Continue</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[
                styles.primaryButton,
                (createMutation.isPending || isUploadingAny) && styles.buttonDisabled,
              ]}
              onPress={handleSubmit}
              disabled={createMutation.isPending || isUploadingAny}
              activeOpacity={0.85}
            >
              {createMutation.isPending ? (
                <ActivityIndicator size="small" color={palette.pureWhite} />
              ) : (
                <Text style={styles.primaryButtonText}>Submit request</Text>
              )}
            </TouchableOpacity>
          )}
        </View>
      </KeyboardAvoidingView>

      {/* Media Picker Bottom Modal */}
      <Modal
        visible={mediaPickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setMediaPickerVisible(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setMediaPickerVisible(false)}
        >
          <View
            style={[
              styles.sheetContainer,
              { paddingBottom: insets.bottom > 0 ? insets.bottom + 16 : 24 },
            ]}
          >
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Add Photos or Video</Text>

            <TouchableOpacity
              style={styles.sheetOptionRow}
              onPress={() => {
                setMediaPickerVisible(false);
                pickFromCamera();
              }}
            >
              <View style={styles.sheetIconBox}>
                <CameraIcon size={18} color={colors.iconPrimary} />
              </View>
              <View style={styles.sheetOptionTextColumn}>
                <Text style={styles.sheetOptionTitle}>Take photo</Text>
                <Text style={styles.sheetOptionSubtitle}>Capture with camera</Text>
              </View>
              <ChevronRightIcon size={18} color={colors.iconSecondary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.sheetOptionRow}
              onPress={() => {
                setMediaPickerVisible(false);
                pickFromGallery();
              }}
            >
              <View style={styles.sheetIconBox}>
                <ImageIcon size={18} color={colors.iconPrimary} />
              </View>
              <View style={styles.sheetOptionTextColumn}>
                <Text style={styles.sheetOptionTitle}>Choose from gallery</Text>
                <Text style={styles.sheetOptionSubtitle}>Upload images or short clip</Text>
              </View>
              <ChevronRightIcon size={18} color={colors.iconSecondary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.sheetCancelButton}
              onPress={() => setMediaPickerVisible(false)}
            >
              <Text style={styles.sheetCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Modal>

      {/* Address Selection Modal */}
      <Modal
        visible={addressPickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setAddressPickerVisible(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setAddressPickerVisible(false)}
        >
          <View
            style={[
              styles.sheetContainer,
              { paddingBottom: insets.bottom > 0 ? insets.bottom + 16 : 24 },
            ]}
          >
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeaderRow}>
              <Text style={styles.sheetTitle}>Select Address</Text>
              <TouchableOpacity
                onPress={() => setAddressPickerVisible(false)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <CloseIcon size={18} color={colors.iconSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 280 }}>
              {addresses.map((addr) => {
                const isCurrent = selectedAddress?.id === addr.id;
                const street = (addr as any).address_line || (addr as any).street || '';
                return (
                  <TouchableOpacity
                    key={addr.id}
                    style={[
                      styles.addressItemRow,
                      isCurrent && styles.addressItemRowSelected,
                    ]}
                    onPress={() => {
                      setSelectedAddress({
                        id: addr.id,
                        label: addr.label || 'Home',
                        street,
                        city: addr.city || '',
                        // useAddresses only yields rows with finite coordinates
                        latitude: addr.lat,
                        longitude: addr.lng,
                        is_default: Boolean(addr.is_default),
                      });
                      if (validationErrors.address) {
                        setValidationErrors((prev) => ({ ...prev, address: '' }));
                      }
                      setAddressPickerVisible(false);
                    }}
                  >
                    <LocationIcon
                      size={18}
                      color={isCurrent ? colors.iconActive : colors.iconSecondary}
                    />
                    <View style={styles.addressItemTextWrap}>
                      <Text style={styles.addressItemLabel}>{addr.label || 'Home'}</Text>
                      <Text style={styles.addressItemStreet} numberOfLines={1}>
                        {street}
                      </Text>
                    </View>
                    {isCurrent && <CheckIcon size={18} color={palette.green600} />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <TouchableOpacity
              style={styles.sheetAddNewAddressRow}
              onPress={() => {
                setAddressPickerVisible(false);
                addAddressSheetRef.current?.open();
              }}
            >
              <PlusIcon size={16} color={palette.green600} />
              <Text style={styles.sheetAddNewAddressText}>Add new address</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Modal>

      {/* Requested date and time pickers (shared BottomSheet) */}
      <QuoteDateSheet
        visible={datePickerVisible}
        value={preferredDate}
        onSelect={handleSelectDate}
        onClose={() => setDatePickerVisible(false)}
      />
      <QuoteTimeSheet
        visible={timePickerVisible}
        value={preferredTime}
        date={preferredDate}
        onConfirm={(t) => {
          setPreferredTime(t);
          setValidationErrors((er) => ({ ...er, time: "" }));
        }}
        onClose={() => setTimePickerVisible(false)}
      />

      {/* Add Address Bottom Sheet */}
      <AddAddressBottomSheet
        ref={addAddressSheetRef}
        onAddressCreated={(newAddr) => {
          // A new address without its own point is not a job site (no city-centre substitute).
          if (typeof newAddr.latitude !== 'number' || typeof newAddr.longitude !== 'number') return;
          setSelectedAddress({
            id: newAddr.id,
            label: newAddr.label || 'Home',
            street: newAddr.street,
            city: newAddr.city || '',
            latitude: newAddr.latitude,
            longitude: newAddr.longitude,
            is_default: false,
          });
          if (validationErrors.address) {
            setValidationErrors((prev) => ({ ...prev, address: '' }));
          }
        }}
      />
    </SafeAreaView>
  );
}

const createStyles = ({ colors, palette }: AppTheme) => StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: palette.white,
  },
  keyboardContainer: {
    flex: 1,
  },

  // 1. Compact Top Navigation Bar
  navBar: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    backgroundColor: palette.white,
    position: 'relative',
    borderBottomWidth: 1,
    borderBottomColor: palette.gray100,
  },
  navBackButton: {
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  navCenter: {
    flex: 1,
    marginLeft: 8,
  },
  navTitle: {
    fontFamily: fontFamily.poppins.semiBold || 'Poppins-SemiBold',
    fontSize: 17,
    color: palette.gray900,
  },
  stepBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: palette.gray100,
    borderRadius: 12,
  },
  stepBadgeText: {
    fontFamily: fontFamily.jakarta.medium || 'PlusJakartaSans-Medium',
    fontSize: 12,
    color: palette.gray600,
  },
  progressBarTrack: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: palette.gray100,
  },
  progressBarFill: {
    height: 2,
    backgroundColor: colors.buttonPrimary,
  },

  // Scroll Body
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  // The bottom bar is now a sibling below the ScrollView (not overlaid), so content only needs air at the end.
  scrollContentEnd: {
    paddingBottom: 24,
  },

  // 2. Professional Summary (Screen 1)
  proRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: palette.gray50,
    borderWidth: 1,
    borderColor: palette.gray200,
    marginBottom: 20,
  },
  proSkeleton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  proSkeletonSub: {
    marginTop: 1,
  },
  proAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: palette.gray200,
  },
  proMeta: {
    flex: 1,
    marginLeft: 12,
  },
  proNameLine: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  proName: {
    fontFamily: fontFamily.poppins.semiBold || 'Poppins-SemiBold',
    fontSize: 14,
    color: palette.gray900,
    flexShrink: 1,
    marginRight: 6,
  },
  verifiedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: palette.green50,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
  },
  verifiedTagText: {
    fontFamily: fontFamily.jakarta.semiBold || 'PlusJakartaSans-SemiBold',
    fontSize: 10,
    color: palette.green700,
    marginLeft: layout.iconGapMicro,
  },
  proSubtext: {
    fontFamily: fontFamily.jakarta.regular || 'PlusJakartaSans-Regular',
    fontSize: 12,
    color: palette.gray500,
    marginTop: 1,
  },
  agencyNotice: {
    fontFamily: fontFamily.jakarta.regular || 'PlusJakartaSans-Regular',
    fontSize: 13,
    lineHeight: 19,
    color: palette.gray500,
    marginTop: 12,
  },
  proRatingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  proRatingText: {
    fontFamily: fontFamily.jakarta.medium || 'PlusJakartaSans-Medium',
    fontSize: 11,
    color: palette.gray700,
    marginLeft: layout.iconGapMicro,
  },

  // Field Groups & Typography
  fieldGroup: {
    marginBottom: 20,
  },
  labelHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  fieldLabel: {
    fontFamily: fontFamily.jakarta.semiBold || 'PlusJakartaSans-SemiBold',
    fontSize: 14,
    color: palette.gray900,
    marginBottom: 8,
  },
  fieldLabelOptional: {
    fontFamily: fontFamily.jakarta.regular,
    color: palette.gray400,
  },
  // Date / time rows: same surface as the address row; tapping opens its bottom sheet.
  pickerField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: palette.gray200,
    backgroundColor: palette.white,
  },
  pickerFieldPressed: {
    backgroundColor: palette.gray50,
  },
  pickerFieldError: {
    borderColor: palette.red500,
  },
  pickerValue: {
    flex: 1,
    fontFamily: fontFamily.jakarta.semiBold,
    fontSize: 15,
    color: palette.gray900,
  },
  pickerPlaceholder: {
    fontFamily: fontFamily.jakarta.medium,
    color: palette.gray500,
  },
  charCounter: {
    fontFamily: fontFamily.jakarta.regular || 'PlusJakartaSans-Regular',
    fontSize: 11,
    color: palette.gray400,
  },

  // Refined Native Inputs (White, subtle border, no heavy grey)
  inputBase: {
    height: 48,
    backgroundColor: colors.bgInput,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.gray200,
    paddingHorizontal: 14,
    fontFamily: fontFamily.jakarta.regular || 'PlusJakartaSans-Regular',
    fontSize: 15,
    color: palette.gray900,
  },
  textAreaBase: {
    minHeight: 108,
    // Grows with the text up to this height, then scrolls inside itself (the caret stays in view natively).
    maxHeight: 220,
    backgroundColor: colors.bgInput,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.gray200,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: fontFamily.jakarta.regular || 'PlusJakartaSans-Regular',
    fontSize: 15,
    color: palette.gray900,
    lineHeight: 22,
  },
  inputFocused: {
    backgroundColor: palette.white,
    borderColor: colors.buttonPrimary,
  },
  inputError: {
    borderColor: palette.red500,
  },
  inlineErrorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  inlineErrorText: {
    fontFamily: fontFamily.jakarta.medium || 'PlusJakartaSans-Medium',
    fontSize: 12,
    color: palette.red500,
    marginLeft: layout.iconGapCompact,
    flex: 1,
  },

  // Media Attachment (Screen 1)
  compactAddMediaButton: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.gray200,
    backgroundColor: palette.white,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactAddMediaText: {
    fontFamily: fontFamily.jakarta.semiBold || 'PlusJakartaSans-SemiBold',
    fontSize: 13,
    color: palette.green600,
    marginLeft: 6,
  },
  mediaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  mediaThumbWrap: {
    width: 68,
    height: 68,
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: palette.gray100,
  },
  mediaThumbImage: {
    width: '100%',
    height: '100%',
  },
  mediaUploadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  mediaProgressText: {
    color: palette.pureWhite,
    fontSize: 10,
    fontFamily: fontFamily.jakarta.medium || 'PlusJakartaSans-Medium',
    marginTop: 2,
  },
  mediaErrorOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(220, 38, 38, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  mediaRetryText: {
    color: palette.pureWhite,
    fontSize: 10,
    fontFamily: fontFamily.jakarta.bold || 'PlusJakartaSans-Bold',
    marginTop: 2,
  },
  mediaRemoveBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.6)',
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  mediaVideoBadge: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    backgroundColor: 'rgba(0,0,0,0.65)',
    width: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
  },
  mediaSuccessBadge: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    backgroundColor: palette.green600,
    width: 16,
    height: 16,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  mediaInlineAddTile: {
    width: 68,
    height: 68,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: palette.gray200,
    backgroundColor: palette.gray50,
    justifyContent: 'center',
    alignItems: 'center',
  },
  mediaInlineAddText: {
    fontFamily: fontFamily.jakarta.semiBold || 'PlusJakartaSans-SemiBold',
    fontSize: 11,
    color: palette.green600,
    marginTop: 2,
  },

  // Service Address Row (Screen 2)
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: palette.gray200,
    backgroundColor: palette.white,
  },
  addressPinWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.bgHover,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  addressTextColumn: {
    flex: 1,
  },
  addressLabelText: {
    fontFamily: fontFamily.jakarta.semiBold || 'PlusJakartaSans-SemiBold',
    fontSize: 14,
    color: palette.gray900,
  },
  addressDetailText: {
    fontFamily: fontFamily.jakarta.regular || 'PlusJakartaSans-Regular',
    fontSize: 12,
    color: palette.gray500,
    marginTop: 2,
  },
  addressPlaceholderText: {
    fontFamily: fontFamily.jakarta.regular || 'PlusJakartaSans-Regular',
    fontSize: 13,
    color: palette.gray400,
  },
  changeAddressAction: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  changeAddressText: {
    fontFamily: fontFamily.jakarta.semiBold || 'PlusJakartaSans-SemiBold',
    fontSize: 13,
    color: palette.green600,
  },

  // Selectable Chips (Date & Time)

  // Preferred Time Slots (Compact 2x2 grid)

  // Reassurance notice banner
  noticeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: palette.gray50,
    marginTop: 4,
    marginBottom: 10,
  },
  noticeText: {
    fontFamily: fontFamily.jakarta.regular || 'PlusJakartaSans-Regular',
    fontSize: 12,
    color: palette.gray600,
    marginLeft: 8,
    flex: 1,
    lineHeight: 17,
  },

  // Fixed Bottom Bar
  bottomBar: {
    backgroundColor: palette.white,
    borderTopWidth: 1,
    borderTopColor: palette.gray100,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  primaryButton: {
    height: 50,
    backgroundColor: colors.buttonPrimary,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    fontFamily: fontFamily.jakarta.bold || 'PlusJakartaSans-Bold',
    fontSize: 15,
    color: palette.pureWhite,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  buttonDisabled: {
    opacity: 0.6,
  },

  // Modals & Bottom Sheets
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: colors.bottomSheetBackground,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 32,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: palette.gray300,
    alignSelf: 'center',
    marginBottom: 16,
  },
  sheetHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sheetTitle: {
    fontFamily: fontFamily.poppins.semiBold || 'Poppins-SemiBold',
    fontSize: 16,
    color: palette.gray900,
    marginBottom: 14,
  },
  sheetOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: palette.gray100,
  },
  sheetIconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.bgHover,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  sheetOptionTextColumn: {
    flex: 1,
  },
  sheetOptionTitle: {
    fontFamily: fontFamily.jakarta.semiBold || 'PlusJakartaSans-SemiBold',
    fontSize: 14,
    color: palette.gray900,
  },
  sheetOptionSubtitle: {
    fontFamily: fontFamily.jakarta.regular || 'PlusJakartaSans-Regular',
    fontSize: 12,
    color: palette.gray500,
    marginTop: 1,
  },
  sheetCancelButton: {
    marginTop: 14,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: palette.gray100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetCancelText: {
    fontFamily: fontFamily.jakarta.semiBold || 'PlusJakartaSans-SemiBold',
    fontSize: 14,
    color: palette.gray700,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },

  // Address Sheet Item Rows
  addressItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  addressItemRowSelected: {
    backgroundColor: palette.green50,
  },
  addressItemTextWrap: {
    flex: 1,
    marginLeft: 10,
  },
  addressItemLabel: {
    fontFamily: fontFamily.jakarta.semiBold || 'PlusJakartaSans-SemiBold',
    fontSize: 13,
    color: palette.gray900,
  },
  addressItemStreet: {
    fontFamily: fontFamily.jakarta.regular || 'PlusJakartaSans-Regular',
    fontSize: 12,
    color: palette.gray500,
    marginTop: 1,
  },
  sheetAddNewAddressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    marginTop: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: palette.gray200,
  },
  sheetAddNewAddressText: {
    fontFamily: fontFamily.jakarta.semiBold || 'PlusJakartaSans-SemiBold',
    fontSize: 13,
    color: palette.green600,
    marginLeft: 6,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },

  // Native-feeling Calendar Dialog
});
