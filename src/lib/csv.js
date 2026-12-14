import { centsToPlain, parseToCents } from './money.js';
import { parseDate } from './dates.js';
import { STATUSES } from './ledger.js';
import { isNative, saveFileNative } from './native.js';
import { PAYMENT_MODES, gstPortion } from './india.js';

function escapeCell(v) {
  const s = v === null || v === undefined ? '' : String(v);
  // Neutralise spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCSV(rows) {
  return rows.map((r) => r.map(escapeCell).join(',')).join('\r\n') + '\r\n';
}

/** RFC 4180 parser: handles quoted fields, escaped quotes and newlines inside quotes. */
export function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export function registerToCSV(account, rows, currency) {
  const d = currency.decimals;
  const header = ['Date', 'Payee', 'Category', 'Notes', 'Amount', 'Status', 'Running Balance', 'Type', 'Currency', 'Payment Mode', 'GST %', 'GST Amount'];
  const body = rows.map((r) => [
    r.date,
    r.payee,
    r.splits?.length ? r.splits.map((s) => `${s.category}:${centsToPlain(s.amountCents, d)}`).join(' | ') : r.category,
    r.notes,
    centsToPlain(r.amountCents, d),
    r.isVirtual ? 'Projected' : r.status,
    centsToPlain(r.runningCents, d),
    r.linkedTransferId ? 'Transfer' : r.scheduleId ? 'Scheduled' : 'Manual',
    account.currencyCode,
    r.paymentMode || '',
    r.gstRate || '',
    r.gstRate ? centsToPlain(Math.abs(gstPortion(r.amountCents, r.gstRate)), d) : '',
  ]);
  return toCSV([header, ...body]);
}

const ALIASES = {
  date: ['date', 'transaction date', 'txn date', 'tran date', 'posted date', 'posting date', 'value date', 'value dt'],
  payee: ['payee', 'description', 'name', 'merchant', 'narration', 'details', 'particulars', 'remarks'],
  category: ['category'],
  notes: ['notes', 'memo', 'note', 'reference'],
  amount: ['amount', 'value', 'amount (inr)', 'amount (usd)', 'transaction amount'],
  debit: ['debit', 'withdrawal', 'withdrawals', 'withdrawal amt.', 'withdrawal amount', 'debit amount', 'dr', 'outflow', 'paid out', 'money out'],
  credit: ['credit', 'deposit', 'deposits', 'deposit amt.', 'deposit amount', 'credit amount', 'cr', 'inflow', 'paid in', 'money in'],
  status: ['status', 'cleared'],
  mode: ['payment mode', 'mode', 'payment method', 'paid via'],
};

/**
 * Turn CSV text into validated transaction drafts. Every row is checked before anything is
 * imported; rows with problems are reported back with their line number.
 */
export function csvToDrafts(text, { decimals, dateFormat }) {
  const table = parseCSV(text);
  if (table.length < 2) return { drafts: [], errors: ['The file needs a header row and at least one data row.'] };
  const header = table[0].map((h) => h.trim().toLowerCase());
  const col = {};
  for (const [key, names] of Object.entries(ALIASES)) {
    const idx = header.findIndex((h) => names.includes(h));
    if (idx >= 0) col[key] = idx;
  }
  const errors = [];
  if (col.date === undefined) errors.push('No "Date" column found.');
  if (col.amount === undefined && col.debit === undefined && col.credit === undefined) {
    errors.push('No "Amount" (or "Debit"/"Credit") column found.');
  }
  if (errors.length) return { drafts: [], errors };

  const drafts = [];
  table.slice(1).forEach((r, i) => {
    const line = i + 2;
    const get = (k) => (col[k] === undefined ? '' : (r[col[k]] ?? '').trim());
    const date = parseDate(get('date'), dateFormat);
    if (!date) {
      errors.push(`Line ${line}: date "${get('date')}" could not be read.`);
      return;
    }
    let amount = null;
    if (col.amount !== undefined && get('amount') !== '') amount = parseToCents(get('amount'), decimals);
    else {
      const debit = get('debit') ? parseToCents(get('debit'), decimals) : 0;
      const credit = get('credit') ? parseToCents(get('credit'), decimals) : 0;
      if (debit !== null && credit !== null) amount = Math.abs(credit) - Math.abs(debit);
    }
    if (amount === null) {
      errors.push(`Line ${line}: amount could not be read.`);
      return;
    }
    const rawStatus = get('status').toLowerCase();
    const status =
      STATUSES.find((s) => s.toLowerCase() === rawStatus) ||
      (['y', 'yes', 'c', 'true', 'x'].includes(rawStatus) ? 'Cleared' : rawStatus === 'r' ? 'Reconciled' : 'Uncleared');
    drafts.push({
      date,
      payee: get('payee'),
      category: get('category'),
      notes: get('notes'),
      amountCents: amount,
      status,
      paymentMode: PAYMENT_MODES.find((m) => m.toLowerCase() === get('mode').toLowerCase()) || null,
    });
  });
  return { drafts, errors };
}

export function downloadText(filename, text, mime = 'text/plain') {
  if (isNative) return saveFileNative(filename, text);
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
