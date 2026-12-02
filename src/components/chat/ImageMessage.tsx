import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { View, StyleSheet, Pressable, Text } from 'react-native';
import { Image, type ImageLoadEventData } from 'expo-image';
import Svg, { Circle } from 'react-native-svg';
import Animated, {
  useSharedValue,
  useAnimatedProps,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { RetryIcon } from '../ui/Icon/icons';
import { Message } from '../../types/chat.types';
import { chatPreviewBox, chatPreviewUrl, measuredImageSizes, readImageDimensions } from '../../utils/chatImage';
import { ChatImageViewer } from './ChatImageViewer';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface ImageMessageProps {
  message: Message;
  progress?: number | undefined;
  onRetry?: ((messageId: string) => void) | undefined;
  onPress?: ((uri: string) => void) | undefined;
  isOutgoing?: boolean | undefined;
}

const RING_SIZE = 48;
const STROKE_WIDTH = 4;
const RADIUS = (RING_SIZE - STROKE_WIDTH) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * ImageMessage Component
 *
 * Implements Day 29 Media Pipeline & UX Standards:
 * - blurhash placeholder support for recipient / cached network images
 * - Real 0->100% circular progress ring overlay with linear timing (withTiming, Easing.linear)
 * - Sender immediate local rendering (zero flicker)
 * - Fitts's Law: 48px centered circular tap target for failed upload recovery
 * - Peak-End Rule / Zero Anxiety: Failed upload never disappears; stays in thread
 * - TRUE aspect ratio (metadata width/height, or measured on load): never cropped, never stretched
 * - Lightweight aspect-preserving preview variant in the bubble; the full-screen viewer (zoom / pan /
 *   save to gallery) always loads the ORIGINAL
 */

/** Frame used only until the size of an older (metadata-less) image is known. */
const UNKNOWN_FRAME = { width: 220, height: 165, letterbox: true };
export const ImageMessage = React.memo(function ImageMessage({
  message,
  progress = 0,
  onRetry,
  onPress,
  isOutgoing = false,
}: ImageMessageProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const [isViewerVisible, setIsViewerVisible] = useState<boolean>(false);

  const isUploading = message.status === 'sending';
  const isFailed = message.status === 'failed';
  // ORIGINAL first (viewer / download); the thumbnail is only a last resort for legacy rows.
  const imageUri = message.media_url || message.media_thumbnail_url || '';

  const previewUri = useMemo(() => chatPreviewUrl(imageUri), [imageUri]);
  const [useOriginal, setUseOriginal] = useState(false);
  const bubbleSource = useOriginal ? imageUri : previewUri;

  const metadataSize = readImageDimensions(message.metadata as Record<string, unknown> | undefined);
  const [measured, setMeasured] = useState(() => measuredImageSizes.get(imageUri));
  const size = metadataSize ?? measured;
  const frame = size ? chatPreviewBox(size.width, size.height) : UNKNOWN_FRAME;

  const handleLoad = useCallback(
    (e: ImageLoadEventData) => {
      if (metadataSize) return;
      const { width: w, height: h } = e.source;
      if (w > 0 && h > 0) {
        measuredImageSizes.set(imageUri, { width: w, height: h });
        setMeasured({ width: w, height: h });
      }
    },
    [imageUri, metadataSize],
  );

  const handleError = useCallback(() => {
    // Preview variant unavailable: fall back to the original.
    if (!useOriginal && previewUri !== imageUri) setUseOriginal(true);
  }, [useOriginal, previewUri, imageUri]);

  // Progress animation (0 to 1) - linear easing matching real upload progress
  const animatedProgress = useSharedValue(progress / 100);

  useEffect(() => {
    animatedProgress.value = withTiming(Math.min(1, Math.max(0, progress / 100)), {
      duration: 160,
      easing: Easing.linear,
    });
  }, [progress, animatedProgress]);

  const circleAnimatedProps = useAnimatedProps(() => {
    const strokeDashoffset = CIRCUMFERENCE * (1 - animatedProgress.value);
    return {
      strokeDashoffset,
    };
  });

  const handleImagePress = useCallback(() => {
    if (isUploading || isFailed || !imageUri) return;
    if (onPress) {
      onPress(imageUri);
    } else {
      setIsViewerVisible(true);
    }
  }, [isUploading, isFailed, imageUri, onPress]);

  const handleRetryPress = useCallback(() => {
    const targetId = message.temp_id || message.id;
    if (targetId && onRetry) {
      onRetry(targetId);
    }
  }, [message.temp_id, message.id, onRetry]);

  return (
    <>
      <View style={styles.container}>
        <Pressable
          onPress={handleImagePress}
          disabled={isUploading || isFailed}
          style={[styles.imagePressable, { width: frame.width, height: frame.height }]}
          accessibilityRole="imagebutton"
          accessibilityLabel={isUploading ? "Uploading photo" : isFailed ? "Photo failed to upload, tap to retry" : "Chat photo, tap to view full screen"}
        >
          <Image
            source={{ uri: bubbleSource }}
            style={styles.image}
            // The frame already has the image's aspect ratio, so "contain" fills it exactly; in a letterbox
            // frame (extreme panorama / long screenshot) the whole image stays visible. Never crop or stretch.
            contentFit="contain"
            transition={200}
            placeholder={{ blurhash: 'L6PZfSi_.AyE_3t7t7R**0o#DgR4' }}
            cachePolicy="memory-disk"
            recyclingKey={imageUri}
            onLoad={handleLoad}
            onError={handleError}
          />

          {/* Uploading Progress Ring Overlay */}
          {isUploading && (
            <View style={styles.overlay}>
              <View style={styles.progressContainer}>
                <Svg width={RING_SIZE} height={RING_SIZE} style={styles.svg}>
                  {/* Background Ring */}
                  <Circle
                    cx={RING_SIZE / 2}
                    cy={RING_SIZE / 2}
                    r={RADIUS}
                    stroke="rgba(255, 255, 255, 0.35)"
                    strokeWidth={STROKE_WIDTH}
                    fill="transparent"
                  />
                  {/* Active Progress Ring */}
                  <AnimatedCircle
                    cx={RING_SIZE / 2}
                    cy={RING_SIZE / 2}
                    r={RADIUS}
                    stroke={colors.pureWhite}
                    strokeWidth={STROKE_WIDTH}
                    fill="transparent"
                    strokeDasharray={`${CIRCUMFERENCE} ${CIRCUMFERENCE}`}
                    animatedProps={circleAnimatedProps}
                    strokeLinecap="round"
                  />
                </Svg>
                {progress > 0 && (
                  <Text style={styles.progressText}>{Math.round(progress)}%</Text>
                )}
              </View>
            </View>
          )}

          {/* Failed State: Dimmed Overlay + Fitts's Law 48px Centered Retry Button */}
          {isFailed && (
            <View style={[styles.overlay, styles.failedOverlay]}>
              <Pressable
                style={({ pressed }) => [
                  styles.retryCircleButton,
                  pressed && styles.retryButtonPressed,
                ]}
                onPress={handleRetryPress}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                accessibilityRole="button"
                accessibilityLabel="Retry photo upload"
              >
                <RetryIcon size={22} color={colors.pureWhite} strokeWidth={2.5} />
              </Pressable>
              <Text style={styles.failedBadgeText}>Tap to retry</Text>
            </View>
          )}
        </Pressable>
      </View>

      {/* Full-screen viewer: ORIGINAL image, contain, pinch / double-tap zoom, pan, save to gallery */}
      {isViewerVisible && (
        <ChatImageViewer
          visible={isViewerVisible}
          uri={imageUri}
          previewUri={bubbleSource}
          width={size?.width}
          height={size?.height}
          onClose={() => setIsViewerVisible(false)}
        />
      )}
    </>
  );
});

const createStyles = ({ colors }: AppTheme) => StyleSheet.create({
  container: {
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: colors.borderLight,
  },
  imagePressable: {
    position: 'relative',
    // width / height come from the image's true aspect ratio (chatPreviewBox)
    borderRadius: 14,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.borderLight,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  failedOverlay: {
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
  },
  progressContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    width: RING_SIZE,
    height: RING_SIZE,
  },
  svg: {
    position: 'absolute',
    transform: [{ rotate: '-90deg' }],
  },
  progressText: {
    fontFamily: 'Inter-Medium',
    fontSize: 11,
    color: colors.pureWhite,
    fontWeight: '600',
  },
  retryCircleButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(239, 68, 68, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 4,
  },
  retryButtonPressed: {
    transform: [{ scale: 0.94 }],
    backgroundColor: colors.dangerMedium,
  },
  failedBadgeText: {
    fontFamily: 'PlusJakartaSans-Medium',
    fontSize: 12,
    color: colors.pureWhite,
    marginTop: 6,
    textShadowColor: 'rgba(0, 0, 0, 0.4)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
});
