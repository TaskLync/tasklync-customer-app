import { View, StyleSheet, Pressable, StyleProp, ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { springConfig } from '../../../design/animations';
import { useThemedStyles, type AppTheme } from '../../../theme/useAppTheme';
import {
  BOTTOM_SHEET_HANDLE_BOTTOM_SPACING,
  BOTTOM_SHEET_HANDLE_HEIGHT,
  BOTTOM_SHEET_HANDLE_RADIUS,
  BOTTOM_SHEET_HANDLE_TOP_SPACING,
  BOTTOM_SHEET_HANDLE_WIDTH,
  getBottomSheetColors,
} from './bottomSheetTokens';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface BottomSheetHandleProps {
  style?: StyleProp<ViewStyle>;
  indicatorStyle?: StyleProp<ViewStyle>;
}

/**
 * Standardized native pill drag handle for all Tasklync bottom sheets.
 * Compact vertical footprint (10px top, 5px bar, 8px bottom) keeps the handle
 * close to the top edge with zero excess empty space.
 */
export const BottomSheetHandle: React.FC<BottomSheetHandleProps> = ({
  style,
  indicatorStyle,
}) => {
  const styles = useThemedStyles(createStyles);
  const scale = useSharedValue(1);

  const handlePressIn = () => {
    scale.value = withSpring(1.12, springConfig.snappy);
  };

  const handlePressOut = () => {
    scale.value = withSpring(1.0, springConfig.snappy);
  };

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: scale.value }],
  }));

  return (
    <View style={[styles.container, style]}>
      <AnimatedPressable
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        hitSlop={{ top: 8, bottom: 8, left: 16, right: 16 }}
        style={[styles.touchArea, animatedStyle]}
        accessibilityRole="none"
        accessibilityLabel="Bottom sheet drag handle"
      >
        <View style={[styles.handle, indicatorStyle]} />
      </AnimatedPressable>
    </View>
  );
};

const createStyles = (theme: AppTheme) => {
  const c = getBottomSheetColors(theme);
  return StyleSheet.create({
    container: {
      width: '100%',
      alignItems: 'center',
      paddingTop: BOTTOM_SHEET_HANDLE_TOP_SPACING,
      paddingBottom: BOTTOM_SHEET_HANDLE_BOTTOM_SPACING,
    },
    touchArea: {
      width: 68,
      height: BOTTOM_SHEET_HANDLE_HEIGHT,
      justifyContent: 'center',
      alignItems: 'center',
    },
    handle: {
      width: BOTTOM_SHEET_HANDLE_WIDTH,
      height: BOTTOM_SHEET_HANDLE_HEIGHT,
      borderRadius: BOTTOM_SHEET_HANDLE_RADIUS,
      backgroundColor: c.handle,
    },
  });
};
