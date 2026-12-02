// All money is stored as integers in the currency's minor unit ("cents").
// Parsing and formatting are done with string/integer math only — never floats.

const groupFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
// Rupees use Indian grouping: 1,00,000 and 1,00,00,000.
const indianFmt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

function grouper(currency) {
  return currency?.code === 'INR' ? indianFmt : groupFmt;
}

export function pow10(d) {
  let n = 1;
  for (let i = 0; i < d; i++) n *= 10;
  return n;
}

/**
 * Parse user text like "1,234.56", "-12.5", "$ 40", "(25.00)" into integer minor units.
 * Returns null when the text is not a valid amount.
 */
export function parseToCents(input, decimals = 2) {
  if (input === null || input === undefined) return null;
  let s = String(input).trim();
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[\s,'_]/g, '').replace(/[^\d.+-]/g, '');
  if (s.startsWith('-')) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith('+')) {
    s = s.slice(1);
  }
  if (!/^\d*(\.\d*)?$/.test(s) || s === '' || s === '.') return null;
  const [intPart = '0', fracRaw = ''] = s.split('.');
  const frac = fracRaw.padEnd(decimals + 1, '0');
  const kept = frac.slice(0, decimals);
  const roundDigit = Number(frac[decimals] || '0');
  let cents = Number(intPart || '0') * pow10(decimals) + Number(kept || '0');
  if (roundDigit >= 5) cents += 1;
  if (!Number.isSafeInteger(cents)) return null;
  return negative && cents !== 0 ? -cents : cents;
}

/** Plain decimal string with no grouping or symbol, e.g. -1234.50 (used in inputs and CSV). */
export function centsToPlain(cents, decimals = 2) {
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const p = pow10(decimals);
  const major = Math.floor(abs / p);
  const minor = abs % p;
  const body = decimals > 0 ? `${major}.${String(minor).padStart(decimals, '0')}` : String(major);
  return (neg ? '-' : '') + body;
}

/** Display string with grouping and symbol, e.g. -$1,234.50 */
export function formatCents(cents, currency, { sign = false } = {}) {
  const decimals = currency?.decimals ?? 2;
  const symbol = currency?.symbol ?? '';
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const p = pow10(decimals);
  const major = Math.floor(abs / p);
  const minor = abs % p;
  const body =
    grouper(currency).format(major) + (decimals > 0 ? '.' + String(minor).padStart(decimals, '0') : '');
  const prefix = neg ? '-' : sign && cents > 0 ? '+' : '';
  const spacer = symbol.length > 1 && /[A-Za-z]$/.test(symbol) ? ' ' : '';
  return `${prefix}${symbol}${spacer}${body}`;
}

export function sumCents(list, pick = (x) => x) {
  let total = 0;
  for (const item of list) total += pick(item);
  return total;
}
