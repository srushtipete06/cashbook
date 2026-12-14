import { addDays, addMonthsClamped } from './dates.js';
import { BUILTIN_CURRENCIES } from './currencies.js';
import { BACKUP_FORMAT, BACKUP_VERSION } from './backup.js';
import { occurrenceDates } from './schedules.js';
import { uid } from './store.js';

/**
 * Builds a realistic Indian demo backup relative to `today`: seven accounts (rupees plus one USD),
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
  const chk = acc('HDFC Savings A/c', 'Savings', 'INR', 500000, 0);
  const sav = acc('Emergency Fund (Kotak)', 'Savings', 'INR', 25000000, 1);
  const cc = acc('ICICI Credit Card', 'Credit Card', 'INR', -1864000, 2);
  const cash = acc('Cash Wallet', 'Cash', 'INR', 450000, 3);
  const inv = acc('Zerodha Portfolio', 'Investment', 'INR', 31250000, 4);
  const usd = acc('Wise USD Account', 'Savings', 'USD', 124000, 5);
  const car = acc('Car Loan (HDFC)', 'Liability', 'INR', -38500000, 6);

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
      paymentMode:
        account.type === 'Cash'
          ? 'Cash'
          : account.type === 'Credit Card'
            ? 'Card'
            : /salary|rent|invest|emi|loan|transfer/i.test(category)
              ? 'Net banking'
              : account.type === 'Investment' || account.type === 'Liability'
                ? null
                : 'UPI',
      gstRate: /dining|food|electronic|phone|subscri|stream|bill/i.test(category) && amountCents < 0 ? 18 : null,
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

  // Main bank account history (amounts in paise: ₹2,345.60 = 234560)
  add(chk, -42, 'BigBasket', 'Groceries', -234560);
  add(chk, -40, 'BESCOM Electricity', 'Utilities', -187000);
  add(chk, -37, 'Indian Oil Petrol Pump', 'Fuel', -200000);
  add(chk, -33, 'Starbucks', 'Dining', -38000);
  add(chk, -33, 'Amazon.in', 'Shopping', -129900);
  add(chk, -29, 'DMart', 'Groceries', -345640);
  add(chk, -26, 'Airtel Xstream Fiber', 'Internet', -117800);
  add(chk, -23, 'Apollo Pharmacy', 'Health', -64000);
  add(chk, -19, 'Swiggy', 'Dining', -48600);
  const dmart = add(chk, -16, 'DMart', 'Split', -400000, {
    splits: [
      { category: 'Groceries', amountCents: -285000, memo: 'Monthly ration' },
      { category: 'Household', amountCents: -115000, memo: 'Cleaning supplies' },
    ],
  });
  dmart.notes = 'Split across groceries and household';
  add(chk, -13, 'UPI from Rahul', 'Reimbursement', 150000, { notes: 'Movie tickets share' });
  add(chk, -9, 'Myntra', 'Shopping', -189900);
  add(chk, -7, 'HP Petrol Pump', 'Fuel', -200000);
  add(chk, -4, 'Zepto', 'Groceries', -93200);
  add(chk, -2, 'Chaayos', 'Dining', -42000);
  add(chk, 0, 'Sabzi Mandi', 'Groceries', -34000);

  // Credit card
  add(cc, -35, 'IndiGo Airlines', 'Travel', -864000);
  add(cc, -27, 'Ola Cabs', 'Transport', -42000);
  add(cc, -18, 'Croma', 'Electronics', -1299900);
  add(cc, -8, 'Zomato', 'Dining', -75600);
  add(cc, -3, 'Spotify', 'Subscriptions', -11900);

  // Cash, investments, USD
  add(cash, -11, 'Chai stall', 'Dining', -12000);
  add(cash, -3, 'Auto rickshaw', 'Transport', -15000);
  add(inv, -30, 'Dividend — ITC', 'Investment Income', 182000);
  add(inv, -15, 'Market value change', 'Unrealized Gain', 2450000, { status: 'Cleared' });
  add(usd, -25, 'Upwork payment', 'Freelance', 85000, { status: 'Cleared' });
  add(usd, -12, 'Wise fee', 'Bank Charges', -1200);

  // Linked transfers
  transfer(chk, sav, -38, 1000000, 'Monthly savings');
  transfer(chk, cc, -22, 1500000, 'Card bill payment');
  transfer(chk, car, -20, 1245000, 'Car loan EMI');
  transfer(chk, cash, -5, 300000, 'ATM withdrawal');

  // Future-dated bills (cause a projected overdraft dip)
  add(chk, 8, 'LIC Premium', 'Insurance', -12500000, { notes: 'Annual life insurance premium' });
  add(chk, 12, 'Car insurance renewal', 'Insurance', -1450000, { notes: 'Comprehensive cover' });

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
    name: 'Salary',
    accountId: chk.id,
    payee: 'Acme Technologies Pvt Ltd',
    category: 'Income',
    amountCents: 7800000,
    frequency: 'Monthly',
    startDate: addMonthsClamped(firstOfMonth, -2),
  });
  const rent = schedule({
    name: 'Rent',
    accountId: chk.id,
    payee: 'Landlord — Mr. Sharma',
    category: 'Housing',
    amountCents: -2200000,
    frequency: 'Monthly',
    startDate: addDays(addMonthsClamped(firstOfMonth, -2), 4),
  });
  const gym = schedule({
    name: 'Gym',
    accountId: chk.id,
    payee: 'Cult.fit',
    category: 'Health',
    amountCents: -150000,
    frequency: 'Monthly',
    startDate: d(-50),
  });
  const phone = schedule({
    name: 'Mobile recharge',
    accountId: chk.id,
    payee: 'Jio Prepaid',
    category: 'Phone',
    amountCents: -34900,
    frequency: 'Monthly',
    startDate: d(-40),
  });
  const streaming = schedule({
    name: 'Streaming',
    accountId: cc.id,
    payee: 'Netflix',
    category: 'Subscriptions',
    amountCents: -19900,
    frequency: 'Monthly',
    startDate: d(-45),
  });
  const coffee = schedule({
    name: 'Milk',
    accountId: cash.id,
    payee: 'Doodhwala',
    category: 'Groceries',
    amountCents: -42000,
    frequency: 'Weekly',
    startDate: d(-6),
    endDate: d(40),
  });
  const sip = schedule({
    name: 'Mutual fund SIP',
    accountId: chk.id,
    payee: 'Axis Bluechip Fund SIP',
    category: 'Investments',
    amountCents: -500000,
    frequency: 'Monthly',
    startDate: addDays(addMonthsClamped(firstOfMonth, -2), 9),
  });

  // Skip the next gym charge and bump the next mobile recharge.
  const nextGym = occurrenceDates(gym, d(1), d(60))[0];
  if (nextGym) gym.skippedDates = [nextGym];
  const nextPhone = occurrenceDates(phone, d(1), d(60))[0];
  if (nextPhone) phone.modifiedOccurrences = { [nextPhone]: { amountCents: -39900, notes: 'Plan price increased' } };

  // Pre-post older occurrences with realistic statuses; anything due in the last few days is
  // left for the app's auto-poster so you can see it work on load.
  const schedules = [salary, rent, gym, phone, streaming, coffee, sip];
  const accountById = new Map([chk, sav, cc, cash, inv, usd, car].map((a) => [a.id, a]));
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

  // Monthly budgets and an udhaar khata with three people.
  const budgets = [
    { id: uid(), category: '', limitCents: 6000000, createdAt: new Date().toISOString() },
    { id: uid(), category: 'Dining', limitCents: 800000, createdAt: new Date().toISOString() },
    { id: uid(), category: 'Groceries', limitCents: 1200000, createdAt: new Date().toISOString() },
    { id: uid(), category: 'Shopping', limitCents: 500000, createdAt: new Date().toISOString() },
  ];
  const person = (name, phone, notes = '') => ({ id: uid(), name, phone, notes, createdAt: new Date().toISOString() });
  const rahul = person('Rahul Patil', '9876543210', 'College friend');
  const kirana = person('Sharma Kirana Store', '9822012345', 'Monthly ration on credit');
  const priya = person('Priya (sister)', '');
  const k = (party, n, amountCents, notes, paymentMode = 'UPI') => ({
    id: uid(),
    partyId: party.id,
    date: d(n),
    amountCents,
    notes,
    paymentMode,
    txId: null,
    createdAt: new Date(Date.now() + n * 1000).toISOString(),
  });
  const khata = [
    k(rahul, -40, 500000, 'Lent for bike repair'),
    k(rahul, -12, -200000, 'Paid back part'),
    k(rahul, -3, 85000, 'Movie + dinner, his share'),
    k(kirana, -25, -320000, 'Ration on credit', 'Cash'),
    k(kirana, -5, 320000, 'Cleared last month', 'Cash'),
    k(kirana, -2, -145000, 'Atta, dal, oil', 'Cash'),
    k(priya, -18, -1000000, 'Borrowed for laptop'),
  ];

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      accounts: [chk, sav, cc, cash, inv, usd, car],
      transactions,
      schedules,
      currencies: BUILTIN_CURRENCIES,
      settings: { ...settings, showProjectedBalancesOnDashboard: true },
      budgets,
      parties: [rahul, kirana, priya],
      khata,
    },
  };
}
