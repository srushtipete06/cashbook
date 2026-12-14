import { useMemo } from 'react';
import { ArrowDownLeft, ArrowUpRight, Pencil, Plus, Repeat, Trash2 } from 'lucide-react';
import { Button, Card, EmptyState, cx } from '../components/ui.jsx';
import { confirmDeleteSchedule } from '../components/ScheduleModal.jsx';
import { formatCents } from '../lib/money.js';
import { formatDate } from '../lib/dates.js';
import { nextOccurrence } from '../lib/schedules.js';
import { projectedForAccount } from '../lib/ledger.js';
import { navigate, openModal, useLedger } from '../lib/hooks.js';

export default function Schedules() {
  const { schedules, accounts, currencyByCode, today, settings, transactions } = useLedger();
  const rows = useMemo(() => {
    const postedCount = new Map();
    for (const t of transactions) if (t.scheduleId) postedCount.set(t.scheduleId, (postedCount.get(t.scheduleId) || 0) + 1);
    return schedules
      .map((s) => ({
        s,
        account: accounts.find((a) => a.id === s.accountId),
        next: nextOccurrence(s, today),
        posted: postedCount.get(s.id) || 0,
      }))
      .sort((a, b) => (a.next?.date || '9999').localeCompare(b.next?.date || '9999'));
  }, [schedules, accounts, today, transactions]);

  // Design: what is coming in and going out over the next 30 days.
  const next30 = useMemo(() => {
    let cin = 0;
    let cout = 0;
    let nIn = 0;
    let nOut = 0;
    for (const a of accounts) {
      if (a.currencyCode !== settings.defaultCurrencyCode || a.archived) continue;
      for (const o of projectedForAccount(schedules, a.id, today, 30)) {
        if (o.amountCents > 0) {
          cin += o.amountCents;
          nIn++;
        } else {
          cout -= o.amountCents;
          nOut++;
        }
      }
    }
    return { cin, cout, nIn, nOut };
  }, [accounts, schedules, today, settings.defaultCurrencyCode]);
  const homeCur = currencyByCode[settings.defaultCurrencyCode];

  return (
    <div className="space-y-4 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold">Repeating money</h1>
          <p className="text-sm text-muted">Rent, salary, SIPs and subscriptions. They’re added for you on the day, and upcoming ones count toward “after bills”.</p>
        </div>
        <Button variant="primary" onClick={() => openModal('schedule', {})} disabled={!accounts.length}>
          <Plus size={15} /> Add repeating
        </Button>
      </div>

      {rows.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:max-w-md">
          {[
            { label: 'Coming in · 30 days', v: next30.cin, n: next30.nIn, Icon: ArrowDownLeft, tone: 'text-pos' },
            { label: 'Going out · 30 days', v: next30.cout, n: next30.nOut, Icon: ArrowUpRight, tone: 'text-neg' },
          ].map((x) => (
            <Card key={x.label} className="p-3">
              <p className="flex items-center gap-1 text-xs text-muted">
                <x.Icon size={13} className={x.tone} /> {x.label}
              </p>
              <p className="num font-display text-xl font-bold leading-tight">{formatCents(x.v, homeCur)}</p>
              <p className="text-xs text-muted">
                {x.n} entr{x.n === 1 ? 'y' : 'ies'}
              </p>
            </Card>
          ))}
        </div>
      )}

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState icon={Repeat} title="Nothing repeating yet">
            {accounts.length
              ? 'Add rent, salary, subscriptions and other repeating transactions.'
              : 'Create an account first, then add repeating transactions.'}
          </EmptyState>
        ) : (
          <div className="divide-y divide-line">
            <div className="hidden grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_100px_120px_130px_72px] gap-3 bg-surface-2 px-3 py-2 text-xs font-medium text-muted md:grid">
              <span>Schedule</span>
              <span>Account</span>
              <span>Repeats</span>
              <span>Next</span>
              <span className="text-right">Amount</span>
              <span />
            </div>
            {rows.map(({ s, account, next, posted }) => {
              const cur = currencyByCode[account?.currencyCode];
              const ended = !next;
              return (
                <div
                  key={s.id}
                  className={cx(
                    'grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-0.5 px-3 py-2.5 text-sm md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_100px_120px_130px_72px]',
                    ended && 'opacity-60'
                  )}
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium">{s.name || s.payee}</div>
                    <div className="truncate text-xs text-muted">
                      {s.name && s.payee !== s.name ? `${s.payee} · ` : ''}
                      {s.category || 'Uncategorized'} · {posted} posted
                      {s.skippedDates?.length ? ` · ${s.skippedDates.length} skipped` : ''}
                    </div>
                  </div>
                  <button className="hidden truncate text-left text-muted hover:text-accent md:block" onClick={() => navigate(`/account/${s.accountId}`)}>
                    {account?.name}
                  </button>
                  <span className="hidden text-muted md:block">{s.frequency}</span>
                  <span className="num hidden md:block">
                    {next ? (
                      <>
                        {formatDate(next.date, settings.dateFormat)}
                        {next.isModified && <span className="ml-1 text-[10px] font-semibold text-warn">edited</span>}
                      </>
                    ) : (
                      <span className="text-muted">Ended</span>
                    )}
                  </span>
                  <span className={cx('num text-right font-medium', s.amountCents > 0 && 'text-pos')}>
                    {formatCents(s.amountCents, cur, { sign: true })}
                    <span className="block text-xs font-normal text-muted md:hidden">
                      {s.frequency} · {next ? formatDate(next.date, settings.dateFormat) : 'Ended'}
                    </span>
                  </span>
                  <div className="col-span-2 flex justify-end gap-1 md:col-span-1">
                    <Button size="icon" variant="ghost" onClick={() => openModal('schedule', { scheduleId: s.id })} aria-label="Edit series">
                      <Pencil size={14} />
                    </Button>
                    <Button size="icon" variant="danger-ghost" onClick={() => confirmDeleteSchedule(s, posted)} aria-label="Delete series">
                      <Trash2 size={14} />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
