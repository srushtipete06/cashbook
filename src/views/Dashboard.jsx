import { useMemo, useState } from 'react';
import { ArrowLeftRight, Banknote, CreditCard, Database, HandCoins, Landmark, PiggyBank, Plus, Repeat, TrendingUp, Wallet } from 'lucide-react';
import { Button, Card, EmptyState, Kbd, SectionTitle, Select, Toggle, cx } from '../components/ui.jsx';
import ProjectionChart from '../components/ProjectionChart.jsx';
import { formatCents } from '../lib/money.js';
import { addDays, formatDate, shortDate } from '../lib/dates.js';
import { ACCOUNT_TYPES, projectedForAccount } from '../lib/ledger.js';
import { saveSettings } from '../lib/store.js';
import { navigate, openModal, useLedger } from '../lib/hooks.js';
import { loadDemo } from '../lib/dataActions.js';

export const TYPE_ICONS = {
  Checking: Landmark,
  Savings: PiggyBank,
  Cash: Banknote,
  'Credit Card': CreditCard,
  Liability: HandCoins,
  Investment: TrendingUp,
};

export default function Dashboard() {
  const { accounts, balances, currencyByCode, settings, txIndex, schedules, today } = useLedger();
  const [typeFilter, setTypeFilter] = useState('All');
  const presentTypes = ACCOUNT_TYPES.filter((t) => accounts.some((a) => a.type === t));
  const filtered = typeFilter === 'All' ? accounts : accounts.filter((a) => a.type === typeFilter);

  const totals = useMemo(() => {
    const map = new Map();
    for (const a of filtered) {
      const b = balances[a.id];
      if (!b) continue;
      const t = map.get(a.currencyCode) || { current: 0, cleared: 0, ending: 0, count: 0 };
      t.current += b.current;
      t.cleared += b.cleared;
      t.ending += b.ending;
      t.count += 1;
      map.set(a.currencyCode, t);
    }
    return [...map.entries()];
  }, [filtered, balances]);

  const currencyCodes = totals.map(([c]) => c);
  const [chartCurrency, setChartCurrency] = useState('');
  const activeChartCurrency = currencyCodes.includes(chartCurrency) ? chartCurrency : currencyCodes[0];
  const chartAccounts = useMemo(
    () => filtered.filter((a) => a.currencyCode === activeChartCurrency),
    [filtered, activeChartCurrency]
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
    return items.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0)).slice(0, 12);
  }, [accounts, txIndex, schedules, today]);

  if (!accounts.length) {
    return (
      <Card>
        <EmptyState
          icon={Wallet}
          title="Welcome to Cashbook"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" onClick={() => openModal('account')}>
                <Plus size={15} /> Create your first account
              </Button>
              <Button onClick={loadDemo}>
                <Database size={15} /> Load demo data
              </Button>
            </div>
          }
        >
          A private checkbook register that lives only in this browser. No sign-up, no servers, works offline.
        </EmptyState>
      </Card>
    );
  }

  const showEnding = settings.showProjectedBalancesOnDashboard;

  return (
    <div className="space-y-6 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Accounts</h1>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => openModal('transaction', {})}>
            <Plus size={15} /> Transaction <Kbd>N</Kbd>
          </Button>
          <Button onClick={() => openModal('transfer', {})}>
            <ArrowLeftRight size={15} /> Transfer
          </Button>
          <Button onClick={() => openModal('account')}>
            <Plus size={15} /> Account
          </Button>
        </div>
      </div>

      {/* Totals by currency */}
      <section>
        <SectionTitle>Totals{typeFilter !== 'All' ? ` · ${typeFilter}` : ''}</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {totals.map(([code, t]) => {
            const cur = currencyByCode[code];
            return (
              <Card key={code} className="p-4">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                    {code} · {t.count} account{t.count === 1 ? '' : 's'}
                  </span>
                </div>
                <div className={cx('num mt-1 text-2xl font-semibold', t.current < 0 && 'text-neg')}>{formatCents(t.current, cur)}</div>
                <div className="mt-2 grid grid-cols-2 gap-2 border-t border-line pt-2 text-xs">
                  <div>
                    <div className="flex items-center gap-1 text-muted">
                      <span className="h-1.5 w-1.5 rounded-full bg-cleared" /> Cleared
                    </div>
                    <div className={cx('num font-medium', t.cleared < 0 && 'text-neg')}>{formatCents(t.cleared, cur)}</div>
                  </div>
                  <div>
                    <div className="text-muted">Ending ({settings.projectionWindowDays}d)</div>
                    <div className={cx('num font-medium', t.ending < 0 && 'text-neg')}>{formatCents(t.ending, cur)}</div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Filter pills + toggle */}
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Account type filter">
            {['All', ...presentTypes].map((t) => (
              <button
                key={t}
                role="tab"
                aria-selected={typeFilter === t}
                onClick={() => setTypeFilter(t)}
                className={cx(
                  'h-7 rounded-full border px-3 text-xs font-medium transition-colors',
                  typeFilter === t ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface text-muted hover:text-fg'
                )}
              >
                {t}
                <span className="ml-1 opacity-70">{t === 'All' ? accounts.length : accounts.filter((a) => a.type === t).length}</span>
              </button>
            ))}
          </div>
          <div className="w-full sm:w-80">
            <Toggle
              checked={showEnding}
              onChange={(v) => saveSettings({ showProjectedBalancesOnDashboard: v })}
              label="Show projected Ending balances"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((a) => {
            const b = balances[a.id];
            const cur = currencyByCode[a.currencyCode];
            const Icon = TYPE_ICONS[a.type] || Wallet;
            return (
              <button
                key={a.id}
                onClick={() => navigate(`/account/${a.id}`)}
                className="group rounded-lg border border-line bg-surface p-3.5 text-left transition-colors hover:border-line-strong hover:bg-surface-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="rounded-md border border-line bg-surface-2 p-1.5 text-muted group-hover:text-accent">
                      <Icon size={15} />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">{a.name}</div>
                      <div className="text-[11px] text-muted">
                        {a.type} · {a.currencyCode}
                      </div>
                    </div>
                  </div>
                  <div className={cx('num text-right text-base font-semibold', b.current < 0 && 'text-neg')}>{formatCents(b.current, cur)}</div>
                </div>
                <div className="mt-3 flex justify-between border-t border-line pt-2 text-xs">
                  <span className="text-muted">
                    Cleared <span className={cx('num ml-1 text-fg', b.cleared < 0 && 'text-neg')}>{formatCents(b.cleared, cur)}</span>
                  </span>
                  {showEnding && a.showProjectedInList && (
                    <span className="text-muted">
                      Ending{' '}
                      <span className={cx('num ml-1 font-medium', b.ending < 0 ? 'text-neg' : 'text-fg')}>{formatCents(b.ending, cur)}</span>
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {/* Projection */}
        <section>
          <SectionTitle
            right={
              currencyCodes.length > 1 && (
                <Select value={activeChartCurrency} onChange={(e) => setChartCurrency(e.target.value)} className="h-7 w-24 text-xs">
                  {currencyCodes.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </Select>
              )
            }
          >
            Projection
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
                title={`${typeFilter === 'All' ? 'All' : typeFilter} ${activeChartCurrency} accounts`}
              />
            ) : (
              <p className="text-sm text-muted">No accounts to project.</p>
            )}
          </Card>
        </section>

        {/* Upcoming */}
        <section>
          <SectionTitle
            right={
              <Button size="sm" variant="ghost" onClick={() => navigate('/schedules')}>
                <Repeat size={12} /> Schedules
              </Button>
            }
          >
            Next 14 days
          </SectionTitle>
          <Card className="divide-y divide-line">
            {upcoming.length === 0 && <p className="p-4 text-sm text-muted">Nothing scheduled in the next two weeks.</p>}
            {upcoming.map((u) => {
              const cur = currencyByCode[u.account.currencyCode];
              return (
                <button
                  key={u.id}
                  onClick={() =>
                    u.kind === 'scheduled'
                      ? openModal('occurrence', { scheduleId: u.scheduleId, date: u.date })
                      : openModal('transaction', { tx: u })
                  }
                  className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-surface-2"
                >
                  <span className="num w-14 shrink-0 text-xs text-muted">{shortDate(u.date)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 truncate font-medium">
                      {u.payee}
                      {u.kind === 'scheduled' && <Repeat size={11} className="text-muted" />}
                    </span>
                    <span className="block truncate text-xs text-muted">{u.account.name}</span>
                  </span>
                  <span className={cx('num text-sm', u.amountCents < 0 ? 'text-fg' : 'text-pos')}>{formatCents(u.amountCents, cur, { sign: true })}</span>
                </button>
              );
            })}
          </Card>
          <p className="mt-2 text-[11px] text-muted">As of {formatDate(today, settings.dateFormat)}</p>
        </section>
      </div>
    </div>
  );
}
