import React from 'react';
import { StyleSheet, View, Text, ViewStyle } from 'react-native';
import { fontFamily } from '../../design/typography';
import { WorkerAvailabilityStatus } from '../../types/worker.types';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

interface WorkerAvailabilityCardProps {
  status: WorkerAvailabilityStatus;
  availableUntil?: string | null;
  nextAvailable?: string | null;
  /** Optional: shown as "Replies in ~N min" only when > 0. */
  avgResponseMins?: number;
  style?: ViewStyle;
}

/** Subtle inline availability indicator: coloured status label, optional detail. No card surface. */
export const WorkerAvailabilityCard: React.FC<WorkerAvailabilityCardProps> = ({
  status,
  nextAvailable = null,
  avgResponseMins = 0,
  style,
}) => {
  const { colors, palette } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const isAvailable = status === 'AVAILABLE';
  const isBusy = status === 'BUSY';

  const titleColor = isAvailable ? colors.textGreen : isBusy ? palette.amber700 : colors.textSecondary;
  const title = isAvailable ? 'Available now' : isBusy ? 'Currently on a job' : 'Offline';
  const detail = isAvailable
    ? avgResponseMins > 0
      ? `Replies in ~${avgResponseMins} min`
      : null
    : isBusy
    ? 'You can still book a later time'
    : nextAvailable
    ? `Available ${nextAvailable}`
    : null;

  return (
    <View style={[styles.container, style]} accessibilityRole="text">
      <Text style={[styles.title, { color: titleColor }]}>{title}</Text>
      {detail ? <Text style={styles.detail}>{`  ·  ${detail}`}</Text> : null}
    </View>
  );
};

const createStyles = ({ colors }: AppTheme) => StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  title: {
    fontFamily: fontFamily.jakarta.semiBold,
    fontSize: 13.5,
  },
  detail: {
    fontFamily: fontFamily.jakarta.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
});
