import { DATE_FORMATS } from './dates.js';

export const THEMES = ['system', 'light', 'dark', 'high-contrast'];
export const SAME_DAY_ORDERS = ['oldest-first', 'newest-first', 'largest-first'];
export const PROJECTION_WINDOWS = [30, 60, 90, 180, 365];
export const LOCK_DELAYS = [0, 1, 5, 15]; // minutes in the background before the PIN is asked again

export const DEFAULT_SETTINGS = {
  dateFormat: 'DD/MM/YYYY',
  theme: 'system',
  sameDaySortOrder: 'oldest-first',
  showProjectedBalancesOnDashboard: true,
  projectionWindowDays: 30,
  defaultCurrencyCode: 'INR',
  budgetAlerts: true,
  lockAfterMinutes: 1,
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
    budgetAlerts: typeof s.budgetAlerts === 'boolean' ? s.budgetAlerts : DEFAULT_SETTINGS.budgetAlerts,
    lockAfterMinutes: LOCK_DELAYS.includes(s.lockAfterMinutes) ? s.lockAfterMinutes : DEFAULT_SETTINGS.lockAfterMinutes,
  };
}
