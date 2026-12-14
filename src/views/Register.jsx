import { memo, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  ArrowLeftRight,
  CalendarClock,
  ChartArea,
  CircleCheckBig,
  Download,
  Filter,
  Link2,
  Pencil,
  Plus,
  Repeat,
  Search,
  Split,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Button, Card, CategoryAvatar, Checkbox, EmptyState, Input, Kbd, Money, Select, StatusChip, confirmDialog, cx, nextStatus } from '../components/ui.jsx';
import { TypeBadge } from './Dashboard.jsx';
import ProjectionChart from '../components/ProjectionChart.jsx';
import { buildRegister } from '../lib/ledger.js';
import { formatCents, parseToCents } from '../lib/money.js';
import { formatDate } from '../lib/dates.js';
import { downloadText, registerToCSV } from '../lib/csv.js';
import { deleteTransactions, pushToast, setStatus } from '../lib/store.js';
import { navigate, openModal, useLedger } from '../lib/hooks.js';
import { MODE_LOOK, PAYMENT_MODES, formatTime } from '../lib/india.js';

const PAGE = 300;

function matches(row, q, qCents) {
  if (!q) return true;
  if (qCents !== null && Math.abs(row.amountCents) === Math.abs(qCents)) return true;
  const hay = [row.payee, row.notes, row.category, ...(row.splits || []).map((s) => `${s.category} ${s.memo}`)]
    .join(' ')
    .toLowerCase();
  return hay.includes(q);
}

export default function Register({ accountId }) {
  const L = useLedger();
  const { accounts, txIndex, schedules, settings, today, currencyByCode, balances } = L;
  const account = accounts.find((a) => a.id === accountId);
  const currency = currencyByCode[account?.currencyCode] || { symbol: '', decimals: 2 };

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [modeFilter, setModeFilter] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [showProjected, setShowProjected] = useState(true);
  const [newestFirst, setNewestFirst] = useState(true);
  const [showFilters, setShowFilters] = useState(false);
  const [showChart, setShowChart] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [limit, setLimit] = useState(PAGE);

  useEffect(() => {
    setSelected(new Set());
    setQuery('');
    setLimit(PAGE);
  }, [accountId]);

  const allRows = useMemo(
    () => (account ? buildRegister(account, txIndex.get(account.id) || [], schedules, settings, today) : []),
    [account, txIndex, schedules, settings, today]
  );

  const q = query.trim().toLowerCase();
  const qCents = /\d/.test(q) ? parseToCents(q, currency.decimals) : null;
  const filtersActive = Boolean(q || statusFilter !== 'all' || modeFilter !== 'all' || from || to || !showProjected);

  const visible = useMemo(() => {
    const list = allRows.filter((r) => {
      if (!showProjected && r.isVirtual) return false;
      if (statusFilter !== 'all') {
        if (r.isVirtual) return false;
        if (statusFilter === 'cleared-any' ? r.status === 'Uncleared' : r.status !== statusFilter) return false;
      }
      if (modeFilter !== 'all' && (r.paymentMode || 'none') !== modeFilter) return false;
      if (from && r.date < from) return false;
      if (to && r.date > to) return false;
      return matches(r, q, qCents);
    });
    return newestFirst ? list.reverse() : list;
  }, [allRows, showProjected, statusFilter, modeFilter, from, to, q, qCents, newestFirst]);

  // Drop selections that are no longer visible.
  const selectable = useMemo(() => visible.filter((r) => !r.isVirtual), [visible]);
  const selectedVisible = selectable.filter((r) => selected.has(r.id));
  const allChecked = selectable.length > 0 && selectedVisible.length === selectable.length;

  if (!account) {
    return (
      <EmptyState title="Account not found" action={<Button onClick={() => navigate('/')}>Back to dashboard</Button>}>
        It may have been deleted.
      </EmptyState>
    );
  }

  const bal = balances[account.id];
  const unclearedCount = allRows.filter((r) => !r.isVirtual && r.status === 'Uncleared' && !r.isFuture).length;
  const clearedCount = allRows.filter((r) => !r.isVirtual && r.status === 'Cleared').length;

  const toggleRow = (id) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const bulk = async (action) => {
    const ids = selectedVisible.map((r) => r.id);
    if (!ids.length) return;
    if (action === 'delete') {
      const transfers = selectedVisible.filter((r) => r.linkedTransferId).length;
      const ok = await confirmDialog({
        title: `Delete ${ids.length} transaction${ids.length === 1 ? '' : 's'}?`,
        message:
          transfers > 0
            ? `${transfers} of these ${transfers === 1 ? 'is a transfer' : 'are transfers'}; the linked side in the other account will be deleted too.`
            : 'This cannot be undone.',
        confirmLabel: 'Delete',
        danger: true,
      });
      if (!ok) return;
      const n = deleteTransactions(ids, { includeLinked: true });
      pushToast(`Deleted ${n} transaction${n === 1 ? '' : 's'}.`, 'success');
    } else {
      const n = setStatus(ids, action);
      pushToast(`Marked ${n} as ${action}.`, 'success');
    }
    setSelected(new Set());
  };

  const reconcileCleared = async () => {
    const ok = await confirmDialog({
      title: 'Reconcile cleared transactions?',
      message: `Marks all ${clearedCount} Cleared transactions in ${account.name} as Reconciled. Do this after matching the Cleared balance (${formatCents(bal.cleared, currency)}) against your statement.`,
      confirmLabel: 'Reconcile',
    });
    if (!ok) return;
    setStatus(
      allRows.filter((r) => !r.isVirtual && r.status === 'Cleared').map((r) => r.id),
      'Reconciled'
    );
    pushToast('Cleared transactions reconciled.', 'success');
  };

  const exportCsv = () => {
    const rows = allRows.filter((r) => !r.isVirtual || showProjected);
    const safe = account.name.replace(/[^\w-]+/g, '-').replace(/-+/g, '-');
    downloadText(`${safe}-register-${today}.csv`, registerToCSV(account, rows, currency), 'text/csv');
  };

  const clearFilters = () => {
    setQuery('');
    setStatusFilter('all');
    setModeFilter('all');
    setFrom('');
    setTo('');
    setShowProjected(true);
  };

  // Find where to draw the "Today" divider in the visible order.
  const dividerIndex = (() => {
    if (newestFirst) {
      const i = visible.findIndex((r) => !r.isFuture);
      return i > 0 ? i : -1;
    }
    const i = visible.findIndex((r) => r.isFuture);
    return i > 0 ? i : -1;
  })();
  const shown = visible.slice(0, limit);

  return (
    <div className="space-y-4 pb-36">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <TypeBadge type={account.type} />
          <div className="min-w-0">
          <div className="text-xs text-muted">
            {account.type} account in {account.currencyCode}
            {account.archived && <span className="ml-1.5 rounded bg-surface-2 px-1.5 py-0.5 font-semibold">📦 Archived</span>}
          </div>
          <h1 className="flex items-center gap-2 truncate font-display text-2xl font-semibold leading-tight">
            {account.name}
            <button className="rounded p-1 text-muted hover:bg-surface-2 hover:text-fg" onClick={() => openModal('account', { account })} aria-label="Edit account">
              <Pencil size={14} />
            </button>
          </h1>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => openModal('transaction', { accountId: account.id })}>
            <Plus size={15} /> Add <Kbd>N</Kbd>
          </Button>
          <Button onClick={() => openModal('transfer', { fromAccountId: account.id })}>
            <ArrowLeftRight size={15} /> Move money
          </Button>
          <Button onClick={() => openModal('schedule', { accountId: account.id })}>
            <Repeat size={15} /> Repeat
          </Button>
        </div>
      </div>

      {/* Balances */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <BalanceTile label="In hand now" cents={bal.current} currency={currency} hint="Current balance" />
        <BalanceTile label="Bank confirmed" cents={bal.cleared} currency={currency} hint={`Cleared · ${unclearedCount} pending`} accent="cleared" />
        <BalanceTile label="After bills" cents={bal.ending} currency={currency} hint={`Ending · next ${settings.projectionWindowDays} days`} accent="ending" />
      </div>

      {/* Chart */}
      <Card className="p-3">
        <button className="flex w-full items-center justify-between text-left" onClick={() => setShowChart((v) => !v)} aria-expanded={showChart}>
          <span className="flex items-center gap-2 text-sm font-medium">
            <ChartArea size={15} className="text-accent" /> Where this balance is heading
          </span>
          <span className="text-xs text-muted">{showChart ? 'Hide' : 'Show'}</span>
        </button>
        {showChart && (
          <div className="mt-3">
            <ProjectionChart
              accounts={[account]}
              txIndex={txIndex}
              schedules={schedules}
              today={today}
              currency={currency}
              dateFormat={settings.dateFormat}
              title={account.name}
            />
          </div>
        )}
      </Card>

      {/* Toolbar */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <Input
              id="register-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, note, category or amount"
              className="pl-8 pr-14"
              onKeyDown={(e) => {
                if (e.key === 'Escape' && query) {
                  e.stopPropagation();
                  setQuery('');
                }
              }}
            />
            <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-muted">
              <Kbd>/</Kbd>
            </span>
          </div>
          <Button variant={showFilters || filtersActive ? 'primary' : 'secondary'} onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}>
            <Filter size={14} /> Filters
          </Button>
          <Button size="icon" onClick={() => setNewestFirst((v) => !v)} title={newestFirst ? 'Newest first' : 'Oldest first'} aria-label="Toggle sort direction">
            <ArrowDownUp size={14} />
          </Button>
          <Button size="icon" onClick={exportCsv} title="Export register to CSV" aria-label="Export CSV">
            <Download size={14} />
          </Button>
          <Button size="icon" onClick={() => openModal('importCsv', { accountId: account.id })} title="Import CSV" aria-label="Import CSV">
            <Upload size={14} />
          </Button>
          {clearedCount > 0 && (
            <Button onClick={reconcileCleared} title="Mark every Cleared transaction as Reconciled">
              <CircleCheckBig size={14} className="text-reconciled" /> <span className="hidden sm:inline">Reconcile cleared</span>
            </Button>
          )}
        </div>
        {showFilters && (
          <Card className="flex flex-wrap items-end gap-3 p-3">
            <label className="text-xs text-muted">
              Status
              <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="mt-1 w-40">
                <option value="all">All</option>
                <option value="Uncleared">Uncleared</option>
                <option value="Cleared">Cleared</option>
                <option value="Reconciled">Reconciled</option>
                <option value="cleared-any">Cleared or Reconciled</option>
              </Select>
            </label>
            <label className="text-xs text-muted">
              Paid by
              <Select value={modeFilter} onChange={(e) => setModeFilter(e.target.value)} className="mt-1 w-40">
                <option value="all">Any mode</option>
                {PAYMENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {MODE_LOOK[m].emoji} {m}
                  </option>
                ))}
                <option value="none">Not set</option>
              </Select>
            </label>
            <label className="text-xs text-muted">
              From
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 w-40" />
            </label>
            <label className="text-xs text-muted">
              To
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 w-40" />
            </label>
            <label className="flex h-9 items-center gap-2 text-sm">
              <Checkbox checked={showProjected} onChange={setShowProjected} label="Show scheduled" />
              Show scheduled
            </label>
            {filtersActive && (
              <Button variant="ghost" onClick={clearFilters}>
                <X size={14} /> Clear
              </Button>
            )}
          </Card>
        )}
      </div>

      {/* Register */}
      <Card className="overflow-hidden">
        <div className="grid grid-cols-[28px_1fr_auto] items-center gap-x-3 border-b border-line bg-surface-2 px-3 py-2 text-xs font-medium text-muted md:grid-cols-[28px_92px_minmax(0,1fr)_110px_112px_112px_124px]">
          <Checkbox
            checked={allChecked}
            indeterminate={selectedVisible.length > 0 && !allChecked}
            onChange={(v) => setSelected(v ? new Set(selectable.map((r) => r.id)) : new Set())}
            label="Select all"
          />
          <span className="hidden md:block">Date</span>
          <span>Payee</span>
          <span className="hidden md:block">Status</span>
          <span className="hidden text-right md:block">Spent</span>
          <span className="hidden text-right md:block">Received</span>
          <span className="text-right">Balance</span>
        </div>

        {visible.length === 0 ? (
          filtersActive ? (
            <EmptyState icon={Search} title="No matching transactions" action={<Button onClick={clearFilters}>Clear filters</Button>} />
          ) : (
            <EmptyState
              icon={CalendarClock}
              title="Nothing here yet"
              action={
                <Button variant="primary" onClick={() => openModal('transaction', { accountId: account.id })}>
                  <Plus size={15} /> Add your first entry
                </Button>
              }
            >
              Opening balance: {formatCents(account.openingBalanceCents, currency)}
            </EmptyState>
          )
        ) : (
          <div className="divide-y divide-line">
            {shown.map((r, i) => (
              <RowWithDivider
                key={r.id}
                row={r}
                showDivider={i === dividerIndex}
                newestFirst={newestFirst}
                currentCents={bal.current}
                currency={currency}
                dateFormat={settings.dateFormat}
                checked={selected.has(r.id)}
                onToggle={toggleRow}
              />
            ))}
            {visible.length > limit && (
              <div className="p-3 text-center">
                <Button onClick={() => setLimit((l) => l + PAGE)}>Show {Math.min(PAGE, visible.length - limit)} more</Button>
              </div>
            )}
            <div className="flex justify-between bg-surface-2 px-3 py-2 text-xs text-muted">
              <span>Opening balance</span>
              <Money cents={account.openingBalanceCents} currency={currency} />
            </div>
          </div>
        )}
      </Card>

      {/* Bulk action bar */}
      {selectedVisible.length > 0 && (
        <div className="fixed inset-x-0 bottom-16 z-40 flex justify-center px-3 sm:bottom-6">
          <div className="animate-sheet flex flex-wrap items-center gap-1.5 rounded-xl border border-line-strong bg-surface p-1.5 pl-3 shadow-2xl">
            <span className="mr-1 text-sm font-medium">{selectedVisible.length} selected</span>
            <Button size="sm" onClick={() => bulk('Cleared')}>
              <span className="h-2 w-2 rounded-full bg-cleared" /> Cleared
            </Button>
            <Button size="sm" onClick={() => bulk('Reconciled')}>
              <span className="h-2 w-2 rounded-full bg-reconciled" /> Reconciled
            </Button>
            <Button size="sm" onClick={() => bulk('Uncleared')}>
              Uncleared
            </Button>
            <Button size="sm" variant="danger-ghost" onClick={() => bulk('delete')}>
              <Trash2 size={13} /> Delete
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())} aria-label="Deselect all">
              <X size={14} />
            </Button>
          </div>
        </div>
      )}

      {/* Cash In / Cash Out, always within thumb reach */}
      {selected.size === 0 && (
        <div className="no-print fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 flex justify-center px-4 lg:bottom-6 lg:left-64">
          <div className="flex overflow-hidden rounded-full shadow-lg ring-4 ring-bg">
            <button
              onClick={() => openModal('transaction', { accountId: account.id, initialKind: 'deposit' })}
              className="flex h-12 items-center gap-1.5 bg-pos px-5 text-sm font-semibold text-white active:brightness-90"
            >
              ↙ Cash In
            </button>
            <button
              onClick={() => openModal('transaction', { accountId: account.id, initialKind: 'withdrawal' })}
              className="flex h-12 items-center gap-1.5 bg-neg px-5 text-sm font-semibold text-white active:brightness-90"
            >
              ↗ Cash Out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function BalanceTile({ label, cents, currency, hint, accent }) {
  return (
    <Card className="min-w-0 px-2.5 py-2.5 sm:px-3">
      <div className="flex items-center gap-1.5 truncate text-xs font-medium text-muted">
        {accent === 'cleared' && <span className="h-2 w-2 rounded-full bg-cleared" />}
        {accent === 'ending' && <span className="h-2 w-2 rounded-full border border-dashed border-muted" />}
        {label}
      </div>
      <div className={cx('num mt-0.5 truncate font-display text-sm font-semibold leading-tight sm:text-2xl', cents < 0 && 'text-neg')}>{formatCents(cents, currency)}</div>
      <div className="truncate text-[11px] text-muted">{hint}</div>
    </Card>
  );
}

function RowWithDivider({ showDivider, newestFirst, currentCents, currency, ...rest }) {
  return (
    <>
      {showDivider && (
        <div className="flex items-center justify-between bg-accent/8 px-3 py-1.5 text-xs font-semibold text-accent">
          <span>{newestFirst ? '↑ Coming up   ↓ Today and before' : '↑ Today and before   ↓ Coming up'}</span>
          <span className="num">Current {formatCents(currentCents, currency)}</span>
        </div>
      )}
      <RegisterRow currency={currency} {...rest} />
    </>
  );
}

const RegisterRow = memo(function RegisterRow({ row: r, currency, dateFormat, checked, onToggle }) {
  const open = () => {
    if (r.isVirtual) openModal('occurrence', { scheduleId: r.scheduleId, date: r.date });
    else openModal('transaction', { tx: r });
  };
  const subtitle = [
    formatTime(r.time),
    r.paymentMode ? `${MODE_LOOK[r.paymentMode]?.emoji || ''} ${r.paymentMode}` : '',
    r.splits?.length ? r.splits.map((s) => s.category || 'Uncategorized').join(', ') : r.category,
    r.gstRate ? `GST ${r.gstRate}%` : '',
    r.notes,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === 'Enter') open();
      }}
      className={cx(
        'grid cursor-pointer grid-cols-[28px_1fr_auto] items-center gap-x-3 px-3 py-2.5 text-sm hover:bg-surface-2 focus:bg-surface-2 focus:outline-none md:grid-cols-[28px_92px_minmax(0,1fr)_110px_112px_112px_124px]',
        r.isVirtual && 'bg-[repeating-linear-gradient(135deg,transparent_0_8px,var(--c-surface-2)_8px_9px)] text-muted',
        checked && 'bg-accent/8'
      )}
    >
      <div>
        {!r.isVirtual && <Checkbox checked={checked} onChange={() => onToggle(r.id)} label={`Select ${r.payee}`} />}
      </div>
      <div className={cx('num hidden md:block', r.isFuture && 'text-muted')}>{formatDate(r.date, dateFormat)}</div>
      <div className="flex min-w-0 items-center gap-2.5">
        <CategoryAvatar
          category={r.splits?.length ? r.splits[0].category : r.category}
          payee={r.payee}
          amountCents={r.amountCents}
          isTransfer={Boolean(r.linkedTransferId)}
          className={r.isVirtual ? 'opacity-70' : ''}
        />
        <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="num shrink-0 text-xs text-muted md:hidden">{formatDate(r.date, dateFormat).slice(0, dateFormat === 'YYYY-MM-DD' ? 10 : 5)}</span>
          <span className={cx('truncate font-medium', r.isVirtual && 'italic')}>{r.payee || <span className="text-muted">Untitled</span>}</span>
          {r.linkedTransferId && <Link2 size={12} className="shrink-0 text-accent" aria-label="Linked transfer" />}
          {r.scheduleId && !r.isVirtual && <Repeat size={12} className="shrink-0 text-muted" aria-label="From schedule" />}
          {r.splits?.length > 0 && <Split size={12} className="shrink-0 text-muted" aria-label="Split transaction" />}
          {r.isModified && <span className="rounded bg-warn/15 px-1 text-[10px] font-semibold text-warn">edited</span>}
        </div>
        {subtitle && <div className="truncate text-xs text-muted">{subtitle}</div>}
        <div className="mt-0.5 md:hidden">
          <StatusChip status={r.status} projected={r.isVirtual} compact onClick={() => setStatus([r.id], nextStatus(r.status))} />
        </div>
        </div>
      </div>
      <div className="hidden md:block">
        <StatusChip status={r.status} projected={r.isVirtual} onClick={() => setStatus([r.id], nextStatus(r.status))} />
      </div>
      <div className="num hidden text-right md:block">{r.amountCents < 0 ? formatCents(-r.amountCents, currency) : ''}</div>
      <div className="num hidden text-right text-pos md:block">{r.amountCents > 0 ? formatCents(r.amountCents, currency) : ''}</div>
      <div className="text-right">
        <div className={cx('num text-xs md:hidden', r.amountCents < 0 ? 'text-fg' : 'text-pos')}>{formatCents(r.amountCents, currency, { sign: true })}</div>
        <div className={cx('num font-medium', r.runningCents < 0 && 'text-neg', r.isVirtual && 'opacity-70')}>{formatCents(r.runningCents, currency)}</div>
      </div>
    </div>
  );
});
