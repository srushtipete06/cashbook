import { useState } from 'react';
import { ArrowDown } from 'lucide-react';
import { Button, Field, Input, Modal, Select, Textarea } from './ui.jsx';
import { parseToCents } from '../lib/money.js';
import { STATUSES } from '../lib/ledger.js';
import { createTransfer, pushToast } from '../lib/store.js';
import { closeModal, useLedger } from '../lib/hooks.js';

export default function TransferModal({ fromAccountId, toAccountId }) {
  const { accounts, currencyByCode, today } = useLedger();
  const [fromId, setFromId] = useState(fromAccountId || accounts[0]?.id || '');
  const [toId, setToId] = useState(toAccountId || accounts.find((a) => a.id !== (fromAccountId || accounts[0]?.id))?.id || '');
  const [amount, setAmount] = useState('');
  const [received, setReceived] = useState('');
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState('Uncleared');
  const [error, setError] = useState('');

  const from = accounts.find((a) => a.id === fromId);
  const to = accounts.find((a) => a.id === toId);
  const crossCurrency = from && to && from.currencyCode !== to.currencyCode;

  const submit = (e) => {
    e?.preventDefault();
    if (!from || !to) return setError('Choose both accounts.');
    if (from.id === to.id) return setError('Choose two different accounts.');
    const cents = parseToCents(amount, currencyByCode[from.currencyCode]?.decimals ?? 2);
    if (!cents || cents <= 0) return setError('Enter an amount greater than zero.');
    let toCents = cents;
    if (crossCurrency) {
      toCents = parseToCents(received, currencyByCode[to.currencyCode]?.decimals ?? 2);
      if (!toCents || toCents <= 0) return setError(`Enter the amount received in ${to.currencyCode}.`);
    }
    createTransfer({ fromAccountId: from.id, toAccountId: to.id, date, amountCents: cents, toAmountCents: toCents, notes, status });
    pushToast(`Transferred between ${from.name} and ${to.name}.`, 'success');
    closeModal();
  };

  if (accounts.length < 2) {
    return (
      <Modal title="Transfer" onClose={closeModal} footer={<Button className="ml-auto" onClick={closeModal}>Close</Button>}>
        <p className="text-sm text-muted">You need at least two accounts to make a transfer.</p>
      </Modal>
    );
  }

  return (
    <Modal
      title="Transfer between accounts"
      onClose={closeModal}
      footer={
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" onClick={closeModal}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit}>
            Transfer
          </Button>
        </div>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        <Field label="From">
          <Select value={fromId} onChange={(e) => setFromId(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.currencyCode})
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex justify-center text-muted">
          <ArrowDown size={16} />
        </div>
        <Field label="To">
          <Select value={toId} onChange={(e) => setToId(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id} disabled={a.id === fromId}>
                {a.name} ({a.currencyCode})
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`Amount${from ? ` (${from.currencyCode})` : ''}`}>
            <Input data-autofocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="num text-right text-base font-semibold" placeholder="0.00" />
          </Field>
          <Field label="Date">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        {crossCurrency && (
          <Field label={`Amount received (${to.currencyCode})`} hint="The two accounts use different currencies, so enter what arrives.">
            <Input inputMode="decimal" value={received} onChange={(e) => setReceived(e.target.value)} className="num text-right" placeholder="0.00" />
          </Field>
        )}
        <Field label="Status (both sides)">
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </Field>
        <Field label="Notes">
          <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
        </Field>
        {error && <p className="text-sm text-neg">{error}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
