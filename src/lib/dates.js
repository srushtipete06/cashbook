// Dates are stored as local calendar strings "YYYY-MM-DD". All math is done on UTC
// timestamps of those calendar days so time zones and DST never shift a date.

export const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

function pad(n) {
  return String(n).padStart(2, '0');
}

export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function isValidISO(s) {
  if (typeof s !== 'string' || !ISO_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= daysInMonth(y, m);
}

export function daysInMonth(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function toUTC(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUTC(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function addDays(iso, n) {
  return fromUTC(toUTC(iso) + n * 86400000);
}

/** Add months keeping the anchor day, clamped to month end (Jan 31 + 1 month = Feb 28/29). */
export function addMonthsClamped(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const nd = Math.min(d, daysInMonth(ny, nm));
  return `${ny}-${pad(nm)}-${pad(nd)}`;
}

export function diffDays(a, b) {
  return Math.round((toUTC(b) - toUTC(a)) / 86400000);
}

export const DATE_FORMATS = ['MM/DD/YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD'];

export function formatDate(iso, fmt = 'MM/DD/YYYY') {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  if (fmt === 'DD/MM/YYYY') return `${d}/${m}/${y}`;
  if (fmt === 'YYYY-MM-DD') return iso;
  return `${m}/${d}/${y}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function shortDate(iso) {
  const [, m, d] = iso.split('-');
  return `${MONTHS[Number(m) - 1]} ${Number(d)}`;
}

/** Parse a date written in the given display format (or ISO) back to "YYYY-MM-DD". */
export function parseDate(text, fmt = 'MM/DD/YYYY') {
  if (!text) return null;
  const s = String(text).trim();
  if (isValidISO(s)) return s;
  const m = s.match(/^(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4})$/);
  if (!m) return null;
  let y, mo, d;
  if (m[1].length === 4) {
    [y, mo, d] = [m[1], m[2], m[3]];
  } else if (fmt === 'DD/MM/YYYY') {
    [d, mo, y] = [m[1], m[2], m[3]];
  } else {
    [mo, d, y] = [m[1], m[2], m[3]];
  }
  if (y.length === 2) y = '20' + y;
  const iso = `${y.padStart(4, '0')}-${pad(Number(mo))}-${pad(Number(d))}`;
  return isValidISO(iso) ? iso : null;
}
