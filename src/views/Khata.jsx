import { useMemo, useState } from 'react';
import { ArrowLeft, CircleCheck, HandCoins, MessageCircle, Pencil, Phone, Plus, Search, UserPlus } from 'lucide-react';
import { Button, Card, EmptyState, Input, cx } from '../components/ui.jsx';
import { formatCents } from '../lib/money.js';
import { formatDate } from '../lib/dates.js';
import { MODE_LOOK, normalizePhone, whatsappLink } from '../lib/india.js';
import { khataBalances, khataRunning, khataTotals } from '../lib/reports.js';
import { navigate, openModal, useLedger } from '../lib/hooks.js';

function initials(name) {
  return name
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

const AVATAR_COLORS = ['note-100', 'note-50', 'note-2000', 'note-20', 'note-200', 'note-10'];

function Avatar({ name, size = 'md' }) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) | 0;
  const color = AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
  return (
    <span
      aria-hidden="true"
      className={cx('inline-flex shrink-0 items-center justify-center rounded-full font-display font-semibold', size === 'lg' ? 'h-14 w-14 text-xl' : 'h-10 w-10 text-sm')}
      style={{ background: `color-mix(in srgb, var(--${color}) 30%, transparent)` }}
    >
      {initials(name) || '?'}
    </span>
  );
}

function BalanceLabel({ cents, currency, big }) {
  if (cents === 0) return <span className={cx('text-muted', big ? 'text-base' : 'text-xs')}>Settled ✅</span>;
  const get = cents > 0;
  return (
    <span className="text-right">
      <span className={cx('num block font-display font-semibold leading-tight', get ? 'text-pos' : 'text-neg', big ? 'text-3xl' : 'text-lg')}>
        {formatCents(Math.abs(cents), currency)}
      </span>
      <span className={cx('block', big ? 'text-sm' : 'text-[11px]', get ? 'text-pos' : 'text-neg')}>{get ? 'You will get' : 'You will give'}</span>
    </span>
  );
}

function reminderText(party, cents, currency) {
  return cents > 0
    ? `Hi ${party.name}, a friendly reminder: ${formatCents(cents, currency)} is pending from you. Please pay when you can 🙏`
    : `Hi ${party.name}, just noting that I owe you ${formatCents(-cents, currency)}. Will pay soon 🙏`;
}

function PartyList() {
  const { parties, khata, currencyByCode, settings } = useLedger();
  const currency = currencyByCode[settings.defaultCurrencyCode];
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const balances = useMemo(() => khataBalances(parties, khata), [parties, khata]);
  const totals = khataTotals(balances);
  const list = parties
    .filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()) || p.phone.includes(q))
    .filter((p) => {
      const b = balances.get(p.id)?.balance || 0;
      return filter === 'all' || (filter === 'get' ? b > 0 : filter === 'give' ? b < 0 : b === 0);
    })
    .sort((a, b) => Math.abs(balances.get(b.id)?.balance || 0) - Math.abs(balances.get(a.id)?.balance || 0));

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-24">
      <div className="flex items-center gap-2">
        <h1 className="mr-auto font-display text-2xl font-semibold">Udhaar khata</h1>
        <Button variant="primary" size="sm" onClick={() => openModal('party', {})}>
          <UserPlus size={13} /> Person
        </Button>
      </div>
      <p className="-mt-2 text-sm text-muted">Money you lent to friends, family or shops, and money you owe.</p>

      <div className="grid grid-cols-2 gap-2">
        <Card className="p-3">
          <p className="text-xs font-medium text-muted">You will get ⬇️</p>
          <p className="num mt-0.5 font-display text-2xl font-semibold text-pos">{formatCents(totals.get, currency)}</p>
        </Card>
        <Card className="p-3">
          <p className="text-xs font-medium text-muted">You will give ⬆️</p>
          <p className="num mt-0.5 font-display text-2xl font-semibold text-neg">{formatCents(totals.give, currency)}</p>
        </Card>
      </div>

      {parties.length === 0 ? (
        <Card>
          <EmptyState icon={HandCoins} title="No udhaar yet" action={<Button variant="primary" onClick={() => openModal('party', {})}><UserPlus size={14} /> Add a person</Button>}>
            Add a friend, relative or shop, then note each time you give or get money. Send a WhatsApp reminder in one tap.
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or number" className="pl-8" />
            </div>
            {[
              ['all', 'All'],
              ['get', 'To get'],
              ['give', 'To give'],
              ['settled', 'Settled'],
            ].map(([v, l]) => (
              <button
                key={v}
                onClick={() => setFilter(v)}
                className={cx('h-8 rounded-full border px-3 text-xs font-medium', filter === v ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface text-muted')}
              >
                {l}
              </button>
            ))}
          </div>
          <Card className="divide-y divide-line overflow-hidden">
            {list.map((p) => {
              const b = balances.get(p.id);
              return (
                <button key={p.id} onClick={() => navigate(`/khata/${p.id}`)} className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-surface-2">
                  <Avatar name={p.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{p.name}</span>
                    <span className="block truncate text-xs text-muted">
                      {b?.last ? `Last entry ${formatDate(b.last, settings.dateFormat)}` : 'No entries yet'}
                      {p.phone && ` · ${p.phone}`}
                    </span>
                  </span>
                  <BalanceLabel cents={b?.balance || 0} currency={currency} />
                </button>
              );
            })}
            {list.length === 0 && <p className="p-4 text-sm text-muted">Nobody matches.</p>}
          </Card>
        </>
      )}
    </div>
  );
}

function PartyDetail({ id }) {
  const { parties, khata, currencyByCode, settings } = useLedger();
  const currency = currencyByCode[settings.defaultCurrencyCode];
  const party = parties.find((p) => p.id === id);
  const entries = useMemo(() => khataRunning(khata.filter((e) => e.partyId === id)).reverse(), [khata, id]);
  if (!party) {
    return (
      <EmptyState icon={HandCoins} title="This person was deleted" action={<Button onClick={() => navigate('/khata')}>Back to khata</Button>} />
    );
  }
  const balance = entries[0]?.runningCents || 0;
  const hasPhone = normalizePhone(party.phone).length >= 12;

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-36">
      <button onClick={() => navigate('/khata')} className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
        <ArrowLeft size={14} /> Udhaar khata
      </button>
      <Card className="p-4">
        <div className="flex items-center gap-3">
          <Avatar name={party.name} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-xl font-semibold leading-tight">{party.name}</p>
            {party.phone && <p className="text-sm text-muted">{party.phone}</p>}
            {party.notes && <p className="truncate text-xs text-muted">{party.notes}</p>}
          </div>
          <Button size="icon" variant="ghost" onClick={() => openModal('party', { party })} aria-label="Edit person">
            <Pencil size={14} />
          </Button>
        </div>
        <div className="mt-4 border-t border-line pt-3">
          <BalanceLabel cents={balance} currency={currency} big />
        </div>
        {/* Design: three action tiles */}
        <div className="mt-3 grid grid-cols-3 gap-2">
          {(() => {
            const tile = 'flex h-14 flex-col items-center justify-center gap-0.5 rounded-2xl text-xs font-semibold';
            const off = cx(tile, 'border border-line text-muted opacity-50');
            return (
              <>
                {hasPhone ? (
                  <a href={`tel:+${normalizePhone(party.phone)}`} className={cx(tile, 'border border-line hover:bg-surface-2')}>
                    <Phone size={17} /> Call
                  </a>
                ) : (
                  <button className={off} onClick={() => openModal('party', { party })} title="Add a mobile number first">
                    <Phone size={17} /> Call
                  </button>
                )}
                {balance !== 0 && hasPhone ? (
                  <a href={whatsappLink(party.phone, reminderText(party, balance, currency))} target="_blank" rel="noreferrer" className={cx(tile, 'bg-pos/12 font-bold text-pos')}>
                    <MessageCircle size={17} /> Remind
                  </a>
                ) : (
                  <button className={off} disabled={balance === 0} onClick={() => openModal('party', { party })} title={balance === 0 ? 'Nothing pending' : 'Add a mobile number first'}>
                    <MessageCircle size={17} /> Remind
                  </button>
                )}
                <button
                  className={balance !== 0 ? cx(tile, 'border border-line hover:bg-surface-2') : off}
                  disabled={balance === 0}
                  onClick={() => openModal('khataEntry', { partyId: party.id, direction: balance > 0 ? 'got' : 'gave', presetCents: Math.abs(balance) })}
                  title="Record the full amount as paid"
                >
                  <CircleCheck size={17} /> Settle up
                </button>
              </>
            );
          })()}
        </div>
        {balance !== 0 && !hasPhone && <p className="mt-2 text-xs text-muted">Add a mobile number to send WhatsApp reminders.</p>}
      </Card>

      <Card className="overflow-hidden">
        <div className="grid grid-cols-[1fr_88px_88px] border-b border-line bg-surface-2 px-3 py-1.5 text-[11px] font-semibold text-muted">
          <span>Entries</span>
          <span className="text-right">You gave</span>
          <span className="text-right">You got</span>
        </div>
        {entries.length === 0 && <p className="p-4 text-sm text-muted">No entries yet. Use the buttons below.</p>}
        <div className="divide-y divide-line">
          {entries.map((e) => (
            <button
              key={e.id}
              onClick={() => openModal('khataEntry', { entry: e })}
              className="grid w-full grid-cols-[1fr_88px_88px] items-center px-3 py-2.5 text-left text-sm hover:bg-surface-2"
            >
              <span className="min-w-0">
                <span className="block text-xs text-muted">
                  {formatDate(e.date, settings.dateFormat)}
                  {e.paymentMode && ` · ${MODE_LOOK[e.paymentMode]?.emoji || ''} ${e.paymentMode}`}
                  {e.txId && ' · also in register'}
                </span>
                <span className="block truncate">{e.notes || <span className="text-muted">—</span>}</span>
                <span className={cx('num block text-[11px]', e.runningCents > 0 ? 'text-pos' : e.runningCents < 0 ? 'text-neg' : 'text-muted')}>
                  Bal. {formatCents(Math.abs(e.runningCents), currency)} {e.runningCents > 0 ? 'to get' : e.runningCents < 0 ? 'to give' : ''}
                </span>
              </span>
              <span className="num text-right font-medium text-neg">{e.amountCents > 0 ? formatCents(e.amountCents, currency) : ''}</span>
              <span className="num text-right font-medium text-pos">{e.amountCents < 0 ? formatCents(-e.amountCents, currency) : ''}</span>
            </button>
          ))}
        </div>
      </Card>

      <div className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 border-t border-line bg-surface/95 p-3 backdrop-blur lg:bottom-0 lg:left-64">
        <div className="mx-auto grid max-w-3xl grid-cols-2 gap-2">
          <button
            onClick={() => openModal('khataEntry', { partyId: party.id, direction: 'gave' })}
            className="h-12 rounded-xl bg-neg text-sm font-semibold text-white active:scale-[0.98]"
          >
            <Plus size={14} className="mr-1 inline" /> You gave ₹
          </button>
          <button
            onClick={() => openModal('khataEntry', { partyId: party.id, direction: 'got' })}
            className="h-12 rounded-xl bg-pos text-sm font-semibold text-white active:scale-[0.98]"
          >
            <Plus size={14} className="mr-1 inline" /> You got ₹
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Khata({ id }) {
  return id ? <PartyDetail id={id} /> : <PartyList />;
}
