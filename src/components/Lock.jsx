import { useEffect, useRef, useState } from 'react';
import { Delete, Lock } from 'lucide-react';
import { Button, Modal, cx } from './ui.jsx';
import { checkPin, isValidPin, setPin } from '../lib/lock.js';
import { pushToast } from '../lib/store.js';
import { closeModal } from '../lib/hooks.js';

export function Keypad({ onDigit, onBack, onDone, canDone }) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'done', '0', 'back'];
  return (
    <div className="mx-auto grid w-64 grid-cols-3 gap-3">
      {keys.map((k) =>
        k === 'back' ? (
          <button key={k} type="button" onClick={onBack} className="flex h-14 items-center justify-center rounded-full text-muted hover:bg-surface-2" aria-label="Delete digit">
            <Delete size={20} />
          </button>
        ) : k === 'done' ? (
          <button
            key={k}
            type="button"
            onClick={onDone}
            disabled={!canDone}
            className="flex h-14 items-center justify-center rounded-full text-sm font-semibold text-accent hover:bg-surface-2 disabled:opacity-0"
          >
            OK
          </button>
        ) : (
          <button
            key={k}
            type="button"
            onClick={() => onDigit(k)}
            className="flex h-14 items-center justify-center rounded-full border border-line bg-surface font-display text-2xl font-semibold active:scale-95 active:bg-surface-2"
          >
            {k}
          </button>
        )
      )}
    </div>
  );
}

export function PinDots({ count, length, shake }) {
  return (
    <div className={cx('flex justify-center gap-3', shake && 'animate-shake')} aria-hidden="true">
      {Array.from({ length }, (_, i) => (
        <span key={i} className={cx('pin-dot h-3.5 w-3.5 rounded-full border-2 border-accent', i < count ? 'scale-110 bg-accent' : 'bg-transparent')} />
      ))}
    </div>
  );
}

/** Full-screen lock. Calls onUnlock once the right PIN is typed. */
export function LockScreen({ pinLength = 4, onUnlock }) {
  const [pin, setPinText] = useState('');
  const [shake, setShake] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tries, setTries] = useState(0);
  const [waitUntil, setWaitUntil] = useState(0);
  const [, tick] = useState(0);
  const pinRef = useRef('');
  pinRef.current = pin;

  const waiting = waitUntil > Date.now();
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [waiting]);

  const attempt = async (value) => {
    if (busy || waitUntil > Date.now()) return;
    setBusy(true);
    const ok = await checkPin(value);
    setBusy(false);
    if (ok) return onUnlock();
    const n = tries + 1;
    setTries(n);
    if (n % 5 === 0) setWaitUntil(Date.now() + 30000);
    setShake(true);
    setTimeout(() => {
      setShake(false);
      setPinText('');
    }, 340);
  };

  const digit = (d) => {
    if (busy || waitUntil > Date.now()) return;
    const next = (pinRef.current + d).slice(0, 6);
    setPinText(next);
    if (next.length === pinLength) attempt(next);
  };

  useEffect(() => {
    const onKey = (e) => {
      if (/^\d$/.test(e.key)) digit(e.key);
      else if (e.key === 'Backspace') setPinText((p) => p.slice(0, -1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-8 bg-bg px-6" role="dialog" aria-modal="true" aria-label="Enter PIN">
      <div className="text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/12 text-accent">
          <Lock size={24} />
        </div>
        <p className="font-display text-2xl font-semibold">ArthaFlow is locked</p>
        <p className="mt-1 text-sm text-muted">
          {waiting ? `Too many tries. Wait ${Math.ceil((waitUntil - Date.now()) / 1000)} s.` : tries ? 'Wrong PIN, try again.' : 'Enter your PIN'}
        </p>
      </div>
      <PinDots count={pin.length} length={pinLength} shake={shake} />
      <Keypad onDigit={digit} onBack={() => setPinText((p) => p.slice(0, -1))} onDone={() => attempt(pin)} canDone={false} />
      <p className="max-w-xs text-center text-xs text-muted">Forgot it? The PIN cannot be recovered. Clearing the app's data removes the lock and your entries, so keep a backup.</p>
    </div>
  );
}

/** Set or change the PIN: type it, then type it again. */
export function PinSetupModal() {
  const [step, setStep] = useState(1);
  const [first, setFirst] = useState('');
  const [pin, setPinText] = useState('');
  const [error, setError] = useState('');
  const [shake, setShake] = useState(false);

  const next = async () => {
    if (step === 1) {
      if (!isValidPin(pin)) return setError('Use 4 to 6 digits.');
      setFirst(pin);
      setPinText('');
      setError('');
      setStep(2);
      return;
    }
    if (pin !== first) {
      setShake(true);
      setTimeout(() => setShake(false), 340);
      setError('The PINs did not match. Start again.');
      setPinText('');
      setFirst('');
      setStep(1);
      return;
    }
    try {
      await setPin(pin);
      pushToast('App lock is on 🔒', 'success');
      closeModal();
    } catch (err) {
      setError(err.message);
    }
  };

  const target = step === 2 ? first.length : 6;
  const digit = (d) => {
    const v = (pin + d).slice(0, step === 2 ? first.length : 6);
    setPinText(v);
    setError('');
  };

  useEffect(() => {
    if (step === 2 && pin.length === first.length) next();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin]);

  return (
    <Modal
      title={step === 1 ? 'Choose a PIN' : 'Type the PIN again'}
      onClose={closeModal}
      width="max-w-sm"
      footer={
        <>
          <Button variant="ghost" onClick={closeModal} className="mr-auto">
            Cancel
          </Button>
          {step === 1 && (
            <Button variant="primary" onClick={next} disabled={pin.length < 4}>
              Next
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-5 py-2">
        <p className="text-center text-sm text-muted">{step === 1 ? '4 to 6 digits. You will need it every time you open the app.' : 'Confirm your new PIN.'}</p>
        <PinDots count={pin.length} length={step === 2 ? first.length : Math.max(4, pin.length)} shake={shake} />
        {error && <p className="text-center text-xs text-neg">{error}</p>}
        <Keypad onDigit={digit} onBack={() => setPinText((p) => p.slice(0, -1))} onDone={next} canDone={step === 1 && pin.length >= 4 && pin.length <= target} />
      </div>
    </Modal>
  );
}
