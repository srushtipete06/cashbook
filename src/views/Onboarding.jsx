// First-run flow from the design: Welcome → add your first account → set a PIN.
import { useRef, useState } from 'react';
import { ArrowLeftRight, ChevronLeft, CreditCard, FileText, HandCoins, Landmark, Shield, Target, Upload, Wallet, TrendingUp, Receipt } from 'lucide-react';
import { Input, cx } from '../components/ui.jsx';
import { CalcKeys, readAmount } from '../components/TransactionModal.jsx';
import { Keypad, PinDots } from '../components/Lock.jsx';
import { amountInWords } from '../lib/india.js';
import { loadDemo, restoreFromFile } from '../lib/dataActions.js';
import { isValidPin, setPin } from '../lib/lock.js';
import { pushToast, saveAccount } from '../lib/store.js';
import { useLedger } from '../lib/hooks.js';

const FLAG = 'arthaflow-onboarding';

/** True while the person is still inside the first-run flow (it outlives the first account being saved). */
export function onboardingPending() {
  try {
    return localStorage.getItem(FLAG) === 'pin';
  } catch {
    return false;
  }
}

function setFlag(v) {
  try {
    if (v) localStorage.setItem(FLAG, v);
    else localStorage.removeItem(FLAG);
  } catch {
    /* storage can be unavailable; the flow then simply ends after the account */
  }
}

const TYPES = [
  { type: 'Savings', label: 'Savings', Icon: Landmark, name: 'Savings account' },
  { type: 'Cash', label: 'Cash', Icon: Wallet, name: 'Cash wallet' },
  { type: 'Credit Card', label: 'Credit card', Icon: CreditCard, name: 'Credit card' },
  { type: 'Checking', label: 'Current a/c', Icon: Landmark, name: 'Current account' },
  { type: 'Investment', label: 'Investment', Icon: TrendingUp, name: 'Investments' },
  { type: 'Liability', label: 'Loan', Icon: Receipt, name: 'Loan' },
];

function StepDots({ step }) {
  return (
    <div className="flex justify-center gap-1.5" aria-label={`Step ${step + 1} of 3`}>
      {[0, 1, 2].map((i) => (
        <span key={i} className={cx('h-1.5 rounded-full transition-all', i === step ? 'w-6 bg-accent' : 'w-1.5 bg-line-strong')} />
      ))}
    </div>
  );
}

function Feature({ Icon, color, title, children }) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ background: `color-mix(in srgb, var(--${color}) 24%, transparent)` }}>
        <Icon size={19} />
      </span>
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm leading-snug text-muted">{children}</span>
      </span>
    </div>
  );
}

export default function Onboarding({ onDone }) {
  const { currencyByCode, settings } = useLedger();
  const currency = currencyByCode[settings.defaultCurrencyCode] || { code: 'INR', symbol: '₹', decimals: 2 };
  const [step, setStep] = useState(onboardingPending() ? 2 : 0);
  const [type, setType] = useState('Savings');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [pin, setPinText] = useState('');
  const [first, setFirst] = useState('');
  const fileRef = useRef(null);

  const finish = () => {
    setFlag(null);
    onDone?.();
  };

  const saveFirstAccount = () => {
    const cents = amount.trim() ? readAmount(amount, currency.decimals) : 0;
    if (cents === null) return setError('That amount does not look right.');
    const t = TYPES.find((x) => x.type === type);
    // A card or loan balance is money owed, so it is stored as a negative balance.
    const owed = type === 'Credit Card' || type === 'Liability';
    setFlag('pin');
    saveAccount({
      name: name.trim() || t.name,
      type,
      currencyCode: currency.code,
      openingBalanceCents: owed ? -Math.abs(cents) : cents,
    });
    setError('');
    setStep(2);
  };

  const pinDigit = (d) => {
    const max = first ? first.length : 6;
    const next = (pin + d).slice(0, max);
    setPinText(next);
    setError('');
    if (first && next.length === first.length) {
      if (next !== first) {
        setError('The PINs did not match. Choose one again.');
        setFirst('');
        setPinText('');
        return;
      }
      setPin(next).then(
        () => {
          pushToast('All set. Your app is locked with a PIN 🔒', 'success');
          finish();
        },
        (e) => setError(e.message)
      );
    }
  };

  const restore = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) {
      await restoreFromFile(f);
      finish();
    }
  };

  if (step === 0) {
    return (
      <div className="mx-auto flex min-h-[calc(100dvh-2rem)] max-w-md flex-col gap-6 pt-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <img src="/icon.svg" alt="" className="h-20 w-20" />
          <h1 className="font-display text-4xl font-bold leading-none">ArthaFlow</h1>
          <p className="max-w-xs text-muted">Every rupee in and out, in one simple book. Private and offline.</p>
        </div>
        <div className="space-y-4 rounded-3xl border border-line bg-surface p-5">
          <Feature Icon={ArrowLeftRight} color="note-100" title="Cash in, cash out">
            Log an entry in two taps, with UPI, cash or card.
          </Feature>
          <Feature Icon={Target} color="note-200" title="Budgets that warn you">
            Know before you overspend, not after.
          </Feature>
          <Feature Icon={HandCoins} color="note-20" title="Udhaar khata">
            Track who owes whom and remind on WhatsApp.
          </Feature>
          <Feature Icon={FileText} color="note-50" title="PDF and CSV reports">
            Monthly or by financial year, ready to share.
          </Feature>
        </div>
        <div className="mt-auto space-y-3">
          <StepDots step={0} />
          <button onClick={() => setStep(1)} className="h-13 w-full rounded-2xl bg-accent py-3.5 text-base font-bold text-accent-fg active:scale-[0.99]">
            Get started
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={loadDemo} className="h-11 rounded-xl border border-line-strong text-sm font-semibold">
              Try sample data
            </button>
            <button onClick={() => fileRef.current?.click()} className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-line-strong text-sm font-semibold">
              <Upload size={15} /> Restore
            </button>
            <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={restore} />
          </div>
        </div>
      </div>
    );
  }

  if (step === 1) {
    const cents = amount.trim() ? readAmount(amount, currency.decimals) : null;
    return (
      <div className="mx-auto flex min-h-[calc(100dvh-2rem)] max-w-md flex-col gap-5 pt-2">
        <div className="flex items-center">
          <button onClick={() => setStep(0)} aria-label="Back" className="-ml-2 flex h-10 w-10 items-center justify-center rounded-xl hover:bg-surface-2">
            <ChevronLeft size={22} />
          </button>
          <span className="ml-auto text-sm font-semibold text-muted">Step 2 of 3</span>
        </div>
        <div>
          <h1 className="font-display text-3xl font-bold leading-tight">Add your first account</h1>
          <p className="mt-1 text-muted">A bank account, your cash wallet, or a card. You can add more later.</p>
        </div>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Account type">
          {TYPES.map((t) => (
            <button
              key={t.type}
              role="radio"
              aria-checked={type === t.type}
              onClick={() => setType(t.type)}
              className={cx(
                'flex h-[4.5rem] flex-col items-center justify-center gap-1.5 rounded-2xl border text-xs font-semibold',
                type === t.type ? 'border-2 border-accent bg-accent/10 text-fg' : 'border-line bg-surface text-fg'
              )}
            >
              <t.Icon size={21} className={type === t.type ? 'text-accent' : ''} />
              {t.label}
            </button>
          ))}
        </div>
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-muted">Account name</span>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={`e.g. HDFC ${TYPES.find((t) => t.type === type).name}`} className="h-12" />
        </label>
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-muted">{type === 'Credit Card' || type === 'Liability' ? 'Amount you owe today' : 'Balance today'}</span>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-display text-xl text-muted">{currency.symbol}</span>
            <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" className="num h-14 pl-9 text-right font-display text-2xl font-bold" />
          </div>
          <CalcKeys value={amount} onChange={setAmount} decimals={currency.decimals} />
          {cents ? <p className="mt-1.5 text-xs italic text-muted">{amountInWords(Math.abs(cents), currency)}</p> : null}
        </div>
        {error && <p className="text-sm text-neg">{error}</p>}
        <div className="mt-auto space-y-3 pb-4">
          <StepDots step={1} />
          <button onClick={saveFirstAccount} className="w-full rounded-2xl bg-accent py-3.5 text-base font-bold text-accent-fg active:scale-[0.99]">
            Continue
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-2rem)] max-w-md flex-col items-center gap-6 pt-2 text-center">
      <div className="flex w-full items-center">
        <span className="ml-auto">
          <button onClick={finish} className="text-sm font-semibold text-accent">
            Skip for now
          </button>
        </span>
      </div>
      <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-accent/12 text-accent">
        <Shield size={30} />
      </span>
      <div>
        <h1 className="font-display text-3xl font-bold leading-tight">{first ? 'Type the PIN again' : 'Keep your money private'}</h1>
        <p className="mt-2 text-muted">{first ? 'Confirm your new PIN.' : 'Choose a 4–6 digit PIN. ArthaFlow asks for it every time it opens.'}</p>
      </div>
      <PinDots count={pin.length} length={first ? first.length : Math.max(4, pin.length)} />
      {error && <p className="-my-3 text-sm text-neg">{error}</p>}
      <Keypad
        onDigit={pinDigit}
        onBack={() => setPinText((p) => p.slice(0, -1))}
        onDone={() => {
          if (!isValidPin(pin)) return setError('Use 4 to 6 digits.');
          setFirst(pin);
          setPinText('');
        }}
        canDone={!first && pin.length >= 4}
      />
      <div className="mt-auto w-full space-y-3 pb-4">
        <StepDots step={2} />
        {!first && (
          <button
            disabled={pin.length < 4}
            onClick={() => {
              setFirst(pin);
              setPinText('');
            }}
            className="w-full rounded-2xl bg-accent py-3.5 text-base font-bold text-accent-fg disabled:opacity-40"
          >
            Next
          </button>
        )}
        <p className="text-xs text-muted">Your first account is saved. You can change the PIN or turn it off in Settings.</p>
      </div>
    </div>
  );
}
