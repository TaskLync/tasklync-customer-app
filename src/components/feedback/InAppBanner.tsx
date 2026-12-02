import React, { useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Platform,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  runOnJS,
} from 'react-native-reanimated';
import {
  Gesture,
  GestureDetector,
} from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NotificationIcon } from '../notification/NotificationIcon';
import { useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

export interface InAppBannerData {
  id: string;
  title: string;
  body: string;
  category?: string | undefined;
  deepLink?: string | undefined;
  data?: Record<string, any> | undefined;
}

interface InAppBannerProps {
  data: InAppBannerData;
  onPress: (data: InAppBannerData) => void;
  onDismiss: () => void;
  duration?: number;
}

/**
 * InAppBanner Component
 *
 * Implements Day 31 In-App Notification UI Standards:
 * - Reanimated 3 Spring Entrance (translateY -100 -> 0, scale 0.95 -> 1.0)
 * - Gesture-enabled Pan Gesture (swipe up to dismiss immediately)
 * - High visual hierarchy with category-specific badge icons & brand accents
 * - Fitts's Law generous touch area (full width card)
 * - Safe area aware (sits cleanly beneath status bar)
 */
export const InAppBanner = React.memo(function InAppBanner({
  data,
  onPress,
  onDismiss,
  duration = 4000,
}: InAppBannerProps) {
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const translateY = useSharedValue(-120);
  const opacity = useSharedValue(0);

  useEffect(() => {
    // Entrance Animation
    translateY.value = withSpring(0, { damping: 18, stiffness: 220, mass: 0.8 });
    opacity.value = withTiming(1, { duration: 180 });


    // Auto-dismiss timer
    const timer = setTimeout(() => {
      handleExit();
    }, duration);

    return () => clearTimeout(timer);
  }, [duration]);

  const handleExit = () => {
    opacity.value = withTiming(0, { duration: 180 });
    translateY.value = withTiming(-120, { duration: 200 }, (finished) => {
      if (finished) {
        runOnJS(onDismiss)();
      }
    });
  };

  const handlePress = () => {
    handleExit();
    onPress(data);
  };

  // Pan gesture to allow swiping up to dismiss
  const panGesture = Gesture.Pan()
    .onUpdate((event) => {
      if (event.translationY < 0) {
        translateY.value = event.translationY;
      }
    })
    .onEnd((event) => {
      if (event.translationY < -30 || event.velocityY < -400) {
        runOnJS(handleExit)();
      } else {
        translateY.value = withSpring(0, { damping: 18, stiffness: 220 });
      }
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
    opacity: opacity.value,
  }));

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View
        style={[
          styles.container,
          { top: Math.max(insets.top, Platform.OS === 'android' ? 12 : 16) },
          animatedStyle,
        ]}
      >
        <Pressable
          style={({ pressed }) => [
            styles.card,
            pressed && styles.cardPressed,
          ]}
          onPress={handlePress}
          accessibilityRole="button"
          accessibilityLabel={`Notification: ${data.title}, ${data.body}`}
        >
          {/* Icon Badge */}
          <NotificationIcon
            category={data.category ?? null}
            templateKey={data.data?.template_key ?? data.data?.templateKey ?? null}
            size={18}
            containerSize={40}
            style={styles.iconContainer}
          />

          {/* Text Details */}
          <View style={styles.textContainer}>
            <View style={styles.headerRow}>
              <Text style={styles.title} numberOfLines={1}>
                {data.title}
              </Text>
              <Text style={styles.timeBadge}>Just now</Text>
            </View>
            <Text style={styles.body} numberOfLines={2}>
              {data.body}
            </Text>
          </View>
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
});

const createStyles = ({ colors }: AppTheme) => StyleSheet.create({
  container: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 9999,
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
    elevation: 10,
  },
  card: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: 16,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  cardPressed: {
    transform: [{ scale: 0.98 }],
    backgroundColor: colors.bgSubtle,
  },
  iconContainer: {
    marginRight: 12,
  },
  textContainer: {
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  title: {
    fontFamily: 'PlusJakartaSans-SemiBold',
    fontSize: 14,
    color: colors.textPrimary,
    flex: 1,
    marginRight: 8,
  },
  timeBadge: {
    fontFamily: 'Inter-Medium',
    fontSize: 11,
    color: colors.textMuted,
  },
  body: {
    fontFamily: 'PlusJakartaSans-Regular',
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
  },
});
