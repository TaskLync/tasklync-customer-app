import { useRef, useState } from 'react';
import { View, StyleSheet, Pressable } from 'react-native';
import { ChevronDownIcon, LocationIcon } from '../ui/Icon/icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Text } from '../ui/Text/Text';
import { NotificationBell } from './NotificationBell';
import { LocationSelectSheet, LocationSelectSheetRef } from './LocationSelectSheet';
import { useAuthStore } from '../../store/auth.store';
import { useCurrentUser } from '../../hooks/useProfile';
import { useLocation } from '../../hooks/useLocation';
import { useLocationStore } from '../../store/location.store';
import { useAddresses } from '../../hooks/useAddresses';
import { SkeletonGroup, SkeletonText } from '../ui/Skeleton';
import { fontFamily } from '../../design/typography';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import { sanitizeAddressToken } from '../../utils/addressSelect';

export const HomeHeader = () => {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const authUser = useAuthStore((state) => state.user);
  const { user: profileUser } = useCurrentUser();
  const user = profileUser || authUser;
  const avatarUrl = user?.avatar_url || (user as any)?.avatarUrl;

  const {
    cityName,
    displayAddressLine,
    hasResolvedAddress,
    isLocating,
    locationMode,
    selectedAddress,
    location,
  } = useLocation();
  const currentLocation = useLocationStore((state) => state.currentLocation);
  const currentStoreCity = useLocationStore((state) => state.currentCity);
  const { addresses } = useAddresses();

  const sheetRef = useRef<LocationSelectSheetRef>(null);
  const [imageError, setImageError] = useState(false);

  // Dynamic address / GPS resolution respecting user selection
  const defaultAddress = addresses?.find((a) => a.is_default) || addresses?.[0];

  const formatCompactAddress = (addr: {
    address_line?: string | null | undefined;
    name?: string | null | undefined;
    landmark?: string | null | undefined;
    street?: string | null | undefined;
    area?: string | null | undefined;
    custom_label?: string | null | undefined;
    label?: string | null | undefined;
    city?: string | null | undefined;
  }): string => {
    const clean = (v?: string | null) => {
      const s = sanitizeAddressToken(v);
      return s && s.toLowerCase() !== 'pakistan' ? s : '';
    };
    const city = clean(addr.city);
    const landmark = clean(addr.landmark) || clean(addr.name);
    const street = clean(addr.street);
    const area = clean(addr.area);
    const lineParts = clean(addr.address_line)
      .split(',')
      .map((p) => clean(p))
      .filter((p) => Boolean(p) && p.toLowerCase() !== 'punjab');

    const picked: string[] = [];
    const pushUnique = (part: string) => {
      if (!part) return;
      const lower = part.toLowerCase();
      if (picked.some((x) => x.toLowerCase() === lower || x.toLowerCase().includes(lower))) return;
      picked.push(part);
    };

    // Priority: landmark/building -> street -> first readable address segments -> area -> city
    if (landmark && landmark.toLowerCase() !== city.toLowerCase()) pushUnique(landmark);
    if (picked.length < 2 && street && street.toLowerCase() !== city.toLowerCase()) pushUnique(street);
    for (const seg of lineParts) {
      if (picked.length >= 2) break;
      if (seg.toLowerCase() === city.toLowerCase()) continue;
      pushUnique(seg);
    }
    if (picked.length < 2 && area && area.toLowerCase() !== city.toLowerCase()) pushUnique(area);
    if (picked.length < 2 && city) pushUnique(city);

    if (picked.length > 0) return picked.join(', ');
    return clean(addr.address_line) || city || clean(addr.custom_label) || clean(addr.label) || '';
  };

  const savedAddressLine = defaultAddress ? formatCompactAddress(defaultAddress) : '';

  const displayLocation = (() => {
    // 1. Explicit active saved address (single source of truth after save/selection/restart)
    if (locationMode === 'address' && selectedAddress) {
      return formatCompactAddress(selectedAddress) || 'Select your location';
    }

    // 2. GPS mode with a verified resolved address
    if ((currentLocation || location) && hasResolvedAddress && displayAddressLine) {
      const compactGps = formatCompactAddress({
        address_line: displayAddressLine,
        city: cityName,
      });
      if (compactGps && (!cityName || compactGps.toLowerCase() !== cityName.trim().toLowerCase())) {
        return compactGps;
      }
      // If GPS only yielded a bare city name, prefer the user's saved default address when available.
      if (savedAddressLine) return savedAddressLine;
      return compactGps || 'Current Location';
    }

    // 3. Saved default address (re-login, cold start, or GPS still resolving)
    if (savedAddressLine) {
      return savedAddressLine;
    }

    // 4. Bare city from GPS when no saved address exists yet
    if (currentLocation || location) {
      const validCity =
        cityName &&
        cityName !== 'Locating...' &&
        cityName !== 'Select location' &&
        cityName !== 'Select your location' &&
        cityName !== 'Current Location'
          ? cityName
          : null;
      return validCity || 'Current Location';
    }

    // 5. Initial locating state
    if (isLocating) {
      return 'Locating...';
    }

    // 6. No saved address & no location yet
    return 'Select your location';
  })();

  const handleLocationPress = () => {
    sheetRef.current?.open();
  };

  const handleProfilePress = () => {
    router.push('/(tabs)/profile' as any);
  };

  const getInitials = (name?: string | null) => {
    if (!name) return 'U';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  // First GPS fix with nothing to fall back on: only the address line is unknown, so only it
  // shows a placeholder — the bell and avatar render normally.
  const isResolvingLocation =
    isLocating && !currentLocation && !location && !cityName && !currentStoreCity && !savedAddressLine;

  return (
    <View style={styles.container}>
      {/* LEFT: Location Pin + Dynamic Real Address + Downward Chevron */}
      <View style={styles.leftSide}>
        <Pressable
          onPress={handleLocationPress}
          style={({ pressed }) => [
            styles.locationButton,
            pressed && styles.locationButtonPressed,
          ]}
          hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel={`Location: ${displayLocation}. Tap to change location`}
          accessibilityHint="Opens location selector"
        >
          <LocationIcon
            size={20}
            color={colors.iconPrimary}
            strokeWidth={2.2}
          />
          {isResolvingLocation ? (
            <SkeletonGroup style={styles.locationSkeleton} accessibilityLabel="Finding your location">
              <SkeletonText fontSize={15} lineHeight={20} width={140} />
            </SkeletonGroup>
          ) : (
            <Text style={styles.locationText} numberOfLines={1} ellipsizeMode="tail">
              {displayLocation}
            </Text>
          )}
          <ChevronDownIcon size={14} color={colors.iconSecondary} strokeWidth={2.2} style={styles.chevron} />
        </Pressable>
      </View>

      {/* RIGHT: Notification Bell (with red dot) + User Avatar */}
      <View style={styles.rightSide}>
        <NotificationBell
          variant="dot"
          size={36}
          iconSize={22}
          showDot={true}
        />

        <Pressable
          onPress={handleProfilePress}
          style={({ pressed }) => [
            styles.avatarButton,
            pressed && styles.avatarButtonPressed,
          ]}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel="Open profile"
        >
          {avatarUrl && !imageError ? (
            <Image
              source={{ uri: avatarUrl }}
              style={styles.avatarImage}
              contentFit="cover"
              transition={150}
              onError={() => setImageError(true)}
            />
          ) : (
            <View style={styles.avatarFallback}>
              <Text style={styles.avatarFallbackText}>
                {getInitials(user?.name)}
              </Text>
            </View>
          )}
        </Pressable>
      </View>

      <LocationSelectSheet ref={sheetRef} />
    </View>
  );
};

const createStyles = ({ colors, palette }: AppTheme) => StyleSheet.create({
  container: {
    paddingHorizontal: 20,
    paddingVertical: 6,
    backgroundColor: 'transparent',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 10,
  },
  leftSide: {
    flex: 1,
    marginRight: 10,
    justifyContent: 'center',
  },
  locationButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  locationButtonPressed: {
    opacity: 0.75,
  },
  locationText: {
    fontFamily: fontFamily.jakarta.semiBold,
    fontSize: 15,
    color: colors.textPrimary,
    marginLeft: 6,
    marginRight: 4,
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  locationSkeleton: {
    marginLeft: 6,
    marginRight: 4,
  },
  chevron: {
    flexShrink: 0,
  },
  rightSide: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarButtonPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.96 }],
  },
  avatarImage: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  avatarFallback: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.bgHover,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarFallbackText: {
    fontFamily: fontFamily.jakarta.bold,
    fontSize: 13,
    color: colors.primaryDark,
  },
});
