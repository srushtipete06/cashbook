import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button, Field, Input, Modal, Select, Toggle, confirmDialog } from './ui.jsx';
import { centsToPlain, parseToCents } from '../lib/money.js';
import { ACCOUNT_TYPES } from '../lib/ledger.js';
import { deleteAccount, pushToast, saveAccount, setAccountArchived } from '../lib/store.js';
import { closeModal, navigate, useLedger } from '../lib/hooks.js';

export default function AccountModal({ account, presetType }) {
  const { currencies, currencyByCode, settings, txIndex, schedules } = useLedger();
  const isEdit = Boolean(account);
  const [name, setName] = useState(account?.name || '');
  const [type, setType] = useState(account?.type || presetType || 'Checking');
  const [currencyCode, setCurrencyCode] = useState(account?.currencyCode || settings.defaultCurrencyCode || 'USD');
  const dec = currencyByCode[currencyCode]?.decimals ?? 2;
  const [opening, setOpening] = useState(account ? centsToPlain(account.openingBalanceCents, currencyByCode[account.currencyCode]?.decimals ?? 2) : '');
  const [showProjected, setShowProjected] = useState(account?.showProjectedInList ?? true);
  const [errors, setErrors] = useState({});
  const txCount = account ? (txIndex.get(account.id) || []).length : 0;

  const submit = (e) => {
    e?.preventDefault();
    const errs = {};
    if (!name.trim()) errs.name = 'Give the account a name.';
    const cents = opening.trim() === '' ? 0 : parseToCents(opening, dec);
    if (cents === null) errs.opening = 'Enter a valid amount (use a minus sign for money owed).';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const saved = saveAccount({
      id: account?.id,
      name,
      type,
      currencyCode,
      openingBalanceCents: cents,
      showProjectedInList: showProjected,
    });
    pushToast(isEdit ? 'Account updated.' : 'Account created.', 'success');
    closeModal();
    if (!isEdit) navigate(`/account/${saved.id}`);
  };

  const remove = async () => {
    const scheduleCount = schedules.filter((s) => s.accountId === account.id).length;
    const ok = await confirmDialog({
      title: `Delete “${account.name}”?`,
      message: `This permanently deletes the account, its ${txCount} transaction${txCount === 1 ? '' : 's'} and ${scheduleCount} schedule${scheduleCount === 1 ? '' : 's'}. Transfers to other accounts stay in those accounts as regular transactions.`,
      confirmLabel: 'Delete account',
      danger: true,
    });
    if (!ok) return;
    deleteAccount(account.id);
    pushToast('Account deleted.', 'success');
    closeModal();
    navigate('/');
  };

  const negativeHint = type === 'Credit Card' || type === 'Liability';

  return (
    <Modal
      title={isEdit ? 'Edit account' : 'New account'}
      onClose={closeModal}
      footer={
        <>
          {isEdit && (
            <Button variant="danger-ghost" onClick={remove}>
              <Trash2 size={15} /> Delete
            </Button>
          )}
          {isEdit && (
            <Button
              variant="ghost"
              onClick={() => {
                setAccountArchived(account.id, !account.archived);
                pushToast(account.archived ? 'Account is back on the home screen.' : 'Account archived. Find it under Archived on the home screen.', 'success');
                closeModal();
              }}
              title="Archived accounts keep their history but leave the home screen and totals"
            >
              📦 {account.archived ? 'Unarchive' : 'Archive'}
            </Button>
          )}
          <div className="ml-auto flex gap-2">
            <Button variant="ghost" onClick={closeModal}>
              Cancel
            </Button>
            <Button variant="primary" onClick={submit}>
              {isEdit ? 'Save' : 'Create account'}
            </Button>
          </div>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        <Field label="Name" error={errors.name}>
          <Input data-autofocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. HDFC Savings A/c" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type">
            <Select value={type} onChange={(e) => setType(e.target.value)}>
              {ACCOUNT_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </Select>
          </Field>
          <Field label="Currency" hint={isEdit && txCount ? 'Changing currency does not convert amounts.' : undefined}>
            <Select value={currencyCode} onChange={(e) => setCurrencyCode(e.target.value)}>
              {currencies.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field
          label="Opening balance"
          error={errors.opening}
          hint={negativeHint ? 'Enter money owed as a negative number, e.g. -1250.00' : 'The balance before your first transaction.'}
        >
          <Input inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} className="num text-right" placeholder="0.00" />
        </Field>
        <Toggle
          checked={showProjected}
          onChange={setShowProjected}
          label="Show projected Ending balance in account list"
          description="Displays the balance after upcoming and scheduled transactions on the dashboard card."
        />
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
