import React, { ReactNode } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { fontFamily } from '../../../design';
import { useThemedStyles, type AppTheme } from '../../../theme/useAppTheme';
import { checkoutSpace, getCheckoutColors } from '../checkout/checkoutTokens';

export interface SummarySectionCardProps {
  /** Kept for API compatibility. */
  icon?: ReactNode;
  title: string;
  children: ReactNode;
  rightAction?: ReactNode;
  /** Kept for API compatibility. */
  last?: boolean;
}

/**
 * Clean, accessible section wrapper for Review & Confirm:
 * crisp readable heading sitting 8px above its content card.
 */
export const SummarySectionCard: React.FC<SummarySectionCardProps> = ({
  title,
  children,
  rightAction,
}) => {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        {rightAction ? <View>{rightAction}</View> : null}
      </View>
      <View style={styles.body}>{children}</View>
    </View>
  );
};

const createStyles = (theme: AppTheme) => {
  const c = getCheckoutColors(theme);
  return StyleSheet.create({
    section: {
      width: '100%',
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: checkoutSpace.sm,
    },
    title: {
      fontFamily: fontFamily.inter.semiBold,
      fontSize: 13,
      lineHeight: 18,
      color: c.textSecondary,
    },
    body: {
      width: '100%',
    },
  });
};
