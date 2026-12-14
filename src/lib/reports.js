// Cash-in / cash-out reports and monthly budgets. Pure functions over the stored data.
import { addDays, daysInMonth, diffDays } from './dates.js';
import { financialYear, gstPortion } from './india.js';

export const OVERALL = ''; // a budget with an empty category covers all spending

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function monthLabel(ym) {
  return `${MONTH_SHORT[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`;
}

function monthEnd(ym) {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  return `${ym}-${String(daysInMonth(y, m)).padStart(2, '0')}`;
}

function prevMonth(ym, n = 1) {
  let y = Number(ym.slice(0, 4));
  let m = Number(ym.slice(5, 7)) - n;
  while (m < 1) {
    m += 12;
    y -= 1;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}

export const PERIODS = [
  { value: 'this-month', label: 'This month' },
  { value: 'last-month', label: 'Last month' },
  { value: 'last-3', label: 'Last 3 months' },
  { value: 'this-fy', label: 'This FY' },
  { value: 'last-fy', label: 'Last FY' },
  { value: 'all', label: 'All time' },
  { value: 'custom', label: 'Custom' },
];

/** { from, to, label } for a period key. "to" never goes past today. */
export function periodRange(key, today, custom = {}, earliest = today) {
  const ym = today.slice(0, 7);
  switch (key) {
    case 'last-month': {
      const p = prevMonth(ym);
      return { from: `${p}-01`, to: monthEnd(p), label: monthLabel(p) };
    }
    case 'last-3': {
      const p = prevMonth(ym, 2);
      return { from: `${p}-01`, to: today, label: 'Last 3 months' };
    }
    case 'this-fy': {
      const fy = financialYear(today);
      return { from: fy.start, to: today, label: fy.label };
    }
    case 'last-fy': {
      const fy = financialYear(today, -1);
      return { from: fy.start, to: fy.end, label: fy.label };
    }
    case 'all':
      return { from: earliest < today ? earliest : today, to: today, label: 'All time' };
    case 'custom': {
      const from = custom.from || `${ym}-01`;
      const to = custom.to || today;
      return from <= to ? { from, to, label: 'Custom' } : { from: to, to: from, label: 'Custom' };
    }
    default:
      return { from: `${ym}-01`, to: today, label: monthLabel(ym) };
  }
}

function partsOf(t) {
  return t.splits?.length ? t.splits : [{ category: t.category, amountCents: t.amountCents }];
}

function bump(map, key, cents) {
  map.set(key, (map.get(key) || 0) + cents);
}

/**
 * Totals for the accounts in accountIds between from and to (inclusive). Transfers between your
 * own accounts are left out, so moving money never looks like spending.
 */
export function buildReport(transactions, accountIds, from, to) {
  let cashIn = 0;
  let cashOut = 0;
  let gstPaid = 0;
  let gstCollected = 0;
  let count = 0;
  const outByCat = new Map();
  const inByCat = new Map();
  const outByPayee = new Map();
  const byMode = new Map();
  const byMonth = new Map();
  const biggest = [];

  for (const t of transactions) {
    if (!accountIds.has(t.accountId) || t.linkedTransferId) continue;
    if (t.date < from || t.date > to) continue;
    count++;
    const ym = t.date.slice(0, 7);
    const m = byMonth.get(ym) || { in: 0, out: 0 };
    const mode = t.paymentMode || 'Not set';
    const md = byMode.get(mode) || { in: 0, out: 0, count: 0 };
    md.count++;
    if (t.amountCents < 0) {
      if (t.gstRate) gstPaid -= gstPortion(t.amountCents, t.gstRate);
      if (t.payee) bump(outByPayee, t.payee, -t.amountCents);
      biggest.push(t);
    } else if (t.gstRate) gstCollected += gstPortion(t.amountCents, t.gstRate);
    for (const p of partsOf(t)) {
      const c = p.category || 'Other';
      if (p.amountCents < 0) {
        cashOut -= p.amountCents;
        m.out -= p.amountCents;
        md.out -= p.amountCents;
        bump(outByCat, c, -p.amountCents);
      } else if (p.amountCents > 0) {
        cashIn += p.amountCents;
        m.in += p.amountCents;
        md.in += p.amountCents;
        bump(inByCat, c, p.amountCents);
      }
    }
    byMonth.set(ym, m);
    byMode.set(mode, md);
  }

  // Every month in the range, so the bar chart has no gaps (capped at 36 bars).
  const months = [];
  let ym = to.slice(0, 7);
  const firstYm = from.slice(0, 7);
  while (ym >= firstYm && months.length < 36) {
    months.unshift({ ym, label: monthLabel(ym), ...(byMonth.get(ym) || { in: 0, out: 0 }) });
    ym = prevMonth(ym);
  }

  const sortDesc = (map) => [...map.entries()].sort((a, b) => b[1] - a[1]);
  const days = Math.max(1, diffDays(from, to) + 1);
  return {
    from,
    to,
    cashIn,
    cashOut,
    net: cashIn - cashOut,
    gstPaid,
    gstCollected,
    count,
    days,
    dailyAvgOut: Math.round(cashOut / days),
    savingsRate: cashIn > 0 ? Math.round(((cashIn - cashOut) / cashIn) * 100) : null,
    outByCat: sortDesc(outByCat),
    inByCat: sortDesc(inByCat),
    topPayees: sortDesc(outByPayee).slice(0, 5),
    byMode: [...byMode.entries()].sort((a, b) => b[1].out + b[1].in - (a[1].out + a[1].in)),
    months,
    biggest: biggest.sort((a, b) => a.amountCents - b.amountCents).slice(0, 5),
  };
}

/** Spending in one category (or all spending for OVERALL) during a month, up to today. */
export function spentInMonth(transactions, accountIds, ym, category, today) {
  const end = monthEnd(ym) < today ? monthEnd(ym) : today;
  let total = 0;
  for (const t of transactions) {
    if (!accountIds.has(t.accountId) || t.linkedTransferId) continue;
    if (!t.date.startsWith(ym) || t.date > end) continue;
    for (const p of partsOf(t)) {
      if (p.amountCents >= 0) continue;
      if (category === OVERALL || (p.category || 'Other') === category) total -= p.amountCents;
    }
  }
  return total;
}

/**
 * Budget progress for a month: spent, what is left, the pace to month end, and a state:
 * 'ok' (under 80%), 'near' (80–100%) or 'over'.
 */
export function budgetUsage(budgets, transactions, accountIds, today, ym = today.slice(0, 7)) {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  const dim = daysInMonth(y, m);
  const isCurrent = ym === today.slice(0, 7);
  const dayNo = isCurrent ? Number(today.slice(8, 10)) : dim;
  return budgets
    .map((b) => {
      const spent = spentInMonth(transactions, accountIds, ym, b.category, today);
      const pct = b.limitCents > 0 ? Math.round((spent / b.limitCents) * 100) : 0;
      const pace = isCurrent && dayNo > 0 ? Math.round((spent / dayNo) * dim) : spent;
      return {
        budget: b,
        spent,
        left: b.limitCents - spent,
        pct,
        pace,
        perDayLeft: isCurrent && dim - dayNo + 1 > 0 ? Math.max(0, Math.floor((b.limitCents - spent) / (dim - dayNo + 1))) : 0,
        state: spent > b.limitCents ? 'over' : pct >= 80 ? 'near' : 'ok',
      };
    })
    .sort((a, b) => (a.budget.category === OVERALL ? -1 : b.budget.category === OVERALL ? 1 : b.pct - a.pct));
}

/** For an alert after saving: did this expense push a budget over 80% or 100%? */
export function budgetCrossings(before, after) {
  const out = [];
  for (const a of after) {
    const b = before.find((x) => x.budget.id === a.budget.id);
    if (!b) continue;
    if (b.state !== 'over' && a.state === 'over') out.push({ ...a, crossed: 'over' });
    else if (b.state === 'ok' && a.state === 'near') out.push({ ...a, crossed: 'near' });
  }
  return out;
}

/* ------------------------------------------------------------------ khata */

/** Balance per party: positive = they owe you ("you will get"), negative = you owe them. */
export function khataBalances(parties, entries) {
  const map = new Map(parties.map((p) => [p.id, { balance: 0, last: null, count: 0 }]));
  for (const e of entries) {
    const r = map.get(e.partyId);
    if (!r) continue;
    r.balance += e.amountCents;
    r.count++;
    if (!r.last || e.date > r.last) r.last = e.date;
  }
  return map;
}

export function khataTotals(balances) {
  let get = 0;
  let give = 0;
  for (const r of balances.values()) {
    if (r.balance > 0) get += r.balance;
    else give -= r.balance;
  }
  return { get, give };
}

/** Running balance on each entry of one party, oldest first. */
export function khataRunning(entries) {
  const sorted = [...entries].sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : (a.createdAt || '') < (b.createdAt || '') ? -1 : 1));
  let run = 0;
  return sorted.map((e) => {
    run += e.amountCents;
    return { ...e, runningCents: run };
  });
}

export { addDays };
