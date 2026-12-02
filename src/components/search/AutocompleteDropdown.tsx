import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { ArrowUpRightIcon, LayersIcon, UserIcon } from '../ui/Icon/icons';
import { AutocompleteSuggestion } from '../../types/search.types';
import { typography } from '../../design/typography';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

interface AutocompleteDropdownProps {
  suggestions: AutocompleteSuggestion[];
  onSelect: (item: AutocompleteSuggestion) => void;
  visible: boolean;
}

export const AutocompleteDropdown: React.FC<AutocompleteDropdownProps> = ({
  suggestions,
  onSelect,
  visible,
}) => {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  if (!visible || !suggestions || suggestions.length === 0) return null;

  return (
    <View style={styles.container}>
      {suggestions.map((item, index) => {
        const isCategory = item.type === 'category';
        const isLast = index === suggestions.length - 1;

        return (
          <Pressable
            key={`${item.type}-${item.category_id || item.worker_id || item.label}-${index}`}
            style={({ pressed }) => [
              styles.row,
              isLast && styles.rowLast,
              pressed && styles.rowPressed,
            ]}
            onPress={() => onSelect(item)}
            accessibilityRole="button"
            accessibilityLabel={`${item.label}, ${isCategory ? 'Category' : 'Provider'}`}
          >
            <View style={[styles.iconWrap, isCategory ? styles.categoryIconWrap : styles.workerIconWrap]}>
              {isCategory ? (
                <LayersIcon size={15} color={colors.iconPrimary} />
              ) : (
                <UserIcon size={15} color={colors.iconPrimary} />
              )}
            </View>

            <View style={styles.labelContainer}>
              <View style={styles.labelRow}>
                <Text style={styles.mainLabel} numberOfLines={1}>
                  {item.label}
                </Text>
                {item.label_ur ? (
                  <Text style={styles.urduLabel} numberOfLines={1}>
                    ({item.label_ur})
                  </Text>
                ) : null}
              </View>
              <Text style={styles.typeSubLabel}>
                {isCategory ? 'Service Category' : 'Verified Worker'}
              </Text>
            </View>

            <ArrowUpRightIcon size={16} color={colors.iconSecondary} />
          </Pressable>
        );
      })}
    </View>
  );
};

const createStyles = ({ colors, palette }: AppTheme) => StyleSheet.create({
  // Borderless, shadowless suggestion surface: the soft fill alone separates it from the page.
  // marginBottom (+ the chip row's own 4pt top padding) gives the chips 16pt of breathing room.
  container: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: 16,
    overflow: 'hidden',
    marginTop: 8,
    marginBottom: 12,
    marginHorizontal: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 64,
    paddingLeft: 14,
    paddingRight: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowLast: {
    borderBottomWidth: 0,
  },
  rowPressed: {
    backgroundColor: colors.bgSection,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  categoryIconWrap: {
    backgroundColor: colors.iconSurface,
  },
  workerIconWrap: {
    backgroundColor: colors.iconSurface,
  },
  labelContainer: {
    flex: 1,
    gap: 3,
    marginRight: 12,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  mainLabel: {
    fontFamily: typography.fontFamily.jakarta.semiBold,
    fontSize: 14.5,
    color: colors.textPrimary,
  },
  urduLabel: {
    fontFamily: typography.fontFamily.jakarta.regular,
    fontSize: 13,
    color: colors.textMuted,
  },
  typeSubLabel: {
    fontFamily: typography.fontFamily.jakarta.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textMuted,
  },
});
