import type { AppTheme } from '../../../theme/useAppTheme';

/**
 * Global Tasklync Bottom Sheet Design Tokens.
 *
 * Single source of truth for sheet geometry, drag handle proportions,
 * spacing, overlay opacity, and surface colors across the entire app.
 */
export const BOTTOM_SHEET_RADIUS = 28;
export const BOTTOM_SHEET_HANDLE_WIDTH = 40;
export const BOTTOM_SHEET_HANDLE_HEIGHT = 5;
export const BOTTOM_SHEET_HANDLE_RADIUS = 999;
export const BOTTOM_SHEET_HANDLE_TOP_SPACING = 10;
export const BOTTOM_SHEET_HANDLE_BOTTOM_SPACING = 8;
/** Total vertical footprint reserved above content for the centered drag handle. */
export const BOTTOM_SHEET_HANDLE_ZONE_HEIGHT =
  BOTTOM_SHEET_HANDLE_TOP_SPACING +
  BOTTOM_SHEET_HANDLE_HEIGHT +
  BOTTOM_SHEET_HANDLE_BOTTOM_SPACING;

export const BOTTOM_SHEET_HEADER_SPACING = 16;
export const BOTTOM_SHEET_HORIZONTAL_PADDING = 20;
export const BOTTOM_SHEET_OVERLAY_OPACITY = 0.4;
export const BOTTOM_SHEET_OVERLAY_COLOR = `rgba(0, 0, 0, ${BOTTOM_SHEET_OVERLAY_OPACITY})`;

export interface BottomSheetThemeColors {
  background: string;
  handle: string;
  textPrimary: string;
  textSecondary: string;
  border: string;
  accent: string;
}

export function getBottomSheetColors(theme: AppTheme): BottomSheetThemeColors {
  if (theme.isDark) {
    return {
      background: theme.colors.bottomSheetBackground,
      handle: '#454B52',
      textPrimary: theme.colors.neutralInk,
      textSecondary: theme.colors.neutralInkSecondary,
      border: theme.colors.neutralDivider,
      accent: '#16A34A',
    };
  }

  return {
    background: '#FFFFFF',
    handle: '#D5D9D7',
    textPrimary: '#171A19',
    textSecondary: '#737A77',
    border: '#E8EBE9',
    accent: '#16A34A',
  };
}
