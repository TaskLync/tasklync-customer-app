import {
  forwardRef,
  useImperativeHandle,
  useState,
  useCallback,
} from 'react';
import {
  View,
  StyleSheet,
  Text,
  Pressable,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { LocationIcon, NavigationIcon } from '../ui/Icon/icons';
import { MapRegion } from '../../types/address.types';
import { fontFamily, radius } from '../../design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

export interface AddressPickerMapRef {
  animateToRegion: (region: MapRegion, duration?: number) => void;
  getMapRef: () => null;
}

export interface RegionChangeMeta {
  isGesture?: boolean | undefined;
}

export interface AddressPickerMapProps {
  /** Where the map opens. Required: the picker never invents a starting point. */
  initialRegion: MapRegion;
  onRegionChange?: ((region: MapRegion, meta: RegionChangeMeta) => void) | undefined;
  onRegionChangeComplete: (region: MapRegion, meta: RegionChangeMeta) => void;
  /** Native only (blue "you are here" dot); accepted for prop parity. */
  showsUserLocation?: boolean | undefined;
  /** Optional loading state while reverse-geocoding the pin spot (accepted for prop parity). */
  isGeocoding?: boolean | undefined;
}

export const AddressPickerMap = forwardRef<AddressPickerMapRef, AddressPickerMapProps>(
  ({ initialRegion, onRegionChangeComplete }, ref) => {
    const { colors } = useAppTheme();
    const styles = useThemedStyles(createStyles);
    const [currentCoords, setCurrentCoords] = useState<{ lat: number; lng: number }>({
      lat: initialRegion.latitude,
      lng: initialRegion.longitude,
    });

    const pinTranslateY = useSharedValue(0);
    const pinScale = useSharedValue(1);

    useImperativeHandle(ref, () => ({
      animateToRegion: (region: MapRegion) => {
        setCurrentCoords({ lat: region.latitude, lng: region.longitude });
        pinTranslateY.value = withTiming(-10, { duration: 100 }, () => {
          pinTranslateY.value = withSpring(0, { damping: 16, stiffness: 350 });
        });
      },
      getMapRef: () => null,
    }));

    const handleMapClick = useCallback(
      () => {
        // Subtle delta shift on click to simulate pan
        const newLat = currentCoords.lat + (Math.random() - 0.5) * 0.002;
        const newLng = currentCoords.lng + (Math.random() - 0.5) * 0.002;
        setCurrentCoords({ lat: newLat, lng: newLng });

        pinTranslateY.value = withTiming(-12, { duration: 100 }, () => {
          pinTranslateY.value = withSpring(0, { damping: 14, stiffness: 320 });
        });

        onRegionChangeComplete({
          latitude: newLat,
          longitude: newLng,
          latitudeDelta: 0.008,
          longitudeDelta: 0.008,
        }, { isGesture: true });
      },
      [currentCoords, onRegionChangeComplete, pinTranslateY]
    );

    const pinAnimatedStyle = useAnimatedStyle(() => ({
      transform: [
        { translateY: pinTranslateY.value },
        { scale: pinScale.value },
      ],
    }));

    return (
      <Pressable onPress={handleMapClick} style={styles.container}>
        {/* Web Interactive Simulation Canvas */}
        <View style={styles.mapGridBackground}>
          {/* Vector road grid */}
          <View style={[styles.roadHorizontal, { top: '25%' }]} />
          <View style={[styles.roadHorizontal, { top: '55%' }]} />
          <View style={[styles.roadHorizontal, { top: '80%' }]} />
          <View style={[styles.roadVertical, { left: '20%' }]} />
          <View style={[styles.roadVertical, { left: '50%' }]} />
          <View style={[styles.roadVertical, { left: '75%' }]} />
          <View style={styles.roadDiagonal} />

          {/* Green zones & rivers */}
          <View style={styles.parkBlob} />
          <View style={styles.riverLine} />

          {/* Web interactive notice badge */}
          <View style={styles.webNoticeBadge}>
            <NavigationIcon size={13} color={colors.iconPrimary} />
            <Text style={styles.webNoticeText}>
              Click anywhere on map to reposition pin
            </Text>
          </View>
        </View>

        {/* Fixed Absolutely-Positioned Center Pin Overlay */}
        <View style={styles.centerPinContainer} pointerEvents="none">
          <View style={styles.pinGroundShadow} />
          <Animated.View style={[styles.pinIconWrapper, pinAnimatedStyle]}>
            <View style={styles.pinHead}>
              <LocationIcon size={36} color={colors.primaryDark} strokeWidth={2.4} />
              <View style={styles.pinDot} />
            </View>
          </Animated.View>
        </View>
      </Pressable>
    );
  }
);

AddressPickerMap.displayName = 'AddressPickerMap';

const createStyles = ({ colors, palette }: AppTheme) => StyleSheet.create({
  container: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: colors.canvasGray,
  },
  mapGridBackground: {
    width: '100%',
    height: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  roadHorizontal: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 14,
    backgroundColor: colors.bgCard,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  roadVertical: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 16,
    backgroundColor: colors.bgCard,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: colors.border,
  },
  roadDiagonal: {
    position: 'absolute',
    top: -100,
    left: '35%',
    width: 12,
    height: '160%',
    backgroundColor: colors.bgCard,
    transform: [{ rotate: '35deg' }],
  },
  parkBlob: {
    position: 'absolute',
    top: '15%',
    right: '12%',
    width: 160,
    height: 140,
    borderRadius: 70,
    backgroundColor: colors.primaryLight,
    opacity: 0.7,
  },
  riverLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: '70%',
    width: 28,
    backgroundColor: palette.sky100,
    opacity: 0.6,
  },
  webNoticeBadge: {
    position: 'absolute',
    top: 90,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: palette.green200,
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
  },
  webNoticeText: {
    fontFamily: fontFamily.jakarta.medium,
    fontSize: 12,
    color: colors.textPrimary,
  },
  centerPinContainer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  pinIconWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 36,
  },
  pinHead: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinDot: {
    position: 'absolute',
    top: 9,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: palette.white,
  },
  pinGroundShadow: {
    position: 'absolute',
    width: 16,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(15, 23, 42, 0.25)',
  },
});
