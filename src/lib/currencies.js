export const BUILTIN_CURRENCIES = [
  { code: 'USD', symbol: '$', name: 'US Dollar', decimals: 2, isCustom: false },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee', decimals: 2, isCustom: false },
  { code: 'EUR', symbol: '€', name: 'Euro', decimals: 2, isCustom: false },
  { code: 'GBP', symbol: '£', name: 'British Pound', decimals: 2, isCustom: false },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', decimals: 0, isCustom: false },
  { code: 'QAR', symbol: 'QR', name: 'Qatari Riyal', decimals: 2, isCustom: false },
  { code: 'AED', symbol: 'AED', name: 'UAE Dirham', decimals: 2, isCustom: false },
  { code: 'SAR', symbol: 'SR', name: 'Saudi Riyal', decimals: 2, isCustom: false },
  { code: 'CAD', symbol: 'CA$', name: 'Canadian Dollar', decimals: 2, isCustom: false },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', decimals: 2, isCustom: false },
  { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc', decimals: 2, isCustom: false },
  { code: 'CNY', symbol: 'CN¥', name: 'Chinese Yuan', decimals: 2, isCustom: false },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', decimals: 2, isCustom: false },
  { code: 'KWD', symbol: 'KD', name: 'Kuwaiti Dinar', decimals: 3, isCustom: false },
];

export function currencyMap(currencies) {
  const map = {};
  for (const c of currencies) map[c.code] = c;
  return map;
}
