import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Skeleton, SkeletonGroup, SkeletonText } from '../ui/Skeleton/Skeleton';
import { useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

/** Company card logo on the Companies screen: a rounded square (same shape language as the home row). */
export const COMPANY_CARD_LOGO = 52;
export const COMPANY_CARD_LOGO_RADIUS = 14;

const PILL_WIDTHS = [72, 88, 64];

/**
 * Mirrors the company card on the Companies screen (app/company/index.tsx): borderless card,
 * 52px rounded-square logo, name / badge / rating lines, and the category pill row.
 */
export const SkeletonCompanyCard: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.card}>
      <SkeletonGroup accessibilityLabel="Loading company">
        <View style={styles.header}>
          <Skeleton
            width={COMPANY_CARD_LOGO}
            height={COMPANY_CARD_LOGO}
            borderRadius={COMPANY_CARD_LOGO_RADIUS}
            style={styles.logo}
          />
          <View style={styles.info}>
            <SkeletonText fontSize={15.5} lineHeight={21} width="62%" />
            <Skeleton width={104} height={18} borderRadius={6} style={styles.line} />
            <SkeletonText fontSize={12} lineHeight={16} width="56%" style={styles.line} />
          </View>
        </View>
        <View style={styles.categories}>
          {PILL_WIDTHS.map((w) => (
            <Skeleton key={w} width={w} height={26} borderRadius={8} />
          ))}
        </View>
      </SkeletonGroup>
    </View>
  );
};

const createStyles = ({ colors, isDark }: AppTheme) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.cardRaised,
      borderRadius: 18,
      borderCurve: 'continuous',
      padding: 16,
      ...(isDark
        ? {}
        : Platform.select({
            ios: {
              shadowColor: colors.black,
              shadowOpacity: 0.06,
              shadowRadius: 14,
              shadowOffset: { width: 0, height: 4 },
            },
            android: { elevation: 2, shadowColor: colors.black },
            web: { boxShadow: '0 4px 16px rgba(17, 19, 24, 0.06)' } as object,
            default: {},
          })),
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    logo: {
      marginRight: 14,
    },
    info: {
      flex: 1,
      minWidth: 0,
    },
    line: {
      marginTop: 5,
    },
    categories: {
      flexDirection: 'row',
      gap: 6,
      marginTop: 14,
    },
  });
