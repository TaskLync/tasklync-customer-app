import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { BottomSheet } from '../layout/BottomSheet';
import { ChevronLeftIcon, ChevronRightIcon } from '../ui/Icon/icons';
import { fontFamily } from '../../design';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import { buildMonthGrid, maxQuoteDate, pktToday } from '../../utils/quoteSchedule';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export interface QuoteDateSheetProps {
  visible: boolean;
  /** YYYY-MM-DD */
  value: string | null;
  onSelect: (date: string) => void;
  onClose: () => void;
}

/** Calendar on the shared BottomSheet. Past days and days beyond the request window are disabled. */
export const QuoteDateSheet: React.FC<QuoteDateSheetProps> = ({ visible, value, onSelect, onClose }) => {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const today = pktToday();
  const max = maxQuoteDate(today);

  const startOf = (d: string) => {
    const [y, m] = d.split('-').map(Number) as [number, number];
    return { year: y, month: m - 1 };
  };
  const [view, setView] = useState(() => startOf(value ?? today));
  // Re-open on the selected month (or this month).
  useEffect(() => {
    if (visible) setView(startOf(value ?? pktToday()));
  }, [visible, value]);

  const cells = useMemo(() => buildMonthGrid(view.year, view.month, today), [view, today]);
  const ym = (y: number, m: number) => y * 12 + m;
  const t = startOf(today);
  const mx = startOf(max);
  const canPrev = ym(view.year, view.month) > ym(t.year, t.month);
  const canNext = ym(view.year, view.month) < ym(mx.year, mx.month);
  const shift = (delta: number) =>
    setView((v) => {
      const n = ym(v.year, v.month) + delta;
      return { year: Math.floor(n / 12), month: n % 12 };
    });

  return (
    <BottomSheet visible={visible} onClose={onClose} snapPoints={['auto']} contentPadding={false}>
      <View style={styles.content}>
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            {MONTHS[view.month]} {view.year}
          </Text>
          <View style={styles.nav}>
            <Pressable
              onPress={() => canPrev && shift(-1)}
              disabled={!canPrev}
              style={({ pressed }) => [styles.navBtn, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Previous month"
              accessibilityState={{ disabled: !canPrev }}
            >
              <ChevronLeftIcon size={20} color={canPrev ? colors.iconPrimary : colors.iconDisabled} />
            </Pressable>
            <Pressable
              onPress={() => canNext && shift(1)}
              disabled={!canNext}
              style={({ pressed }) => [styles.navBtn, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Next month"
              accessibilityState={{ disabled: !canNext }}
            >
              <ChevronRightIcon size={20} color={canNext ? colors.iconPrimary : colors.iconDisabled} />
            </Pressable>
          </View>
        </View>

        <View style={styles.row}>
          {WEEKDAYS.map((w) => (
            <Text key={w} style={styles.weekday}>{w}</Text>
          ))}
        </View>

        <View style={styles.grid}>
          {cells.map((c, i) => {
            if (!c) return <View key={`e${i}`} style={styles.cell} />;
            const disabled = c.isPast || c.isTooFar;
            const selected = c.date === value;
            return (
              <View key={c.date} style={styles.cell}>
                <Pressable
                  onPress={() => {
                    if (disabled) return;
                    onSelect(c.date);
                    onClose();
                  }}
                  disabled={disabled}
                  style={({ pressed }) => [
                    styles.day,
                    c.isToday && !selected && styles.dayToday,
                    selected && styles.daySelected,
                    pressed && !selected && styles.dayPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`${c.day} ${MONTHS[view.month]}${c.isToday ? ', today' : ''}`}
                  accessibilityState={{ disabled, selected }}
                >
                  <Text style={[styles.dayText, disabled && styles.dayTextDisabled, selected && styles.dayTextSelected]}>
                    {c.day}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      </View>
    </BottomSheet>
  );
};

const createStyles = ({ colors }: AppTheme) =>
  StyleSheet.create({
    content: { paddingHorizontal: 20, paddingTop: 4 },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
    title: { fontFamily: fontFamily.poppins.semiBold, fontSize: 17, lineHeight: 24, color: colors.textPrimary },
    nav: { flexDirection: 'row', gap: 4 },
    navBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
    pressed: { backgroundColor: colors.bgHover },
    row: { flexDirection: 'row', marginBottom: 4 },
    weekday: {
      width: `${100 / 7}%`,
      textAlign: 'center',
      fontFamily: fontFamily.jakarta.medium,
      fontSize: 12,
      color: colors.textMuted,
      paddingVertical: 6,
    },
    grid: { flexDirection: 'row', flexWrap: 'wrap' },
    cell: { width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center', padding: 2 },
    day: { width: 42, height: 42, maxWidth: '100%', maxHeight: '100%', borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
    dayToday: { borderWidth: 1, borderColor: colors.primary },
    daySelected: { backgroundColor: colors.buttonPrimary },
    dayPressed: { backgroundColor: colors.bgHover },
    dayText: { fontFamily: fontFamily.inter.medium, fontSize: 15, color: colors.textPrimary },
    dayTextDisabled: { color: colors.textDisabled },
    dayTextSelected: { color: colors.buttonPrimaryText, fontFamily: fontFamily.inter.semiBold },
  });
