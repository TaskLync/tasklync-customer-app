/**
 * Tasklync Customer App — ChatImageViewer (same behaviour as the Worker App viewer)
 *
 * Full-screen, in-app viewer for chat photos (WhatsApp-style). Never leaves the app.
 *
 * - Original image (`mediaUrl`), aspect-fit, any size / orientation; cached by expo-image, so it opens
 *   instantly when the bubble preview already loaded it.
 * - Gestures (UI thread, Reanimated + Gesture Handler): pinch-to-zoom around the fingers, double-tap to
 *   zoom in at the tap point / back out, pan while zoomed (clamped to the image edges), swipe down to
 *   dismiss at 1x, single tap toggles the toolbar.
 * - Toolbar: Close (left) and Download (right). Download saves the ORIGINAL to the Gallery / Photos on
 *   explicit tap only, shows progress, disables while running and marks the photo as saved.
 * - Dark viewing surface in both appearances (photos read best on black); controls are fixed light-on-dark.
 * - Loading spinner, error state with retry; closing mid-download is safe (the save completes in the background).
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, PixelRatio, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image, type ImageLoadEventData } from 'expo-image';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  Extrapolation,
} from 'react-native-reanimated';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';

import { AlertCircleIcon, CheckIcon, CloseIcon, DownloadIcon, RetryIcon } from '../ui/Icon/icons';
import { isGallerySaveAvailable, saveRemoteImageToGallery } from '../../services/media/imageGallery.service';
import { lightPalette } from '../../design/colors';

export interface ChatImageViewerProps {
  visible: boolean;
  /** Original image URL (the message's `mediaUrl`): what is displayed, zoomed into and downloaded. */
  uri: string;
  /** Already-cached bubble preview, shown instantly while the original loads (never the final image). */
  previewUri?: string | undefined;
  /** Original pixel size when known (metadata); otherwise read from the loaded original. */
  width?: number | undefined;
  height?: number | undefined;
  onClose: () => void;
}

/** Zoom limit: at least 4x, and always enough to reach the original's native pixels (plus 50%). */
const MIN_MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;
const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 900;
const SNAP = { duration: 220 };

/** Fixed viewing surface + controls: identical in Light and Dark (a photo viewer is always dark). */
const VIEWER_BG = lightPalette.black;
const CONTROL_FG = lightPalette.pureWhite;
const CONTROL_BG = 'rgba(255, 255, 255, 0.14)';
const CONTROL_BG_PRESSED = 'rgba(255, 255, 255, 0.26)';

/** URLs saved during this app session: the button shows "saved" instead of inviting a duplicate. */
const savedThisSession = new Set<string>();

/**
 * A React Native <Modal> is its own native window on Android: safe-area insets and gesture handling must be
 * provided inside it, and it is drawn edge-to-edge behind the system bars (light icons on the dark viewer).
 */
export const ChatImageViewer: React.FC<ChatImageViewerProps> = (props) => (
  <Modal
    visible={props.visible}
    transparent
    animationType="fade"
    statusBarTranslucent
    navigationBarTranslucent
    onRequestClose={props.onClose}
  >
    <SafeAreaProvider style={styles.fill}>
      <GestureHandlerRootView style={styles.fill}>
        <StatusBar style="light" />
        <ViewerContent {...props} />
      </GestureHandlerRootView>
    </SafeAreaProvider>
  </Modal>
);

const ViewerContent: React.FC<ChatImageViewerProps> = ({ visible, uri, previewUri, width, height, onClose }) => {
  const insets = useSafeAreaInsets();
  // Download only where it can work: uploaded (https) photos, on a native build that includes expo-media-library
  // (never on web). Own photos can still be a local file:// preview before upload: viewable, nothing to download.
  const canDownload = uri.toLowerCase().startsWith('https://') && isGallerySaveAvailable();
  const { width: W, height: H } = useWindowDimensions();

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(() => savedThisSession.has(uri));
  /** In-viewer result notice. The app toast lives in the main window, BEHIND this modal window on Android. */
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; title: string; body?: string } | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const savingRef = useRef(false);


  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    };
  }, []);

  const showNotice = useCallback((next: { kind: 'success' | 'error'; title: string; body?: string }) => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    setNotice(next);
    noticeTimer.current = setTimeout(() => setNotice(null), next.kind === 'error' ? 4000 : 2400);
  }, []);

  // ── Zoom / pan state (UI thread) ──────────────────────────────────────────
  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const startScale = useSharedValue(1);
  const startTx = useSharedValue(0);
  const startTy = useSharedValue(0);
  const dismissY = useSharedValue(0);
  const chrome = useSharedValue(1);
  const displayW = useSharedValue(W);
  const displayH = useSharedValue(H);
  const maxScale = useSharedValue(MIN_MAX_SCALE);

  /** Fit the original's real pixel size to the screen ("contain") and derive the native-pixel zoom limit. */
  const applyImageSize = useCallback(
    (iw: number, ih: number) => {
      if (!(iw > 0 && ih > 0)) return;
      const fit = Math.min(W / iw, H / ih);
      displayW.value = iw * fit;
      displayH.value = ih * fit;
      // 1 point = PixelRatio pixels; native resolution is reached at scale = 1 / (fit * pixelRatio).
      maxScale.value = Math.max(MIN_MAX_SCALE, (1 / (fit * PixelRatio.get())) * 1.5);
    },
    [W, H, displayW, displayH, maxScale],
  );

  useEffect(() => {
    if (width && height) applyImageSize(width, height);
  }, [width, height, applyImageSize]);

  // Fresh state each time the viewer opens or the image changes.
  useEffect(() => {
    if (!visible) return;
    scale.value = 1;
    tx.value = 0;
    ty.value = 0;
    dismissY.value = 0;
    chrome.value = 1;
    setStatus('loading');
    setNotice(null);
    setSaved(savedThisSession.has(uri));
  }, [visible, uri, scale, tx, ty, dismissY, chrome]);

  const handleLoad = useCallback(
    (e: ImageLoadEventData) => {
      // e.source is the ORIGINAL's intrinsic size (allowDownscaling is off), the source of truth.
      applyImageSize(e.source.width, e.source.height);
      setStatus('ready');
    },
    [applyImageSize],
  );

  const retry = useCallback(() => {
    setStatus('loading');
    setAttempt((n) => n + 1);
  }, []);

  const close = useCallback(() => {
    onClose();
  }, [onClose]);

  // ── Gestures ──────────────────────────────────────────────────────────────
  const clampX = (value: number, s: number) => {
    'worklet';
    const max = Math.max(0, (displayW.value * s - W) / 2);
    return Math.min(max, Math.max(-max, value));
  };
  const clampY = (value: number, s: number) => {
    'worklet';
    const max = Math.max(0, (displayH.value * s - H) / 2);
    return Math.min(max, Math.max(-max, value));
  };
  const resetZoom = () => {
    'worklet';
    scale.value = withTiming(1, SNAP);
    tx.value = withTiming(0, SNAP);
    ty.value = withTiming(0, SNAP);
  };

  const pinch = Gesture.Pinch()
    .onStart(() => {
      startScale.value = scale.value;
      startTx.value = tx.value;
      startTy.value = ty.value;
    })
    .onUpdate((e) => {
      const next = Math.min(maxScale.value, Math.max(0.85, startScale.value * e.scale));
      // Keep the point under the fingers fixed while scaling.
      const fx = e.focalX - W / 2;
      const fy = e.focalY - H / 2;
      const ratio = next / startScale.value;
      scale.value = next;
      tx.value = fx - (fx - startTx.value) * ratio;
      ty.value = fy - (fy - startTy.value) * ratio;
    })
    .onEnd(() => {
      if (scale.value <= 1) {
        resetZoom();
      } else {
        tx.value = withTiming(clampX(tx.value, scale.value), SNAP);
        ty.value = withTiming(clampY(ty.value, scale.value), SNAP);
      }
    });

  const pan = Gesture.Pan()
    .averageTouches(true)
    .onStart(() => {
      startTx.value = tx.value;
      startTy.value = ty.value;
    })
    .onUpdate((e) => {
      if (scale.value > 1.01) {
        tx.value = startTx.value + e.translationX;
        ty.value = startTy.value + e.translationY;
      } else if (e.numberOfPointers === 1) {
        dismissY.value = e.translationY;
      }
    })
    .onEnd((e) => {
      if (scale.value > 1.01) {
        tx.value = withTiming(clampX(tx.value, scale.value), SNAP);
        ty.value = withTiming(clampY(ty.value, scale.value), SNAP);
        return;
      }
      if (Math.abs(dismissY.value) > DISMISS_DISTANCE || Math.abs(e.velocityY) > DISMISS_VELOCITY) {
        runOnJS(close)();
      } else {
        dismissY.value = withTiming(0, SNAP);
      }
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDuration(260)
    .onEnd((e) => {
      if (scale.value > 1.01) {
        resetZoom();
        return;
      }
      const fx = e.x - W / 2;
      const fy = e.y - H / 2;
      scale.value = withTiming(DOUBLE_TAP_SCALE, SNAP);
      tx.value = withTiming(clampX(fx * (1 - DOUBLE_TAP_SCALE), DOUBLE_TAP_SCALE), SNAP);
      ty.value = withTiming(clampY(fy * (1 - DOUBLE_TAP_SCALE), DOUBLE_TAP_SCALE), SNAP);
    });

  const singleTap = Gesture.Tap()
    .requireExternalGestureToFail(doubleTap)
    .onEnd(() => {
      chrome.value = withTiming(chrome.value > 0.5 ? 0 : 1, { duration: 180 });
    });

  const gesture = Gesture.Simultaneous(Gesture.Simultaneous(pinch, pan), Gesture.Exclusive(doubleTap, singleTap));

  const imageStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.value },
      { translateY: ty.value + dismissY.value },
      { scale: scale.value },
    ],
  }));

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(Math.abs(dismissY.value), [0, DISMISS_DISTANCE * 2.5], [1, 0.35], Extrapolation.CLAMP),
  }));

  const chromeStyle = useAnimatedStyle(() => ({
    opacity: chrome.value * interpolate(Math.abs(dismissY.value), [0, DISMISS_DISTANCE], [1, 0], Extrapolation.CLAMP),
  }));

  // ── Download ──────────────────────────────────────────────────────────────
  const handleDownload = useCallback(async () => {
    if (savingRef.current) return; // ignore rapid repeat taps
    if (savedThisSession.has(uri)) {
      showNotice({ kind: 'success', title: 'Already saved to your gallery' });
      return;
    }
    savingRef.current = true;
    setSaving(true);
    const result = await saveRemoteImageToGallery(uri);
    savingRef.current = false;
    if (result.ok) savedThisSession.add(uri);
    // Viewer closed while saving: the save still completed (or failed) in the background; nothing to show.
    if (!mountedRef.current || !visibleRef.current) {
      if (mountedRef.current) setSaving(false);
      return;
    }
    setSaving(false);
    if (result.ok) {
      setSaved(true);
      showNotice({ kind: 'success', title: 'Photo saved to gallery' });
    } else {
      showNotice({ kind: 'error', title: "Couldn't save photo", body: result.message });
    }
  }, [uri, showNotice]);

  return (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]} />

      <GestureDetector gesture={gesture}>
        <View style={styles.stage} collapsable={false}>
          <Animated.View style={[styles.imageFrame, imageStyle]}>
            <Image
              key={attempt}
              source={{ uri }}
              // Instant, already-cached preview while the full-resolution original downloads.
              {...(previewUri && previewUri !== uri ? { placeholder: { uri: previewUri } } : {})}
              placeholderContentFit="contain"
              style={StyleSheet.absoluteFill}
              // Whole image, true proportions, centred (never "cover" / "fill").
              contentFit="contain"
              cachePolicy="memory-disk"
              transition={150}
              // Decode at the original resolution (default would decode at screen size and pixelate on zoom).
              allowDownscaling={false}
              onLoad={handleLoad}
              onError={() => setStatus('error')}
              accessibilityRole="image"
              accessibilityLabel="Chat photo"
            />
          </Animated.View>

          {status === 'loading' && (
            <View style={styles.centerOverlay} pointerEvents="none">
              <ActivityIndicator size="large" color={CONTROL_FG} />
            </View>
          )}

          {status === 'error' && (
            <View style={styles.centerOverlay}>
              <AlertCircleIcon size={36} color={CONTROL_FG} />
              <Text style={styles.errorTitle}>Couldn&apos;t load this photo</Text>
              <Text style={styles.errorBody}>Check your connection, or the photo may no longer be available.</Text>
              <Pressable
                onPress={retry}
                accessibilityRole="button"
                accessibilityLabel="Retry loading photo"
                style={({ pressed }) => [styles.retryBtn, pressed && styles.controlPressed]}
              >
                <RetryIcon size={16} color={CONTROL_FG} />
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            </View>
          )}
        </View>
      </GestureDetector>

      {/* Toolbar */}
      <Animated.View
        style={[styles.toolbar, { paddingTop: insets.top + 8 }, chromeStyle]}
        pointerEvents="box-none"
      >
        <Pressable
          onPress={close}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Close photo"
          style={({ pressed }) => [styles.control, pressed && styles.controlPressed]}
        >
          <CloseIcon size={22} color={CONTROL_FG} />
        </Pressable>

        {canDownload && (
        <Pressable
          onPress={handleDownload}
          disabled={saving || status !== 'ready'}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={saved ? 'Photo saved to gallery' : 'Save photo to gallery'}
          accessibilityState={{ disabled: saving || status !== 'ready', busy: saving }}
          style={({ pressed }) => [
            styles.control,
            pressed && styles.controlPressed,
            status !== 'ready' && styles.controlDisabled,
          ]}
        >
          {saving ? (
            <ActivityIndicator size="small" color={CONTROL_FG} />
          ) : saved ? (
            <CheckIcon size={22} color={CONTROL_FG} strokeWidth={2.4} />
          ) : (
            <DownloadIcon size={22} color={CONTROL_FG} />
          )}
        </Pressable>
        )}
      </Animated.View>

      {notice && (
        <View
          style={[styles.notice, { bottom: insets.bottom + 28 }]}
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          accessibilityRole="alert"
        >
          {notice.kind === 'success' ? (
            <CheckIcon size={18} color={CONTROL_FG} strokeWidth={2.4} />
          ) : (
            <AlertCircleIcon size={18} color={CONTROL_FG} />
          )}
          <View style={styles.noticeText}>
            <Text style={styles.noticeTitle}>{notice.title}</Text>
            {!!notice.body && <Text style={styles.noticeBody}>{notice.body}</Text>}
          </View>
        </View>
      )}
    </>
  );
};

const CONTROL_SIZE = 44;

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  backdrop: {
    backgroundColor: VIEWER_BG,
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageFrame: {
    ...StyleSheet.absoluteFill,
  },
  centerOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
  },
  errorTitle: {
    marginTop: 14,
    color: CONTROL_FG,
    fontSize: 16,
    fontFamily: 'Inter-SemiBold',
    textAlign: 'center',
  },
  errorBody: {
    marginTop: 6,
    color: 'rgba(255, 255, 255, 0.7)',
    fontSize: 13,
    lineHeight: 19,
    fontFamily: 'Inter-Regular',
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    height: 40,
    borderRadius: 20,
    backgroundColor: CONTROL_BG,
  },
  retryText: {
    color: CONTROL_FG,
    fontSize: 14,
    fontFamily: 'Inter-Medium',
  },
  toolbar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  control: {
    width: CONTROL_SIZE,
    height: CONTROL_SIZE,
    borderRadius: CONTROL_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: CONTROL_BG,
  },
  controlPressed: {
    backgroundColor: CONTROL_BG_PRESSED,
  },
  controlDisabled: {
    opacity: 0.4,
  },
  notice: {
    position: 'absolute',
    alignSelf: 'center',
    maxWidth: '88%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(38, 42, 48, 0.94)',
  },
  noticeText: {
    flexShrink: 1,
  },
  noticeTitle: {
    color: CONTROL_FG,
    fontSize: 14,
    fontFamily: 'Inter-Medium',
  },
  noticeBody: {
    marginTop: 2,
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 12.5,
    lineHeight: 17,
    fontFamily: 'Inter-Regular',
  },
});
