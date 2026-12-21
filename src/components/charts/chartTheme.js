import { formatCurrency, formatCompactCurrency } from '../../lib/currency.js';

export const CHART_COLORS = {
  primary: '#244C40',       // Deep Botanical Forest
  primaryLight: '#789985',  // Clinical Sage
  secondary: '#789985',     // Sage
  secondaryLight: '#ADC4B5',
  accent: '#D9A6A0',        // Muted Dusty Blush
  accentLight: '#EED4D0',
  success: '#2E7D5B',       // Accessible Botanical Green
  successLight: '#6FA98E',
  warning: '#B57B27',       // Muted Warm Amber
  danger: '#B94A48',        // Clinical Rose-Red
  neutral: '#58685F',       // Muted Sage Grey (WCAG AA)
  grid: '#ECEEEB',          // Soft Linen Gridline
  text: '#58685F',
  darkText: '#26352F',      // Pine Charcoal
  cardBg: '#FFFFFF',
  tooltipBg: '#162E27',     // Deep Forest Tooltip
};

export const STATUS_PALETTE = {
  Done: '#2E7D5B',
  Confirmed: '#244C40',
  Scheduled: '#789985',
  Waiting: '#B57B27',
  Pending: '#B57B27',
  Cancelled: '#B94A48',
  'No-Show': '#8D9B93',
  Refunded: '#A3635C',
  Paid: '#2E7D5B',
};

export const MODALITY_PALETTE = {
  video: '#244C40',
  clinic: '#789985',
  telehealth: '#244C40',
  in_person: '#789985',
};

export const CURRENCY_PALETTE = {
  INR: '#244C40',
  USD: '#789985',
  EUR: '#2E7D5B',
  GBP: '#D9A6A0',
  AED: '#5E806C',
};

/**
 * Universal human-readable compact formatter
 * e.g. 800 => ₹800, 1500 => ₹1.5k, 250000 => ₹2.5L / $250k
 */
export function formatChartMetric(val, currency = null) {
  if (val === null || val === undefined || isNaN(val)) return '—';
  const num = Number(val);
  if (currency) {
    return formatCompactCurrency(num, currency);
  }
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}k`;
  return num.toLocaleString();
}

export const standardCartesianGrid = {
  vertical: false,
  stroke: CHART_COLORS.grid,
  strokeDasharray: '3 3',
};

export const standardXAxis = {
  axisLine: false,
  tickLine: false,
  tick: { fontSize: 11, fontWeight: 600, fill: CHART_COLORS.text },
  dy: 5,
};

export const standardYAxis = {
  axisLine: false,
  tickLine: false,
  tick: { fontSize: 11, fill: CHART_COLORS.text },
  dx: -5,
};
