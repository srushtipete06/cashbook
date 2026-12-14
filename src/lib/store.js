import { useSyncExternalStore } from 'react';
import { loadAll, replaceAll, writeBatch } from './db.js';
import { BUILTIN_CURRENCIES } from './currencies.js';
import { DEFAULT_SETTINGS, normalizeSettings } from './settings.js';
import { todayISO } from './dates.js';
import { dueOccurrences, effectiveOccurrence } from './schedules.js';
import { validateBackup } from './backup.js';
import { normalizeGstRate, normalizeMode, normalizeTime } from './india.js';

export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

/* ------------------------------------------------------------------ state */

let state = {
  status: 'loading',
  error: null,
  storageOk: true,
  today: todayISO(),
  accounts: [],
  transactions: [],
  schedules: [],
  currencies: BUILTIN_CURRENCIES,
  settings: DEFAULT_SETTINGS,
  budgets: [],
  parties: [],
  khata: [],
  lock: null, // { salt, hash, iterations } when an app PIN is set; never part of a backup
};

const listeners = new Set();

function setState(patch) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function getState() {
  return state;
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useAppState() {
  return useSyncExternalStore(subscribe, getState);
}

/* ----------------------------------------------------------------- toasts */

let toasts = [];
const toastListeners = new Set();

export function pushToast(message, kind = 'info') {
  const id = uid();
  toasts = [...toasts, { id, message, kind }];
  toastListeners.forEach((l) => l());
  setTimeout(() => dismissToast(id), kind === 'error' ? 7000 : 3500);
}

export function dismissToast(id) {
  toasts = toasts.filter((t) => t.id !== id);
  toastListeners.forEach((l) => l());
}

export function useToasts() {
  return useSyncExternalStore(
    (fn) => {
      toastListeners.add(fn);
      return () => toastListeners.delete(fn);
    },
    () => toasts
  );
}

/* ------------------------------------------------------------ persistence */

let writeChain = Promise.resolve();

/** Queue an atomic write. In-memory state is already updated; writes are applied in order. */
function persist(ops) {
  if (!state.storageOk) return writeChain;
  writeChain = writeChain
    .then(() => writeBatch(ops))
    .catch((err) => {
      console.error(err);
      pushToast('Could not save to local storage: ' + (err?.message || err), 'error');
    });
  return writeChain;
}

export function flushWrites() {
  return writeChain;
}

function settingsRecord(settings) {
  return { key: 'settings', value: settings };
}

/* ------------------------------------------------------------------- init */

export async function initStore() {
  try {
    const data = await loadAll();
    const currencies = data.currencies?.length ? data.currencies : BUILTIN_CURRENCIES;
    const settingsRec = (data.meta || []).find((m) => m.key === 'settings');
    const settings = normalizeSettings(settingsRec?.value);
    const lockRec = (data.meta || []).find((m) => m.key === 'lock');
    setState({
      status: 'ready',
      accounts: sortAccounts(data.accounts || []),
      transactions: data.transactions || [],
      schedules: data.schedules || [],
      currencies,
      settings,
      budgets: data.budgets || [],
      parties: sortParties(data.parties || []),
      khata: data.khata || [],
      lock: lockRec?.value || null,
    });
    if (!data.currencies?.length || !settingsRec) {
      persist({ currencies: { put: currencies }, meta: { put: [settingsRecord(settings)] } });
    }
  } catch (err) {
    console.error(err);
    setState({ status: 'ready', storageOk: false, error: err?.message || String(err) });
  }
  refreshToday();
  runAutoPost({ silent: false });
}

/** Called on an interval / when the tab regains focus. Moves "today" forward and posts what is due. */
export function refreshToday() {
  const t = todayISO();
  if (t !== state.today) setState({ today: t });
  // Keep the stored isFutureProjected flag in sync with the calendar.
  const stale = state.transactions.filter((tx) => tx.isFutureProjected !== tx.date > t);
  if (stale.length) {
    const fixed = new Map(stale.map((tx) => [tx.id, { ...tx, isFutureProjected: tx.date > t }]));
    setState({ transactions: state.transactions.map((tx) => fixed.get(tx.id) || tx) });
    persist({ transactions: { put: [...fixed.values()] } });
  }
}

function sortAccounts(list) {
  return [...list].sort((a, b) => (a.sortIndex ?? 0) - (b.sortIndex ?? 0) || a.name.localeCompare(b.name));
}

/* ------------------------------------------------------------ transactions */

function nextSameDayOrder(transactions, accountId, date, excludeId) {
  let max = 0;
  for (const t of transactions) {
    if (t.accountId === accountId && t.date === date && t.id !== excludeId && t.sameDayOrder > max) max = t.sameDayOrder;
  }
  return max + 1;
}

function cleanSplits(splits) {
  if (!Array.isArray(splits)) return null;
  const list = splits
    .filter((s) => Number.isSafeInteger(s.amountCents) && (s.amountCents !== 0 || s.category))
    .map((s) => ({ category: (s.category || '').trim(), amountCents: s.amountCents, memo: (s.memo || '').trim() }));
  return list.length >= 2 ? list : null;
}

function currencyOf(accountId) {
  return state.accounts.find((a) => a.id === accountId)?.currencyCode;
}

/**
 * Create or update a transaction. For a linked transfer, the other half is kept in sync:
 * same date, opposite amount (when both accounts share a currency).
 */
export function saveTransaction(draft) {
  const today = state.today;
  const txs = state.transactions;
  const existing = draft.id ? txs.find((t) => t.id === draft.id) : null;
  const splits = existing?.linkedTransferId ? null : cleanSplits(draft.splits);
  const amountCents = splits ? splits.reduce((a, s) => a + s.amountCents, 0) : draft.amountCents;
  const base = {
    accountId: draft.accountId,
    date: draft.date,
    payee: (draft.payee || '').trim(),
    category: splits ? 'Split' : (draft.category || '').trim(),
    notes: (draft.notes || '').trim(),
    amountCents,
    status: draft.status || 'Uncleared',
    splits,
    paymentMode: normalizeMode(draft.paymentMode),
    gstRate: existing?.linkedTransferId ? null : normalizeGstRate(draft.gstRate),
    time: normalizeTime(draft.time),
  };

  const puts = [];
  let saved;
  if (!existing) {
    saved = {
      id: uid(),
      ...base,
      sameDayOrder: nextSameDayOrder(txs, base.accountId, base.date),
      linkedTransferId: null,
      scheduleId: null,
      scheduleOccurrenceDate: null,
      isFutureProjected: base.date > today,
    };
  } else {
    const moved = existing.date !== base.date || existing.accountId !== base.accountId;
    saved = {
      ...existing,
      ...base,
      accountId: existing.linkedTransferId ? existing.accountId : base.accountId,
      sameDayOrder: moved ? nextSameDayOrder(txs, base.accountId, base.date, existing.id) : existing.sameDayOrder,
      isFutureProjected: base.date > today,
    };
  }
  puts.push(saved);

  if (saved.linkedTransferId) {
    const other = txs.find((t) => t.id === saved.linkedTransferId);
    if (other) {
      const sameCurrency = currencyOf(other.accountId) === currencyOf(saved.accountId);
      const dateChanged = other.date !== saved.date;
      puts.push({
        ...other,
        date: saved.date,
        amountCents: sameCurrency ? -saved.amountCents : Math.sign(-saved.amountCents || -other.amountCents) * Math.abs(other.amountCents),
        sameDayOrder: dateChanged ? nextSameDayOrder(txs, other.accountId, saved.date, other.id) : other.sameDayOrder,
        isFutureProjected: saved.date > today,
      });
    }
  }

  const byId = new Map(puts.map((p) => [p.id, p]));
  const next = existing ? txs.map((t) => byId.get(t.id) || t) : [...txs.map((t) => byId.get(t.id) || t), saved];
  setState({ transactions: next });
  persist({ transactions: { put: puts } });
  return saved;
}

export function createTransfer({ fromAccountId, toAccountId, date, amountCents, toAmountCents, notes, status, paymentMode }) {
  const from = state.accounts.find((a) => a.id === fromAccountId);
  const to = state.accounts.find((a) => a.id === toAccountId);
  if (!from || !to || from.id === to.id) throw new Error('Choose two different accounts.');
  const amt = Math.abs(amountCents);
  const received = from.currencyCode === to.currencyCode ? amt : Math.abs(toAmountCents ?? amt);
  const idA = uid();
  const idB = uid();
  const txs = state.transactions;
  const common = {
    date,
    category: 'Transfer',
    notes: (notes || '').trim(),
    status: status || 'Uncleared',
    scheduleId: null,
    scheduleOccurrenceDate: null,
    isFutureProjected: date > state.today,
    splits: null,
    paymentMode: normalizeMode(paymentMode),
    gstRate: null,
  };
  const a = {
    ...common,
    id: idA,
    accountId: from.id,
    payee: `Transfer to ${to.name}`,
    amountCents: -amt,
    linkedTransferId: idB,
    sameDayOrder: nextSameDayOrder(txs, from.id, date),
  };
  const b = {
    ...common,
    id: idB,
    accountId: to.id,
    payee: `Transfer from ${from.name}`,
    amountCents: received,
    linkedTransferId: idA,
    sameDayOrder: nextSameDayOrder(txs, to.id, date),
  };
  setState({ transactions: [...txs, a, b] });
  persist({ transactions: { put: [a, b] } });
  return [a, b];
}

/** Delete transactions. With includeLinked, transfer counterparts go too; otherwise they are unlinked. */
export function deleteTransactions(ids, { includeLinked = true } = {}) {
  const idSet = new Set(ids);
  const txs = state.transactions;
  if (includeLinked) {
    for (const t of txs) if (idSet.has(t.id) && t.linkedTransferId) idSet.add(t.linkedTransferId);
  }
  const unlinked = [];
  const next = [];
  for (const t of txs) {
    if (idSet.has(t.id)) continue;
    if (t.linkedTransferId && idSet.has(t.linkedTransferId)) {
      const u = { ...t, linkedTransferId: null };
      unlinked.push(u);
      next.push(u);
    } else next.push(t);
  }
  setState({ transactions: next });
  persist({ transactions: { del: [...idSet], put: unlinked } });
  return idSet.size;
}

export function setStatus(ids, status) {
  const idSet = new Set(ids);
  const puts = [];
  const next = state.transactions.map((t) => {
    if (!idSet.has(t.id) || t.status === status) return t;
    const u = { ...t, status };
    puts.push(u);
    return u;
  });
  setState({ transactions: next });
  persist({ transactions: { put: puts } });
  return puts.length;
}

export function importTransactions(accountId, drafts) {
  const txs = [...state.transactions];
  const created = [];
  for (const d of drafts) {
    const t = {
      id: uid(),
      accountId,
      date: d.date,
      sameDayOrder: nextSameDayOrder(txs, accountId, d.date),
      payee: d.payee || '',
      category: d.category || '',
      notes: d.notes || '',
      amountCents: d.amountCents,
      status: d.status || 'Uncleared',
      linkedTransferId: null,
      scheduleId: null,
      scheduleOccurrenceDate: null,
      isFutureProjected: d.date > state.today,
      splits: null,
      paymentMode: normalizeMode(d.paymentMode),
      gstRate: null,
    };
    txs.push(t);
    created.push(t);
  }
  setState({ transactions: txs });
  persist({ transactions: { put: created } });
  return created.length;
}

/* ---------------------------------------------------------------- accounts */

export function saveAccount(draft) {
  const existing = draft.id ? state.accounts.find((a) => a.id === draft.id) : null;
  const acc = {
    id: existing?.id || uid(),
    name: draft.name.trim(),
    type: draft.type,
    currencyCode: draft.currencyCode,
    openingBalanceCents: draft.openingBalanceCents,
    showProjectedInList: draft.showProjectedInList !== false,
    createdAt: existing?.createdAt || new Date().toISOString(),
    sortIndex: existing?.sortIndex ?? state.accounts.length,
    archived: Boolean(draft.archived ?? existing?.archived),
  };
  const accounts = existing ? state.accounts.map((a) => (a.id === acc.id ? acc : a)) : [...state.accounts, acc];
  setState({ accounts: sortAccounts(accounts) });
  persist({ accounts: { put: [acc] } });
  return acc;
}

/** Archived accounts keep their history but leave the home screen, totals and pickers. */
export function setAccountArchived(id, archived) {
  const acc = state.accounts.find((a) => a.id === id);
  if (!acc) return;
  const next = { ...acc, archived };
  setState({ accounts: state.accounts.map((a) => (a.id === id ? next : a)) });
  persist({ accounts: { put: [next] } });
}

export function deleteAccount(id) {
  const removedTx = state.transactions.filter((t) => t.accountId === id);
  const removedIds = new Set(removedTx.map((t) => t.id));
  const unlinked = [];
  const transactions = [];
  for (const t of state.transactions) {
    if (removedIds.has(t.id)) continue;
    if (t.linkedTransferId && removedIds.has(t.linkedTransferId)) {
      const u = { ...t, linkedTransferId: null };
      unlinked.push(u);
      transactions.push(u);
    } else transactions.push(t);
  }
  const removedSchedules = state.schedules.filter((s) => s.accountId === id).map((s) => s.id);
  setState({
    accounts: state.accounts.filter((a) => a.id !== id),
    transactions,
    schedules: state.schedules.filter((s) => s.accountId !== id),
  });
  persist({
    accounts: { del: [id] },
    transactions: { del: [...removedIds], put: unlinked },
    schedules: { del: removedSchedules },
  });
}

/* --------------------------------------------------------------- schedules */

function putSchedule(s) {
  const exists = state.schedules.some((x) => x.id === s.id);
  setState({ schedules: exists ? state.schedules.map((x) => (x.id === s.id ? s : x)) : [...state.schedules, s] });
  persist({ schedules: { put: [s] } });
}

/**
 * Create a schedule, or edit the entire series. Editing never back-fills past dates: if the
 * pattern changes, posting resumes from today.
 */
export function saveSchedule(draft, { postPast = false } = {}) {
  const existing = draft.id ? state.schedules.find((s) => s.id === draft.id) : null;
  const today = state.today;
  const fields = {
    name: (draft.name || '').trim(),
    accountId: draft.accountId,
    payee: (draft.payee || '').trim(),
    category: (draft.category || '').trim(),
    notes: (draft.notes || '').trim(),
    amountCents: draft.amountCents,
    frequency: draft.frequency,
    startDate: draft.startDate,
    endDate: draft.endDate || null,
    paymentMode: normalizeMode(draft.paymentMode),
  };
  let s;
  if (!existing) {
    s = {
      id: uid(),
      ...fields,
      postFrom: postPast || draft.startDate >= today ? null : today,
      skippedDates: [],
      modifiedOccurrences: {},
      appliedOccurrences: [],
    };
  } else {
    const patternChanged =
      existing.startDate !== fields.startDate ||
      existing.frequency !== fields.frequency ||
      existing.accountId !== fields.accountId;
    s = {
      ...existing,
      ...fields,
      postFrom: patternChanged && fields.startDate < today ? today : existing.postFrom || null,
    };
  }
  putSchedule(s);
  runAutoPost({ silent: false });
  return s;
}

export function deleteSchedule(id, { deletePosted = false } = {}) {
  const posted = state.transactions.filter((t) => t.scheduleId === id);
  let transactions;
  let txOps;
  if (deletePosted) {
    const ids = new Set(posted.map((t) => t.id));
    transactions = state.transactions.filter((t) => !ids.has(t.id));
    txOps = { del: [...ids] };
  } else {
    const detached = posted.map((t) => ({ ...t, scheduleId: null, scheduleOccurrenceDate: null }));
    const map = new Map(detached.map((t) => [t.id, t]));
    transactions = state.transactions.map((t) => map.get(t.id) || t);
    txOps = { put: detached };
  }
  setState({ schedules: state.schedules.filter((s) => s.id !== id), transactions });
  persist({ schedules: { del: [id] }, transactions: txOps });
}

export function skipOccurrence(scheduleId, date) {
  const s = state.schedules.find((x) => x.id === scheduleId);
  if (!s) return;
  const mods = { ...s.modifiedOccurrences };
  delete mods[date];
  putSchedule({ ...s, skippedDates: [...new Set([...(s.skippedDates || []), date])].sort(), modifiedOccurrences: mods });
}

export function unskipOccurrence(scheduleId, date) {
  const s = state.schedules.find((x) => x.id === scheduleId);
  if (!s) return;
  putSchedule({ ...s, skippedDates: (s.skippedDates || []).filter((d) => d !== date) });
  runAutoPost({ silent: false });
}

/** Edit a single upcoming occurrence without touching the rest of the series. */
export function modifyOccurrence(scheduleId, date, override) {
  const s = state.schedules.find((x) => x.id === scheduleId);
  if (!s) return;
  const clean = {};
  if (Number.isSafeInteger(override.amountCents) && override.amountCents !== s.amountCents) clean.amountCents = override.amountCents;
  for (const k of ['payee', 'category', 'notes']) {
    const v = (override[k] ?? '').trim();
    if (v !== (s[k] || '')) clean[k] = v;
  }
  const mods = { ...s.modifiedOccurrences };
  if (Object.keys(clean).length) mods[date] = clean;
  else delete mods[date];
  putSchedule({ ...s, modifiedOccurrences: mods });
}

export function resetOccurrence(scheduleId, date) {
  const s = state.schedules.find((x) => x.id === scheduleId);
  if (!s) return;
  const mods = { ...s.modifiedOccurrences };
  delete mods[date];
  putSchedule({ ...s, modifiedOccurrences: mods });
}

function occurrenceToTx(s, date, txs) {
  const occ = effectiveOccurrence(s, date);
  return {
    id: uid(),
    accountId: s.accountId,
    date,
    sameDayOrder: nextSameDayOrder(txs, s.accountId, date),
    payee: occ.payee,
    category: occ.category,
    notes: occ.notes,
    amountCents: occ.amountCents,
    status: 'Uncleared',
    linkedTransferId: null,
    scheduleId: s.id,
    scheduleOccurrenceDate: date,
    isFutureProjected: date > state.today,
    splits: null,
    paymentMode: normalizeMode(s.paymentMode),
    gstRate: null,
  };
}

/** Post one upcoming occurrence into the register right away (dated on its scheduled day). */
export function postOccurrenceNow(scheduleId, date) {
  const s = state.schedules.find((x) => x.id === scheduleId);
  if (!s || (s.appliedOccurrences || []).includes(date)) return;
  const tx = occurrenceToTx(s, date, state.transactions);
  const sched = { ...s, appliedOccurrences: [...(s.appliedOccurrences || []), date].sort() };
  setState({
    transactions: [...state.transactions, tx],
    schedules: state.schedules.map((x) => (x.id === s.id ? sched : x)),
  });
  persist({ transactions: { put: [tx] }, schedules: { put: [sched] } });
}

/** Post every due occurrence. appliedOccurrences guarantees nothing is ever posted twice. */
export function runAutoPost({ silent = true } = {}) {
  if (state.status !== 'ready') return 0;
  const today = state.today;
  const txs = [...state.transactions];
  const newTx = [];
  const changedSchedules = [];
  for (const s of state.schedules) {
    const due = dueOccurrences(s, today);
    if (!due.length) continue;
    for (const occ of due) {
      const t = occurrenceToTx(s, occ.date, txs);
      txs.push(t);
      newTx.push(t);
    }
    changedSchedules.push({
      ...s,
      appliedOccurrences: [...new Set([...(s.appliedOccurrences || []), ...due.map((o) => o.date)])].sort(),
    });
  }
  if (!newTx.length) return 0;
  const map = new Map(changedSchedules.map((s) => [s.id, s]));
  setState({ transactions: txs, schedules: state.schedules.map((s) => map.get(s.id) || s) });
  persist({ transactions: { put: newTx }, schedules: { put: changedSchedules } });
  if (!silent) pushToast(`Posted ${newTx.length} scheduled transaction${newTx.length === 1 ? '' : 's'}.`, 'success');
  return newTx.length;
}

/* ---------------------------------------------------- settings & currencies */

export function saveSettings(patch) {
  const settings = normalizeSettings({ ...state.settings, ...patch });
  setState({ settings });
  persist({ meta: { put: [settingsRecord(settings)] } });
}

export function saveCurrency(c) {
  const cur = {
    code: c.code.trim().toUpperCase(),
    symbol: c.symbol.trim(),
    name: c.name.trim(),
    decimals: c.decimals,
    isCustom: true,
  };
  const exists = state.currencies.some((x) => x.code === cur.code);
  setState({ currencies: exists ? state.currencies.map((x) => (x.code === cur.code ? cur : x)) : [...state.currencies, cur] });
  persist({ currencies: { put: [cur] } });
}

export function deleteCurrency(code) {
  if (state.accounts.some((a) => a.currencyCode === code)) throw new Error('An account still uses this currency.');
  setState({ currencies: state.currencies.filter((c) => c.code !== code) });
  persist({ currencies: { del: [code] } });
}

/* ------------------------------------------------------- restore / replace */

/**
 * Validate everything first, write everything in a single IndexedDB transaction, and only then
 * swap the in-memory state. Any failure leaves the existing data untouched.
 */
export async function restoreFromBackup(backupObject) {
  const clean = validateBackup(backupObject);
  await writeChain;
  if (state.storageOk) {
    await replaceAll({
      accounts: clean.accounts,
      transactions: clean.transactions,
      schedules: clean.schedules,
      currencies: clean.currencies,
      budgets: clean.budgets,
      parties: clean.parties,
      khata: clean.khata,
      meta: [settingsRecord(clean.settings), ...lockRecords()],
    });
  }
  setState({
    accounts: sortAccounts(clean.accounts),
    transactions: clean.transactions,
    schedules: clean.schedules,
    currencies: clean.currencies,
    settings: clean.settings,
    budgets: clean.budgets,
    parties: sortParties(clean.parties),
    khata: clean.khata,
  });
  refreshToday();
  runAutoPost({ silent: false });
  return clean;
}

export async function eraseAll() {
  await writeChain;
  const settings = normalizeSettings({ ...DEFAULT_SETTINGS, theme: state.settings.theme });
  if (state.storageOk) {
    await replaceAll({
      accounts: [],
      transactions: [],
      schedules: [],
      currencies: BUILTIN_CURRENCIES,
      budgets: [],
      parties: [],
      khata: [],
      meta: [settingsRecord(settings), ...lockRecords()],
    });
  }
  setState({ accounts: [], transactions: [], schedules: [], currencies: BUILTIN_CURRENCIES, settings, budgets: [], parties: [], khata: [] });
}

/* ----------------------------------------------------------------- budgets */

/** One monthly limit per category; an empty category is the overall monthly budget. */
export function saveBudget({ id, category, limitCents }) {
  const cat = (category || '').trim();
  const clash = state.budgets.find((b) => b.category.toLowerCase() === cat.toLowerCase() && b.id !== id);
  if (clash) throw new Error(cat ? `There is already a budget for ${cat}.` : 'There is already an overall budget.');
  const existing = id ? state.budgets.find((b) => b.id === id) : null;
  const b = { id: existing?.id || uid(), category: cat, limitCents, createdAt: existing?.createdAt || new Date().toISOString() };
  setState({ budgets: existing ? state.budgets.map((x) => (x.id === b.id ? b : x)) : [...state.budgets, b] });
  persist({ budgets: { put: [b] } });
  return b;
}

export function deleteBudget(id) {
  setState({ budgets: state.budgets.filter((b) => b.id !== id) });
  persist({ budgets: { del: [id] } });
}

/* ------------------------------------------------------- khata (udhaar) */

function sortParties(list) {
  return [...list].sort((a, b) => a.name.localeCompare(b.name));
}

export function saveParty({ id, name, phone, notes }) {
  const existing = id ? state.parties.find((p) => p.id === id) : null;
  const p = {
    id: existing?.id || uid(),
    name: name.trim(),
    phone: (phone || '').trim(),
    notes: (notes || '').trim(),
    createdAt: existing?.createdAt || new Date().toISOString(),
  };
  setState({ parties: sortParties(existing ? state.parties.map((x) => (x.id === p.id ? p : x)) : [...state.parties, p]) });
  persist({ parties: { put: [p] } });
  return p;
}

export function deleteParty(id) {
  const gone = state.khata.filter((e) => e.partyId === id).map((e) => e.id);
  setState({ parties: state.parties.filter((p) => p.id !== id), khata: state.khata.filter((e) => e.partyId !== id) });
  persist({ parties: { del: [id] }, khata: { del: gone } });
}

/**
 * amountCents > 0: you gave money (they owe you more). < 0: you got money (you owe them / they paid back).
 * With recordInAccountId, the same money is also written to that account's register.
 */
export function saveKhataEntry({ id, partyId, date, amountCents, notes, paymentMode, recordInAccountId }) {
  const existing = id ? state.khata.find((e) => e.id === id) : null;
  const e = {
    id: existing?.id || uid(),
    partyId,
    date,
    amountCents,
    notes: (notes || '').trim(),
    paymentMode: normalizeMode(paymentMode),
    txId: existing?.txId || null,
    createdAt: existing?.createdAt || new Date().toISOString(),
  };
  if (!existing && recordInAccountId) {
    const party = state.parties.find((p) => p.id === partyId);
    const tx = saveTransaction({
      accountId: recordInAccountId,
      date,
      payee: party?.name || '',
      category: 'Udhaar',
      notes: e.notes || (amountCents > 0 ? 'Lent' : 'Received back / borrowed'),
      amountCents: -amountCents,
      status: 'Uncleared',
      paymentMode,
    });
    e.txId = tx.id;
  }
  setState({ khata: existing ? state.khata.map((x) => (x.id === e.id ? e : x)) : [...state.khata, e] });
  persist({ khata: { put: [e] } });
  return e;
}

export function deleteKhataEntry(id) {
  setState({ khata: state.khata.filter((e) => e.id !== id) });
  persist({ khata: { del: [id] } });
}

/* ------------------------------------------------------------------ app PIN */

function lockRecords() {
  return state.lock ? [{ key: 'lock', value: state.lock }] : [];
}

export function setLockRecord(lock) {
  setState({ lock });
  persist({ meta: lock ? { put: [{ key: 'lock', value: lock }] } : { del: ['lock'] } });
}
