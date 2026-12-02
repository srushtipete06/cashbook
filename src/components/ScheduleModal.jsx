import { useMemo, useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { Button, Checkbox, Field, Input, Modal, Segmented, Select, Textarea, confirmDialog } from './ui.jsx';
import { centsToPlain, formatCents, parseToCents } from '../lib/money.js';
import { formatDate } from '../lib/dates.js';
import { FREQUENCIES, occurrenceDates } from '../lib/schedules.js';
import { deleteSchedule, pushToast, resetOccurrence, saveSchedule, unskipOccurrence } from '../lib/store.js';
import { closeModal, useLedger } from '../lib/hooks.js';

export async function confirmDeleteSchedule(schedule, postedCount) {
  const choice = await confirmDialog({
    title: 'Delete this schedule?',
    message: `Future occurrences of “${schedule.name || schedule.payee}” will stop. ${postedCount} transaction${postedCount === 1 ? ' has' : 's have'} already been posted to the register.`,
    choices: [
      { label: 'Keep posted transactions', value: 'keep', variant: 'secondary' },
      { label: 'Delete posted too', value: 'all', variant: 'danger' },
    ],
  });
  if (!choice) return false;
  deleteSchedule(schedule.id, { deletePosted: choice === 'all' });
  pushToast('Schedule deleted.', 'success');
  return true;
}

export default function ScheduleModal({ schedule: initial, accountId, scheduleId }) {
  const { accounts, currencyByCode, categories, today, settings, schedules, transactions } = useLedger();
  const schedule = initial || (scheduleId ? schedules.find((s) => s.id === scheduleId) : null);
  const live = schedule ? schedules.find((s) => s.id === schedule.id) || schedule : null;
  const isEdit = Boolean(schedule);
  const [acctId, setAcctId] = useState(schedule?.accountId || accountId || accounts[0]?.id || '');
  const account = accounts.find((a) => a.id === acctId);
  const currency = currencyByCode[account?.currencyCode] || { decimals: 2, symbol: '' };
  const [name, setName] = useState(schedule?.name || '');
  const [payee, setPayee] = useState(schedule?.payee || '');
  const [category, setCategory] = useState(schedule?.category || '');
  const [notes, setNotes] = useState(schedule?.notes || '');
  const [kind, setKind] = useState(schedule ? (schedule.amountCents > 0 ? 'deposit' : 'withdrawal') : 'withdrawal');
  const [amount, setAmount] = useState(schedule ? centsToPlain(Math.abs(schedule.amountCents), currency.decimals) : '');
  const [frequency, setFrequency] = useState(schedule?.frequency || 'Monthly');
  const [startDate, setStartDate] = useState(schedule?.startDate || today);
  const [endDate, setEndDate] = useState(schedule?.endDate || '');
  const [postPast, setPostPast] = useState(false);
  const [errors, setErrors] = useState({});

  const pastCount = useMemo(() => {
    if (isEdit || !startDate || startDate >= today) return 0;
    return occurrenceDates({ startDate, frequency, endDate: endDate || null }, startDate, today).length;
  }, [isEdit, startDate, frequency, endDate, today]);

  const preview = useMemo(() => {
    if (!startDate) return [];
    const from = startDate > today ? startDate : today;
    return occurrenceDatesLimited({ startDate, frequency, endDate: endDate || null }, from, 4);
  }, [startDate, frequency, endDate, today]);

  const submit = (e) => {
    e?.preventDefault();
    const errs = {};
    if (!account) errs.account = 'Choose an account.';
    const cents = parseToCents(amount, currency.decimals);
    if (!cents) errs.amount = 'Enter an amount.';
    if (!payee.trim() && !name.trim()) errs.payee = 'Enter a payee or a name.';
    if (!startDate) errs.startDate = 'Choose a start date.';
    if (endDate && endDate < startDate) errs.endDate = 'End date must be after the start date.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    saveSchedule(
      {
        id: schedule?.id,
        name,
        accountId: account.id,
        payee: payee || name,
        category,
        notes,
        amountCents: (kind === 'withdrawal' ? -1 : 1) * Math.abs(cents),
        frequency,
        startDate,
        endDate: endDate || null,
      },
      { postPast }
    );
    pushToast(isEdit ? 'Series updated. Future occurrences use the new values.' : 'Schedule created.', 'success');
    closeModal();
  };

  const remove = async () => {
    const posted = transactions.filter((t) => t.scheduleId === schedule.id).length;
    if (await confirmDeleteSchedule(schedule, posted)) closeModal();
  };

  const modified = Object.entries(live?.modifiedOccurrences || {}).filter(([d]) => d > today);

  return (
    <Modal
      title={isEdit ? 'Edit every time it repeats' : 'Add something that repeats'}
      onClose={closeModal}
      footer={
        <>
          {isEdit && (
            <Button variant="danger-ghost" onClick={remove}>
              <Trash2 size={15} /> Delete series
            </Button>
          )}
          <div className="ml-auto flex gap-2">
            <Button variant="ghost" onClick={closeModal}>
              Cancel
            </Button>
            <Button variant="primary" onClick={submit}>
              {isEdit ? 'Save series' : 'Create schedule'}
            </Button>
          </div>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name (optional)">
            <Input data-autofocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Rent" />
          </Field>
          <Field label="Account" error={errors.account}>
            <Select value={acctId} onChange={(e) => setAcctId(e.target.value)}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Payee" error={errors.payee}>
          <Input value={payee} onChange={(e) => setPayee(e.target.value)} placeholder="Who is paid / who pays you" />
        </Field>
        <div className="flex items-end gap-3">
          <Segmented
            value={kind}
            onChange={setKind}
            options={[
              { value: 'withdrawal', label: '💸 Spent' },
              { value: 'deposit', label: '💰 Received' },
            ]}
          />
          <Field label={`Amount (${account?.currencyCode || ''})`} error={errors.amount} className="flex-1">
            <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="num text-right font-semibold" placeholder="0.00" />
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Repeats">
            <Select value={frequency} onChange={(e) => setFrequency(e.target.value)}>
              {FREQUENCIES.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </Select>
          </Field>
          <Field label="Starts" error={errors.startDate}>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
          <Field label="Ends (optional)" error={errors.endDate}>
            <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </Field>
        </div>
        <Field label="Category">
          <Input value={category} onChange={(e) => setCategory(e.target.value)} list="sched-category-list" placeholder="e.g. Housing" />
          <datalist id="sched-category-list">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field label="Notes">
          <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
        </Field>

        {pastCount > 0 && (
          <label className="flex items-start gap-2 rounded-md border border-line bg-surface-2 px-3 py-2 text-sm">
            <Checkbox checked={postPast} onChange={setPostPast} label="Post past occurrences" className="mt-0.5" />
            <span>
              Also post the {pastCount} past occurrence{pastCount === 1 ? '' : 's'} since {formatDate(startDate, settings.dateFormat)}
              <span className="block text-xs text-muted">Leave off if you already entered them by hand.</span>
            </span>
          </label>
        )}
        {isEdit && (
          <p className="text-xs text-muted">
            Saving changes the whole series from now on. Transactions already posted stay as they are. To change only one
            date, use “Edit this occurrence” on that row in the register.
          </p>
        )}

        {preview.length > 0 && (
          <div className="text-xs text-muted">
            Next:{' '}
            {preview.map((d) => formatDate(d, settings.dateFormat)).join(' · ')}
          </div>
        )}

        {isEdit && (live?.skippedDates?.length > 0 || modified.length > 0) && (
          <div className="rounded-md border border-line">
            <div className="border-b border-line bg-surface-2 px-3 py-1.5 text-xs font-medium text-muted">Exceptions</div>
            <ul className="divide-y divide-line text-sm">
              {(live.skippedDates || []).map((d) => (
                <li key={'s' + d} className="flex items-center justify-between px-3 py-1.5">
                  <span>
                    {formatDate(d, settings.dateFormat)} <span className="text-xs text-muted">— skipped</span>
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => unskipOccurrence(live.id, d)}>
                    <RotateCcw size={12} /> Restore
                  </Button>
                </li>
              ))}
              {modified.map(([d, o]) => (
                <li key={'m' + d} className="flex items-center justify-between px-3 py-1.5">
                  <span>
                    {formatDate(d, settings.dateFormat)}{' '}
                    <span className="text-xs text-muted">
                      — changed{o.amountCents !== undefined ? ` to ${formatCents(o.amountCents, currency)}` : ''}
                      {o.payee ? `, payee “${o.payee}”` : ''}
                    </span>
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => resetOccurrence(live.id, d)}>
                    <RotateCcw size={12} /> Reset
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}

function occurrenceDatesLimited(schedule, from, count) {
  const to = new Date(Date.parse(from + 'T00:00:00Z') + 800 * 86400000).toISOString().slice(0, 10);
  return occurrenceDates(schedule, from, to).slice(0, count);
}
