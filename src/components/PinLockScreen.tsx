import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Delete,
  KeyRound,
  ScanFace,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import { FIXED_PIN_LENGTH } from '../security/pinLock';
import { useFinance } from '../store/financeStore';
import '../styles/wealth.css';

const KEYPAD_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

function PinLockContent() {
  const {
    pinMeta,
    lockReason,
    unlockWithPin,
    unlockWithPasskey,
    resetPinWithRecoveryKey,
    wipeVault,
  } = useFinance();

  const isFixedSixPin = pinMeta.pinLength === FIXED_PIN_LENGTH;
  const maxPinLen = isFixedSixPin ? FIXED_PIN_LENGTH : 8;
  const passkeyEnabled = Boolean(pinMeta.passkey?.enabled);
  const recoveryEnabled = Boolean(pinMeta.recovery?.enabled);
  const autoPromptEnabled =
    passkeyEnabled && pinMeta.passkey?.autoPrompt !== false;

  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [autoPrompting, setAutoPrompting] = useState(false);
  const [biometricHint, setBiometricHint] = useState<string | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [recoveryNewPin, setRecoveryNewPin] = useState('');
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [recoverySubmitting, setRecoverySubmitting] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const autoAttemptedRef = useRef(false);
  const abortCtrlRef = useRef<AbortController | null>(null);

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

  const abortPendingAutoPrompt = useCallback(() => {
    if (abortCtrlRef.current) {
      abortCtrlRef.current.abort();
      abortCtrlRef.current = null;
    }
    setAutoPrompting(false);
  }, []);

  const triggerAutoPasskey = useCallback(() => {
    if (
      !autoPromptEnabled ||
      cooldownSeconds > 0 ||
      autoAttemptedRef.current ||
      abortCtrlRef.current !== null ||
      (typeof document !== 'undefined' && document.visibilityState === 'hidden')
    ) {
      return;
    }
    autoAttemptedRef.current = true;
    const ctrl = new AbortController();
    abortCtrlRef.current = ctrl;
    setAutoPrompting(true);
    setBiometricHint(null);

    void unlockWithPasskey({ silent: true, signal: ctrl.signal })
      .then((res) => {
        if (ctrl.signal.aborted) return;
        if (!res.ok) {
          if (res.dismissed) {
            setBiometricHint(
              'Tap "Unlock with Face ID" or enter your 6-digit PIN.',
            );
          } else {
            setNowMs(Date.now());
            setErrorMsg(
              res.error ?? 'Biometric unlock failed. Enter your PIN.',
            );
          }
        }
      })
      .finally(() => {
        if (abortCtrlRef.current === ctrl) {
          abortCtrlRef.current = null;
        }
        setAutoPrompting(false);
      });
  }, [autoPromptEnabled, cooldownSeconds, unlockWithPasskey]);

  useEffect(() => {
    if (
      !autoPromptEnabled ||
      lockReason === 'manual' ||
      cooldownSeconds > 0 ||
      autoAttemptedRef.current
    ) {
      return;
    }
    const timer = setTimeout(() => {
      triggerAutoPasskey();
    }, 150);
    return () => {
      clearTimeout(timer);
      abortCtrlRef.current?.abort();
      abortCtrlRef.current = null;
    };
  }, [autoPromptEnabled, lockReason, cooldownSeconds, triggerAutoPasskey]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    let resumeTimer: ReturnType<typeof setTimeout> | null = null;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (resumeTimer !== null) {
          clearTimeout(resumeTimer);
          resumeTimer = null;
        }
        // One auto-prompt per lock episode: do not reset autoAttemptedRef here,
        // otherwise returning from background re-arms a second biometric prompt.
        abortPendingAutoPrompt();
        return;
      }
      if (
        document.visibilityState === 'visible' &&
        autoPromptEnabled &&
        lockReason !== 'manual' &&
        cooldownSeconds === 0 &&
        !autoAttemptedRef.current
      ) {
        resumeTimer = setTimeout(() => {
          triggerAutoPasskey();
        }, 150);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (resumeTimer !== null) clearTimeout(resumeTimer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [
    autoPromptEnabled,
    lockReason,
    cooldownSeconds,
    abortPendingAutoPrompt,
    triggerAutoPasskey,
  ]);

  const submitPin = async (candidatePin: string) => {
    if (submitting || cooldownSeconds > 0) return;
    abortPendingAutoPrompt();
    setBiometricHint(null);

    const minDigits = isFixedSixPin ? FIXED_PIN_LENGTH : 4;
    const re = isFixedSixPin ? /^\d{6}$/ : /^\d{4,8}$/;
    if (!re.test(candidatePin)) {
      setErrorMsg(
        isFixedSixPin
          ? 'Enter your 6-digit PIN.'
          : 'Enter your 4 to 8 digit PIN.',
      );
      if (candidatePin.length < minDigits) return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await unlockWithPin(candidatePin);
      if (!res.ok) {
        setPin('');
        setNowMs(Date.now());
        setErrorMsg(res.error ?? 'Incorrect PIN.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasskeyUnlock = async () => {
    if (submitting || cooldownSeconds > 0) return;
    // A deliberate manual passkey attempt also consumes this lock episode's
    // single passkey prompt so a later visibility change cannot auto-prompt.
    autoAttemptedRef.current = true;
    abortPendingAutoPrompt();
    setBiometricHint(null);
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await unlockWithPasskey();
      if (!res.ok) {
        setNowMs(Date.now());
        setErrorMsg(res.error ?? 'Biometric unlock failed. Enter your PIN.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecoveryReset = async (e: FormEvent) => {
    e.preventDefault();
    if (recoverySubmitting) return;
    if (!/^\d{6}$/.test(recoveryNewPin)) {
      setRecoveryError('New PIN must be exactly 6 numeric digits.');
      return;
    }
    setRecoverySubmitting(true);
    setRecoveryError(null);
    try {
      const res = await resetPinWithRecoveryKey(recoveryKeyInput, recoveryNewPin);
      if (!res.ok) {
        setRecoveryError(res.error ?? 'Invalid recovery key.');
      } else {
        setRecoveryKeyInput('');
        setRecoveryNewPin('');
        setForgotOpen(false);
      }
    } finally {
      setRecoverySubmitting(false);
    }
  };

  const handlePinChange = (nextRaw: string) => {
    if (submitting || cooldownSeconds > 0) return;
    abortPendingAutoPrompt();
    setBiometricHint(null);
    const cleaned = nextRaw.replace(/\D/g, '').slice(0, maxPinLen);
    setErrorMsg(null);
    setPin(cleaned);
    if (isFixedSixPin && cleaned.length === FIXED_PIN_LENGTH) {
      void submitPin(cleaned);
    }
  };

  const appendDigit = (digit: string) => {
    if (submitting || cooldownSeconds > 0) return;
    const next = pin.length >= maxPinLen ? pin : `${pin}${digit}`;
    handlePinChange(next);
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
    await submitPin(pin);
  };

  const handleEmergencyWipe = () => {
    if (!confirmWipe) {
      setConfirmWipe(true);
      return;
    }
    setConfirmWipe(false);
    wipeVault();
  };

  const totalDots = isFixedSixPin
    ? FIXED_PIN_LENGTH
    : Math.max(4, Math.min(8, Math.max(4, pin.length)));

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
            {isFixedSixPin
              ? 'AES-256-GCM encrypted session • Enter your 6-digit PIN'
              : 'AES-256-GCM encrypted session • Enter your 4–8 digit PIN'}
          </p>
        </div>

        {passkeyEnabled ? (
          <>
            <button
              type="button"
              id="btn-unlock-passkey"
              className="btn btn-primary passkey-unlock-btn"
              disabled={submitting || cooldownSeconds > 0}
              aria-label="Unlock vault with Face ID or Passkey"
              onClick={() => {
                void handlePasskeyUnlock();
              }}
            >
              <ScanFace size={18} aria-hidden="true" />
              <span>
                {submitting || autoPrompting
                  ? 'Checking Face ID…'
                  : 'Unlock with Face ID / Passkey'}
              </span>
            </button>
            {biometricHint ? (
              <p
                id="pin-biometric-hint"
                className="pin-lock-sub"
                role="status"
                style={{ margin: '-4px 0 4px' }}
              >
                {biometricHint}
              </p>
            ) : null}
          </>
        ) : null}

        <div
          className="pin-dots"
          aria-label={`${pin.length} of ${totalDots} PIN digits entered`}
        >
          {Array.from({ length: totalDots }).map((_, idx) => (
            <span
              key={idx}
              className={idx < pin.length ? 'pin-dot is-filled' : 'pin-dot'}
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
              maxLength={maxPinLen}
              placeholder={isFixedSixPin ? '6-digit PIN' : '4–8 digit PIN'}
              autoComplete="current-password"
              aria-label="Enter vault PIN"
              disabled={submitting || cooldownSeconds > 0}
              value={pin}
              onChange={(e) => handlePinChange(e.target.value)}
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
            <span>
              {submitting
                ? 'Decrypting…'
                : isFixedSixPin
                  ? 'Unlock (auto on 6th digit)'
                  : 'Unlock'}
            </span>
          </button>
        </form>

        <div style={{ width: '100%', maxWidth: 296 }}>
          <button
            type="button"
            id="btn-forgot-pin"
            className="btn btn-secondary btn-compact btn-full"
            aria-expanded={forgotOpen}
            aria-controls="pin-recovery-panel"
            onClick={() => {
              setForgotOpen((prev) => !prev);
              setRecoveryError(null);
            }}
          >
            <KeyRound size={15} aria-hidden="true" />
            <span>{forgotOpen ? 'Hide PIN Recovery' : 'Forgot PIN?'}</span>
          </button>

          {forgotOpen ? (
            <div
              id="pin-recovery-panel"
              className="card-elevated form-stack"
              style={{ marginTop: 10, textAlign: 'left' }}
            >
              {recoveryEnabled ? (
                <form
                  className="form-stack"
                  onSubmit={(e) => {
                    void handleRecoveryReset(e);
                  }}
                >
                  <div className="section-heading" style={{ marginBottom: 0 }}>
                    Reset with Recovery Key
                  </div>
                  <p className="field-hint" style={{ margin: 0 }}>
                    Enter your saved 24-character Recovery Key to set a new 6-digit PIN without losing local vault data.
                  </p>
                  <div className="field-group">
                    <label className="field-label" htmlFor="input-recovery-key">
                      Recovery Key
                    </label>
                    <input
                      id="input-recovery-key"
                      className="field-input mono-num"
                      type="text"
                      autoComplete="off"
                      placeholder="Enter 24-char recovery key"
                      value={recoveryKeyInput}
                      onChange={(e) => {
                        setRecoveryKeyInput(e.target.value);
                        setRecoveryError(null);
                      }}
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label" htmlFor="input-recovery-new-pin">
                      New 6-Digit PIN
                    </label>
                    <input
                      id="input-recovery-new-pin"
                      className="field-input mono-num"
                      type="password"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={FIXED_PIN_LENGTH}
                      placeholder="••••••"
                      value={recoveryNewPin}
                      onChange={(e) => {
                        setRecoveryNewPin(
                          e.target.value.replace(/\D/g, '').slice(0, FIXED_PIN_LENGTH),
                        );
                        setRecoveryError(null);
                      }}
                    />
                  </div>
                  {recoveryError ? (
                    <div className="pin-error-banner" role="alert">
                      {recoveryError}
                    </div>
                  ) : null}
                  <button
                    type="submit"
                    id="btn-submit-recovery-reset"
                    className="btn btn-primary btn-compact btn-full"
                    disabled={recoverySubmitting}
                  >
                    {recoverySubmitting ? 'Resetting PIN…' : 'Reset PIN & Unlock'}
                  </button>
                </form>
              ) : (
                <p className="field-hint" style={{ margin: 0 }}>
                  No Recovery Key was enrolled on this vault. Resetting the local cache below clears only this browser — your Google Sheet and exported JSON backups stay untouched.
                </p>
              )}

              <hr className="vault-divider" style={{ margin: '4px 0' }} />

              <div className="field-group">
                <span className="field-label">Reset Local Vault &amp; Re-Sync</span>
                <p className="field-hint" style={{ margin: '0 0 6px' }}>
                  Your Google Sheet and JSON backups remain safe and can be reconnected right after clearing local storage.
                </p>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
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
                        ? 'Tap Again to Reset Vault'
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

