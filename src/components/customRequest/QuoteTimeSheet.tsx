import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { BottomSheet } from '../layout/BottomSheet';
import { fontFamily, radius } from '../../design';
import { useThemedStyles, type AppTheme } from '../../theme/useAppTheme';
import {
  MINUTE_STEP,
  QUOTE_MIN_LEAD_MINUTES,
  formatPreferredTime,
  isTimeInPast,
  type PreferredTime,
} from '../../utils/quoteSchedule';

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTES = Array.from({ length: 60 / MINUTE_STEP }, (_, i) => i * MINUTE_STEP);
const DEFAULT_TIME: PreferredTime = { hour12: 10, minute: 0, period: 'AM' };

export interface QuoteTimeSheetProps {
  visible: boolean;
  value: PreferredTime | null;
  /** Selected date (YYYY-MM-DD): on today, times too close to now are refused. */
  date: string | null;
  onConfirm: (time: PreferredTime) => void;
  onClose: () => void;
}

/**
 * Exact preferred start time: hour, minute (5-minute steps) and AM/PM, with a live preview and a
 * Confirm action. Nothing is rounded into a "morning / evening" bucket.
 */
export const QuoteTimeSheet: React.FC<QuoteTimeSheetProps> = ({ visible, value, date, onConfirm, onClose }) => {
  const styles = useThemedStyles(createStyles);
  const [draft, setDraft] = useState<PreferredTime>(value ?? DEFAULT_TIME);
  useEffect(() => {
    if (visible) setDraft(value ?? DEFAULT_TIME);
  }, [visible, value]);

  const tooEarly = isTimeInPast(date, draft);

  const Chip = ({ label, selected, onPress, a11y }: { label: string; selected: boolean; onPress: () => void; a11y: string }) => (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.chip, selected && styles.chipSelected, pressed && !selected && styles.chipPressed]}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ selected }}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );

  return (
    <BottomSheet visible={visible} onClose={onClose} snapPoints={['auto']} contentPadding={false}>
      <View style={styles.content}>
        <View style={styles.headerRow}>
          <Text style={styles.title} accessibilityRole="header">Preferred time</Text>
          <Text style={styles.preview} accessibilityLiveRegion="polite">{formatPreferredTime(draft)}</Text>
        </View>

        <View style={styles.periodRow}>
          {(['AM', 'PM'] as const).map((p) => (
            <Pressable
              key={p}
              onPress={() => setDraft((d) => ({ ...d, period: p }))}
              style={[styles.periodBtn, draft.period === p && styles.periodBtnSelected]}
              accessibilityRole="button"
              accessibilityState={{ selected: draft.period === p }}
            >
              <Text style={[styles.periodText, draft.period === p && styles.periodTextSelected]}>{p}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Hour</Text>
        <View style={styles.grid}>
          {HOURS.map((h) => (
            <Chip key={h} label={String(h)} selected={draft.hour12 === h} a11y={`${h} o'clock`} onPress={() => setDraft((d) => ({ ...d, hour12: h }))} />
          ))}
        </View>

        <Text style={styles.label}>Minute</Text>
        <View style={styles.grid}>
          {MINUTES.map((m) => (
            <Chip
              key={m}
              label={`:${String(m).padStart(2, '0')}`}
              selected={draft.minute === m}
              a11y={`${m} minutes`}
              onPress={() => setDraft((d) => ({ ...d, minute: m }))}
            />
          ))}
        </View>

        {tooEarly ? (
          <Text style={styles.error}>For today, choose a time at least {QUOTE_MIN_LEAD_MINUTES} minutes from now.</Text>
        ) : null}

        <Pressable
          onPress={() => {
            if (tooEarly) return;
            onConfirm(draft);
            onClose();
          }}
          disabled={tooEarly}
          style={({ pressed }) => [styles.confirm, tooEarly && styles.confirmDisabled, pressed && styles.confirmPressed]}
          accessibilityRole="button"
          accessibilityState={{ disabled: tooEarly }}
          accessibilityLabel={`Confirm ${formatPreferredTime(draft)}`}
        >
          <Text style={[styles.confirmText, tooEarly && styles.confirmTextDisabled]}>Confirm</Text>
        </Pressable>
      </View>
    </BottomSheet>
  );
};

const createStyles = ({ colors }: AppTheme) =>
  StyleSheet.create({
    content: { paddingHorizontal: 20, paddingTop: 4 },
    headerRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 14 },
    title: { fontFamily: fontFamily.poppins.semiBold, fontSize: 17, lineHeight: 24, color: colors.textPrimary },
    preview: { fontFamily: fontFamily.inter.semiBold, fontSize: 20, color: colors.textPrimary, fontVariant: ['tabular-nums'] },
    periodRow: { flexDirection: 'row', backgroundColor: colors.bgSection, borderRadius: radius.md, padding: 3, marginBottom: 16 },
    periodBtn: { flex: 1, height: 38, borderRadius: radius.md - 2, alignItems: 'center', justifyContent: 'center' },
    periodBtnSelected: { backgroundColor: colors.bgCard },
    periodText: { fontFamily: fontFamily.jakarta.semiBold, fontSize: 14, color: colors.textSecondary },
    periodTextSelected: { color: colors.textPrimary },
    label: { fontFamily: fontFamily.jakarta.medium, fontSize: 12, color: colors.textMuted, marginBottom: 8 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
    chip: {
      width: '14.5%',
      flexGrow: 1,
      height: 40,
      borderRadius: radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chipSelected: { backgroundColor: colors.buttonPrimary, borderColor: colors.buttonPrimary },
    chipPressed: { backgroundColor: colors.bgHover },
    chipText: { fontFamily: fontFamily.inter.medium, fontSize: 14, color: colors.textPrimary, fontVariant: ['tabular-nums'], textAlign: 'center', textAlignVertical: 'center', includeFontPadding: false },
    chipTextSelected: { color: colors.buttonPrimaryText },
    error: { fontFamily: fontFamily.jakarta.regular, fontSize: 13, color: colors.textDanger, marginBottom: 12 },
    confirm: { height: 50, borderRadius: radius.lg, backgroundColor: colors.buttonPrimary, alignItems: 'center', justifyContent: 'center' },
    confirmPressed: { opacity: 0.85 },
    confirmDisabled: { backgroundColor: colors.buttonPrimaryDisabled },
    confirmText: { fontFamily: fontFamily.poppins.semiBold, fontSize: 15, color: colors.buttonPrimaryText, textAlign: 'center', textAlignVertical: 'center', includeFontPadding: false },
    confirmTextDisabled: { color: colors.buttonPrimaryDisabledText },
  });
