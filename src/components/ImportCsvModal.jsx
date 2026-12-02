import { useState } from 'react';
import { FileUp } from 'lucide-react';
import { Button, Checkbox, Field, Modal, Select, cx } from './ui.jsx';
import { csvToDrafts } from '../lib/csv.js';
import { formatCents } from '../lib/money.js';
import { formatDate } from '../lib/dates.js';
import { importTransactions, pushToast } from '../lib/store.js';
import { closeModal, useLedger } from '../lib/hooks.js';

export default function ImportCsvModal({ accountId }) {
  const { accounts, currencyByCode, settings } = useLedger();
  const [acctId, setAcctId] = useState(accountId || accounts[0]?.id || '');
  const [fileName, setFileName] = useState('');
  const [text, setText] = useState('');
  const [skipBad, setSkipBad] = useState(false);
  const account = accounts.find((a) => a.id === acctId);
  const currency = currencyByCode[account?.currencyCode] || { decimals: 2, symbol: '' };
  const result = text ? csvToDrafts(text, { decimals: currency.decimals, dateFormat: settings.dateFormat }) : null;
  const canImport = result && result.drafts.length > 0 && (result.errors.length === 0 || skipBad);

  const onFile = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFileName(f.name);
    setText(await f.text());
    setSkipBad(false);
  };

  const doImport = () => {
    const n = importTransactions(account.id, result.drafts);
    pushToast(`Imported ${n} transaction${n === 1 ? '' : 's'} into ${account.name}.`, 'success');
    closeModal();
  };

  return (
    <Modal
      title="Import transactions from CSV"
      onClose={closeModal}
      width="max-w-2xl"
      footer={
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" onClick={closeModal}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!canImport} onClick={doImport}>
            Import {result?.drafts.length || ''} rows
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Into account">
            <Select value={acctId} onChange={(e) => setAcctId(e.target.value)}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currencyCode})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="CSV file" hint={`Needs Date and Amount (or Debit/Credit) columns. Dates as YYYY-MM-DD or ${settings.dateFormat}.`}>
            <label className="flex h-9 cursor-pointer items-center gap-2 rounded-md border border-dashed border-line-strong bg-surface-2 px-3 text-sm hover:border-accent">
              <FileUp size={15} className="text-muted" />
              <span className="truncate">{fileName || 'Choose a .csv file…'}</span>
              <input type="file" accept=".csv,text/csv" className="sr-only" onChange={onFile} />
            </label>
          </Field>
        </div>

        {result && (
          <>
            <div className="text-sm">
              <strong>{result.drafts.length}</strong> rows ready
              {result.errors.length > 0 && (
                <>
                  , <strong className="text-neg">{result.errors.length}</strong> with problems
                </>
              )}
              .
            </div>
            {result.errors.length > 0 && (
              <div className="rounded-md border border-neg/40 bg-neg/8 p-3 text-xs">
                <ul className="max-h-28 list-disc space-y-0.5 overflow-auto pl-4">
                  {result.errors.slice(0, 50).map((er) => (
                    <li key={er}>{er}</li>
                  ))}
                </ul>
                {result.drafts.length > 0 && (
                  <label className="mt-2 flex items-center gap-2 text-sm">
                    <Checkbox checked={skipBad} onChange={setSkipBad} label="Skip rows with problems" />
                    Import the {result.drafts.length} good rows and skip the rest
                  </label>
                )}
              </div>
            )}
            {result.drafts.length > 0 && (
              <div className="overflow-hidden rounded-md border border-line">
                <table className="w-full text-xs">
                  <thead className="bg-surface-2 text-muted">
                    <tr>
                      <th className="px-2 py-1.5 text-left font-medium">Date</th>
                      <th className="px-2 py-1.5 text-left font-medium">Payee</th>
                      <th className="px-2 py-1.5 text-left font-medium">Category</th>
                      <th className="px-2 py-1.5 text-right font-medium">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {result.drafts.slice(0, 8).map((d, i) => (
                      <tr key={i}>
                        <td className="num px-2 py-1">{formatDate(d.date, settings.dateFormat)}</td>
                        <td className="max-w-48 truncate px-2 py-1">{d.payee}</td>
                        <td className="px-2 py-1 text-muted">{d.category}</td>
                        <td className={cx('num px-2 py-1 text-right', d.amountCents < 0 ? 'text-neg' : 'text-pos')}>
                          {formatCents(d.amountCents, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {result.drafts.length > 8 && (
                  <div className="border-t border-line px-2 py-1 text-xs text-muted">…and {result.drafts.length - 8} more</div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
