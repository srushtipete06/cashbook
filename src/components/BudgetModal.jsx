import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button, Field, Input, Modal, confirmDialog, cx } from './ui.jsx';
import { centsToPlain, formatCents } from '../lib/money.js';
import { amountInWords } from '../lib/india.js';
import { categoryLook } from '../lib/categories.js';
import { spentInMonth } from '../lib/reports.js';
import { deleteBudget, pushToast, saveBudget } from '../lib/store.js';
import { closeModal, useLedger } from '../lib/hooks.js';
import { CalcKeys, readAmount } from './TransactionModal.jsx';

export default function BudgetModal({ budget, category: presetCategory }) {
  const { categories, spentRank, currencyByCode, settings, budgets, transactions, accounts, today } = useLedger();
  const currency = currencyByCode[settings.defaultCurrencyCode] || { code: 'INR', symbol: '₹', decimals: 2 };
  const isEdit = Boolean(budget);
  const [overall, setOverall] = useState(budget ? budget.category === '' : presetCategory === '');
  const [category, setCategory] = useState(budget?.category || presetCategory || '');
  const [amount, setAmount] = useState(budget ? centsToPlain(budget.limitCents, currency.decimals) : '');
  const [error, setError] = useState('');

  const taken = new Set(budgets.filter((b) => b.id !== budget?.id).map((b) => b.category.toLowerCase()));
  const suggestions = [...new Set([...spentRank, ...categories])].filter((c) => c !== 'Transfer' && !taken.has(c.toLowerCase())).slice(0, 10);
  const cents = readAmount(amount, currency.decimals);

  const submit = (e) => {
    e?.preventDefault();
    if (!overall && !category.trim()) return setError('Pick a category, or choose the overall budget.');
    if (cents === null || cents <= 0) return setError('Enter a monthly limit above zero.');
    try {
      saveBudget({ id: budget?.id, category: overall ? '' : category, limitCents: Math.abs(cents) });
      pushToast(isEdit ? 'Budget updated.' : 'Budget set 🎯', 'success');
      closeModal();
    } catch (err) {
      setError(err.message);
    }
  };

  const remove = async () => {
    const ok = await confirmDialog({ title: 'Delete this budget?', message: 'Your entries stay as they are.', confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    deleteBudget(budget.id);
    closeModal();
  };

  return (
    <Modal
      title={isEdit ? 'Edit budget' : 'Set a monthly budget'}
      onClose={closeModal}
      width="max-w-md"
      footer={
        <>
          {isEdit && (
            <Button variant="danger-ghost" onClick={remove}>
              <Trash2 size={14} /> Delete
            </Button>
          )}
          <div className="ml-auto flex gap-2">
            <Button variant="ghost" onClick={closeModal}>
              Cancel
            </Button>
            <Button variant="primary" onClick={submit}>
              Save
            </Button>
          </div>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Budget type">
          {[
            { v: false, label: '🏷️ One category' },
            { v: true, label: '🎯 All spending' },
          ].map((o) => (
            <button
              key={String(o.v)}
              type="button"
              role="radio"
              aria-checked={overall === o.v}
              disabled={o.v && taken.has('') && !(budget?.category === '')}
              onClick={() => setOverall(o.v)}
              className={cx(
                'h-10 rounded-xl border text-sm font-semibold disabled:opacity-40',
                overall === o.v ? 'border-accent bg-accent/10 text-accent' : 'border-line text-muted hover:text-fg'
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
        {!overall && (
          <Field label="Category">
            <div className="mb-2 flex flex-wrap gap-1.5">
              {suggestions.map((c) => {
                const look = categoryLook(c);
                const active = category === c;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCategory(c)}
                    className={cx(
                      'inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-xs font-medium',
                      active ? 'border-transparent text-fg' : 'border-line text-muted hover:text-fg'
                    )}
                    style={active ? { background: `color-mix(in srgb, var(--${look.color}) 32%, transparent)` } : undefined}
                  >
                    {look.emoji} {c}
                  </button>
                );
              })}
            </div>
            <Input value={category} onChange={(e) => setCategory(e.target.value)} list="budget-cats" placeholder="e.g. Food & Dining" autoComplete="off" />
            <datalist id="budget-cats">
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
        )}
        <Field label="Limit per month">
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-display text-xl text-muted">{currency.symbol}</span>
            <Input
              data-autofocus
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              className="num h-12 pl-9 text-right font-display text-2xl font-semibold"
            />
          </div>
          <CalcKeys value={amount} onChange={setAmount} decimals={currency.decimals} />
        </Field>
        {(() => {
          // Design: suggest a limit from what was really spent.
          const cat = overall ? '' : category.trim();
          if (!overall && !cat) return null;
          const ids = new Set(accounts.filter((a) => a.currencyCode === currency.code).map((a) => a.id));
          const months = [1, 2, 3].map((n) => {
            const d = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - n, 1);
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          });
          const spent = months.map((ym) => spentInMonth(transactions, ids, ym, cat, today));
          const avg = Math.round(spent.reduce((a, b) => a + b, 0) / 3);
          const opts = [
            { label: 'Last month', v: spent[0] },
            { label: '3-month average', v: avg },
          ].filter((o) => o.v > 0);
          if (!opts.length) return null;
          const unit = Math.pow(10, currency.decimals) * 100; // round up to the next ₹100
          return (
            <div className="flex flex-wrap gap-1.5">
              {opts.map((o) => (
                <button
                  key={o.label}
                  type="button"
                  onClick={() => setAmount(centsToPlain(Math.ceil(o.v / unit) * unit, currency.decimals))}
                  className="h-8 rounded-full border border-line px-3 text-xs font-medium text-muted hover:text-fg"
                >
                  {o.label} <span className="num font-semibold text-fg">{formatCents(o.v, currency)}</span>
                </button>
              ))}
            </div>
          );
        })()}
        {cents > 0 && (
          <p className="text-xs text-muted">
            <span className="num font-medium text-fg">{formatCents(cents, currency)}</span> a month · about{' '}
            <span className="num">{formatCents(Math.round(cents / 30), currency)}</span> a day.{' '}
            <span className="italic">{amountInWords(cents, currency)}</span>
          </p>
        )}
        {error && <p className="text-xs text-neg">{error}</p>}
        <p className="text-xs text-muted">Budgets count spending in your {currency.code} accounts. Money moved between your own accounts is not spending.</p>
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
