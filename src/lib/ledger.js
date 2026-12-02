import { addDays } from './dates.js';
import { pendingOccurrences } from './schedules.js';

export const STATUSES = ['Uncleared', 'Cleared', 'Reconciled'];
export const ACCOUNT_TYPES = ['Checking', 'Savings', 'Cash', 'Credit Card', 'Liability', 'Investment'];
const PROJECTED_ORDER = 1e9;

export function isClearedStatus(status) {
  return status === 'Cleared' || status === 'Reconciled';
}

/** Group transactions by account once per state change. */
export function indexByAccount(transactions) {
  const map = new Map();
  for (const t of transactions) {
    let list = map.get(t.accountId);
    if (!list) map.set(t.accountId, (list = []));
    list.push(t);
  }
  return map;
}

/** Projected (not-yet-posted) schedule occurrences for an account, from tomorrow to the window end. */
export function projectedForAccount(schedules, accountId, today, windowDays) {
  const from = addDays(today, 1);
  const to = addDays(today, windowDays);
  const out = [];
  for (const s of schedules) {
    if (s.accountId !== accountId) continue;
    for (const occ of pendingOccurrences(s, from, to)) {
      out.push({
        id: `proj:${s.id}:${occ.date}`,
        accountId,
        date: occ.date,
        sameDayOrder: PROJECTED_ORDER,
        payee: occ.payee,
        category: occ.category,
        notes: occ.notes,
        amountCents: occ.amountCents,
        status: 'Uncleared',
        linkedTransferId: null,
        scheduleId: s.id,
        scheduleOccurrenceDate: occ.date,
        isFutureProjected: true,
        isVirtual: true,
        isModified: occ.isModified,
      });
    }
  }
  return out;
}

export function computeBalances(account, txs, schedules, today, windowDays) {
  let current = account.openingBalanceCents;
  let cleared = account.openingBalanceCents;
  let future = 0;
  for (const t of txs) {
    if (t.date <= today) current += t.amountCents;
    else future += t.amountCents;
    if (isClearedStatus(t.status)) cleared += t.amountCents;
  }
  let scheduled = 0;
  for (const p of projectedForAccount(schedules, account.id, today, windowDays)) scheduled += p.amountCents;
  return { current, cleared, ending: current + future + scheduled };
}

export function makeComparator(sameDaySortOrder) {
  return (a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    const av = a.isVirtual ? 1 : 0;
    const bv = b.isVirtual ? 1 : 0;
    if (av !== bv) return av - bv;
    if (sameDaySortOrder === 'largest-first' && a.amountCents !== b.amountCents) {
      return b.amountCents - a.amountCents;
    }
    if (a.sameDayOrder !== b.sameDayOrder) {
      return sameDaySortOrder === 'newest-first'
        ? b.sameDayOrder - a.sameDayOrder
        : a.sameDayOrder - b.sameDayOrder;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  };
}

/**
 * Register rows in chronological order with a cent-accurate running balance on every row.
 * Includes projected schedule occurrences inside the projection window.
 */
export function buildRegister(account, txs, schedules, settings, today) {
  const rows = [...txs, ...projectedForAccount(schedules, account.id, today, settings.projectionWindowDays)];
  rows.sort(makeComparator(settings.sameDaySortOrder));
  let running = account.openingBalanceCents;
  return rows.map((r) => {
    running += r.amountCents;
    return { ...r, runningCents: running, isFuture: r.date > today };
  });
}

/**
 * Day-by-day projected balance for a set of accounts (all in the same currency).
 * Starts at today's Current balance and applies future transactions and scheduled occurrences.
 */
export function projectionSeries(accounts, txIndex, schedules, today, days) {
  const end = addDays(today, days);
  const byDate = new Map();
  let start = 0;
  const add = (date, cents) => byDate.set(date, (byDate.get(date) || 0) + cents);
  for (const acc of accounts) {
    start += acc.openingBalanceCents;
    for (const t of txIndex.get(acc.id) || []) {
      if (t.date <= today) start += t.amountCents;
      else if (t.date <= end) add(t.date, t.amountCents);
    }
    for (const p of projectedForAccount(schedules, acc.id, today, days)) add(p.date, p.amountCents);
  }
  const series = [];
  let bal = start;
  for (let i = 0; i <= days; i++) {
    const date = addDays(today, i);
    if (i > 0) bal += byDate.get(date) || 0;
    series.push({ date, balanceCents: bal, changeCents: i > 0 ? byDate.get(date) || 0 : 0 });
  }
  return series;
}
