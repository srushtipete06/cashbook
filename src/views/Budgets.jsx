import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, CircleCheck, Plus, Target, TriangleAlert, OctagonAlert } from 'lucide-react';
import { Button, Card, EmptyState, SectionTitle, Toggle, cx } from '../components/ui.jsx';
import { formatCents } from '../lib/money.js';
import { categoryLook } from '../lib/categories.js';
import { OVERALL, budgetUsage, buildReport, monthLabel } from '../lib/reports.js';
import { daysInMonth } from '../lib/dates.js';
import { saveSettings } from '../lib/store.js';
import { openModal, useLedger } from '../lib/hooks.js';

function shiftMonth(ym, n) {
  let y = Number(ym.slice(0, 4));
  let m = Number(ym.slice(5, 7)) + n;
  while (m < 1) {
    m += 12;
    y--;
  }
  while (m > 12) {
    m -= 12;
    y++;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}

const STATE = {
  ok: { bar: 'bg-accent', text: 'text-muted', Icon: CircleCheck, label: 'On track' },
  near: { bar: 'bg-warn', text: 'text-warn', Icon: TriangleAlert, label: 'Close to limit' },
  over: { bar: 'bg-neg', text: 'text-neg', Icon: OctagonAlert, label: 'Over budget' },
};

/** One budget's progress; also used on the home screen. */
export function BudgetRow({ u, currency, isCurrent, compact = false }) {
  const b = u.budget;
  const look = b.category === OVERALL ? { emoji: '🎯' } : categoryLook(b.category);
  const st = STATE[u.state];
  return (
    <button onClick={() => openModal('budget', { budget: b })} className="block w-full px-4 py-3 text-left hover:bg-surface-2">
      <div className="flex items-center gap-2 text-sm">
        <span aria-hidden="true">{look.emoji}</span>
        <span className="min-w-0 flex-1 truncate font-medium">{b.category || 'All spending'}</span>
        <span className="num">
          <strong>{formatCents(u.spent, currency)}</strong> <span className="text-muted">/ {formatCents(b.limitCents, currency)}</span>
        </span>
      </div>
      <div
        className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-surface-2"
        role="progressbar"
        aria-valuenow={u.pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${b.category || 'All spending'} ${u.pct}% used`}
      >
        <div className={cx('h-full rounded-full transition-all', st.bar)} style={{ width: `${Math.min(100, Math.max(2, u.pct))}%` }} />
      </div>
      <div className={cx('mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs', st.text)}>
        <span className="inline-flex items-center gap-1 font-medium">
          <st.Icon size={12} /> {st.label} · {u.pct}%
        </span>
        {!compact && (
          <span className="text-muted">
            {u.left >= 0 ? `${formatCents(u.left, currency)} left` : `${formatCents(-u.left, currency)} over`}
            {isCurrent && u.left > 0 && ` · ${formatCents(u.perDayLeft, currency)}/day for the rest of the month`}
            {isCurrent && u.pace > b.limitCents && u.state !== 'over' && ` · at this pace ${formatCents(u.pace, currency)} by month end`}
          </span>
        )}
      </div>
    </button>
  );
}

export default function Budgets() {
  const { budgets, transactions, accounts, currencyByCode, settings, today } = useLedger();
  const [ym, setYm] = useState(today.slice(0, 7));
  const currency = currencyByCode[settings.defaultCurrencyCode] || { code: 'INR', symbol: '₹', decimals: 2 };
  const ids = useMemo(() => new Set(accounts.filter((a) => a.currencyCode === settings.defaultCurrencyCode).map((a) => a.id)), [accounts, settings.defaultCurrencyCode]);
  const isCurrent = ym === today.slice(0, 7);
  const usage = useMemo(() => budgetUsage(budgets, transactions, ids, today, ym), [budgets, transactions, ids, today, ym]);
  const unbudgeted = useMemo(() => {
    const end = `${ym}-${String(daysInMonth(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)))).padStart(2, '0')}`;
    const r = buildReport(transactions, ids, `${ym}-01`, end < today ? end : today);
    const has = new Set(budgets.map((b) => b.category.toLowerCase()));
    return r.outByCat.filter(([c]) => !has.has(c.toLowerCase())).slice(0, 6);
  }, [transactions, ids, ym, today, budgets]);

  const totalLimit = usage.filter((u) => u.budget.category !== OVERALL).reduce((s, u) => s + u.budget.limitCents, 0);
  const totalSpent = usage.filter((u) => u.budget.category !== OVERALL).reduce((s, u) => s + u.spent, 0);
  const counts = { over: usage.filter((u) => u.state === 'over').length, near: usage.filter((u) => u.state === 'near').length };

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-24">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto font-display text-2xl font-semibold">Budgets</h1>
        <div className="flex items-center gap-1 rounded-full border border-line bg-surface p-0.5">
          <button className="rounded-full p-1.5 text-muted hover:bg-surface-2 hover:text-fg" onClick={() => setYm(shiftMonth(ym, -1))} aria-label="Previous month">
            <ChevronLeft size={15} />
          </button>
          <span className="w-16 text-center text-sm font-medium">{monthLabel(ym)}</span>
          <button
            className="rounded-full p-1.5 text-muted hover:bg-surface-2 hover:text-fg disabled:opacity-30"
            onClick={() => setYm(shiftMonth(ym, 1))}
            disabled={isCurrent}
            aria-label="Next month"
          >
            <ChevronRight size={15} />
          </button>
        </div>
        <Button variant="primary" size="sm" onClick={() => openModal('budget', {})}>
          <Plus size={13} /> Budget
        </Button>
      </div>

      {budgets.length === 0 ? (
        <Card>
          <EmptyState
            icon={Target}
            title="Give every rupee a job"
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="primary" onClick={() => openModal('budget', { category: '' })}>
                  🎯 Monthly spending limit
                </Button>
                <Button onClick={() => openModal('budget', {})}>🏷️ Budget a category</Button>
              </div>
            }
          >
            Set a monthly limit for all spending or for categories like food or shopping. You get a warning at 80% and when you go over.
          </EmptyState>
        </Card>
      ) : (
        <>
          {(counts.over > 0 || counts.near > 0) && isCurrent && (
            <div className={cx('flex items-start gap-2 rounded-xl border p-3 text-sm', counts.over ? 'border-neg bg-neg/8' : 'border-warn bg-warn/8')}>
              {counts.over ? <OctagonAlert size={16} className="mt-0.5 shrink-0 text-neg" /> : <TriangleAlert size={16} className="mt-0.5 shrink-0 text-warn" />}
              <span>
                {counts.over > 0 && <strong>{counts.over} over budget. </strong>}
                {counts.near > 0 && <>{counts.near} close to the limit. </>}
                Slow down on these for the rest of {monthLabel(ym).split(' ')[0]}.
              </span>
            </div>
          )}
          <Card className="divide-y divide-line overflow-hidden">
            {usage.map((u) => (
              <BudgetRow key={u.budget.id} u={u} currency={currency} isCurrent={isCurrent} />
            ))}
          </Card>
          {totalLimit > 0 && (
            <p className="text-xs text-muted">
              Category budgets add up to <span className="num font-medium text-fg">{formatCents(totalLimit, currency)}</span>; spent{' '}
              <span className="num font-medium text-fg">{formatCents(totalSpent, currency)}</span> of it.
            </p>
          )}
        </>
      )}

      {unbudgeted.length > 0 && (
        <section>
          <SectionTitle>Spent without a budget</SectionTitle>
          <Card className="divide-y divide-line overflow-hidden">
            {unbudgeted.map(([c, cents]) => (
              <div key={c} className="flex items-center gap-2 px-4 py-2.5 text-sm">
                <span aria-hidden="true">{categoryLook(c).emoji}</span>
                <span className="min-w-0 flex-1 truncate">{c}</span>
                <span className="num">{formatCents(cents, currency)}</span>
                <Button size="sm" variant="ghost" onClick={() => openModal('budget', { category: c })}>
                  <Plus size={12} /> Budget
                </Button>
              </div>
            ))}
          </Card>
        </section>
      )}

      <Card className="p-4">
        <Toggle
          checked={settings.budgetAlerts}
          onChange={(v) => saveSettings({ budgetAlerts: v })}
          label="Warn me when I add an expense"
          description="A message pops up when a budget reaches 80% and when it goes over."
        />
      </Card>
    </div>
  );
}
