import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CalendarClock, CircleCheck, ChevronRight, Database, HandCoins, Landmark, Plus, Repeat, Target, Wallet } from 'lucide-react';
import { Button, Card, CategoryAvatar, EmptyState, SectionTitle, Select, Toggle, cx } from '../components/ui.jsx';
import ProjectionChart from '../components/ProjectionChart.jsx';
import { formatCents } from '../lib/money.js';
import { addDays, formatDate, shortDate } from '../lib/dates.js';
import { ACCOUNT_TYPES, projectedForAccount, projectionSeries } from '../lib/ledger.js';
import { categoryLook } from '../lib/categories.js';
import { saveSettings } from '../lib/store.js';
import { navigate, openModal, useLedger } from '../lib/hooks.js';
import { loadDemo } from '../lib/dataActions.js';
import { budgetUsage, buildReport, khataBalances, khataTotals } from '../lib/reports.js';
import { BudgetRow } from './Budgets.jsx';
import Onboarding, { onboardingPending } from './Onboarding.jsx';

/** Emoji + rupee-note colour for each kind of account. */
export const TYPE_LOOK = {
  Checking: { emoji: '🏦', color: 'note-50' },
  Savings: { emoji: '🐷', color: 'note-20' },
  Cash: { emoji: '💵', color: 'note-200' },
  'Credit Card': { emoji: '💳', color: 'note-2000' },
  Liability: { emoji: '🧾', color: 'note-500' },
  Investment: { emoji: '📈', color: 'note-100' },
};

const LIQUID = new Set(['Checking', 'Savings', 'Cash']);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function TypeBadge({ type, size = 'md' }) {
  const look = TYPE_LOOK[type] || { emoji: '👛', color: 'note-100' };
  return (
    <span
      aria-hidden="true"
      className={cx('inline-flex shrink-0 items-center justify-center rounded-xl', size === 'sm' ? 'h-7 w-7 text-sm' : 'h-10 w-10 text-lg')}
      style={{ background: `color-mix(in srgb, var(--${look.color}) 26%, transparent)` }}
    >
      {look.emoji}
    </span>
  );
}

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Up late?';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function Dashboard() {
  const { accounts: allAccounts, balances, currencyByCode, settings, txIndex, schedules, today, transactions, budgets, parties, khata } = useLedger();
  const [showArchived, setShowArchived] = useState(false);
  const [, rerender] = useState(0);
  const onboarding = onboardingPending(); // stays on through the PIN step, after the first account exists
  // Archived accounts ("closed books") stay out of totals and lists.
  const accounts = useMemo(() => allAccounts.filter((a) => !a.archived), [allAccounts]);
  const archived = allAccounts.filter((a) => a.archived);
  const [typeFilter, setTypeFilter] = useState('All');
  const [chartCurrency, setChartCurrency] = useState('');

  // The home card uses the default currency (rupees) when there are accounts in it.
  const heroCode = accounts.some((a) => a.currencyCode === settings.defaultCurrencyCode)
    ? settings.defaultCurrencyCode
    : accounts[0]?.currencyCode;
  const heroCur = currencyByCode[heroCode];

  const hero = useMemo(() => {
    const inCur = accounts.filter((a) => a.currencyCode === heroCode);
    const liquid = inCur.filter((a) => LIQUID.has(a.type));
    const base = liquid.length ? liquid : inCur;
    const sum = (list, key) => list.reduce((t, a) => t + (balances[a.id]?.[key] || 0), 0);
    const owe = inCur.filter((a) => a.type === 'Credit Card' || a.type === 'Liability');
    const invested = inCur.filter((a) => a.type === 'Investment');

    // Earliest day any spending account goes below zero within the projection window.
    let dip = null;
    for (const a of liquid) {
      const series = projectionSeries([a], txIndex, schedules, today, settings.projectionWindowDays);
      const p = series.find((pt) => pt.balanceCents < 0);
      if (p && (!dip || p.date < dip.date)) dip = { ...p, account: a, lowest: Math.min(...series.map((x) => x.balanceCents)) };
    }
    return {
      inHand: sum(base, 'current'),
      cleared: sum(base, 'cleared'),
      ending: sum(base, 'ending'),
      owe: -sum(owe, 'current'),
      hasOwe: owe.length > 0,
      invested: sum(invested, 'current'),
      hasInvested: invested.length > 0,
      dip,
    };
  }, [accounts, heroCode, balances, txIndex, schedules, today, settings.projectionWindowDays]);

  // Spending this month vs the same days last month, by category.
  const spending = useMemo(() => {
    const ids = new Set(accounts.filter((a) => a.currencyCode === heroCode).map((a) => a.id));
    const month = today.slice(0, 7);
    const lastMonthDate = addDays(month + '-01', -1);
    const lastMonth = lastMonthDate.slice(0, 7);
    const dayCut = today.slice(8);
    const byCat = new Map();
    let total = 0;
    let lastTotal = 0;
    for (const t of transactions) {
      if (!ids.has(t.accountId) || t.linkedTransferId || t.amountCents >= 0) continue;
      if (t.date.startsWith(month) && t.date <= today) {
        const parts = t.splits?.length ? t.splits : [{ category: t.category, amountCents: t.amountCents }];
        for (const p of parts) {
          if (p.amountCents >= 0) continue;
          const c = p.category || 'Other';
          byCat.set(c, (byCat.get(c) || 0) - p.amountCents);
          total -= p.amountCents;
        }
      } else if (t.date.startsWith(lastMonth) && t.date.slice(8) <= dayCut) {
        lastTotal -= t.amountCents;
      }
    }
    const rows = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
    return { rows: rows.slice(0, 6), more: rows.length - 6, total, lastTotal, monthName: MONTHS[Number(month.slice(5)) - 1] };
  }, [transactions, accounts, heroCode, today]);

  const presentTypes = ACCOUNT_TYPES.filter((t) => accounts.some((a) => a.type === t));
  const filtered = typeFilter === 'All' ? accounts : accounts.filter((a) => a.type === typeFilter);
  const currencyCodes = [...new Set(accounts.map((a) => a.currencyCode))];
  const activeChartCurrency = currencyCodes.includes(chartCurrency) ? chartCurrency : heroCode;
  const chartAccounts = useMemo(
    () => accounts.filter((a) => a.currencyCode === activeChartCurrency && LIQUID.has(a.type)),
    [accounts, activeChartCurrency]
  );

  const upcoming = useMemo(() => {
    const end = addDays(today, 14);
    const items = [];
    for (const a of accounts) {
      for (const t of txIndex.get(a.id) || []) {
        if (t.date > today && t.date <= end) items.push({ ...t, account: a, kind: 'future' });
      }
      for (const p of projectedForAccount(schedules, a.id, today, 14)) items.push({ ...p, account: a, kind: 'scheduled' });
    }
    return items.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0)).slice(0, 8);
  }, [accounts, txIndex, schedules, today]);

  const budgetRows = useMemo(() => {
    const ids = new Set(accounts.filter((a) => a.currencyCode === settings.defaultCurrencyCode).map((a) => a.id));
    return budgetUsage(budgets, transactions, ids, today).slice(0, 3);
  }, [budgets, transactions, accounts, settings.defaultCurrencyCode, today]);
  // This month's cash in and out, for the hero card.
  const monthFlow = useMemo(() => {
    const ids = new Set(accounts.filter((a) => a.currencyCode === heroCode).map((a) => a.id));
    return buildReport(transactions, ids, `${today.slice(0, 7)}-01`, today);
  }, [transactions, accounts, heroCode, today]);

  const udhaar = useMemo(() => khataTotals(khataBalances(parties, khata)), [parties, khata]);

  const otherCurrencies = useMemo(() => {
    const map = new Map();
    for (const a of accounts) {
      if (a.currencyCode === heroCode) continue;
      map.set(a.currencyCode, (map.get(a.currencyCode) || 0) + (balances[a.id]?.current || 0));
    }
    return [...map.entries()];
  }, [accounts, balances, heroCode]);

  if (!allAccounts.length || onboarding) {
    return (
      // Full screen, above the app's header and tabs, like the design.
      <div className="fixed inset-0 z-40 overflow-y-auto bg-bg px-4 pb-[env(safe-area-inset-bottom)] pt-[calc(1rem+env(safe-area-inset-top))]">
        <Onboarding onDone={() => rerender((n) => n + 1)} />
      </div>
    );
  }

  const quick = [
    { Icon: ArrowDownLeft, label: 'Cash in', hint: 'Money received', tone: 'pos', onClick: () => openModal('transaction', { initialKind: 'deposit' }) },
    { Icon: ArrowUpRight, label: 'Cash out', hint: 'Money spent', tone: 'neg', onClick: () => openModal('transaction', { initialKind: 'withdrawal' }) },
    { Icon: ArrowLeftRight, label: 'Move', hint: 'Between accounts', tone: 'accent', onClick: () => openModal('transfer', {}) },
    { Icon: HandCoins, label: 'Udhaar', hint: 'Lent or borrowed', tone: 'warn', onClick: () => navigate('/khata') },
  ];

  // First-week checklist (design: "Home · first day"), until a few entries exist.
  const checklist = [
    { done: true, Icon: Landmark, color: 'note-50', title: 'Add your first account', sub: 'Done', onClick: null },
    {
      done: accounts.some((a) => a.type === 'Cash'),
      Icon: Wallet,
      color: 'note-20',
      title: 'Add your cash wallet',
      sub: 'Cash you carry',
      onClick: () => openModal('account', { presetType: 'Cash' }),
    },
    { done: budgets.length > 0, Icon: Target, color: 'note-100', title: 'Set a monthly budget', sub: 'Get warned before you overspend', onClick: () => openModal('budget', { category: '' }) },
    { done: schedules.length > 0, Icon: Repeat, color: 'note-200', title: 'Add rent or salary', sub: 'So your balance looks ahead', onClick: () => openModal('schedule', {}) },
  ];
  const showChecklist = transactions.length < 10 && checklist.some((c) => !c.done);

  const diff = spending.total - spending.lastTotal;
  const maxCat = spending.rows[0]?.[1] || 1;

  return (
    <div className="space-y-6 pb-24">
      <p className="font-display text-2xl font-semibold leading-tight">{greeting()} 👋</p>

      {/* The banknote: how much money you have, and whether upcoming bills are covered. */}
      <section className="note-card rounded-3xl p-5 sm:p-7" aria-label="Your money">
        <span className="note-watermark">₹</span>
        <div className="relative">
          <p className="text-sm text-white/85">In hand now</p>
          <p className="num font-display text-[2.6rem] font-bold leading-none sm:text-6xl">{formatCents(hero.inHand, heroCur)}</p>
          <div className="mt-4 flex flex-wrap gap-2 text-sm">
            <span className="rounded-full bg-white/15 px-3 py-1">
              Bank confirmed <strong className="num">{formatCents(hero.cleared, heroCur)}</strong>
            </span>
            <span className="rounded-full bg-white/15 px-3 py-1">
              After bills in next {settings.projectionWindowDays} days <strong className="num">{formatCents(hero.ending, heroCur)}</strong>
            </span>
          </div>
          <p className="mt-4 max-w-xl text-sm">
            {hero.dip ? (
              <>
                ⚠️ Heads up: <strong>{hero.dip.account.name}</strong> drops below ₹0 on{' '}
                <strong>{formatDate(hero.dip.date, settings.dateFormat)}</strong> (lowest {formatCents(hero.dip.lowest, heroCur)}). Move some money in
                before then.
              </>
            ) : (
              <>✅ Your upcoming bills are covered for the next {settings.projectionWindowDays} days.</>
            )}
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-white/12 px-3 py-2.5">
              <p className="flex items-center gap-1 text-xs text-white/85">
                <ArrowDownLeft size={13} /> Cash in · {MONTHS[Number(today.slice(5, 7)) - 1].slice(0, 3)}
              </p>
              <p className="num font-display text-xl font-bold leading-tight">{formatCents(monthFlow.cashIn, heroCur)}</p>
            </div>
            <div className="rounded-2xl bg-white/12 px-3 py-2.5">
              <p className="flex items-center gap-1 text-xs text-white/85">
                <ArrowUpRight size={13} /> Cash out · {MONTHS[Number(today.slice(5, 7)) - 1].slice(0, 3)}
              </p>
              <p className="num font-display text-xl font-bold leading-tight">{formatCents(monthFlow.cashOut, heroCur)}</p>
            </div>
          </div>
          {(hero.hasOwe || hero.hasInvested || otherCurrencies.length > 0) && (
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 border-t border-white/20 pt-3 text-sm text-white/90">
              {hero.hasOwe && (
                <span>
                  You owe <strong className="num">{formatCents(hero.owe, heroCur)}</strong>
                </span>
              )}
              {hero.hasInvested && (
                <span>
                  Invested <strong className="num">{formatCents(hero.invested, heroCur)}</strong>
                </span>
              )}
              {otherCurrencies.map(([code, cents]) => (
                <span key={code}>
                  {code} accounts <strong className="num">{formatCents(cents, currencyByCode[code])}</strong>
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Quick actions */}
      <section className="grid grid-cols-4 gap-2 sm:gap-3" aria-label="Quick add">
        {quick.map((q) => (
          <button
            key={q.label}
            onClick={q.onClick}
            className="group flex flex-col items-center gap-1.5 rounded-2xl border border-line bg-surface px-1 py-3 text-center transition-transform active:scale-95 sm:flex-row sm:gap-3 sm:px-4 sm:text-left"
          >
            <span
              className="flex h-11 w-11 items-center justify-center rounded-2xl transition-transform group-hover:-rotate-6"
              style={{ background: `color-mix(in srgb, var(--c-${q.tone}) 14%, transparent)`, color: `var(--c-${q.tone})` }}
            >
              <q.Icon size={21} strokeWidth={2.3} />
            </span>
            <span>
              <span className="block text-xs font-semibold sm:text-sm">{q.label}</span>
              <span className="hidden text-xs text-muted sm:block">{q.hint}</span>
            </span>
          </button>
        ))}
      </section>

      {showChecklist && (
        <section aria-label="Getting started">
          <SectionTitle right={<span className="num text-xs font-semibold text-muted">{checklist.filter((c) => c.done).length} of {checklist.length}</span>}>
            Getting started
          </SectionTitle>
          <Card className="divide-y divide-line overflow-hidden">
            {checklist.map((c) => (
              <button
                key={c.title}
                disabled={c.done}
                onClick={c.onClick || undefined}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-2 disabled:hover:bg-transparent"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ background: `color-mix(in srgb, var(--${c.color}) 24%, transparent)` }}>
                  <c.Icon size={17} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cx('block text-sm font-semibold', c.done && 'text-muted line-through')}>{c.title}</span>
                  <span className="block text-xs text-muted">{c.done ? 'Done' : c.sub}</span>
                </span>
                {c.done ? <CircleCheck size={20} className="text-pos" /> : <ChevronRight size={18} className="text-muted" />}
              </button>
            ))}
          </Card>
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {/* Accounts */}
        <section className="min-w-0">
          <SectionTitle
            right={
              <Button size="sm" variant="ghost" onClick={() => openModal('account')}>
                <Plus size={13} /> Account
              </Button>
            }
          >
            Your accounts
          </SectionTitle>
          {presentTypes.length > 1 && (
            <div className="mb-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by account type">
              {['All', ...presentTypes].map((t) => (
                <button
                  key={t}
                  role="tab"
                  aria-selected={typeFilter === t}
                  onClick={() => setTypeFilter(t)}
                  className={cx(
                    'h-8 rounded-full border px-3 text-xs font-medium transition-colors',
                    typeFilter === t ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface text-muted hover:text-fg'
                  )}
                >
                  {t === 'All' ? 'All' : `${TYPE_LOOK[t]?.emoji || ''} ${t}`}
                </button>
              ))}
            </div>
          )}
          <div className="space-y-2">
            {filtered.map((a) => {
              const b = balances[a.id];
              const cur = currencyByCode[a.currencyCode];
              const showEnding = settings.showProjectedBalancesOnDashboard && a.showProjectedInList && b.ending !== b.current;
              return (
                <button
                  key={a.id}
                  onClick={() => navigate(`/account/${a.id}`)}
                  className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-3 text-left transition-colors hover:border-line-strong"
                >
                  <TypeBadge type={a.type} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{a.name}</span>
                    <span className="block text-xs text-muted">
                      {a.type}
                      {b.current !== b.cleared && <> · bank shows {formatCents(b.cleared, cur)}</>}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className={cx('num block font-display text-lg font-semibold leading-tight', b.current < 0 && 'text-neg')}>
                      {formatCents(b.current, cur)}
                    </span>
                    {showEnding && (
                      <span className={cx('num block text-xs', b.ending < 0 ? 'text-neg' : 'text-muted')}>
                        {formatCents(b.ending, cur)} after bills
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          {archived.length > 0 && (
            <div className="mt-3">
              <button className="text-xs font-medium text-muted hover:text-fg" onClick={() => setShowArchived((v) => !v)}>
                📦 Archived ({archived.length}) {showArchived ? '▴' : '▾'}
              </button>
              {showArchived && (
                <div className="mt-2 space-y-1.5">
                  {archived.map((a) => (
                    <button
                      key={a.id}
                      onClick={() => navigate(`/account/${a.id}`)}
                      className="flex w-full items-center gap-3 rounded-xl border border-dashed border-line bg-surface px-3 py-2 text-left text-sm opacity-80 hover:opacity-100"
                    >
                      <TypeBadge type={a.type} size="sm" />
                      <span className="min-w-0 flex-1 truncate">{a.name}</span>
                      <span className="num text-xs text-muted">{formatCents(balances[a.id]?.current || 0, currencyByCode[a.currencyCode])}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <div className="mt-3">
            <Toggle
              checked={settings.showProjectedBalancesOnDashboard}
              onChange={(v) => saveSettings({ showProjectedBalancesOnDashboard: v })}
              label="Show balance after upcoming bills"
            />
          </div>
        </section>

        {/* Spending this month */}
        <section className="min-w-0">
          <SectionTitle>Spent in {spending.monthName}</SectionTitle>
          <Card className="p-4">
            <p className="num font-display text-3xl font-semibold leading-none">{formatCents(spending.total, heroCur)}</p>
            {spending.lastTotal > 0 && (
              <p className={cx('mt-1 text-sm', diff > 0 ? 'text-neg' : 'text-pos')}>
                {diff > 0 ? '▲' : '▼'} {formatCents(Math.abs(diff), heroCur)} {diff > 0 ? 'more' : 'less'} than this point last month
              </p>
            )}
            {spending.rows.length === 0 ? (
              <p className="mt-3 text-sm text-muted">Nothing spent yet this month. Tap 💸 Spent to add your first expense.</p>
            ) : (
              <ul className="mt-4 space-y-3">
                {spending.rows.map(([cat, cents]) => {
                  const look = categoryLook(cat);
                  return (
                    <li key={cat}>
                      <div className="flex items-center gap-2 text-sm">
                        <span aria-hidden="true">{look.emoji}</span>
                        <span className="min-w-0 flex-1 truncate">{cat}</span>
                        <span className="num font-medium">{formatCents(cents, heroCur)}</span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-2">
                        <div className="h-full rounded-full" style={{ width: `${Math.max(4, (cents / maxCat) * 100)}%`, background: `var(--${look.color})` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {spending.more > 0 && <p className="mt-3 text-xs text-muted">+ {spending.more} smaller categories</p>}
          </Card>
        </section>
      </div>

      {/* Budgets and udhaar */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="min-w-0">
          <SectionTitle
            right={
              <Button size="sm" variant="ghost" onClick={() => navigate('/budgets')}>
                {budgets.length ? 'All budgets' : 'Set one'}
              </Button>
            }
          >
            Budgets this month
          </SectionTitle>
          <Card className="divide-y divide-line overflow-hidden">
            {budgetRows.length ? (
              budgetRows.map((u) => <BudgetRow key={u.budget.id} u={u} currency={heroCur} isCurrent compact />)
            ) : (
              <button onClick={() => openModal('budget', { category: '' })} className="flex w-full items-center gap-3 p-4 text-left text-sm hover:bg-surface-2">
                <span className="text-2xl" aria-hidden="true">🎯</span>
                <span>
                  <span className="block font-semibold">Set a monthly spending limit</span>
                  <span className="block text-xs text-muted">Get a warning at 80% and when you go over.</span>
                </span>
              </button>
            )}
          </Card>
        </section>
        <section className="min-w-0">
          <SectionTitle
            right={
              <Button size="sm" variant="ghost" onClick={() => navigate('/khata')}>
                Open khata
              </Button>
            }
          >
            Udhaar
          </SectionTitle>
          <button onClick={() => navigate('/khata')} className="grid w-full grid-cols-2 gap-2 text-left">
            <Card className="p-3">
              <span className="block text-xs text-muted">You will get</span>
              <span className="num block font-display text-xl font-semibold text-pos">{formatCents(udhaar.get, heroCur)}</span>
            </Card>
            <Card className="p-3">
              <span className="block text-xs text-muted">You will give</span>
              <span className="num block font-display text-xl font-semibold text-neg">{formatCents(udhaar.give, heroCur)}</span>
            </Card>
          </button>
          {parties.length === 0 && <p className="mt-2 text-xs text-muted">Track money lent to friends and shops, and send WhatsApp reminders.</p>}
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {/* Projection */}
        <section className="min-w-0">
          <SectionTitle
            right={
              currencyCodes.length > 1 && (
                <Select value={activeChartCurrency} onChange={(e) => setChartCurrency(e.target.value)} className="h-8 w-24 text-xs">
                  {currencyCodes.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </Select>
              )
            }
          >
            Where your balance is heading
          </SectionTitle>
          <Card className="p-4">
            {chartAccounts.length ? (
              <ProjectionChart
                accounts={chartAccounts}
                txIndex={txIndex}
                schedules={schedules}
                today={today}
                currency={currencyByCode[activeChartCurrency]}
                dateFormat={settings.dateFormat}
                title="Bank, savings and cash together"
              />
            ) : (
              <p className="text-sm text-muted">Add a bank, savings or cash account to see this.</p>
            )}
          </Card>
        </section>

        {/* Upcoming */}
        <section className="min-w-0">
          <SectionTitle
            right={
              <Button size="sm" variant="ghost" onClick={() => navigate('/schedules')}>
                <Repeat size={12} /> All repeating
              </Button>
            }
          >
            Coming up
          </SectionTitle>
          <Card className="divide-y divide-line overflow-hidden">
            {upcoming.length === 0 && (
              <EmptyState icon={CalendarClock} title="Nothing due in the next two weeks">
                Add rent, salary or a SIP as a repeating entry and it shows up here.
              </EmptyState>
            )}
            {upcoming.map((u) => {
              const cur = currencyByCode[u.account.currencyCode];
              return (
                <button
                  key={u.id}
                  onClick={() =>
                    u.kind === 'scheduled' ? openModal('occurrence', { scheduleId: u.scheduleId, date: u.date }) : openModal('transaction', { tx: u })
                  }
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-surface-2"
                >
                  <CategoryAvatar category={u.category} payee={u.payee} amountCents={u.amountCents} isTransfer={Boolean(u.linkedTransferId)} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{u.payee}</span>
                    <span className="block truncate text-xs text-muted">
                      {shortDate(u.date)} from {u.account.name}
                    </span>
                  </span>
                  <span className={cx('num text-sm font-medium', u.amountCents > 0 && 'text-pos')}>{formatCents(u.amountCents, cur, { sign: true })}</span>
                </button>
              );
            })}
          </Card>
        </section>
      </div>
    </div>
  );
}
