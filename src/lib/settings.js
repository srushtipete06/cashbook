import { DATE_FORMATS } from './dates.js';

export const THEMES = ['system', 'light', 'dark', 'high-contrast'];
export const SAME_DAY_ORDERS = ['oldest-first', 'newest-first', 'largest-first'];
export const PROJECTION_WINDOWS = [30, 60, 90, 180, 365];

export const DEFAULT_SETTINGS = {
  dateFormat: 'DD/MM/YYYY',
  theme: 'system',
  sameDaySortOrder: 'oldest-first',
  showProjectedBalancesOnDashboard: true,
  projectionWindowDays: 30,
  defaultCurrencyCode: 'INR',
};

export function normalizeSettings(s = {}) {
  return {
    dateFormat: DATE_FORMATS.includes(s.dateFormat) ? s.dateFormat : DEFAULT_SETTINGS.dateFormat,
    theme: THEMES.includes(s.theme) ? s.theme : DEFAULT_SETTINGS.theme,
    sameDaySortOrder: SAME_DAY_ORDERS.includes(s.sameDaySortOrder) ? s.sameDaySortOrder : DEFAULT_SETTINGS.sameDaySortOrder,
    showProjectedBalancesOnDashboard:
      typeof s.showProjectedBalancesOnDashboard === 'boolean'
        ? s.showProjectedBalancesOnDashboard
        : DEFAULT_SETTINGS.showProjectedBalancesOnDashboard,
    projectionWindowDays: PROJECTION_WINDOWS.includes(s.projectionWindowDays)
      ? s.projectionWindowDays
      : DEFAULT_SETTINGS.projectionWindowDays,
    defaultCurrencyCode: typeof s.defaultCurrencyCode === 'string' ? s.defaultCurrencyCode : DEFAULT_SETTINGS.defaultCurrencyCode,
  };
}
