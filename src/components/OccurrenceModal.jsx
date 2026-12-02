import { useState } from 'react';
import { CalendarCheck, Repeat, RotateCcw, SkipForward } from 'lucide-react';
import { Button, Field, Input, Modal, Segmented, Textarea } from './ui.jsx';
import { centsToPlain, parseToCents } from '../lib/money.js';
import { formatDate } from '../lib/dates.js';
import { effectiveOccurrence } from '../lib/schedules.js';
import { modifyOccurrence, postOccurrenceNow, pushToast, resetOccurrence, skipOccurrence } from '../lib/store.js';
import { closeModal, openModal, useLedger } from '../lib/hooks.js';

/** Edit / skip / post a single upcoming occurrence of a schedule. */
export default function OccurrenceModal({ scheduleId, date }) {
  const { schedules, accounts, currencyByCode, settings } = useLedger();
  const schedule = schedules.find((s) => s.id === scheduleId);
  const account = accounts.find((a) => a.id === schedule?.accountId);
  const currency = currencyByCode[account?.currencyCode] || { decimals: 2 };
  const occ = schedule ? effectiveOccurrence(schedule, date) : null;
  const [kind, setKind] = useState(occ && occ.amountCents > 0 ? 'deposit' : 'withdrawal');
  const [amount, setAmount] = useState(occ ? centsToPlain(Math.abs(occ.amountCents), currency.decimals) : '');
  const [payee, setPayee] = useState(occ?.payee || '');
  const [category, setCategory] = useState(occ?.category || '');
  const [notes, setNotes] = useState(occ?.notes || '');
  const [error, setError] = useState('');

  if (!schedule) {
    return (
      <Modal title="Occurrence" onClose={closeModal}>
        <p className="text-sm text-muted">This schedule no longer exists.</p>
      </Modal>
    );
  }

  const applyEdits = () => {
    const cents = parseToCents(amount, currency.decimals);
    if (!cents) {
      setError('Enter an amount.');
      return false;
    }
    modifyOccurrence(schedule.id, date, {
      amountCents: (kind === 'withdrawal' ? -1 : 1) * Math.abs(cents),
      payee,
      category,
      notes,
    });
    return true;
  };

  const save = (e) => {
    e?.preventDefault();
    if (!applyEdits()) return;
    pushToast(`Changed only the ${formatDate(date, settings.dateFormat)} occurrence.`, 'success');
    closeModal();
  };

  const skip = () => {
    skipOccurrence(schedule.id, date);
    pushToast(`Skipped ${formatDate(date, settings.dateFormat)}. The rest of the series continues.`, 'success');
    closeModal();
  };

  const postNow = () => {
    if (!applyEdits()) return;
    postOccurrenceNow(schedule.id, date);
    pushToast('Posted to the register.', 'success');
    closeModal();
  };

  return (
    <Modal
      title="Edit this occurrence"
      onClose={closeModal}
      footer={
        <>
          <Button variant="ghost" onClick={() => openModal('schedule', { scheduleId: schedule.id })}>
            <Repeat size={14} /> Edit entire series
          </Button>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button variant="secondary" onClick={skip}>
              <SkipForward size={14} /> Skip
            </Button>
            <Button variant="secondary" onClick={postNow} title="Create the real transaction now, dated on its scheduled day">
              <CalendarCheck size={14} /> Post now
            </Button>
            <Button variant="primary" onClick={save}>
              Save occurrence
            </Button>
          </div>
        </>
      }
    >
      <form onSubmit={save} className="space-y-3">
        <div className="rounded-md border border-line bg-surface-2 px-3 py-2 text-xs text-muted">
          <span className="font-medium text-fg">{schedule.name || schedule.payee}</span> · {schedule.frequency} ·{' '}
          {account?.name} · scheduled for <span className="font-medium text-fg">{formatDate(date, settings.dateFormat)}</span>
          <br />
          Changes here apply to this date only.
        </div>
        <div className="flex items-end gap-3">
          <Segmented
            value={kind}
            onChange={setKind}
            options={[
              { value: 'withdrawal', label: '💸 Spent' },
              { value: 'deposit', label: '💰 Received' },
            ]}
          />
          <Field label="Amount" className="flex-1">
            <Input data-autofocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="num text-right font-semibold" />
          </Field>
        </div>
        <Field label="Payee">
          <Input value={payee} onChange={(e) => setPayee(e.target.value)} />
        </Field>
        <Field label="Category">
          <Input value={category} onChange={(e) => setCategory(e.target.value)} />
        </Field>
        <Field label="Notes">
          <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        {occ.isModified && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              resetOccurrence(schedule.id, date);
              closeModal();
            }}
          >
            <RotateCcw size={12} /> Reset to series values
          </Button>
        )}
        {error && <p className="text-sm text-neg">{error}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
