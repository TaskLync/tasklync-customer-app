import React from 'react';
import { View, Text, Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { ArrowRightIcon, DocumentEditIcon } from '../ui/Icon/icons';
import { typography } from '../../design/typography';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

interface CustomQuoteCardProps {
  /** Shown in the copy: "{providerName} will send you a price". */
  providerName: string;
  /**
   * True when the provider lists fixed-price services. Then this card is the alternative ("can't find it?").
   * False when nothing is listed: then it is the main way to book, and the copy says so.
   */
  hasFixedServices: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle> | undefined;
}

const STEPS = ['Describe your job', 'Get a price', 'Accept & book'] as const;

/**
 * Custom quote entry point on worker and company profiles.
 *
 * Design intent: this is the second way to hire, so it is a section of its own, not a footnote under the
 * services list. It explains itself in one glance (what, from whom, how it works) and has one clear
 * action. The action is deliberately secondary in weight (neutral outline) so it never competes with
 * the profile's primary green "Book now".
 */
export const CustomQuoteCard: React.FC<CustomQuoteCardProps> = ({
  providerName,
  hasFixedServices,
  onPress,
  style,
}) => {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const name = providerName.trim() || 'This provider';

  const title = hasFixedServices ? "Can't find what you need?" : 'Get a price for your job';
  const body = hasFixedServices
    ? `Describe your job and ${name} will send you a custom price.`
    : `${name} hasn't listed fixed prices yet. Describe your job and get a custom price.`;

  return (
    <View style={[styles.card, style]}>
      <View style={styles.header}>
        <View style={styles.iconTile}>
          <DocumentEditIcon size={20} color={colors.textGreen} strokeWidth={2} />
        </View>
        <View style={styles.headerText}>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <Text style={styles.body}>{body}</Text>
        </View>
      </View>

      {/* How it works, in three words each: sets expectations before the customer commits to typing. */}
      <View style={styles.steps} accessible accessibilityLabel={`How it works: ${STEPS.join(', then ')}`}>
        {STEPS.map((step, i) => (
          <View key={step} style={styles.step}>
            <View style={styles.stepIndex}>
              <Text style={styles.stepIndexText}>{i + 1}</Text>
            </View>
            <Text style={styles.stepText} numberOfLines={1}>
              {step}
            </Text>
          </View>
        ))}
      </View>

      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
        accessibilityRole="button"
        accessibilityLabel={`Request a custom quote from ${name}`}
        accessibilityHint="Opens a form to describe your job"
      >
        <Text style={styles.buttonText}>Request a custom quote</Text>
        <ArrowRightIcon size={18} color={colors.textPrimary} strokeWidth={2.2} />
      </Pressable>

      <Text style={styles.footnote}>Free to request · No commitment until you accept</Text>
    </View>
  );
};

const createStyles = ({ colors }: AppTheme) => StyleSheet.create({
  card: {
    padding: 16,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.bgSection,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  iconTile: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryTint,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: typography.fontFamily.poppins.semiBold,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: -0.2,
    color: colors.textPrimary,
  },
  body: {
    marginTop: 2,
    fontFamily: typography.fontFamily.jakarta.regular,
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.textSecondary,
  },
  steps: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 14,
    rowGap: 8,
    marginTop: 14,
  },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepIndex: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgHover,
  },
  stepIndexText: {
    fontFamily: typography.fontFamily.jakarta.bold,
    fontSize: 10.5,
    color: colors.textSecondary,
  },
  stepText: {
    fontFamily: typography.fontFamily.jakarta.medium,
    fontSize: 12.5,
    color: colors.textSecondary,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    marginTop: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgCard,
  },
  buttonPressed: {
    backgroundColor: colors.bgHover,
  },
  buttonText: {
    fontFamily: typography.fontFamily.jakarta.semiBold,
    fontSize: 15,
    color: colors.textPrimary,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  footnote: {
    marginTop: 10,
    textAlign: 'center',
    fontFamily: typography.fontFamily.jakarta.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textMuted,
  },
});
