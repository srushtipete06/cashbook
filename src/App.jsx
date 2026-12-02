import { useEffect, useRef } from 'react';
import { LayoutDashboard, Plus, Repeat, Settings as SettingsIcon, Wallet } from 'lucide-react';
import Dashboard, { TYPE_ICONS } from './views/Dashboard.jsx';
import Register from './views/Register.jsx';
import Schedules from './views/Schedules.jsx';
import Settings from './views/Settings.jsx';
import TransactionModal from './components/TransactionModal.jsx';
import TransferModal from './components/TransferModal.jsx';
import AccountModal from './components/AccountModal.jsx';
import ScheduleModal from './components/ScheduleModal.jsx';
import OccurrenceModal from './components/OccurrenceModal.jsx';
import ImportCsvModal from './components/ImportCsvModal.jsx';
import PasswordModal from './components/PasswordModal.jsx';
import { ConfirmHost, Toasts, cx, isModalOpen } from './components/ui.jsx';
import { formatCents } from './lib/money.js';
import { getState, refreshToday, runAutoPost } from './lib/store.js';
import { navigate, openModal, useApplyTheme, useLedger, useModalState, useRoute } from './lib/hooks.js';

const MODALS = {
  transaction: TransactionModal,
  transfer: TransferModal,
  account: AccountModal,
  schedule: ScheduleModal,
  occurrence: OccurrenceModal,
  importCsv: ImportCsvModal,
  password: PasswordModal,
};

function ModalHost() {
  const m = useModalState();
  if (!m) return null;
  const C = MODALS[m.type];
  return C ? <C key={m.key} {...m.props} /> : null;
}

function isTypingTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

function useShortcuts(route) {
  const pendingG = useRef(0);
  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isModalOpen() || isTypingTarget(e.target)) return;
      const k = e.key;
      const now = Date.now();
      if (now - pendingG.current < 1000) {
        pendingG.current = 0;
        if (k === 'd' || k === 'D') return navigate('/');
        if (k === 's' || k === 'S') return navigate('/schedules');
      }
      const state = getState();
      const currentAccount = route.view === 'account' ? route.id : undefined;
      if (k === 'n' || k === 'N') {
        e.preventDefault();
        if (!state.accounts.length) openModal('account');
        else openModal('transaction', { accountId: currentAccount });
      } else if (k === 't' || k === 'T') {
        e.preventDefault();
        openModal('transfer', { fromAccountId: currentAccount });
      } else if (k === '/') {
        const search = document.getElementById('register-search');
        if (search) {
          e.preventDefault();
          search.focus();
          search.select();
        } else if (state.accounts.length) {
          e.preventDefault();
          navigate(`/account/${state.accounts[0].id}`);
          setTimeout(() => document.getElementById('register-search')?.focus(), 50);
        }
      } else if (k === 'g' || k === 'G') {
        pendingG.current = now;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [route]);
}

/** Keep "today" current and post due schedules while the app stays open. */
function useHeartbeat() {
  useEffect(() => {
    const tick = () => {
      refreshToday();
      runAutoPost({ silent: false });
    };
    const id = setInterval(tick, 60 * 1000);
    const onVis = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
}

function Sidebar({ route }) {
  const { accounts, balances, currencyByCode } = useLedger();
  const item = (active) =>
    cx(
      'flex h-8 w-full items-center gap-2 rounded-md px-2 text-sm transition-colors',
      active ? 'bg-accent/12 font-medium text-accent' : 'text-fg/80 hover:bg-surface-2 hover:text-fg'
    );
  return (
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-line bg-surface lg:flex">
      <div className="flex h-14 items-center gap-2 border-b border-line px-4">
        <img src="/icon.svg" alt="" className="h-7 w-7" />
        <span className="text-base font-semibold tracking-tight">Cashbook</span>
      </div>
      <nav className="space-y-0.5 p-2">
        <button className={item(route.view === 'dashboard')} onClick={() => navigate('/')}>
          <LayoutDashboard size={15} /> Dashboard
        </button>
        <button className={item(route.view === 'schedules')} onClick={() => navigate('/schedules')}>
          <Repeat size={15} /> Schedules
        </button>
        <button className={item(route.view === 'settings')} onClick={() => navigate('/settings')}>
          <SettingsIcon size={15} /> Settings
        </button>
      </nav>
      <div className="flex items-center justify-between px-4 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-muted">
        Accounts
        <button className="rounded p-0.5 hover:bg-surface-2 hover:text-fg" onClick={() => openModal('account')} aria-label="New account">
          <Plus size={14} />
        </button>
      </div>
      <div className="scrollbar-thin flex-1 space-y-0.5 overflow-y-auto p-2 pt-0">
        {accounts.map((a) => {
          const Icon = TYPE_ICONS[a.type] || Wallet;
          const b = balances[a.id];
          const active = route.view === 'account' && route.id === a.id;
          return (
            <button key={a.id} className={cx(item(active), 'h-auto py-1.5')} onClick={() => navigate(`/account/${a.id}`)}>
              <Icon size={14} className="shrink-0 text-muted" />
              <span className="min-w-0 flex-1 truncate text-left">{a.name}</span>
              <span className={cx('num text-xs', b?.current < 0 ? 'text-neg' : 'text-muted')}>
                {b ? formatCents(b.current, currencyByCode[a.currencyCode]) : ''}
              </span>
            </button>
          );
        })}
        {!accounts.length && <p className="px-2 text-xs text-muted">No accounts yet.</p>}
      </div>
      <div className="border-t border-line px-4 py-2 text-[11px] text-muted">Stored only on this device · works offline</div>
    </aside>
  );
}

function MobileNav({ route }) {
  const { accounts } = useLedger();
  const tab = (active) => cx('flex flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium', active ? 'text-accent' : 'text-muted');
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 flex h-[calc(3.5rem+env(safe-area-inset-bottom))] border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      <button className={tab(route.view === 'dashboard' || route.view === 'account')} onClick={() => navigate('/')}>
        <LayoutDashboard size={18} /> Accounts
      </button>
      <button className={tab(route.view === 'schedules')} onClick={() => navigate('/schedules')}>
        <Repeat size={18} /> Schedules
      </button>
      <button
        className="flex flex-1 items-center justify-center"
        onClick={() =>
          accounts.length ? openModal('transaction', { accountId: route.view === 'account' ? route.id : undefined }) : openModal('account')
        }
        aria-label="New transaction"
      >
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent text-accent-fg shadow-lg">
          <Plus size={20} />
        </span>
      </button>
      <button className={tab(route.view === 'settings')} onClick={() => navigate('/settings')}>
        <SettingsIcon size={18} /> Settings
      </button>
    </nav>
  );
}

function MobileHeader({ route }) {
  const { accounts } = useLedger();
  return (
    <header className="sticky top-0 z-20 flex h-[calc(3rem+env(safe-area-inset-top))] items-center pt-[env(safe-area-inset-top)] gap-2 border-b border-line bg-surface/95 px-3 backdrop-blur lg:hidden">
      <img src="/icon.svg" alt="" className="h-6 w-6" />
      <span className="font-semibold">Cashbook</span>
      {accounts.length > 0 && (
        <select
          aria-label="Jump to account"
          className="ml-auto h-8 max-w-[55%] rounded-md border border-line bg-surface-2 px-2 text-xs"
          value={route.view === 'account' ? route.id : ''}
          onChange={(e) => navigate(e.target.value ? `/account/${e.target.value}` : '/')}
        >
          <option value="">All accounts</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      )}
    </header>
  );
}

export default function App() {
  const { status, settings } = useLedger();
  const route = useRoute();
  useApplyTheme(settings.theme);
  useShortcuts(route);
  useHeartbeat();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.view, route.id]);

  if (status === 'loading') {
    return <div className="flex h-full items-center justify-center text-sm text-muted">Opening your ledger…</div>;
  }

  let view;
  if (route.view === 'account') view = <Register accountId={route.id} />;
  else if (route.view === 'schedules') view = <Schedules />;
  else if (route.view === 'settings') view = <Settings />;
  else view = <Dashboard />;

  return (
    <div className="flex min-h-full">
      <Sidebar route={route} />
      <div className="min-w-0 flex-1">
        <MobileHeader route={route} />
        <main className="mx-auto w-full max-w-6xl px-3 py-4 sm:px-6 sm:py-6">{view}</main>
      </div>
      <MobileNav route={route} />
      <ModalHost />
      <ConfirmHost />
      <Toasts />
    </div>
  );
}
