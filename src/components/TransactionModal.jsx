import { useMemo, useState } from 'react';
import { ArrowLeftRight, Link2, Plus, Repeat, Split, Trash2 } from 'lucide-react';
import { Button, Field, Input, Modal, Select, Textarea, confirmDialog, cx } from './ui.jsx';
import { STARTER_RECEIVED, STARTER_SPENT, categoryLook } from '../lib/categories.js';
import { centsToPlain, formatCents, parseToCents } from '../lib/money.js';
import { STATUSES } from '../lib/ledger.js';
import { deleteTransactions, getState, pushToast, saveTransaction } from '../lib/store.js';
import { closeModal, openModal, useLedger } from '../lib/hooks.js';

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

  const submit = (e) => {
    e?.preventDefault();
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
      const parsed = parseToCents(amount, dec);
      if (parsed === null) errs.amount = 'Enter a valid amount.';
      else amountCents = sign * Math.abs(parsed);
    }
    if (amountCents === 0 && !errs.amount && !errs.splits) errs.amount = 'Amount cannot be zero.';
    setErrors(errs);
    if (Object.keys(errs).length) return;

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
    });
    pushToast(isEdit ? (isTransfer ? 'Updated in both accounts.' : 'Saved.') : kind === 'deposit' ? 'Money added 💰' : 'Expense added 💸', 'success');
    closeModal();
  };

  const remove = async () => {
    if (await confirmDeleteTransaction(tx)) closeModal();
  };

  const updateSplit = (i, patch) => setSplits((list) => list.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  return (
    <Modal
      title={isEdit ? (isTransfer ? 'Edit money moved' : 'Edit entry') : kind === 'deposit' ? 'Add money received' : 'Add an expense'}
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
            <Button variant="ghost" onClick={closeModal}>
              Cancel
            </Button>
            <Button variant="primary" onClick={submit}>
              {isEdit ? 'Save' : kind === 'deposit' ? 'Add money' : 'Add expense'}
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

        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Type">
          {[
            { value: 'withdrawal', label: 'Spent', emoji: '💸', tone: 'neg' },
            { value: 'deposit', label: 'Received', emoji: '💰', tone: 'pos' },
          ].map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={kind === o.value}
              onClick={() => setKind(o.value)}
              className={cx(
                'flex h-11 items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition-colors',
                kind === o.value
                  ? o.tone === 'neg'
                    ? 'border-neg bg-neg/10 text-neg'
                    : 'border-pos bg-pos/10 text-pos'
                  : 'border-line text-muted hover:text-fg'
              )}
            >
              <span aria-hidden="true">{o.emoji}</span> {o.label}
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
                  placeholder="0"
                  className={cx('num h-12 pl-9 text-right font-display text-2xl font-semibold', kind === 'withdrawal' ? 'text-neg' : 'text-pos')}
                />
              </div>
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
          </Field>
        </div>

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
