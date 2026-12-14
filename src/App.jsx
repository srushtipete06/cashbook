import { useEffect, useRef, useState } from 'react';
import { ChartColumn, Ellipsis as MoreHorizontal, HandCoins, House, Plus, Repeat, Settings as SettingsIcon, Target } from 'lucide-react';
import Dashboard, { TypeBadge } from './views/Dashboard.jsx';
import Register from './views/Register.jsx';
import Schedules from './views/Schedules.jsx';
import Settings from './views/Settings.jsx';
import Reports from './views/Reports.jsx';
import Budgets from './views/Budgets.jsx';
import Khata from './views/Khata.jsx';
import BudgetModal from './components/BudgetModal.jsx';
import { KhataEntryModal, PartyModal } from './components/KhataModals.jsx';
import { LockScreen, PinSetupModal } from './components/Lock.jsx';
import { BudgetAlertModal } from './components/TransactionModal.jsx';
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
  budget: BudgetModal,
  party: PartyModal,
  khataEntry: KhataEntryModal,
  pin: PinSetupModal,
  budgetAlert: BudgetAlertModal,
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
        if (k === 'r' || k === 'R') return navigate('/reports');
        if (k === 'b' || k === 'B') return navigate('/budgets');
        if (k === 'k' || k === 'K') return navigate('/khata');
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
        <span className="font-display text-xl font-semibold">ArthaFlow</span>
      </div>
      <nav className="space-y-0.5 p-2">
        <button className={item(route.view === 'dashboard')} onClick={() => navigate('/')}>
          <House size={15} /> Home
        </button>
        <button className={item(route.view === 'reports')} onClick={() => navigate('/reports')}>
          <ChartColumn size={15} /> Reports
        </button>
        <button className={item(route.view === 'budgets')} onClick={() => navigate('/budgets')}>
          <Target size={15} /> Budgets
        </button>
        <button className={item(route.view === 'khata')} onClick={() => navigate('/khata')}>
          <HandCoins size={15} /> Udhaar khata
        </button>
        <button className={item(route.view === 'schedules')} onClick={() => navigate('/schedules')}>
          <Repeat size={15} /> Repeating
        </button>
        <button className={item(route.view === 'settings')} onClick={() => navigate('/settings')}>
          <SettingsIcon size={15} /> Settings
        </button>
      </nav>
      <div className="flex items-center justify-between px-4 pb-1 pt-3 text-xs font-medium text-muted">
        Accounts
        <button className="rounded p-0.5 hover:bg-surface-2 hover:text-fg" onClick={() => openModal('account')} aria-label="New account">
          <Plus size={14} />
        </button>
      </div>
      <div className="scrollbar-thin flex-1 space-y-0.5 overflow-y-auto p-2 pt-0">
        {accounts.filter((a) => !a.archived).map((a) => {
          const b = balances[a.id];
          const active = route.view === 'account' && route.id === a.id;
          return (
            <button key={a.id} className={cx(item(active), 'h-auto py-1.5')} onClick={() => navigate(`/account/${a.id}`)}>
              <TypeBadge type={a.type} size="sm" />
              <span className="min-w-0 flex-1 truncate text-left">{a.name}</span>
              <span className={cx('num text-xs', b?.current < 0 ? 'text-neg' : 'text-muted')}>
                {b ? formatCents(b.current, currencyByCode[a.currencyCode]) : ''}
              </span>
            </button>
          );
        })}
        {!accounts.length && <p className="px-2 text-xs text-muted">No accounts yet.</p>}
      </div>
      <div className="border-t border-line px-4 py-2 text-[11px] text-muted">Your data stays on this device and works offline.</div>
    </aside>
  );
}

function MobileNav({ route }) {
  const { accounts } = useLedger();
  // Design: the active tab's icon sits in a soft accent pill.
  const Tab = ({ active, onClick, Icon, label }) => (
    <button className={cx('flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px]', active ? 'font-semibold text-accent' : 'font-medium text-muted')} onClick={onClick} aria-current={active ? 'page' : undefined}>
      <span className={cx('flex rounded-full px-3.5 py-0.5 transition-colors', active && 'bg-accent/12')}>
        <Icon size={19} />
      </span>
      {label}
    </button>
  );
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 flex h-[calc(3.75rem+env(safe-area-inset-bottom))] border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      <Tab active={route.view === 'dashboard' || route.view === 'account'} onClick={() => navigate('/')} Icon={House} label="Home" />
      <Tab active={route.view === 'reports' || route.view === 'budgets'} onClick={() => navigate('/reports')} Icon={ChartColumn} label="Reports" />
      <button
        className="flex flex-1 items-center justify-center"
        onClick={() =>
          accounts.length ? openModal('transaction', { accountId: route.view === 'account' ? route.id : undefined }) : openModal('account')
        }
        aria-label="New entry"
      >
        <span className="flex h-14 w-14 -translate-y-3.5 items-center justify-center rounded-full bg-accent text-accent-fg shadow-[0_8px_20px_rgba(91,69,201,.35)] ring-4 ring-bg">
          <Plus size={24} strokeWidth={2.4} />
        </span>
      </button>
      <Tab active={route.view === 'khata'} onClick={() => navigate('/khata')} Icon={HandCoins} label="Khata" />
      <Tab active={route.view === 'settings' || route.view === 'schedules'} onClick={() => navigate('/settings')} Icon={MoreHorizontal} label="More" />
    </nav>
  );
}

function MobileHeader({ route }) {
  const { accounts } = useLedger();
  return (
    <header className="sticky top-0 z-20 flex h-[calc(3rem+env(safe-area-inset-top))] items-center pt-[env(safe-area-inset-top)] gap-2 border-b border-line bg-surface/95 px-3 backdrop-blur lg:hidden">
      <img src="/icon.svg" alt="" className="h-6 w-6" />
      <span className="font-display text-lg font-semibold">ArthaFlow</span>
      {accounts.length > 0 && (
        <select
          aria-label="Jump to account"
          className="ml-auto h-8 max-w-[55%] rounded-md border border-line bg-surface-2 px-2 text-xs"
          value={route.view === 'account' ? route.id : route.view === 'budgets' || route.view === 'schedules' ? route.view : ''}
          onChange={(e) => {
            const v = e.target.value;
            navigate(v === 'budgets' || v === 'schedules' ? `/${v}` : v ? `/account/${v}` : '/');
          }}
        >
          <option value="">Home</option>
          <option value="budgets">🎯 Budgets</option>
          <option value="schedules">🔁 Repeating</option>
          {accounts.filter((a) => !a.archived || (route.view === 'account' && route.id === a.id)).map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      )}
    </header>
  );
}

/** Lock on start when a PIN is set, and again after the app has been in the background for a while. */
function useAppLock(lock, status, minutes) {
  const [locked, setLocked] = useState(false);
  const started = useRef(false);
  useEffect(() => {
    if (status !== 'ready' || started.current) return;
    started.current = true;
    if (lock) setLocked(true);
  }, [status, lock]);
  useEffect(() => {
    if (!lock) {
      setLocked(false);
      return;
    }
    let hiddenAt = 0;
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt >= minutes * 60000) setLocked(true);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [lock, minutes]);
  // Covers the first render after loading, before the effect above has run.
  const pending = status === 'ready' && Boolean(lock) && !started.current;
  return [locked || pending, () => setLocked(false)];
}

export default function App() {
  const { status, settings, lock } = useLedger();
  const [locked, unlock] = useAppLock(lock, status, settings.lockAfterMinutes);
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
  if (locked) return <LockScreen pinLength={lock?.length || 4} onUnlock={unlock} />;

  let view;
  if (route.view === 'account') view = <Register accountId={route.id} />;
  else if (route.view === 'schedules') view = <Schedules />;
  else if (route.view === 'settings') view = <Settings />;
  else if (route.view === 'reports') view = <Reports />;
  else if (route.view === 'budgets') view = <Budgets />;
  else if (route.view === 'khata') view = <Khata id={route.id} />;
  else view = <Dashboard />;

  return (
    <div className="flex min-h-full overflow-x-clip">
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
