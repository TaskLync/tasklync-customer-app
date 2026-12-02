import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { WorkerAvailabilityStatus } from '../../types/worker.types';
import { useAppTheme } from '../../theme/useAppTheme';

interface WorkerAvailabilityBadgeProps {
  status: WorkerAvailabilityStatus;
  availableUntil?: string | null;
  size?: 'sm' | 'md';
}

export const WorkerAvailabilityBadge: React.FC<WorkerAvailabilityBadgeProps> = ({
  status,
  availableUntil,
  size = 'sm',
}) => {
  const { colors } = useAppTheme();
  const getBadgeConfig = () => {
    switch (status) {
      case 'AVAILABLE':
        return {
          text: `Available now${availableUntil ? ` · Until ${availableUntil}` : ''}`,
          color: colors.online,
        };
      case 'BUSY':
        return {
          text: 'On a job',
          color: colors.busy,
        };
      case 'PAUSED':
        return {
          text: 'Paused',
          color: colors.textMuted,
        };
      case 'OFFLINE':
        return {
          text: 'Offline',
          color: colors.textMuted,
        };
      case 'INACTIVE':
        return {
          text: 'Inactive',
          color: colors.textMuted,
        };
      case 'UNAVAILABLE':
        return {
          text: 'Unavailable today',
          color: colors.textMuted,
        };
      default:
        return {
          text: '',
          color: colors.textMuted,
        };
    }
  };

  const config = getBadgeConfig();
  const fontSize = size === 'sm' ? 11 : 13;

  return (
    <View style={styles.container}>
      <Text
        style={[
          styles.text,
          { color: config.color, fontSize },
        ]}
        numberOfLines={1}
      >
        {config.text}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  text: {
    fontFamily: 'PlusJakartaSans-Medium',
  },
});
