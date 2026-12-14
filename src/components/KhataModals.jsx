import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button, Field, Input, Modal, Select, Textarea, confirmDialog, cx } from './ui.jsx';
import { centsToPlain, formatCents } from '../lib/money.js';
import { amountInWords } from '../lib/india.js';
import { deleteKhataEntry, deleteParty, pushToast, saveKhataEntry, saveParty } from '../lib/store.js';
import { closeModal, navigate, useLedger } from '../lib/hooks.js';
import { CalcKeys, ModePicker, readAmount } from './TransactionModal.jsx';

export function PartyModal({ party }) {
  const isEdit = Boolean(party);
  const [name, setName] = useState(party?.name || '');
  const [phone, setPhone] = useState(party?.phone || '');
  const [notes, setNotes] = useState(party?.notes || '');
  const [error, setError] = useState('');

  const submit = (e) => {
    e?.preventDefault();
    if (!name.trim()) return setError('Enter a name.');
    if (phone && phone.replace(/\D/g, '').length < 10) return setError('Phone number looks too short.');
    const p = saveParty({ id: party?.id, name, phone, notes });
    closeModal();
    if (!isEdit) navigate(`/khata/${p.id}`);
  };

  const remove = async () => {
    const ok = await confirmDialog({
      title: `Delete ${party.name}?`,
      message: 'This removes the person and every udhaar entry with them. Entries already written to your accounts stay there.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    deleteParty(party.id);
    closeModal();
    navigate('/khata');
  };

  return (
    <Modal
      title={isEdit ? 'Edit person' : 'Add a person'}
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
        <Field label="Name">
          <Input data-autofocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Rahul, Sharma Kirana" />
        </Field>
        <Field label="Mobile number" hint="Optional. Used for WhatsApp reminders and calls.">
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="98765 43210" />
        </Field>
        <Field label="Notes">
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Optional" />
        </Field>
        {error && <p className="text-xs text-neg">{error}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}

/** direction 'gave' = you gave money (they owe you); 'got' = you got money. */
export function KhataEntryModal({ partyId, direction = 'gave', entry, presetCents }) {
  const { parties, accounts, currencyByCode, settings, today, khata } = useLedger();
  const party = parties.find((p) => p.id === (entry?.partyId || partyId));
  const currency = currencyByCode[settings.defaultCurrencyCode] || { code: 'INR', symbol: '₹', decimals: 2 };
  const isEdit = Boolean(entry);
  const [dir, setDir] = useState(entry ? (entry.amountCents > 0 ? 'gave' : 'got') : direction);
  const [amount, setAmount] = useState(entry ? centsToPlain(Math.abs(entry.amountCents), currency.decimals) : presetCents ? centsToPlain(presetCents, currency.decimals) : '');
  const [date, setDate] = useState(entry?.date || today);
  const [notes, setNotes] = useState(entry?.notes || '');
  const [mode, setMode] = useState(entry?.paymentMode || 'UPI');
  const inCur = accounts.filter((a) => a.currencyCode === settings.defaultCurrencyCode);
  const [recordIn, setRecordIn] = useState('');
  const [error, setError] = useState('');
  const cents = readAmount(amount, currency.decimals);

  const submit = (e) => {
    e?.preventDefault();
    if (cents === null || cents === 0) return setError('Enter an amount.');
    if (!date) return setError('Choose a date.');
    saveKhataEntry({
      id: entry?.id,
      partyId: party.id,
      date,
      amountCents: (dir === 'gave' ? 1 : -1) * Math.abs(cents),
      notes,
      paymentMode: mode,
      recordInAccountId: recordIn || null,
    });
    pushToast(dir === 'gave' ? `Noted: you gave ${party.name} ${formatCents(Math.abs(cents), currency)}` : `Noted: you got ${formatCents(Math.abs(cents), currency)} from ${party.name}`, 'success');
    closeModal();
  };

  const remove = async () => {
    const ok = await confirmDialog({ title: 'Delete this entry?', message: 'The balance with this person will change.', confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    deleteKhataEntry(entry.id);
    closeModal();
  };

  if (!party) return null;
  const tone = dir === 'gave' ? 'neg' : 'pos';
  return (
    <Modal
      title={`${party.name} · ${isEdit ? 'edit entry' : dir === 'gave' ? 'You gave' : 'You got'}`}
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
            <Button variant={tone === 'neg' ? 'danger' : 'primary'} onClick={submit}>
              Save
            </Button>
          </div>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Direction">
          {[
            { v: 'gave', label: '⬆️ You gave', hint: 'they owe you', cls: 'border-neg bg-neg/10 text-neg' },
            { v: 'got', label: '⬇️ You got', hint: 'paid back / you borrowed', cls: 'border-pos bg-pos/10 text-pos' },
          ].map((o) => (
            <button
              key={o.v}
              type="button"
              role="radio"
              aria-checked={dir === o.v}
              onClick={() => setDir(o.v)}
              className={cx('flex flex-col items-center justify-center rounded-xl border py-1.5 text-sm font-semibold', dir === o.v ? o.cls : 'border-line text-muted')}
            >
              {o.label}
              <span className="text-[11px] font-normal opacity-80">{o.hint}</span>
            </button>
          ))}
        </div>
        <Field label="Amount">
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-display text-xl text-muted">{currency.symbol}</span>
            <Input
              data-autofocus
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              className={cx('num h-12 pl-9 text-right font-display text-2xl font-semibold', tone === 'neg' ? 'text-neg' : 'text-pos')}
            />
          </div>
          <CalcKeys value={amount} onChange={setAmount} decimals={currency.decimals} />
          {cents ? <p className="mt-1 text-xs italic text-muted">{amountInWords(Math.abs(cents), currency)}</p> : null}
        </Field>
        <Field label="Date">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Paid by">
          <ModePicker value={mode} onChange={setMode} />
        </Field>
        <Field label="Note">
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Lunch at office, Goa trip share" />
        </Field>
        {!isEdit && inCur.length > 0 && (
          <Field label="Also write it in an account" hint="Optional. Adds the money to or from that account's register (category Udhaar).">
            <Select value={recordIn} onChange={(e) => setRecordIn(e.target.value)}>
              <option value="">No, only in khata</option>
              {inCur.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {cents ? (
          (() => {
            // Design: show where the balance lands after this entry.
            const others = khata.filter((k) => k.partyId === party.id && k.id !== entry?.id).reduce((t, k) => t + k.amountCents, 0);
            const after = others + (dir === 'gave' ? 1 : -1) * Math.abs(cents);
            const first = party.name.split(' ')[0];
            return (
              <p className={cx('rounded-xl px-3 py-2 text-sm', after > 0 ? 'bg-pos/10 text-pos' : after < 0 ? 'bg-neg/10 text-neg' : 'bg-surface-2 text-muted')}>
                {after > 0 ? (
                  <>After this, {first} will owe you <strong className="num">{formatCents(after, currency)}</strong>.</>
                ) : after < 0 ? (
                  <>After this, you will owe {first} <strong className="num">{formatCents(-after, currency)}</strong>.</>
                ) : (
                  <>After this, you and {first} are settled ✅</>
                )}
              </p>
            );
          })()
        ) : null}
        {error && <p className="text-xs text-neg">{error}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
