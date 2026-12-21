/**
 * HealNari Centralized Design System Tokens
 * Direction: Premium Clinical — Calm & Care
 * Single source of truth for JS-driven UI (charts, PDFs, tooltips, modals).
 */

export const colors = {
  primary: '#244C40',        // Deep Botanical Forest
  primaryHover: '#1B3B31',
  primaryDark: '#162E27',
  primaryLight: '#EBF1EE',
  primaryBorder: '#C8D9CE',

  secondary: '#789985',      // Clinical Sage
  secondaryHover: '#5E806C',
  secondaryLight: '#F0F4F1',

  background: '#F6F4EC',     // Warm Alabaster
  surface: '#FFFFFF',        // Pure White Card
  surfaceMuted: '#FCFBF8',

  accent: '#D9A6A0',         // Muted Dusty Blush
  accentLight: '#FBF2F1',
  accentText: '#824B45',
  accentBorder: '#EED4D0',

  text: '#26352F',           // Pine Charcoal
  textMuted: '#58685F',      // Accessible Sage Grey (WCAG AA)
  textSubtle: '#718078',

  border: '#E5E9E3',         // Soft Linen Border
  borderStrong: '#C8D9CE',

  semantic: {
    success: '#2E7D5B',
    successBg: '#EDF6F2',
    successBorder: '#C6E2D5',
    warning: '#B57B27',
    warningBg: '#FBF5EA',
    warningBorder: '#EAD5B0',
    danger: '#B94A48',
    dangerBg: '#FBF0F0',
    dangerBorder: '#ECCACA',
    info: '#244C40',
    infoBg: '#EBF1EE',
    infoBorder: '#C8D9CE',
  },
};

export const typography = {
  fontHeading: "'Plus Jakarta Sans', 'Inter', system-ui, -apple-system, sans-serif",
  fontBody: "'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  fontMono: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
  sizes: {
    xs: '0.75rem',
    sm: '0.8125rem',
    base: '0.875rem',
    lg: '1rem',
    xl: '1.25rem',
    '2xl': '1.5rem',
    '3xl': '1.875rem',
  },
  lineHeights: {
    tight: 1.2,
    snug: 1.35,
    normal: 1.55,
    relaxed: 1.65,
  },
};

export const spacing = {
  0: '0',
  1: '0.25rem',
  2: '0.5rem',
  3: '0.75rem',
  4: '1rem',
  5: '1.25rem',
  6: '1.5rem',
  8: '2rem',
  10: '2.5rem',
  12: '3rem',
};

export const radius = {
  sm: '0.5rem',
  md: '0.75rem',
  lg: '0.875rem',
  xl: '1.25rem',
  full: '9999px',
};

export const shadows = {
  xs: '0 1px 2px rgba(38, 53, 47, 0.04)',
  card: '0 1px 3px rgba(38, 53, 47, 0.04), 0 2px 8px rgba(38, 53, 47, 0.03)',
  hover: '0 8px 24px rgba(36, 76, 64, 0.08), 0 2px 6px rgba(38, 53, 47, 0.04)',
  popover: '0 12px 32px rgba(22, 46, 39, 0.14)',
};

export const breakpoints = {
  sm: '640px',
  md: '768px',
  lg: '1024px',
  xl: '1280px',
  '2xl': '1536px',
};

export const zIndex = {
  base: 0,
  sticky: 20,
  header: 40,
  dock: 50,
  drawer: 110,
  tooltip: 300,
  modal: 9000,
  toast: 9999,
};

export const transitions = {
  fast: '150ms cubic-bezier(0.4, 0, 0.2, 1)',
  base: '200ms cubic-bezier(0.4, 0, 0.2, 1)',
  smooth: '300ms cubic-bezier(0.16, 1, 0.3, 1)',
};

export const tokens = {
  colors,
  typography,
  spacing,
  radius,
  shadows,
  breakpoints,
  zIndex,
  transitions,
};

export default tokens;
