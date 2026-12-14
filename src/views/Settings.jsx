import { useState } from 'react';
import { Database, Download, HardDrive, Keyboard, Lock, Plus, Trash2, TriangleAlert, Upload } from 'lucide-react';
import { Button, Card, Field, Input, Select, Segmented, Toggle, confirmDialog, cx } from '../components/ui.jsx';
import { DATE_FORMATS, formatDate } from '../lib/dates.js';
import { LOCK_DELAYS, PROJECTION_WINDOWS } from '../lib/settings.js';
import { removePin } from '../lib/lock.js';
import { deleteCurrency, eraseAll, pushToast, saveCurrency, saveSettings } from '../lib/store.js';
import { exportEncryptedBackup, exportJsonBackup, loadDemo, restoreFromFile } from '../lib/dataActions.js';
import { navigate, openModal, useLedger } from '../lib/hooks.js';

function Section({ title, description, children }) {
  return (
    <Card className="p-4">
      <h2 className="font-display text-lg font-semibold leading-tight">{title}</h2>
      {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
      <div className="mt-3 space-y-3">{children}</div>
    </Card>
  );
}

function Row({ label, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-sm">{label}</span>
      {children}
    </div>
  );
}

export default function Settings() {
  const { settings, currencies, accounts, transactions, schedules, today, storageOk, error, lock } = useLedger();
  const [restoreError, setRestoreError] = useState('');
  const [newCur, setNewCur] = useState({ code: '', symbol: '', name: '', decimals: '2' });
  const [curError, setCurError] = useState('');

  const onRestoreFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoreError('');
    try {
      await restoreFromFile(file);
    } catch (err) {
      setRestoreError(err?.message || String(err));
      pushToast('Restore failed — your existing data was not changed.', 'error');
    }
  };

  const addCurrency = (e) => {
    e.preventDefault();
    const code = newCur.code.trim().toUpperCase();
    if (!/^[A-Z0-9]{2,6}$/.test(code)) return setCurError('Code must be 2–6 letters or digits.');
    if (currencies.some((c) => c.code === code && !c.isCustom)) return setCurError(`${code} is already built in.`);
    if (!newCur.symbol.trim()) return setCurError('Enter a symbol.');
    saveCurrency({ code, symbol: newCur.symbol, name: newCur.name || code, decimals: Number(newCur.decimals) });
    setNewCur({ code: '', symbol: '', name: '', decimals: '2' });
    setCurError('');
    pushToast(`Currency ${code} saved.`, 'success');
  };

  const removeCurrency = (code) => {
    try {
      deleteCurrency(code);
      pushToast(`Currency ${code} removed.`, 'success');
    } catch (err) {
      pushToast(err.message, 'error');
    }
  };

  const erase = async () => {
    const ok = await confirmDialog({
      title: 'Erase all data?',
      message: 'Deletes every account, transaction and schedule stored in this browser. Export a backup first if you might need it.',
      confirmLabel: 'Erase everything',
      danger: true,
    });
    if (!ok) return;
    await eraseAll();
    pushToast('All data erased.', 'success');
  };

  const custom = currencies.filter((c) => c.isCustom);

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-20">
      <h1 className="font-display text-2xl font-semibold">Settings</h1>

      <div className="grid grid-cols-3 gap-2 lg:hidden">
        {[
          ['🎯', 'Budgets', '/budgets'],
          ['🔁', 'Repeating', '/schedules'],
          ['📊', 'Reports', '/reports'],
        ].map(([emoji, label, path]) => (
          <button key={path} onClick={() => navigate(path)} className="flex flex-col items-center gap-1 rounded-2xl border border-line bg-surface py-3 text-xs font-semibold active:scale-95">
            <span className="text-xl" aria-hidden="true">{emoji}</span>
            {label}
          </button>
        ))}
      </div>

      <Section title="App lock" description="Ask for a PIN when ArthaFlow opens. The PIN stays on this device and is never put in a backup.">
        {lock ? (
          <>
            <Row label="🔒 PIN is on">
              <div className="flex gap-2">
                <Button size="sm" onClick={() => openModal('pin')}>
                  Change PIN
                </Button>
                <Button
                  size="sm"
                  variant="danger-ghost"
                  onClick={async () => {
                    const ok = await confirmDialog({ title: 'Turn off the app lock?', message: 'Anyone with this phone can open ArthaFlow.', confirmLabel: 'Turn off', danger: true });
                    if (ok) {
                      removePin();
                      pushToast('App lock is off.', 'success');
                    }
                  }}
                >
                  Turn off
                </Button>
              </div>
            </Row>
            <Row label="Lock again after leaving the app for">
              <Select value={settings.lockAfterMinutes} onChange={(e) => saveSettings({ lockAfterMinutes: Number(e.target.value) })} className="w-48">
                {LOCK_DELAYS.map((m) => (
                  <option key={m} value={m}>
                    {m === 0 ? 'Right away' : `${m} minute${m === 1 ? '' : 's'}`}
                  </option>
                ))}
              </Select>
            </Row>
          </>
        ) : (
          <Button onClick={() => openModal('pin')}>
            <Lock size={14} /> Set a PIN
          </Button>
        )}
      </Section>

      {!storageOk && (
        <div className="flex items-start gap-2 rounded-lg border border-neg bg-neg/8 p-3 text-sm">
          <TriangleAlert size={16} className="mt-0.5 shrink-0 text-neg" />
          <span>
            Local storage is unavailable ({error}). Changes will be lost when you close this tab. Private browsing modes
            often block IndexedDB.
          </span>
        </div>
      )}

      <Section title="Appearance">
        <Row label="Theme">
          <Segmented
            value={settings.theme}
            onChange={(v) => saveSettings({ theme: v })}
            options={[
              { value: 'system', label: 'System' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
              { value: 'high-contrast', label: 'High contrast' },
            ]}
          />
        </Row>
        <Row label="Date format">
          <Segmented
            value={settings.dateFormat}
            onChange={(v) => saveSettings({ dateFormat: v })}
            options={DATE_FORMATS.map((f) => ({ value: f, label: formatDate(today, f) }))}
          />
        </Row>
      </Section>

      <Section title="Register & balances">
        <Row label="Same-day order">
          <Select value={settings.sameDaySortOrder} onChange={(e) => saveSettings({ sameDaySortOrder: e.target.value })} className="w-48">
            <option value="oldest-first">Oldest entry first</option>
            <option value="newest-first">Newest entry first</option>
            <option value="largest-first">Deposits first (largest)</option>
          </Select>
        </Row>
        <Row label="Projection window (Ending balance)">
          <Select value={settings.projectionWindowDays} onChange={(e) => saveSettings({ projectionWindowDays: Number(e.target.value) })} className="w-48">
            {PROJECTION_WINDOWS.map((d) => (
              <option key={d} value={d}>
                {d} days
              </option>
            ))}
          </Select>
        </Row>
        <Row label="Default currency for new accounts">
          <Select value={settings.defaultCurrencyCode} onChange={(e) => saveSettings({ defaultCurrencyCode: e.target.value })} className="w-48">
            {currencies.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} — {c.name}
              </option>
            ))}
          </Select>
        </Row>
        <Toggle
          checked={settings.showProjectedBalancesOnDashboard}
          onChange={(v) => saveSettings({ showProjectedBalancesOnDashboard: v })}
          label="Show projected Ending balances on the dashboard"
          description="Each account can also opt out in its own settings."
        />
      </Section>

      <Section title="Currencies" description={`${currencies.length - custom.length} built in. Add your own for anything missing.`}>
        {custom.length > 0 && (
          <ul className="divide-y divide-line rounded-md border border-line text-sm">
            {custom.map((c) => {
              const used = accounts.some((a) => a.currencyCode === c.code);
              return (
                <li key={c.code} className="flex items-center justify-between px-3 py-1.5">
                  <span>
                    <span className="font-medium">{c.code}</span> <span className="text-muted">{c.symbol} · {c.name} · {c.decimals} decimals</span>
                  </span>
                  <Button size="sm" variant="danger-ghost" disabled={used} title={used ? 'In use by an account' : 'Remove'} onClick={() => removeCurrency(c.code)}>
                    <Trash2 size={13} />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        <form onSubmit={addCurrency} className="grid grid-cols-2 gap-2 sm:grid-cols-[90px_80px_1fr_90px_auto] sm:items-end">
          <Field label="Code">
            <Input value={newCur.code} onChange={(e) => setNewCur({ ...newCur, code: e.target.value })} placeholder="BTC" maxLength={6} />
          </Field>
          <Field label="Symbol">
            <Input value={newCur.symbol} onChange={(e) => setNewCur({ ...newCur, symbol: e.target.value })} placeholder="₿" maxLength={5} />
          </Field>
          <Field label="Name">
            <Input value={newCur.name} onChange={(e) => setNewCur({ ...newCur, name: e.target.value })} placeholder="Bitcoin" />
          </Field>
          <Field label="Decimals">
            <Select value={newCur.decimals} onChange={(e) => setNewCur({ ...newCur, decimals: e.target.value })}>
              {[0, 1, 2, 3, 4].map((d) => (
                <option key={d}>{d}</option>
              ))}
            </Select>
          </Field>
          <Button type="submit" variant="primary" className="col-span-2 sm:col-span-1">
            <Plus size={14} /> Add
          </Button>
        </form>
        {curError && <p className="text-xs text-neg">{curError}</p>}
      </Section>

      <Section
        title="Backup & restore"
        description="Everything stays on this device. Backups are single files you keep yourself."
      >
        <div className="flex flex-wrap gap-2">
          <Button onClick={exportJsonBackup}>
            <Download size={14} /> Export backup (.json)
          </Button>
          <Button onClick={exportEncryptedBackup}>
            <Lock size={14} /> Export encrypted (.cashflow.enc)
          </Button>
          <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-sm font-medium hover:border-line-strong hover:bg-surface-2">
            <Upload size={14} /> Restore from file…
            <input type="file" accept=".json,.enc,application/json" className="sr-only" onChange={onRestoreFile} />
          </label>
        </div>
        <p className="text-xs text-muted">
          Restores are checked completely before anything is replaced, then written in one step. If the file is damaged or
          the password is wrong, your current data is left exactly as it is.
        </p>
        {restoreError && (
          <div className="flex items-start gap-2 rounded-md border border-neg bg-neg/8 p-3 text-sm">
            <TriangleAlert size={15} className="mt-0.5 shrink-0 text-neg" />
            <span>
              <strong>Restore failed.</strong> {restoreError} Nothing was changed.
            </span>
          </div>
        )}
      </Section>

      <Section title="Data">
        <div className="flex items-center gap-2 text-xs text-muted">
          <HardDrive size={14} /> {accounts.length} accounts · {transactions.length} transactions · {schedules.length} schedules ·{' '}
          <span className={cx(storageOk ? 'text-pos' : 'text-neg')}>{storageOk ? 'saved in IndexedDB' : 'not persisted'}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={loadDemo}>
            <Database size={14} /> Load demo data
          </Button>
          <Button variant="danger-ghost" onClick={erase}>
            <Trash2 size={14} /> Erase all data
          </Button>
        </div>
      </Section>

      <Section title="Keyboard shortcuts">
        <ul className="grid gap-1.5 text-sm sm:grid-cols-2">
          {[
            ['N', 'New transaction'],
            ['T', 'New transfer'],
            ['/', 'Focus register search'],
            ['Esc', 'Close dialog / clear search'],
            ['G then D', 'Go to dashboard'],
            ['G then S', 'Go to schedules'],
          ].map(([k, label]) => (
            <li key={k} className="flex items-center gap-2">
              <kbd className="min-w-10 rounded border border-line bg-surface-2 px-1.5 py-0.5 text-center font-mono text-xs">{k}</kbd>
              <span className="text-muted">{label}</span>
            </li>
          ))}
        </ul>
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <Keyboard size={13} /> Shortcuts are ignored while you are typing in a field.
        </p>
      </Section>
    </div>
  );
}
