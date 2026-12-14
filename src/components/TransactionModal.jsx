import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Link2, OctagonAlert, Plus, Repeat, Split, Trash2 } from 'lucide-react';
import { Button, Field, Input, Modal, Select, Textarea, confirmDialog, cx } from './ui.jsx';
import { STARTER_RECEIVED, STARTER_SPENT, categoryLook } from '../lib/categories.js';
import { centsToPlain, formatCents, parseToCents } from '../lib/money.js';
import { STATUSES } from '../lib/ledger.js';
import { deleteTransactions, getState, pushToast, saveTransaction } from '../lib/store.js';
import { closeModal, navigate, openModal, useLedger } from '../lib/hooks.js';
import { GST_QUICK_RATES, MODE_LOOK, PAYMENT_MODES, amountInWords, defaultModeFor, evalAmount, gstPortion, isExpression } from '../lib/india.js';
import { budgetCrossings, budgetUsage } from '../lib/reports.js';

/** The current local time as HH:MM. */
export function nowHM() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Read the amount box: a plain number, or a sum like "250+120*2". */
export function readAmount(text, decimals) {
  return isExpression(text) ? evalAmount(text, decimals) : parseToCents(text, decimals);
}

/** Calculator keys under an amount box (the Android number pad has no + or ×). */
export function CalcKeys({ value, onChange, decimals }) {
  const add = (op) => onChange(String(value || '').replace(/[+\-*/×÷]\s*$/, '') + op);
  const result = isExpression(value) ? evalAmount(value, decimals) : null;
  return (
    <div className="mt-1.5 flex gap-1">
      {['+', '−', '×', '÷'].map((k) => (
        <button
          key={k}
          type="button"
          onClick={() => add(k === '−' ? '-' : k === '×' ? '*' : k === '÷' ? '/' : '+')}
          className="h-7 flex-1 rounded-md border border-line bg-surface-2 text-sm font-semibold text-muted hover:text-fg"
          aria-label={`Calculator ${k}`}
        >
          {k}
        </button>
      ))}
      <button
        type="button"
        disabled={result === null}
        onClick={() => onChange(centsToPlain(Math.abs(result), decimals))}
        className="h-7 flex-1 rounded-md border border-line bg-surface-2 text-sm font-semibold text-accent disabled:opacity-40"
        aria-label="Calculate"
      >
        =
      </button>
    </div>
  );
}

/** Budget warnings after an expense is saved. */
export function alertBudgets(before, { dialog = false } = {}) {
  const s = getState();
  if (!s.settings.budgetAlerts || !s.budgets.length) return;
  const ids = new Set(s.accounts.filter((a) => a.currencyCode === s.settings.defaultCurrencyCode).map((a) => a.id));
  const after = budgetUsage(s.budgets, s.transactions, ids, s.today);
  const cur = s.currencies.find((c) => c.code === s.settings.defaultCurrencyCode);
  const crossings = budgetCrossings(before, after);
  const over = crossings.find((c) => c.crossed === 'over');
  if (dialog && over) {
    // Design: going over a budget gets a proper warning, not just a passing message.
    openModal('budgetAlert', { usage: over, currency: cur });
    return;
  }
  for (const c of crossings) {
    const name = c.budget.category || 'Your monthly budget';
    if (c.crossed === 'over') pushToast(`🚨 ${name} is over budget by ${formatCents(-c.left, cur)} this month.`, 'error');
    else pushToast(`⚠️ ${name} has used ${c.pct}% of its budget. ${formatCents(c.left, cur)} left.`, 'info');
  }
}

export function budgetSnapshot() {
  const s = getState();
  if (!s.budgets.length) return [];
  const ids = new Set(s.accounts.filter((a) => a.currencyCode === s.settings.defaultCurrencyCode).map((a) => a.id));
  return budgetUsage(s.budgets, s.transactions, ids, s.today);
}

export function ModePicker({ value, onChange }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Paid by">
      {PAYMENT_MODES.map((m) => {
        const active = value === m;
        return (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(active ? null : m)}
            className={cx(
              'inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors',
              active ? 'animate-pop border-transparent text-fg' : 'border-line text-muted hover:text-fg'
            )}
            style={active ? { background: `color-mix(in srgb, var(--${MODE_LOOK[m].color}) 32%, transparent)` } : undefined}
          >
            <span aria-hidden="true">{MODE_LOOK[m].emoji}</span> {m}
          </button>
        );
      })}
    </div>
  );
}

/** Ask how to delete, handling linked transfers. Returns true when something was deleted. */
export async function confirmDeleteTransaction(tx) {
  const state = getState();
  if (tx.linkedTransferId) {
    const other = state.transactions.find((t) => t.id === tx.linkedTransferId);
    const otherAcc = state.accounts.find((a) => a.id === other?.accountId);
    const choice = await confirmDialog({
      title: 'Delete linked transfer?',
      message: (
        <>
          This transaction is one half of a transfer with <strong>{otherAcc?.name || 'another account'}</strong>. Delete
          both sides to keep both registers consistent, or delete only this side (the other side becomes a regular
          transaction).
        </>
      ),
      choices: [
        { label: 'Delete only this side', value: 'one', variant: 'secondary' },
        { label: 'Delete both', value: 'both', variant: 'danger' },
      ],
    });
    if (!choice) return false;
    deleteTransactions([tx.id], { includeLinked: choice === 'both' });
    pushToast(choice === 'both' ? 'Transfer deleted from both accounts.' : 'Deleted this side of the transfer.', 'success');
    return true;
  }
  const ok = await confirmDialog({
    title: 'Delete transaction?',
    message: tx.scheduleId
      ? 'This was posted by a schedule. Deleting it will not re-post it; the rest of the series is unaffected.'
      : `Delete “${tx.payee || 'Untitled'}”? This cannot be undone.`,
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!ok) return false;
  deleteTransactions([tx.id]);
  pushToast('Transaction deleted.', 'success');
  return true;
}

export default function TransactionModal({ accountId, tx, initialKind }) {
  const { accounts, currencyByCode, categories, payees, today, transactions, spentRank, receivedRank } = useLedger();
  const isEdit = Boolean(tx);
  const isTransfer = Boolean(tx?.linkedTransferId);
  const initialAccount = tx?.accountId || accountId || accounts[0]?.id;
  const [acctId, setAcctId] = useState(initialAccount);
  const account = accounts.find((a) => a.id === acctId);
  const currency = currencyByCode[account?.currencyCode] || { decimals: 2, symbol: '' };
  const dec = currency.decimals;

  const [kind, setKind] = useState(tx ? (tx.amountCents > 0 ? 'deposit' : 'withdrawal') : initialKind || 'withdrawal');
  const [amount, setAmount] = useState(tx ? centsToPlain(Math.abs(tx.amountCents), dec) : '');
  const [date, setDate] = useState(tx?.date || today);
  const [time, setTime] = useState(tx ? tx.time || '' : nowHM());
  const [payee, setPayee] = useState(tx?.payee || '');
  const [category, setCategory] = useState(tx?.category === 'Split' ? '' : tx?.category || '');
  const [notes, setNotes] = useState(tx?.notes || '');
  const [status, setStatus] = useState(tx?.status || 'Uncleared');
  const [splitMode, setSplitMode] = useState(Boolean(tx?.splits?.length));
  const [splits, setSplits] = useState(
    tx?.splits?.length
      ? tx.splits.map((s) => ({
          category: s.category,
          amount: centsToPlain(tx.amountCents < 0 ? -s.amountCents : s.amountCents, dec),
          memo: s.memo || '',
        }))
      : [
          { category: '', amount: '', memo: '' },
          { category: '', amount: '', memo: '' },
        ]
  );
  const [errors, setErrors] = useState({});
  const [paymentMode, setPaymentMode] = useState(tx ? tx.paymentMode || null : defaultModeFor(account?.type));
  const [gstOn, setGstOn] = useState(Boolean(tx?.gstRate));
  const [gstRate, setGstRate] = useState(tx?.gstRate ? String(tx.gstRate) : '18');

  const linkedInfo = useMemo(() => {
    if (!isTransfer) return null;
    const other = transactions.find((t) => t.id === tx.linkedTransferId);
    const acc = accounts.find((a) => a.id === other?.accountId);
    return { other, acc };
  }, [isTransfer, tx, transactions, accounts]);

  const sign = kind === 'withdrawal' ? -1 : 1;
  // Your most used categories first, topped up with common ones.
  const chips = [...new Set([...(kind === 'deposit' ? receivedRank : spentRank), ...(kind === 'deposit' ? STARTER_RECEIVED : STARTER_SPENT)])].slice(0, 8);
  const splitParsed = splits.map((s) => parseToCents(s.amount, dec));
  const splitTotal = splitParsed.reduce((a, v) => a + (v || 0), 0);

  const onPayeeBlur = () => {
    if (isEdit || category || splitMode) return;
    const last = payees.get(payee.trim());
    if (last) {
      setCategory(last.category === 'Split' ? '' : last.category);
      setKind(last.amountCents > 0 ? 'deposit' : 'withdrawal');
      if (!amount) setAmount(centsToPlain(Math.abs(last.amountCents), dec));
    }
  };

  const submit = (e, { andNew = false } = {}) => {
    e?.preventDefault?.();
    const errs = {};
    if (!account) errs.account = 'Choose an account.';
    if (!date) errs.date = 'Choose a date.';
    let amountCents = null;
    let splitList = null;
    if (splitMode && !isTransfer) {
      const filled = splits.map((s, i) => ({ ...s, cents: splitParsed[i] })).filter((s) => s.amount.trim() !== '' || s.category.trim());
      if (filled.length < 2) errs.splits = 'A split needs at least two lines.';
      else if (filled.some((s) => s.cents === null)) errs.splits = 'Every split line needs a valid amount.';
      else {
        splitList = filled.map((s) => ({ category: s.category, amountCents: sign * s.cents, memo: s.memo }));
        amountCents = splitList.reduce((a, s) => a + s.amountCents, 0);
      }
    } else {
      const parsed = readAmount(amount, dec);
      if (parsed === null) errs.amount = 'Enter a valid amount.';
      else amountCents = sign * Math.abs(parsed);
    }
    if (amountCents === 0 && !errs.amount && !errs.splits) errs.amount = 'Amount cannot be zero.';
    const rate = gstOn && !isTransfer ? Number(gstRate) : null;
    if (gstOn && !isTransfer && !(rate > 0 && rate <= 100)) errs.gst = 'Enter a GST rate between 0 and 100.';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    const before = amountCents < 0 ? budgetSnapshot() : null;
    saveTransaction({
      id: tx?.id,
      accountId: account.id,
      date,
      payee,
      category,
      notes,
      amountCents,
      status,
      splits: splitList,
      paymentMode,
      gstRate: rate,
      time,
    });
    pushToast(isEdit ? (isTransfer ? 'Updated in both accounts.' : 'Saved.') : kind === 'deposit' ? 'Money added 💰' : 'Expense added 💸', 'success');
    if (andNew) {
      if (before) alertBudgets(before);
      // Keep the account, type, date and payment mode; clear the rest for the next entry.
      setAmount('');
      setPayee('');
      setCategory('');
      setNotes('');
      setTime(nowHM());
      setSplitMode(false);
      setGstOn(false);
      setErrors({});
      setTimeout(() => document.querySelector('.modal-body [data-autofocus]')?.focus(), 0);
      return;
    }
    closeModal();
    if (before) alertBudgets(before, { dialog: true });
  };

  const remove = async () => {
    if (await confirmDeleteTransaction(tx)) closeModal();
  };

  const updateSplit = (i, patch) => setSplits((list) => list.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  return (
    <Modal
      title={isEdit ? (isTransfer ? 'Edit money moved' : 'Edit entry') : 'Add entry'}
      onClose={closeModal}
      footer={
        <>
          {isEdit && (
            <Button variant="danger-ghost" onClick={remove}>
              <Trash2 size={15} /> Delete
            </Button>
          )}
          {!isEdit && (
            <Button
              variant="ghost"
              onClick={() => openModal('transfer', { fromAccountId: acctId })}
              title="Move money between two accounts"
            >
              <ArrowLeftRight size={15} /> Move between accounts
            </Button>
          )}
          <div className="ml-auto flex gap-2">
            {isEdit ? (
              <Button variant="ghost" onClick={closeModal}>
                Cancel
              </Button>
            ) : (
              <Button onClick={() => submit(null, { andNew: true })} title="Save and start another entry">
                Save &amp; new
              </Button>
            )}
            <Button variant="primary" onClick={submit}>
              {isEdit ? 'Save' : kind === 'deposit' ? 'Save cash in' : 'Save expense'}
            </Button>
          </div>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        {isTransfer && linkedInfo && (
          <div className="flex items-start gap-2 rounded-md border border-accent/40 bg-accent/8 px-3 py-2 text-xs">
            <Link2 size={14} className="mt-0.5 shrink-0 text-accent" />
            <span>
              Linked transfer with <strong>{linkedInfo.acc?.name}</strong>. Changing the amount or date here updates the
              other side automatically{linkedInfo.acc?.currencyCode !== account?.currencyCode ? ' (date only — the accounts use different currencies)' : ''}.
            </span>
          </div>
        )}
        {tx?.scheduleId && (
          <div className="flex items-center gap-2 rounded-md border border-line bg-surface-2 px-3 py-2 text-xs text-muted">
            <Repeat size={13} /> Posted by a schedule. Editing it here changes only this transaction.
          </div>
        )}

        {/* Design: a segmented Cash In / Cash Out switch */}
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-surface-2 p-1" role="radiogroup" aria-label="Type">
          {[
            { value: 'deposit', label: 'Cash In', Icon: ArrowDownLeft, on: 'bg-pos text-white' },
            { value: 'withdrawal', label: 'Cash Out', Icon: ArrowUpRight, on: 'bg-neg text-white' },
          ].map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={kind === o.value}
              onClick={() => setKind(o.value)}
              className={cx(
                'flex h-10 items-center justify-center gap-1.5 rounded-xl text-sm font-bold transition-colors',
                kind === o.value ? o.on : 'text-muted hover:text-fg'
              )}
            >
              <o.Icon size={16} strokeWidth={2.4} /> {o.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          {!splitMode || isTransfer ? (
            <Field label="How much?" error={errors.amount}>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-display text-xl text-muted">{currency.symbol}</span>
                <Input
                  data-autofocus
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  onBlur={() => {
                    const v = isExpression(amount) ? evalAmount(amount, dec) : null;
                    if (v !== null) setAmount(centsToPlain(Math.abs(v), dec));
                  }}
                  placeholder="0"
                  className={cx('num h-12 pl-9 text-right font-display text-2xl font-semibold', kind === 'withdrawal' ? 'text-neg' : 'text-pos')}
                />
              </div>
              <CalcKeys value={amount} onChange={setAmount} decimals={dec} />
            </Field>
          ) : (
            <Field label="Total (from splits)">
              <div className="num flex h-9 items-center justify-end rounded-md border border-line bg-surface-2 px-2.5 text-base font-semibold">
                {formatCents(sign * splitTotal, currency)}
              </div>
            </Field>
          )}
          <Field label="When?" error={errors.date}>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required className="h-12" />
            <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="mt-1.5 h-7 text-xs" aria-label="Time" />
          </Field>
        </div>

        {(() => {
          const cents = !splitMode || isTransfer ? readAmount(amount, dec) : splitTotal;
          if (!cents) return null;
          const words = amountInWords(Math.abs(cents), currency);
          return (
            <p className="-mt-1 text-xs text-muted">
              {isExpression(amount) && <strong className="num mr-1 text-fg">= {formatCents(Math.abs(cents), currency)}</strong>}
              {words && <span className="italic">{words}</span>}
            </p>
          );
        })()}

        <Field label={kind === 'deposit' ? 'Received by' : 'Paid by'}>
          <ModePicker value={paymentMode} onChange={setPaymentMode} />
        </Field>

        <Field label={kind === 'deposit' ? 'From whom?' : 'Paid to'}>
          <Input
            value={payee}
            onChange={(e) => setPayee(e.target.value)}
            onBlur={onPayeeBlur}
            list="payee-list"
            placeholder={kind === 'deposit' ? 'e.g. Salary, Rahul, Refund' : 'e.g. Swiggy, DMart, Landlord'}
            autoComplete="off"
          />
          <datalist id="payee-list">
            {[...payees.keys()].slice(0, 300).map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </Field>

        {splitMode && !isTransfer ? (
          <div className="rounded-md border border-line">
            <div className="flex items-center justify-between border-b border-line bg-surface-2 px-3 py-1.5 text-xs font-medium text-muted">
              <span>Split lines ({kind === 'withdrawal' ? 'spent' : 'received'})</span>
              <span className="num">Total {formatCents(sign * splitTotal, currency)}</span>
            </div>
            <div className="space-y-2 p-2">
              {splits.map((s, i) => (
                <div key={i} className="grid grid-cols-[1fr_7rem_auto] gap-2">
                  <Input
                    value={s.category}
                    onChange={(e) => updateSplit(i, { category: e.target.value })}
                    list="category-list"
                    placeholder="Category"
                    aria-label={`Split ${i + 1} category`}
                  />
                  <Input
                    value={s.amount}
                    onChange={(e) => updateSplit(i, { amount: e.target.value })}
                    inputMode="decimal"
                    className="num text-right"
                    placeholder="0.00"
                    aria-label={`Split ${i + 1} amount`}
                  />
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => setSplits((l) => l.filter((_, j) => j !== i))}
                    disabled={splits.length <= 2}
                    aria-label="Remove split line"
                  >
                    <Trash2 size={14} />
                  </Button>
                </div>
              ))}
              <Button size="sm" variant="ghost" onClick={() => setSplits((l) => [...l, { category: '', amount: '', memo: '' }])}>
                <Plus size={13} /> Add line
              </Button>
              {errors.splits && <p className="px-1 text-xs text-neg">{errors.splits}</p>}
            </div>
          </div>
        ) : (
          <Field label="Category">
            {!isTransfer && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {chips.map((c) => {
                  const look = categoryLook(c);
                  const active = category === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCategory(active ? '' : c)}
                      className={cx(
                        'inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors',
                        active ? 'animate-pop border-transparent text-fg' : 'border-line text-muted hover:text-fg'
                      )}
                      style={active ? { background: `color-mix(in srgb, var(--${look.color}) 32%, transparent)` } : undefined}
                    >
                      <span aria-hidden="true">{look.emoji}</span> {c}
                    </button>
                  );
                })}
              </div>
            )}
            <Input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              list="category-list"
              placeholder="Or type your own"
              autoComplete="off"
              disabled={isTransfer && category === 'Transfer'}
            />
          </Field>
        )}
        <datalist id="category-list">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Account" error={errors.account}>
            <Select value={acctId} onChange={(e) => setAcctId(e.target.value)} disabled={isTransfer}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currencyCode})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              {STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </Field>
        </div>

        {!isTransfer && (
          <div className="rounded-xl border border-line px-3 py-2">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={gstOn} onChange={(e) => setGstOn(e.target.checked)} className="h-4 w-4 accent-[var(--c-accent)]" />
              <span className="font-medium">GST included</span>
              <span className="text-xs text-muted">for bills and business expenses</span>
            </label>
            {gstOn && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {GST_QUICK_RATES.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setGstRate(String(r))}
                    className={cx(
                      'h-7 rounded-full border px-2.5 text-xs font-semibold',
                      Number(gstRate) === r ? 'border-accent bg-accent text-accent-fg' : 'border-line text-muted hover:text-fg'
                    )}
                  >
                    {r}%
                  </button>
                ))}
                <Input
                  value={gstRate}
                  onChange={(e) => setGstRate(e.target.value.replace(/[^\d.]/g, ''))}
                  inputMode="decimal"
                  className="num h-7 w-16 text-right text-xs"
                  aria-label="GST rate percent"
                />
                <span className="text-xs text-muted">%</span>
                {(() => {
                  const cents = !splitMode ? readAmount(amount, dec) : splitTotal;
                  const g = cents ? gstPortion(Math.abs(cents), Number(gstRate)) : 0;
                  return g ? (
                    <span className="ml-auto text-xs">
                      GST <strong className="num">{formatCents(g, currency)}</strong> · before tax{' '}
                      <span className="num">{formatCents(Math.abs(cents) - g, currency)}</span>
                    </span>
                  ) : null;
                })()}
              </div>
            )}
            {errors.gst && <p className="mt-1 text-xs text-neg">{errors.gst}</p>}
          </div>
        )}

        <Field label="Notes">
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Optional" />
        </Field>
        <p className={cx('text-xs text-muted', date > today ? '' : 'hidden')}>
          Future-dated: counts toward the Ending balance, not the Current balance, until its date arrives.
        </p>
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}

/** The over-budget warning from the design. */
export function BudgetAlertModal({ usage, currency }) {
  const name = usage.budget.category || 'Your monthly spending';
  const s = getState();
  const dim = new Date(Number(s.today.slice(0, 4)), Number(s.today.slice(5, 7)), 0).getDate();
  const daysLeft = dim - Number(s.today.slice(8, 10));
  return (
    <Modal title="Budget warning" onClose={closeModal} width="max-w-sm">
      <div className="space-y-4 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-neg/12 text-neg">
          <OctagonAlert size={28} />
        </span>
        <div>
          <p className="font-display text-2xl font-bold leading-tight">{name} is over budget</p>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            This month is now at <strong className="num text-fg">{formatCents(usage.spent, currency)}</strong> of{' '}
            <span className="num">{formatCents(usage.budget.limitCents, currency)}</span>. That is{' '}
            <strong className="num text-neg">{formatCents(-usage.left, currency)} over</strong>
            {daysLeft > 0 ? `, with ${daysLeft} day${daysLeft === 1 ? '' : 's'} to go.` : '.'}
          </p>
        </div>
        <div>
          <div className="h-2.5 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full w-full rounded-full bg-neg" />
          </div>
          <div className="num mt-1 flex justify-between text-xs text-muted">
            <span>{formatCents(0, currency)}</span>
            <span className="font-bold text-neg">{usage.pct}%</span>
            <span>{formatCents(usage.budget.limitCents, currency)}</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button
            onClick={() => {
              closeModal();
              navigate('/budgets');
            }}
          >
            See budgets
          </Button>
          <Button variant="primary" onClick={closeModal}>
            OK, got it
          </Button>
        </div>
        <p className="text-xs text-muted">Turn these off in Budgets › Warn me.</p>
      </div>
    </Modal>
  );
}
