export const spacing = {
  none: 0,
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  lg: 20,
  xl: 24,
  '2xl': 28,
  '3xl': 32,
  '4xl': 40,
  '5xl': 48,
  '6xl': 64,
  '7xl': 80,
  '8xl': 96,
};

export const layout = {
  // Screen margins
  screenPaddingH: 16,
  screenPaddingV: 20,

  // Card spacing
  cardPaddingH: 16,
  cardPaddingV: 14,
  cardGap: 10,

  // Section spacing
  sectionGap: 24,

  // Touch targets (Fitts' Law)
  minTouchTarget: 44, // iOS HIG minimum
  minTouchAndroid: 48, // Material minimum

  // Button heights
  primaryButtonH: 52,
  secondaryButtonH: 44,
  compactButtonH: 36,

  // Icon ↔ label spacing (use as `gap` on the row that holds both).
  // Hugeicons glyphs carry ~1–2px of built-in padding at small sizes, so the visible gap is slightly larger.
  iconGapMicro: 4, // non-interactive micro meta: ★ rating, verified pill, distance (icons ≤ 13px)
  iconGapCompact: 6, // tappable links, chips, small pills/badges, inline errors, 36px buttons
  iconGap: 8, // standard 44–48px buttons, list rows, banners
  iconGapLarge: 10, // 52px primary CTAs

  // Input field
  inputH: 52,
  inputPaddingH: 16,
  inputBorderRadius: 12,
  inputLabelGap: 6,

  // Bottom sheet
  handleH: 4,
  handleW: 40,
  paddingH: 20,
  paddingV: 20,

  // Tab bar
  tabBarH: 60,
  paddingBottom: 8,

  // OTP verification
  otpCellH: 54,
  otpCellMaxW: 52,
  otpCellGap: 8,
  otpCellBorderW: 1,
  otpCaretW: 1.5,
  otpCaretH: 24,
  otpIconTile: 48,

  // Grid Constants
  categoryCardSize: 106,
  categoryCardH: 100,
  categoryGap: 12,
  portfolioColGap: 4,
  searchResultGap: 10,
};
