import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { CalendarDaysIcon, ClockIcon } from '../../ui/Icon/icons';
import { SummarySectionCard } from './SummarySectionCard';
import { fontFamily } from '../../../design';
import { formatPKTDate } from '../../../utils/timezone';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../../theme/useAppTheme';
import { checkoutRadius, checkoutSpace, getCheckoutColors } from '../checkout/checkoutTokens';

export interface SummaryScheduleRowProps {
  selectedDate: string | null;
  selectedTimeSlot: string | null;
}

export const SummaryScheduleRow: React.FC<SummaryScheduleRowProps> = ({
  selectedDate,
  selectedTimeSlot,
}) => {
  const theme = useAppTheme();
  const c = getCheckoutColors(theme);
  const styles = useThemedStyles(createStyles);

  const formattedDate = React.useMemo(() => {
    if (!selectedDate) return 'Not selected';
    return formatPKTDate(`${selectedDate}T12:00:00.000Z`, { weekday: 'long' });
  }, [selectedDate]);

  return (
    <SummarySectionCard title="Date & time">
      <View style={styles.card}>
        <View style={styles.iconSlot}>
          <CalendarDaysIcon size={18} color={c.textSecondary} strokeWidth={1.9} />
        </View>
        <View style={styles.body}>
          <Text style={styles.dateValue}>{formattedDate}</Text>
          {selectedTimeSlot ? (
            <View style={styles.timeRow}>
              <ClockIcon size={13} color={c.textTertiary} strokeWidth={1.9} />
              <Text style={styles.timeValue}>{selectedTimeSlot}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </SummarySectionCard>
  );
};

const createStyles = (theme: AppTheme) => {
  const c = getCheckoutColors(theme);
  return StyleSheet.create({
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.surface,
      borderRadius: checkoutRadius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: checkoutSpace.lg,
      gap: checkoutSpace.md,
    },
    iconSlot: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: c.bg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    body: {
      flex: 1,
      minWidth: 0,
    },
    dateValue: {
      fontFamily: fontFamily.inter.medium,
      fontSize: 15,
      lineHeight: 21,
      color: c.textPrimary,
    },
    timeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginTop: 3,
    },
    timeValue: {
      fontFamily: fontFamily.inter.regular,
      fontSize: 13.5,
      lineHeight: 18,
      color: c.textSecondary,
    },
  });
};
