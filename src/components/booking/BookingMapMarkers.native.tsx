/**
 * Native map markers matching the Worker App navigation UI:
 * - WorkerLiveMarker: Google Maps-style blue dot with halo + optional name pill.
 * - CustomerPinMarker: red teardrop pin with white halo + optional place pill.
 *
 * Uses a one-shot `tracksViewChanges` refresh only when the label updates so Android
 * renders crisp text without continuous snapshot overhead.
 */

import { memo, useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Marker } from 'react-native-maps';
import { LocationIcon } from '../ui/Icon/icons';
import { useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

const ORIGIN_BLUE = '#1A73E8';
const DEST_RED = '#EA4335';

interface LabelledMarkerProps {
  coordinate: { latitude: number; longitude: number };
  label?: string | undefined;
}

function isValidMarkerCoord(c: { latitude: number; longitude: number } | null | undefined): boolean {
  return Boolean(
    c &&
      Number.isFinite(c.latitude) &&
      Number.isFinite(c.longitude) &&
      Math.abs(c.latitude) <= 90 &&
      Math.abs(c.longitude) <= 180 &&
      (c.latitude !== 0 || c.longitude !== 0)
  );
}

/**
 * Plain `<Marker>` (matching Worker App's proven `WorkerMarker.tsx`).
 * Avoids `Marker.Animated` / `AnimatedRegion` / `animateMarkerToCoordinate`, which can crash
 * natively on Android under react-native-maps 1.27.x + React Native 0.86 New Architecture (Fabric).
 */
export const WorkerLiveMarker = memo(function WorkerLiveMarker({ coordinate, label }: LabelledMarkerProps) {
  const styles = useThemedStyles(createStyles);
  const [tracksChanges, setTracksChanges] = useState(Boolean(label));

  useEffect(() => {
    setTracksChanges(true);
    const t = setTimeout(() => setTracksChanges(false), 350);
    return () => clearTimeout(t);
  }, [label]);

  if (!isValidMarkerCoord(coordinate)) {
    return null;
  }

  return (
    <Marker
      coordinate={{ latitude: coordinate.latitude, longitude: coordinate.longitude }}
      anchor={{ x: 0.5, y: label ? 0.72 : 0.5 }}
      tracksViewChanges={tracksChanges}
      zIndex={11}
    >
      <View style={styles.container}>
        {Boolean(label) && (
          <View style={styles.workerPill}>
            <View style={styles.blueDot} />
            <Text style={styles.pillText} numberOfLines={1}>
              {label}
            </Text>
          </View>
        )}
        <View style={styles.dotWrap}>
          <View style={styles.radarRing} />
          <View style={styles.whiteRing}>
            <View style={styles.coreBlue} />
          </View>
        </View>
      </View>
    </Marker>
  );
});

export const CustomerPinMarker = memo(function CustomerPinMarker({ coordinate, label }: LabelledMarkerProps) {
  const styles = useThemedStyles(createStyles);
  const [tracksChanges, setTracksChanges] = useState(Boolean(label));

  useEffect(() => {
    setTracksChanges(true);
    const t = setTimeout(() => setTracksChanges(false), 350);
    return () => clearTimeout(t);
  }, [label]);

  if (!isValidMarkerCoord(coordinate)) {
    return null;
  }

  return (
    <Marker
      coordinate={{ latitude: coordinate.latitude, longitude: coordinate.longitude }}
      anchor={{ x: 0.5, y: 1.0 }}
      tracksViewChanges={tracksChanges}
      zIndex={14}
    >
      <View style={styles.container}>
        {Boolean(label) && (
          <View style={styles.destPill}>
            <View style={styles.redDot} />
            <Text style={styles.pillText} numberOfLines={1}>
              {label}
            </Text>
          </View>
        )}
        <View style={styles.pinHead}>
          <LocationIcon size={17} color="#FFFFFF" strokeWidth={2.4} />
        </View>
        <View style={styles.pinPointer} />
        <View style={styles.groundShadow} />
      </View>
    </Marker>
  );
});

const createStyles = ({ colors }: AppTheme) =>
  StyleSheet.create({
    container: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    workerPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.bgCard,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 999,
      marginBottom: 4,
      maxWidth: 165,
      borderWidth: 1,
      borderColor: 'rgba(26, 115, 232, 0.28)',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.16,
      shadowRadius: 4,
      elevation: 5,
    },
    destPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.bgCard,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
      marginBottom: 4,
      maxWidth: 170,
      borderWidth: 1,
      borderColor: 'rgba(234, 67, 53, 0.3)',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.18,
      shadowRadius: 4,
      elevation: 6,
    },
    blueDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: ORIGIN_BLUE,
    },
    redDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: DEST_RED,
    },
    pillText: {
      flexShrink: 1,
      fontSize: 11,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    dotWrap: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    radarRing: {
      position: 'absolute',
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: 'rgba(26, 115, 232, 0.2)',
      borderWidth: 1,
      borderColor: 'rgba(26, 115, 232, 0.35)',
    },
    whiteRing: {
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: colors.bgCard,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.28,
      shadowRadius: 4,
      elevation: 5,
    },
    coreBlue: {
      width: 14,
      height: 14,
      borderRadius: 7,
      backgroundColor: ORIGIN_BLUE,
    },
    pinHead: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: DEST_RED,
      borderWidth: 2.5,
      borderColor: '#FFFFFF',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.28,
      shadowRadius: 4,
      elevation: 6,
    },
    pinPointer: {
      width: 0,
      height: 0,
      borderLeftWidth: 5,
      borderRightWidth: 5,
      borderTopWidth: 6,
      borderLeftColor: 'transparent',
      borderRightColor: 'transparent',
      borderTopColor: DEST_RED,
      marginTop: -1,
    },
    groundShadow: {
      width: 14,
      height: 4,
      borderRadius: 7,
      backgroundColor: 'rgba(0, 0, 0, 0.2)',
      marginTop: 2,
    },
  });
