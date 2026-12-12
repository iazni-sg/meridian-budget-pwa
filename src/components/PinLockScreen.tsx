import { useEffect, useState, type FormEvent } from 'react';
import { Delete, ShieldAlert, ShieldCheck, Trash2, Unlock } from 'lucide-react';
import { useFinance } from '../store/financeStore';
import '../styles/wealth.css';

const KEYPAD_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

function PinLockContent() {
  const { pinMeta, unlockWithPin, wipeVault } = useFinance();

  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const cooldownSeconds =
    pinMeta.lockedUntil !== null
      ? Math.max(0, Math.ceil((pinMeta.lockedUntil - nowMs) / 1000))
      : 0;

  useEffect(() => {
    if (pinMeta.lockedUntil === null || cooldownSeconds <= 0) {
      return;
    }
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [pinMeta.lockedUntil, cooldownSeconds]);

  useEffect(() => {
    if (!confirmWipe) return;
    const timer = setTimeout(() => setConfirmWipe(false), 6000);
    return () => clearTimeout(timer);
  }, [confirmWipe]);

  const appendDigit = (digit: string) => {
    if (submitting || cooldownSeconds > 0) return;
    setErrorMsg(null);
    setPin((prev) => (prev.length >= 8 ? prev : `${prev}${digit}`));
  };

  const handleBackspace = () => {
    if (submitting) return;
    setErrorMsg(null);
    setPin((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    if (submitting) return;
    setErrorMsg(null);
    setPin('');
  };

  const handleUnlock = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (submitting || cooldownSeconds > 0) return;

    if (!/^\d{4,8}$/.test(pin)) {
      setErrorMsg('Enter your 4 to 8 digit PIN.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await unlockWithPin(pin);
      if (!res.ok) {
        setPin('');
        setNowMs(Date.now());
        setErrorMsg(res.error ?? 'Incorrect PIN.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmergencyWipe = () => {
    if (!confirmWipe) {
      setConfirmWipe(true);
      return;
    }
    setConfirmWipe(false);
    wipeVault();
  };

  const totalDots = Math.max(4, Math.min(8, Math.max(4, pin.length)));

  return (
    <div
      id="pin-lock-screen"
      className="pin-lock-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-lock-heading"
    >
      <div className="pin-lock-container">
        <div className="pin-emblem" aria-hidden="true">
          <ShieldCheck size={28} />
        </div>

        <div>
          <h1 id="pin-lock-heading" className="pin-lock-heading">
            Vault Locked
          </h1>
          <p className="pin-lock-sub">
            AES-256-GCM encrypted session • Enter your 4–8 digit PIN
          </p>
        </div>

        <div
          className="pin-dots"
          aria-label={`${pin.length} of ${totalDots} PIN digits entered`}
        >
          {Array.from({ length: totalDots }).map((_, idx) => (
            <span
              key={idx}
              className={
                idx < pin.length ? 'pin-dot is-filled' : 'pin-dot'
              }
            />
          ))}
        </div>

        <form
          className="form-stack"
          style={{ width: '100%', alignItems: 'center' }}
          onSubmit={(e) => {
            void handleUnlock(e);
          }}
        >
          <div className="pin-input-wrap">
            <label className="sr-only" htmlFor="input-pin-unlock">
              Enter vault PIN
            </label>
            <input
              id="input-pin-unlock"
              className="field-input pin-unlock-input"
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={8}
              placeholder="4–8 digit PIN"
              autoComplete="current-password"
              aria-label="Enter vault PIN"
              disabled={submitting || cooldownSeconds > 0}
              value={pin}
              onChange={(e) => {
                setErrorMsg(null);
                setPin(e.target.value.replace(/\D/g, '').slice(0, 8));
              }}
            />
          </div>

          {cooldownSeconds > 0 ? (
            <div className="pin-error-banner" role="alert">
              <ShieldAlert
                size={15}
                style={{ verticalAlign: 'text-bottom', marginRight: 6 }}
                aria-hidden="true"
              />
              Too many attempts. Try again in {cooldownSeconds}s.
            </div>
          ) : errorMsg ? (
            <div className="pin-error-banner" role="alert">
              {errorMsg}
              {pinMeta.failedAttempts > 0 ? (
                <span style={{ display: 'block', marginTop: 2, opacity: 0.9 }}>
                  Failed attempts: {pinMeta.failedAttempts}
                </span>
              ) : null}
            </div>
          ) : null}

          <div
            className="pin-keypad"
            role="group"
            aria-label="Numeric PIN keypad"
          >
            {KEYPAD_DIGITS.map((digit) => (
              <button
                key={digit}
                type="button"
                id={`btn-keypad-${digit}`}
                className="pin-key tabular-num"
                aria-label={`Digit ${digit}`}
                disabled={submitting || cooldownSeconds > 0}
                onClick={() => appendDigit(digit)}
              >
                {digit}
              </button>
            ))}

            <button
              type="button"
              id="btn-keypad-clear"
              className="pin-key pin-key-fn"
              aria-label="Clear PIN"
              disabled={submitting || pin.length === 0}
              onClick={handleClear}
            >
              Clear
            </button>

            <button
              type="button"
              id="btn-keypad-0"
              className="pin-key tabular-num"
              aria-label="Digit 0"
              disabled={submitting || cooldownSeconds > 0}
              onClick={() => appendDigit('0')}
            >
              0
            </button>

            <button
              type="button"
              id="btn-keypad-backspace"
              className="pin-key pin-key-fn"
              aria-label="Delete last digit"
              disabled={submitting || pin.length === 0}
              onClick={handleBackspace}
            >
              <Delete size={20} aria-hidden="true" />
            </button>
          </div>

          <button
            type="submit"
            id="btn-unlock-pin"
            className="btn btn-primary btn-full"
            style={{ maxWidth: 276 }}
            aria-label="Unlock vault"
            disabled={submitting || cooldownSeconds > 0}
          >
            <Unlock size={18} aria-hidden="true" />
            <span>{submitting ? 'Decrypting…' : 'Unlock'}</span>
          </button>
        </form>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            width: '100%',
            maxWidth: 276,
          }}
        >
          <button
            type="button"
            id="btn-emergency-wipe"
            className="btn btn-danger btn-compact"
            style={{ flex: 1 }}
            aria-label={
              confirmWipe
                ? 'Confirm emergency wipe local cache'
                : 'Emergency wipe local cache'
            }
            onClick={handleEmergencyWipe}
          >
            <Trash2 size={15} aria-hidden="true" />
            <span>
              {confirmWipe
                ? 'Tap Again to Wipe Cache'
                : 'Emergency Wipe Local Cache'}
            </span>
          </button>
          {confirmWipe ? (
            <button
              type="button"
              id="btn-cancel-emergency-wipe"
              className="btn btn-secondary btn-compact"
              aria-label="Cancel emergency wipe"
              onClick={() => setConfirmWipe(false)}
            >
              Cancel
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function PinLockScreen() {
  const { locked } = useFinance();
  if (!locked) {
    return null;
  }
  return <PinLockContent />;
}

export default PinLockScreen;

