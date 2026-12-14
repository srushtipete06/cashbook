import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { computeBalances, indexByAccount } from './ledger.js';
import { currencyMap } from './currencies.js';
import { useAppState } from './store.js';

/** Derived, memoised data shared by every view. */
export function useLedger() {
  const s = useAppState();
  const txIndex = useMemo(() => indexByAccount(s.transactions), [s.transactions]);
  const currencies = useMemo(() => currencyMap(s.currencies), [s.currencies]);
  const balances = useMemo(() => {
    const out = {};
    for (const a of s.accounts) {
      out[a.id] = computeBalances(a, txIndex.get(a.id) || [], s.schedules, s.today, s.settings.projectionWindowDays);
    }
    return out;
  }, [s.accounts, txIndex, s.schedules, s.today, s.settings.projectionWindowDays]);
  // Categories, plus how often each is used for spending vs receiving (for the quick-pick chips).
  const { categories, spentRank, receivedRank } = useMemo(() => {
    const set = new Set();
    const spent = new Map();
    const received = new Map();
    const bump = (map, c) => map.set(c, (map.get(c) || 0) + 1);
    for (const t of s.transactions) {
      if (t.linkedTransferId) continue;
      const cats = t.splits?.length ? t.splits.map((sp) => sp.category) : [t.category];
      for (const c of cats) {
        if (!c || c === 'Split') continue;
        set.add(c);
        bump(t.amountCents < 0 ? spent : received, c);
      }
    }
    for (const sc of s.schedules) if (sc.category) set.add(sc.category);
    const rank = (map) => [...map.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
    return {
      categories: [...set].sort((a, b) => a.localeCompare(b)),
      spentRank: rank(spent),
      receivedRank: rank(received),
    };
  }, [s.transactions, s.schedules]);
  const payees = useMemo(() => {
    const last = new Map();
    const sorted = [...s.transactions].sort((a, b) => (a.date < b.date ? -1 : 1));
    for (const t of sorted) if (t.payee && !t.linkedTransferId) last.set(t.payee, t);
    return last;
  }, [s.transactions]);
  return { ...s, txIndex, currencyByCode: currencies, balances, categories, spentRank, receivedRank, payees };
}

/* ----------------------------------------------------------------- routing */

function parseHash() {
  const h = window.location.hash.replace(/^#\/?/, '');
  const [view = '', id = ''] = h.split('/');
  if (view === 'account' && id) return { view: 'account', id: decodeURIComponent(id) };
  if (view === 'khata') return { view, id: id ? decodeURIComponent(id) : undefined };
  if (['schedules', 'settings', 'reports', 'budgets'].includes(view)) return { view };
  return { view: 'dashboard' };
}

export function navigate(path) {
  window.location.hash = path;
}

function subscribeHash(fn) {
  window.addEventListener('hashchange', fn);
  return () => window.removeEventListener('hashchange', fn);
}

export function useRoute() {
  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash);
  return useMemo(() => parseHash(), [hash]);
}

/* ------------------------------------------------------------------ theme */

export function useApplyTheme(theme) {
  const [systemDark, setSystemDark] = useState(() => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false);
  const [systemContrast, setSystemContrast] = useState(() => window.matchMedia?.('(prefers-contrast: more)').matches ?? false);
  useEffect(() => {
    const dark = window.matchMedia?.('(prefers-color-scheme: dark)');
    const contrast = window.matchMedia?.('(prefers-contrast: more)');
    const onDark = (e) => setSystemDark(e.matches);
    const onContrast = (e) => setSystemContrast(e.matches);
    dark?.addEventListener?.('change', onDark);
    contrast?.addEventListener?.('change', onContrast);
    return () => {
      dark?.removeEventListener?.('change', onDark);
      contrast?.removeEventListener?.('change', onContrast);
    };
  }, []);
  const resolved =
    theme === 'system' ? (systemContrast ? 'high-contrast' : systemDark ? 'dark' : 'light') : theme;
  useEffect(() => {
    document.documentElement.dataset.theme = resolved;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved === 'light' ? '#f4f5f7' : resolved === 'dark' ? '#0b0e13' : '#000000');
  }, [resolved]);
  return resolved;
}

/* ------------------------------------------------------------ modal host */

let modal = null;
const modalListeners = new Set();

export function openModal(type, props = {}) {
  modal = { type, props, key: Date.now() };
  modalListeners.forEach((l) => l());
}

export function closeModal() {
  modal = null;
  modalListeners.forEach((l) => l());
}

export function useModalState() {
  return useSyncExternalStore(
    (fn) => {
      modalListeners.add(fn);
      return () => modalListeners.delete(fn);
    },
    () => modal
  );
}
