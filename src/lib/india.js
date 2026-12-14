// India-specific helpers: payment modes, GST, amounts in words (lakh / crore),
// the April–March financial year, a small calculator for the amount box, and WhatsApp links.
import { pow10 } from './money.js';

/* ----------------------------------------------------------- payment modes */

export const PAYMENT_MODES = ['Cash', 'UPI', 'Card', 'Net banking', 'Cheque', 'Other'];

export const MODE_LOOK = {
  Cash: { emoji: '💵', color: 'note-200' },
  UPI: { emoji: '📲', color: 'note-100' },
  Card: { emoji: '💳', color: 'note-2000' },
  'Net banking': { emoji: '🏦', color: 'note-50' },
  Cheque: { emoji: '🧾', color: 'note-10' },
  Other: { emoji: '🔸', color: 'note-500' },
};

/** A sensible default payment mode for an account type. */
export function defaultModeFor(accountType) {
  if (accountType === 'Cash') return 'Cash';
  if (accountType === 'Credit Card') return 'Card';
  return 'UPI';
}

export function normalizeMode(m) {
  return PAYMENT_MODES.includes(m) ? m : null;
}

/** "09:05" stays, anything else becomes null. */
export function normalizeTime(t) {
  return typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : null;
}

/** "14:30" -> "2:30 pm" */
export function formatTime(t) {
  if (!normalizeTime(t)) return '';
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

/* --------------------------------------------------------------------- GST */

// Main slabs after the September 2025 GST rationalisation (5% and 18%, 40% for sin/luxury goods).
// Any whole-number rate from 0 to 100 can still be typed in.
export const GST_QUICK_RATES = [5, 18, 40];

/** GST contained in a GST-inclusive amount, in minor units (rounded half away from zero). */
export function gstPortion(amountCents, rate) {
  if (!rate || !Number.isFinite(rate) || rate <= 0) return 0;
  const abs = Math.abs(amountCents);
  const g = Math.round((abs * rate) / (100 + rate));
  return amountCents < 0 ? -g : g;
}

export function normalizeGstRate(r) {
  const n = Number(r);
  return Number.isFinite(n) && n > 0 && n <= 100 ? Math.round(n * 100) / 100 : null;
}

/* ---------------------------------------------------- amounts in words (IN) */

const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function below100(n) {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
}

function below1000(n) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? ONES[h] + ' hundred' : '', r ? below100(r) : ''].filter(Boolean).join(' ');
}

/** 12500075 -> "one crore twenty-five lakh seventy-five" (Indian numbering). */
export function numberToIndianWords(n) {
  n = Math.floor(Math.abs(n));
  if (n === 0) return 'zero';
  const parts = [];
  const crore = Math.floor(n / 1e7);
  n %= 1e7;
  const lakh = Math.floor(n / 1e5);
  n %= 1e5;
  const thousand = Math.floor(n / 1e3);
  n %= 1e3;
  if (crore) parts.push((crore >= 100 ? numberToIndianWords(crore) : below100(crore)) + ' crore');
  if (lakh) parts.push(below100(lakh) + ' lakh');
  if (thousand) parts.push(below100(thousand) + ' thousand');
  if (n) parts.push(below1000(n));
  return parts.join(' ');
}

/** Rupees only: 12550 paise -> "One hundred twenty-five rupees and fifty paise". */
export function amountInWords(cents, currency) {
  if (!Number.isSafeInteger(cents) || currency?.code !== 'INR') return '';
  const dec = currency.decimals ?? 2;
  const abs = Math.abs(cents);
  const rupees = Math.floor(abs / pow10(dec));
  const paise = abs % pow10(dec);
  let s = rupees ? `${numberToIndianWords(rupees)} rupee${rupees === 1 ? '' : 's'}` : '';
  if (paise) s += `${s ? ' and ' : ''}${numberToIndianWords(paise)} paise`;
  if (!s) s = 'zero rupees';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Compact Indian figure for chart axes: ₹1.2L, ₹3Cr, ₹45k. */
export function compactINR(cents, currency) {
  const major = cents / pow10(currency?.decimals ?? 2);
  const abs = Math.abs(major);
  const sym = currency?.symbol ?? '';
  const sign = major < 0 ? '-' : '';
  if (abs >= 1e7) return `${sign}${sym}${+(abs / 1e7).toFixed(1)}Cr`;
  if (abs >= 1e5) return `${sign}${sym}${+(abs / 1e5).toFixed(1)}L`;
  if (abs >= 1e3) return `${sign}${sym}${+(abs / 1e3).toFixed(1)}k`;
  return `${sign}${sym}${Math.round(abs)}`;
}

/* --------------------------------------------------------- financial year */

/** Indian financial year (1 April – 31 March) that contains the date. */
export function financialYear(iso, offset = 0) {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const startYear = (m >= 4 ? y : y - 1) + offset;
  return {
    start: `${startYear}-04-01`,
    end: `${startYear + 1}-03-31`,
    label: `FY ${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`,
  };
}

/* ------------------------------------------------------------- calculator */

/** True when the text looks like a sum rather than a plain number ("120+45", "3*80"). */
export function isExpression(text) {
  const s = String(text || '').replace(/[\s,₹]/g, '');
  return /\d[+\-*/×÷x]|[()]/.test(s);
}

/**
 * Evaluate + - * / and brackets, e.g. "250+120*2" or "1,500/3". Returns minor units, or null.
 * Only digits, operators and brackets are accepted, so nothing else can run.
 */
export function evalAmount(text, decimals = 2) {
  const src = String(text || '')
    .replace(/[\s,₹]/g, '')
    .replace(/[×x]/g, '*')
    .replace(/÷/g, '/');
  if (!src || !/^[\d.+\-*/()]+$/.test(src)) return null;
  let i = 0;
  const peek = () => src[i];
  function number() {
    const m = /^(\d+\.?\d*|\.\d+)/.exec(src.slice(i));
    if (!m) throw new Error('bad');
    i += m[0].length;
    return parseFloat(m[0]);
  }
  function factor() {
    if (peek() === '-') {
      i++;
      return -factor();
    }
    if (peek() === '+') {
      i++;
      return factor();
    }
    if (peek() === '(') {
      i++;
      const v = expr();
      if (peek() !== ')') throw new Error('bad');
      i++;
      return v;
    }
    return number();
  }
  function term() {
    let v = factor();
    while (peek() === '*' || peek() === '/') {
      const op = src[i++];
      const r = factor();
      if (op === '/' && r === 0) throw new Error('div0');
      v = op === '*' ? v * r : v / r;
    }
    return v;
  }
  function expr() {
    let v = term();
    while (peek() === '+' || peek() === '-') {
      const op = src[i++];
      const r = term();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }
  try {
    const v = expr();
    if (i !== src.length || !Number.isFinite(v)) return null;
    const scaled = v * pow10(decimals);
    const cents = Math.sign(scaled) * Math.round(Math.abs(scaled) + 1e-9);
    return Number.isSafeInteger(cents) ? cents : null;
  } catch {
    return null;
  }
}

/* --------------------------------------------------------------- WhatsApp */

/** Digits only; a 10-digit Indian mobile number gets the 91 country code. */
export function normalizePhone(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10) d = '91' + d;
  return d;
}

export function whatsappLink(phone, text) {
  const d = normalizePhone(phone);
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}
