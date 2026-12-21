import { View, Text, StyleSheet } from 'react-native';
import { LocationIcon } from '../ui/Icon/icons';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import type { BookingRouteMapProps } from './BookingRouteMap.native';

export type { BookingRouteMapProps };

export function BookingRouteMap({ compact }: BookingRouteMapProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={[styles.container, compact && styles.compact]}>
      <LocationIcon size={20} color={colors.iconSecondary} />
      <Text style={styles.text}>Interactive route map is available in the mobile app.</Text>
    </View>
  );
}

const createStyles = ({ colors }: AppTheme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.bgSubtle,
      padding: 16,
    },
    compact: {
      flexDirection: 'row',
      minHeight: 112,
    },
    text: {
      fontSize: 13,
      color: colors.textSecondary,
      textAlign: 'center',
    },
  });
