import { isValidISO } from './dates.js';
import { ACCOUNT_TYPES, STATUSES } from './ledger.js';
import { FREQUENCIES } from './schedules.js';
import { DEFAULT_SETTINGS, normalizeSettings } from './settings.js';
import { normalizeGstRate, normalizeMode, normalizeTime } from './india.js';

export const BACKUP_FORMAT = 'cashbook-backup';
export const BACKUP_VERSION = 2; // v2 adds payment mode, GST, budgets and khata. v1 files still restore.

export function buildBackup(state) {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      accounts: state.accounts,
      transactions: state.transactions,
      schedules: state.schedules,
      currencies: state.currencies,
      settings: state.settings,
      budgets: state.budgets || [],
      parties: state.parties || [],
      khata: state.khata || [],
    },
  };
}

class BackupError extends Error {}

function fail(msg) {
  throw new BackupError(msg);
}

function isInt(n) {
  return Number.isSafeInteger(n);
}

function str(v, path, { optional = false } = {}) {
  if (v === undefined || v === null) {
    if (optional) return '';
    fail(`${path} is missing.`);
  }
  if (typeof v !== 'string') fail(`${path} must be text.`);
  return v;
}

/**
 * Fully validate a parsed backup object. Returns clean, normalized data ready to write,
 * or throws with a message that points at the first problem found. Nothing is written here.
 */
export function validateBackup(obj) {
  if (!obj || typeof obj !== 'object') fail('The file is not an ArthaFlow backup.');
  if (obj.format !== BACKUP_FORMAT) fail('The file is not an ArthaFlow backup (unknown format).');
  if (!isInt(obj.version) || obj.version > BACKUP_VERSION) fail('This backup was made by a newer version of the app.');
  const d = obj.data;
  if (!d || typeof d !== 'object') fail('Backup has no data section.');
  for (const key of ['accounts', 'transactions', 'schedules', 'currencies']) {
    if (!Array.isArray(d[key])) fail(`Backup "${key}" must be a list.`);
  }

  // Currencies
  const currencyCodes = new Set();
  const currencies = d.currencies.map((c, i) => {
    const p = `currencies[${i}]`;
    const code = str(c?.code, `${p}.code`).trim().toUpperCase();
    if (!/^[A-Z0-9]{2,6}$/.test(code)) fail(`${p}.code "${code}" is not a valid currency code.`);
    if (currencyCodes.has(code)) fail(`Currency ${code} appears twice.`);
    currencyCodes.add(code);
    if (!isInt(c.decimals) || c.decimals < 0 || c.decimals > 4) fail(`${p}.decimals must be 0–4.`);
    return {
      code,
      symbol: str(c.symbol, `${p}.symbol`),
      name: str(c.name, `${p}.name`),
      decimals: c.decimals,
      isCustom: Boolean(c.isCustom),
    };
  });

  // Accounts
  const accountIds = new Set();
  const accounts = d.accounts.map((a, i) => {
    const p = `accounts[${i}]`;
    const id = str(a?.id, `${p}.id`);
    if (accountIds.has(id)) fail(`Account id ${id} appears twice.`);
    accountIds.add(id);
    if (!ACCOUNT_TYPES.includes(a.type)) fail(`${p}.type "${a.type}" is not a known account type.`);
    if (!currencyCodes.has(a.currencyCode)) fail(`${p} uses currency ${a.currencyCode}, which is not in the backup.`);
    if (!isInt(a.openingBalanceCents)) fail(`${p}.openingBalanceCents must be a whole number of cents.`);
    return {
      id,
      name: str(a.name, `${p}.name`),
      type: a.type,
      currencyCode: a.currencyCode,
      openingBalanceCents: a.openingBalanceCents,
      showProjectedInList: a.showProjectedInList !== false,
      createdAt: typeof a.createdAt === 'string' ? a.createdAt : new Date().toISOString(),
      sortIndex: isInt(a.sortIndex) ? a.sortIndex : i,
      archived: a.archived === true,
    };
  });

  // Schedules
  const scheduleIds = new Set();
  const schedules = d.schedules.map((s, i) => {
    const p = `schedules[${i}]`;
    const id = str(s?.id, `${p}.id`);
    if (scheduleIds.has(id)) fail(`Schedule id ${id} appears twice.`);
    scheduleIds.add(id);
    if (!accountIds.has(s.accountId)) fail(`${p} points to an account that does not exist.`);
    if (!FREQUENCIES.includes(s.frequency)) fail(`${p}.frequency "${s.frequency}" is not valid.`);
    if (!isValidISO(s.startDate)) fail(`${p}.startDate is not a valid date.`);
    if (s.endDate != null && !isValidISO(s.endDate)) fail(`${p}.endDate is not a valid date.`);
    if (!isInt(s.amountCents)) fail(`${p}.amountCents must be a whole number of cents.`);
    const dateList = (v, name) => {
      if (v == null) return [];
      if (!Array.isArray(v) || !v.every(isValidISO)) fail(`${p}.${name} must be a list of dates.`);
      return [...new Set(v)].sort();
    };
    const mods = {};
    if (s.modifiedOccurrences != null) {
      if (typeof s.modifiedOccurrences !== 'object' || Array.isArray(s.modifiedOccurrences)) {
        fail(`${p}.modifiedOccurrences must be a map of date to changes.`);
      }
      for (const [date, o] of Object.entries(s.modifiedOccurrences)) {
        if (!isValidISO(date) || !o || typeof o !== 'object') fail(`${p}.modifiedOccurrences has an invalid entry.`);
        if (o.amountCents !== undefined && !isInt(o.amountCents)) fail(`${p}.modifiedOccurrences[${date}] amount is invalid.`);
        const clean = {};
        if (o.amountCents !== undefined) clean.amountCents = o.amountCents;
        for (const k of ['payee', 'category', 'notes']) if (typeof o[k] === 'string') clean[k] = o[k];
        mods[date] = clean;
      }
    }
    return {
      id,
      name: str(s.name, `${p}.name`, { optional: true }),
      accountId: s.accountId,
      payee: str(s.payee, `${p}.payee`, { optional: true }),
      category: str(s.category, `${p}.category`, { optional: true }),
      notes: str(s.notes, `${p}.notes`, { optional: true }),
      amountCents: s.amountCents,
      frequency: s.frequency,
      startDate: s.startDate,
      endDate: s.endDate || null,
      postFrom: isValidISO(s.postFrom) ? s.postFrom : null,
      skippedDates: dateList(s.skippedDates, 'skippedDates'),
      modifiedOccurrences: mods,
      appliedOccurrences: dateList(s.appliedOccurrences, 'appliedOccurrences'),
      paymentMode: normalizeMode(s.paymentMode),
    };
  });

  // Transactions
  const txIds = new Set();
  const transactions = d.transactions.map((t, i) => {
    const p = `transactions[${i}]`;
    const id = str(t?.id, `${p}.id`);
    if (txIds.has(id)) fail(`Transaction id ${id} appears twice.`);
    txIds.add(id);
    if (!accountIds.has(t.accountId)) fail(`${p} points to an account that does not exist.`);
    if (!isValidISO(t.date)) fail(`${p}.date "${t.date}" is not a valid date.`);
    if (!isInt(t.amountCents)) fail(`${p}.amountCents must be a whole number of cents.`);
    if (!STATUSES.includes(t.status)) fail(`${p}.status "${t.status}" is not valid.`);
    let splits = null;
    if (Array.isArray(t.splits) && t.splits.length) {
      splits = t.splits.map((sp, j) => {
        if (!isInt(sp?.amountCents)) fail(`${p}.splits[${j}] amount is invalid.`);
        return { category: str(sp.category, `${p}.splits[${j}].category`, { optional: true }), amountCents: sp.amountCents, memo: typeof sp.memo === 'string' ? sp.memo : '' };
      });
      const total = splits.reduce((a, s) => a + s.amountCents, 0);
      if (total !== t.amountCents) fail(`${p}: split amounts do not add up to the transaction amount.`);
    }
    return {
      id,
      accountId: t.accountId,
      date: t.date,
      sameDayOrder: isInt(t.sameDayOrder) ? t.sameDayOrder : 0,
      payee: str(t.payee, `${p}.payee`, { optional: true }),
      category: str(t.category, `${p}.category`, { optional: true }),
      notes: str(t.notes, `${p}.notes`, { optional: true }),
      amountCents: t.amountCents,
      status: t.status,
      linkedTransferId: t.linkedTransferId || null,
      scheduleId: t.scheduleId && scheduleIds.has(t.scheduleId) ? t.scheduleId : null,
      scheduleOccurrenceDate: isValidISO(t.scheduleOccurrenceDate) ? t.scheduleOccurrenceDate : null,
      isFutureProjected: Boolean(t.isFutureProjected),
      splits,
      paymentMode: normalizeMode(t.paymentMode),
      gstRate: normalizeGstRate(t.gstRate),
      time: normalizeTime(t.time),
    };
  });

  // Linked transfers must point at each other.
  const byId = new Map(transactions.map((t) => [t.id, t]));
  for (const t of transactions) {
    if (!t.linkedTransferId) continue;
    const other = byId.get(t.linkedTransferId);
    if (!other || other.linkedTransferId !== t.id) fail(`Transfer ${t.id} is not linked correctly to its other half.`);
    if (other.accountId === t.accountId) fail(`Transfer ${t.id} has both halves in the same account.`);
  }

  // v2 lists (absent in v1 backups).
  for (const key of ['budgets', 'parties', 'khata']) {
    if (d[key] != null && !Array.isArray(d[key])) fail(`Backup "${key}" must be a list.`);
  }
  const budgetIds = new Set();
  const budgetCats = new Set();
  const budgets = (d.budgets || []).map((b, i) => {
    const p = `budgets[${i}]`;
    const id = str(b?.id, `${p}.id`);
    if (budgetIds.has(id)) fail(`Budget id ${id} appears twice.`);
    budgetIds.add(id);
    const category = str(b.category, `${p}.category`, { optional: true }).trim();
    if (budgetCats.has(category.toLowerCase())) fail(`Two budgets cover "${category || 'overall'}".`);
    budgetCats.add(category.toLowerCase());
    if (!isInt(b.limitCents) || b.limitCents <= 0) fail(`${p}.limitCents must be a positive whole number.`);
    return { id, category, limitCents: b.limitCents, createdAt: typeof b.createdAt === 'string' ? b.createdAt : '' };
  });
  const partyIds = new Set();
  const parties = (d.parties || []).map((x, i) => {
    const p = `parties[${i}]`;
    const id = str(x?.id, `${p}.id`);
    if (partyIds.has(id)) fail(`Party id ${id} appears twice.`);
    partyIds.add(id);
    return {
      id,
      name: str(x.name, `${p}.name`),
      phone: str(x.phone, `${p}.phone`, { optional: true }),
      notes: str(x.notes, `${p}.notes`, { optional: true }),
      createdAt: typeof x.createdAt === 'string' ? x.createdAt : '',
    };
  });
  const khataIds = new Set();
  const khata = (d.khata || []).map((e, i) => {
    const p = `khata[${i}]`;
    const id = str(e?.id, `${p}.id`);
    if (khataIds.has(id)) fail(`Khata entry id ${id} appears twice.`);
    khataIds.add(id);
    if (!partyIds.has(e.partyId)) fail(`${p} points to a person who is not in the backup.`);
    if (!isValidISO(e.date)) fail(`${p}.date is not a valid date.`);
    if (!isInt(e.amountCents) || e.amountCents === 0) fail(`${p}.amountCents must be a non-zero whole number.`);
    return {
      id,
      partyId: e.partyId,
      date: e.date,
      amountCents: e.amountCents,
      notes: str(e.notes, `${p}.notes`, { optional: true }),
      paymentMode: normalizeMode(e.paymentMode),
      txId: typeof e.txId === 'string' && txIds.has(e.txId) ? e.txId : null,
      createdAt: typeof e.createdAt === 'string' ? e.createdAt : '',
    };
  });

  const settings = normalizeSettings(d.settings && typeof d.settings === 'object' ? d.settings : DEFAULT_SETTINGS);
  return { accounts, transactions, schedules, currencies, settings, budgets, parties, khata };
}

export { BackupError };
