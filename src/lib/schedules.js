import { addDays, addMonthsClamped } from './dates.js';

export const FREQUENCIES = ['Daily', 'Weekly', 'Biweekly', 'Monthly', 'Yearly'];

/** The n-th occurrence date (n = 0 is the start date). Always computed from the anchor, so no drift. */
export function nthOccurrence(schedule, n) {
  const s = schedule.startDate;
  switch (schedule.frequency) {
    case 'Daily':
      return addDays(s, n);
    case 'Weekly':
      return addDays(s, 7 * n);
    case 'Biweekly':
      return addDays(s, 14 * n);
    case 'Monthly':
      return addMonthsClamped(s, n);
    case 'Yearly':
      return addMonthsClamped(s, 12 * n);
    default:
      return addMonthsClamped(s, n);
  }
}

/** Raw occurrence dates in [from, to] (inclusive), honouring the schedule's end date. */
export function occurrenceDates(schedule, from, to) {
  const out = [];
  const last = schedule.endDate && schedule.endDate < to ? schedule.endDate : to;
  if (last < schedule.startDate) return out;
  // Jump close to `from` for long-running daily/weekly schedules instead of walking from the start.
  let n = 0;
  if (from > schedule.startDate) {
    const step = { Daily: 1, Weekly: 7, Biweekly: 14 }[schedule.frequency];
    if (step) {
      const days = Math.floor(
        (Date.parse(from + 'T00:00:00Z') - Date.parse(schedule.startDate + 'T00:00:00Z')) / 86400000
      );
      n = Math.max(0, Math.floor(days / step) - 1);
    }
  }
  for (let guard = 0; guard < 100000; guard++, n++) {
    const d = nthOccurrence(schedule, n);
    if (d > last) break;
    if (d >= from) out.push(d);
  }
  return out;
}

/** The effective values of one occurrence after applying any single-occurrence override. */
export function effectiveOccurrence(schedule, date) {
  const o = schedule.modifiedOccurrences?.[date] || {};
  return {
    scheduleId: schedule.id,
    date,
    accountId: schedule.accountId,
    payee: o.payee ?? schedule.payee,
    category: o.category ?? schedule.category,
    notes: o.notes ?? schedule.notes ?? '',
    amountCents: o.amountCents ?? schedule.amountCents,
    isModified: Boolean(schedule.modifiedOccurrences?.[date]),
  };
}

/** Occurrences that are not skipped and not yet posted, within [from, to]. */
export function pendingOccurrences(schedule, from, to) {
  const skipped = new Set(schedule.skippedDates || []);
  const applied = new Set(schedule.appliedOccurrences || []);
  return occurrenceDates(schedule, from, to)
    .filter((d) => !skipped.has(d) && !applied.has(d))
    .map((d) => effectiveOccurrence(schedule, d));
}

/** Occurrences due on or before `today` that must be auto-posted into the register. */
export function dueOccurrences(schedule, today) {
  const from = schedule.postFrom && schedule.postFrom > schedule.startDate ? schedule.postFrom : schedule.startDate;
  return pendingOccurrences(schedule, from, today);
}

/** Next upcoming (pending) occurrence on or after `from`, looking up to ~2 years ahead. */
export function nextOccurrence(schedule, from) {
  const horizon = addDays(from, 800);
  const list = pendingOccurrences(schedule, from, horizon);
  return list[0] || null;
}
