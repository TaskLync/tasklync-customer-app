import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { HomeIcon } from '../ui/Icon/icons';
import { ErrorState } from './ErrorState';
import { reportAppError } from '../../services/observability/errorReporter';
import { fontFamily } from '../../design/typography';
import { radius } from '../../design/radius';
import { useAuthStore } from '../../store/auth.store';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

export interface RouteErrorBoundaryProps {
  error: Error;
  retry: () => void;
}

/**
 * Expo Router-compatible Route Error Boundary Component
 *
 * Export this component as `ErrorBoundary` from any route file or layout:
 * `export { RouteErrorBoundary as ErrorBoundary } from '../../src/components/feedback/RouteErrorBoundary';`
 */
export function RouteErrorBoundary({ error, retry }: RouteErrorBoundaryProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const [showStack, setShowStack] = useState(false);

  useEffect(() => {
    reportAppError(
      {
        category: 'UNKNOWN_ERROR',
        code: 'ROUTE_RENDER_ERROR',
        message: error?.message || 'Unexpected route render error',
        context: { errorName: error?.name },
      },
      error,
    );
  }, [error]);

  const handleGoHome = () => {
    try {
      const isAuth = useAuthStore.getState().isAuthenticated;
      if (isAuth) {
        router.replace('/(tabs)');
      } else {
        router.replace('/(auth)/welcome');
      }
    } catch {
      router.replace('/(tabs)');
    }
  };

  return (
    <View style={styles.container}>
      <ErrorState
        type="error"
        title="Something went wrong"
        subtitle={
          __DEV__
            ? error.message || 'An unexpected error occurred in this screen.'
            : 'An unexpected error occurred. You can retry loading this screen or go back to home.'
        }
        onRetry={retry}
        retryButtonText="Try again"
      />

      {/* Navigation action buttons */}
      <View style={styles.actionsContainer}>
        <Pressable
          style={({ pressed }) => [
            styles.homeButton,
            pressed && styles.buttonPressed,
          ]}
          onPress={handleGoHome}
          accessibilityRole="button"
          accessibilityLabel="Go to Home"
        >
          <HomeIcon size={16} color={colors.iconPrimary} />
          <Text style={styles.homeButtonText}>Go to home</Text>
        </Pressable>
      </View>

      {/* Developer stack trace in __DEV__ */}
      {__DEV__ && (
        <View style={styles.debugContainer}>
          <Pressable
            onPress={() => setShowStack((s) => !s)}
            style={styles.debugToggle}
            accessibilityRole="button"
          >
            <Text style={styles.debugToggleText}>
              {showStack ? 'Hide Error Details ▲' : 'Show Error Details ▼'}
            </Text>
          </Pressable>

          {showStack && (
            <ScrollView style={styles.debugScroll} nestedScrollEnabled>
              <Text style={styles.debugErrorName}>
                {error.name}: {error.message}
              </Text>
              {error.stack && (
                <Text style={styles.debugStackTrace}>{error.stack}</Text>
              )}
            </ScrollView>
          )}
        </View>
      )}
    </View>
  );
}

const createStyles = ({ colors, palette }: AppTheme) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: palette.zenWhite,
    justifyContent: 'center',
  },
  actionsContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
    paddingBottom: 24,
  },
  homeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: radius.pill,
    backgroundColor: palette.white,
    borderWidth: 1,
    borderColor: palette.gray300,
  },
  buttonPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.98 }],
  },
  homeButtonText: {
    fontFamily: fontFamily.jakarta.semiBold,
    fontSize: 14,
    color: colors.textPrimary,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  debugContainer: {
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  debugToggle: {
    alignSelf: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    backgroundColor: palette.gray100,
    marginBottom: 8,
  },
  debugToggleText: {
    fontFamily: fontFamily.jakarta.semiBold,
    fontSize: 12,
    color: palette.gray700,
  },
  debugScroll: {
    maxHeight: 180,
    backgroundColor: palette.black, // a code panel stays dark in both themes
    borderRadius: radius.md,
    padding: 12,
  },
  debugErrorName: {
    fontFamily: fontFamily.jakarta.bold,
    fontSize: 12,
    color: '#F87171',
    marginBottom: 6,
  },
  debugStackTrace: {
    fontFamily: 'monospace',
    fontSize: 10,
    color: palette.gray300,
    lineHeight: 14,
  },
});
