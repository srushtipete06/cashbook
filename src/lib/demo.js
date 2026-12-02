import { addDays, addMonthsClamped } from './dates.js';
import { BUILTIN_CURRENCIES } from './currencies.js';
import { BACKUP_FORMAT, BACKUP_VERSION } from './backup.js';
import { occurrenceDates } from './schedules.js';
import { uid } from './store.js';

/**
 * Builds a realistic demo backup relative to `today`: six accounts in two currencies,
 * cleared / reconciled history, linked transfers, a split, a future bill that causes an
 * overdraft dip, and recurring schedules (one skipped and one modified occurrence).
 * It is loaded through the same validated, atomic restore path as a real backup.
 */
export function buildDemoBackup(today, settings) {
  const d = (n) => addDays(today, n);
  const acc = (name, type, currencyCode, openingBalanceCents, sortIndex) => ({
    id: uid(),
    name,
    type,
    currencyCode,
    openingBalanceCents,
    showProjectedInList: true,
    createdAt: new Date().toISOString(),
    sortIndex,
  });
  const chk = acc('Everyday Checking', 'Checking', 'USD', 185000, 0);
  const sav = acc('High-Yield Savings', 'Savings', 'USD', 820000, 1);
  const cc = acc('Rewards Visa', 'Credit Card', 'USD', -61240, 2);
  const cash = acc('Wallet Cash', 'Cash', 'USD', 14000, 3);
  const inv = acc('Brokerage', 'Investment', 'USD', 1530000, 4);
  const inr = acc('HDFC Savings', 'Savings', 'INR', 8500000, 5);
  const car = acc('Car Loan', 'Liability', 'USD', -1248000, 6);

  const transactions = [];
  const order = new Map();
  const statusFor = (n) => (n <= -21 ? 'Reconciled' : n <= -6 ? 'Cleared' : 'Uncleared');
  const add = (account, n, payee, category, amountCents, extra = {}) => {
    const date = d(n);
    const key = account.id + date;
    const sameDayOrder = (order.get(key) || 0) + 1;
    order.set(key, sameDayOrder);
    const t = {
      id: uid(),
      accountId: account.id,
      date,
      sameDayOrder,
      payee,
      category,
      notes: '',
      amountCents,
      status: extra.status || (n > 0 ? 'Uncleared' : statusFor(n)),
      linkedTransferId: null,
      scheduleId: null,
      scheduleOccurrenceDate: null,
      isFutureProjected: n > 0,
      splits: null,
      ...extra,
    };
    transactions.push(t);
    return t;
  };
  const transfer = (from, to, n, cents, notes = '') => {
    const a = add(from, n, `Transfer to ${to.name}`, 'Transfer', -cents, { notes });
    const b = add(to, n, `Transfer from ${from.name}`, 'Transfer', cents, { notes });
    a.linkedTransferId = b.id;
    b.linkedTransferId = a.id;
  };

  // Checking history
  add(chk, -42, 'Whole Foods Market', 'Groceries', -8734);
  add(chk, -40, 'City Water & Power', 'Utilities', -11280);
  add(chk, -37, 'Shell', 'Fuel', -4615);
  add(chk, -33, 'Blue Bottle Coffee', 'Dining', -1275);
  add(chk, -33, 'Amazon', 'Shopping', -3999);
  add(chk, -29, 'Trader Joe’s', 'Groceries', -6418);
  add(chk, -26, 'Comcast Xfinity', 'Internet', -7999);
  add(chk, -23, 'Dentist — Dr. Patel', 'Health', -15000);
  add(chk, -19, 'Chipotle', 'Dining', -1842);
  const costco = add(chk, -16, 'Costco Wholesale', 'Split', -18642, {
    splits: [
      { category: 'Groceries', amountCents: -12410, memo: 'Weekly stock-up' },
      { category: 'Household', amountCents: -6232, memo: 'Paper goods, detergent' },
    ],
  });
  costco.notes = 'Split across groceries and household';
  add(chk, -13, 'Venmo — Alex', 'Reimbursement', 4500, { notes: 'Concert tickets' });
  add(chk, -9, 'Target', 'Shopping', -5421);
  add(chk, -7, 'Shell', 'Fuel', -5102);
  add(chk, -4, 'Safeway', 'Groceries', -7336);
  add(chk, -2, 'Blue Bottle Coffee', 'Dining', -980);
  add(chk, 0, 'Farmers Market', 'Groceries', -2650);

  // Credit card
  add(cc, -35, 'Delta Air Lines', 'Travel', -38420);
  add(cc, -27, 'Uber', 'Transport', -2318);
  add(cc, -18, 'Best Buy', 'Electronics', -12999);
  add(cc, -8, 'DoorDash', 'Dining', -3466);
  add(cc, -3, 'Apple', 'Subscriptions', -299);

  // Cash, investment, INR
  add(cash, -11, 'Food truck', 'Dining', -1400);
  add(cash, -3, 'Parking meter', 'Transport', -600);
  add(inv, -30, 'Dividend — VTI', 'Investment Income', 18233);
  add(inv, -15, 'Market value change', 'Unrealized Gain', 41210, { status: 'Cleared' });
  add(inr, -25, 'BigBasket', 'Groceries', -342050);
  add(inr, -12, 'Airtel Postpaid', 'Phone', -79900);
  add(inr, -6, 'Salary credit', 'Income', 9500000, { status: 'Cleared' });

  // Linked transfers
  transfer(chk, sav, -38, 50000, 'Monthly savings');
  transfer(chk, cc, -22, 45000, 'Card payment');
  transfer(chk, car, -20, 38500, 'Loan payment');
  transfer(chk, cash, -5, 10000, 'ATM withdrawal');

  // Future-dated manual bills (cause a projected overdraft dip)
  add(chk, 8, 'County Property Tax', 'Taxes', -390000, { notes: 'Semi-annual installment' });
  add(chk, 12, 'GEICO', 'Insurance', -124000, { notes: '6-month auto premium' });

  // Schedules (past occurrences are auto-posted by the app on load)
  const firstOfMonth = today.slice(0, 8) + '01';
  const schedule = (fields) => ({
    id: uid(),
    name: '',
    notes: '',
    endDate: null,
    postFrom: null,
    skippedDates: [],
    modifiedOccurrences: {},
    appliedOccurrences: [],
    ...fields,
  });
  const salary = schedule({
    name: 'Paycheck',
    accountId: chk.id,
    payee: 'Acme Corp Payroll',
    category: 'Income',
    amountCents: 265000,
    frequency: 'Biweekly',
    startDate: d(-24),
  });
  const rent = schedule({
    name: 'Rent',
    accountId: chk.id,
    payee: 'Maple Court Apartments',
    category: 'Housing',
    amountCents: -165000,
    frequency: 'Monthly',
    startDate: addMonthsClamped(firstOfMonth, -1),
  });
  const gym = schedule({
    name: 'Gym',
    accountId: chk.id,
    payee: 'Peak Fitness',
    category: 'Health',
    amountCents: -4500,
    frequency: 'Monthly',
    startDate: d(-50),
  });
  const phone = schedule({
    name: 'Phone',
    accountId: chk.id,
    payee: 'T-Mobile',
    category: 'Phone',
    amountCents: -6800,
    frequency: 'Monthly',
    startDate: d(-40),
  });
  const streaming = schedule({
    name: 'Streaming',
    accountId: cc.id,
    payee: 'Netflix',
    category: 'Subscriptions',
    amountCents: -1549,
    frequency: 'Monthly',
    startDate: d(-45),
  });
  const coffee = schedule({
    name: 'Coffee fund',
    accountId: cash.id,
    payee: 'Coffee',
    category: 'Dining',
    amountCents: -450,
    frequency: 'Weekly',
    startDate: d(-6),
    endDate: d(40),
  });
  const sip = schedule({
    name: 'Mutual fund SIP',
    accountId: inr.id,
    payee: 'Axis Bluechip SIP',
    category: 'Investments',
    amountCents: -500000,
    frequency: 'Monthly',
    startDate: d(-20),
  });

  // Skip the next gym charge and bump the next phone bill.
  const nextGym = occurrenceDates(gym, d(1), d(60))[0];
  if (nextGym) gym.skippedDates = [nextGym];
  const nextPhone = occurrenceDates(phone, d(1), d(60))[0];
  if (nextPhone) phone.modifiedOccurrences = { [nextPhone]: { amountCents: -8235, notes: 'Includes roaming' } };

  // Pre-post older occurrences with realistic statuses; anything due in the last few days is
  // left for the app's auto-poster so you can see it work on load.
  const schedules = [salary, rent, gym, phone, streaming, coffee, sip];
  const accountById = new Map([chk, sav, cc, cash, inv, inr, car].map((a) => [a.id, a]));
  for (const s of schedules) {
    for (const date of occurrenceDates(s, s.startDate, d(-3))) {
      if (s.skippedDates.includes(date)) continue;
      const n = Math.round((Date.parse(date) - Date.parse(today)) / 86400000);
      add(accountById.get(s.accountId), n, s.payee, s.category, s.amountCents, {
        scheduleId: s.id,
        scheduleOccurrenceDate: date,
      });
      s.appliedOccurrences.push(date);
    }
  }

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      accounts: [chk, sav, cc, cash, inv, inr, car],
      transactions,
      schedules,
      currencies: BUILTIN_CURRENCIES,
      settings: { ...settings, showProjectedBalancesOnDashboard: true },
    },
  };
}
