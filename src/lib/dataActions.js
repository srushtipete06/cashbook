// User-facing data flows shared by several screens: demo data, backup export and restore.
import { confirmDialog } from '../components/ui.jsx';
import { buildBackup, validateBackup } from './backup.js';
import { decryptEnvelope, encryptText, isEncryptedEnvelope } from './crypto.js';
import { downloadText } from './csv.js';
import { buildDemoBackup } from './demo.js';
import { getState, pushToast, restoreFromBackup } from './store.js';
import { navigate, openModal } from './hooks.js';

export async function loadDemo() {
  const s = getState();
  if (s.accounts.length || s.transactions.length) {
    const ok = await confirmDialog({
      title: 'Load demo data?',
      message: 'Demo data replaces everything currently stored in this browser. Export a backup first if you want to keep it.',
      confirmLabel: 'Replace with demo data',
      danger: true,
    });
    if (!ok) return;
  }
  try {
    await restoreFromBackup(buildDemoBackup(s.today, s.settings));
    pushToast('Demo data loaded: 7 accounts, budgets, udhaar khata, transfers, splits and schedules.', 'success');
    navigate('/');
  } catch (err) {
    pushToast('Could not load demo data: ' + err.message, 'error');
  }
}

function stamp() {
  return getState().today;
}

export function exportJsonBackup() {
  const json = JSON.stringify(buildBackup(getState()), null, 2);
  downloadText(`arthaflow-backup-${stamp()}.json`, json, 'application/json');
  pushToast('Backup downloaded.', 'success');
}

export function exportEncryptedBackup() {
  openModal('password', {
    mode: 'set',
    title: 'Encrypted backup',
    description: 'Your data is encrypted in this browser with AES-GCM (key derived from your password with PBKDF2) before the file is saved.',
    onSubmit: async (password) => {
      const envelope = await encryptText(JSON.stringify(buildBackup(getState())), password);
      downloadText(`arthaflow-backup-${stamp()}.cashflow.enc`, envelope, 'application/octet-stream');
      pushToast('Encrypted backup downloaded.', 'success');
    },
  });
}

async function confirmAndRestore(obj) {
  const clean = validateBackup(obj); // throws with a precise message; nothing has been written yet
  const when = obj.exportedAt ? new Date(obj.exportedAt).toLocaleString() : 'an unknown date';
  const ok = await confirmDialog({
    title: 'Replace all data with this backup?',
    message: `Backup from ${when}: ${clean.accounts.length} accounts, ${clean.transactions.length} transactions, ${clean.schedules.length} schedules, ${clean.budgets.length} budgets, ${clean.parties.length} khata contacts. Everything currently in this browser will be replaced.`,
    confirmLabel: 'Restore backup',
    danger: true,
  });
  if (!ok) return false;
  await restoreFromBackup(obj);
  pushToast('Backup restored.', 'success');
  navigate('/');
  return true;
}

/**
 * Restore from a .json or .cashflow.enc file. Throws a readable error if anything is wrong;
 * existing data is only replaced after full validation and a single atomic write.
 */
export async function restoreFromFile(file) {
  const text = await file.text();
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error('This file is not an ArthaFlow backup (it is not valid JSON).');
  }
  if (isEncryptedEnvelope(obj)) {
    openModal('password', {
      mode: 'enter',
      title: 'Unlock encrypted backup',
      description: `Enter the password used when “${file.name}” was created.`,
      onSubmit: async (password) => {
        const plain = await decryptEnvelope(obj, password);
        let inner;
        try {
          inner = JSON.parse(plain);
        } catch {
          throw new Error('The decrypted data is damaged.');
        }
        await confirmAndRestore(inner);
      },
    });
    return;
  }
  await confirmAndRestore(obj);
}
