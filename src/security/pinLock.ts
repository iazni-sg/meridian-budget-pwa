import type {
  PasskeyConfig,
  PinLockMeta,
  RecoveryKeyConfig,
} from '../types/finance';
import { decryptJson, encryptJson, isEncryptedEnvelope } from './crypto';

export const PIN_META_KEY = 'meridian_pin_meta_v1';
export const VAULT_DATA_KEY = 'meridian_vault_data_v1';
export const SNAPSHOTS_KEY = 'meridian_snapshots_v1';
export const APP_PREFS_KEY = 'meridian_prefs_v1';
export const BRIDGE_SECRET_KEY = 'meridian_bridge_vault_v1';
export const OAUTH_CACHE_KEY = 'meridian_oauth_cache_v1';

export const FIXED_PIN_LENGTH = 6;
const NEW_PIN_FORMAT_RE = /^\d{6}$/;
const LEGACY_PIN_FORMAT_RE = /^\d{4,8}$/;
const VERIFIER_MAGIC = 'MERIDIAN_VAULT_OK';
const RECOVERY_MAGIC = 'MERIDIAN_RECOVERY_OK';
const RECOVERY_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const RECOVERY_KEY_LENGTH = 24;
const DEFAULT_AUTO_LOCK_MINUTES = 5;
const BACKOFF_BASE_SECONDS = 30;
const BACKOFF_MAX_SECONDS = 900;
const LOCKOUT_THRESHOLD = 5;

function createDefaultPinMeta(): PinLockMeta {
  return {
    enabled: false,
    autoLockMinutes: DEFAULT_AUTO_LOCK_MINUTES,
    failedAttempts: 0,
    lockedUntil: null,
    verifier: null,
    passkey: null,
    recovery: null,
  };
}

function getStorage(): Storage | null {
  try {
    return typeof globalThis.localStorage !== 'undefined'
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

function isValidPasskeyConfig(val: unknown): val is PasskeyConfig {
  if (!val || typeof val !== 'object') return false;
  const r = val as Record<string, unknown>;
  return (
    r.enabled === true &&
    typeof r.credentialId === 'string' &&
    r.credentialId.length > 0 &&
    typeof r.prfSalt === 'string' &&
    r.prfSalt.length > 0 &&
    isEncryptedEnvelope(r.wrappedPin) &&
    (r.autoPrompt === undefined || typeof r.autoPrompt === 'boolean') &&
    typeof r.createdAt === 'string'
  );
}

function isValidRecoveryConfig(val: unknown): val is RecoveryKeyConfig {
  if (!val || typeof val !== 'object') return false;
  const r = val as Record<string, unknown>;
  return (
    r.enabled === true &&
    isEncryptedEnvelope(r.wrappedPin) &&
    typeof r.createdAt === 'string'
  );
}

/**
 * Loads PIN lock metadata from localStorage, returning a safe disabled default
 * if missing or corrupted.
 */
export function loadPinMeta(): PinLockMeta {
  const storage = getStorage();
  if (!storage) {
    return createDefaultPinMeta();
  }

  try {
    const raw = storage.getItem(PIN_META_KEY);
    if (!raw) {
      return createDefaultPinMeta();
    }

    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null) {
      return createDefaultPinMeta();
    }

    const record = parsed as Record<string, unknown>;
    const verifier = isEncryptedEnvelope(record.verifier)
      ? record.verifier
      : null;
    const enabled = record.enabled === true && verifier !== null;
    const autoLockMinutes =
      typeof record.autoLockMinutes === 'number' &&
      Number.isFinite(record.autoLockMinutes) &&
      record.autoLockMinutes > 0
        ? record.autoLockMinutes
        : DEFAULT_AUTO_LOCK_MINUTES;
    const pinLength =
      typeof record.pinLength === 'number' &&
      Number.isInteger(record.pinLength) &&
      record.pinLength >= 4 &&
      record.pinLength <= 8
        ? record.pinLength
        : undefined;
    const failedAttempts =
      typeof record.failedAttempts === 'number' &&
      Number.isInteger(record.failedAttempts) &&
      record.failedAttempts >= 0
        ? record.failedAttempts
        : 0;
    const lockedUntil =
      record.lockedUntil === null ||
      (typeof record.lockedUntil === 'number' &&
        Number.isFinite(record.lockedUntil))
        ? record.lockedUntil
        : null;
    const passkey = isValidPasskeyConfig(record.passkey)
      ? record.passkey
      : null;
    const recovery = isValidRecoveryConfig(record.recovery)
      ? record.recovery
      : null;

    return {
      enabled,
      autoLockMinutes,
      ...(pinLength !== undefined ? { pinLength } : {}),
      failedAttempts,
      lockedUntil,
      verifier,
      passkey,
      recovery,
    };
  } catch {
    return createDefaultPinMeta();
  }
}

/**
 * Persists PIN lock metadata to localStorage.
 */
export function savePinMeta(meta: PinLockMeta): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  storage.setItem(PIN_META_KEY, JSON.stringify(meta));
}

/**
 * Enables PIN lock using a fixed 6-digit PIN (enabling instant auto-unlock).
 * Stores only an encrypted verifier envelope in localStorage and never persists the plaintext PIN.
 */
export async function enablePinLock(
  pin: string,
  autoLockMinutes: number = DEFAULT_AUTO_LOCK_MINUTES,
): Promise<PinLockMeta> {
  if (!NEW_PIN_FORMAT_RE.test(pin)) {
    throw new Error('PIN must be exactly 6 numeric digits.');
  }

  if (!Number.isFinite(autoLockMinutes) || autoLockMinutes <= 0) {
    throw new Error('Auto-lock duration must be a positive number of minutes.');
  }

  const verifier = await encryptJson(
    {
      check: VERIFIER_MAGIC,
      createdAt: new Date().toISOString(),
    },
    pin,
  );

  const meta: PinLockMeta = {
    enabled: true,
    autoLockMinutes,
    pinLength: FIXED_PIN_LENGTH,
    failedAttempts: 0,
    lockedUntil: null,
    verifier,
    passkey: null,
    recovery: null,
  };

  savePinMeta(meta);
  return meta;
}

/**
 * Verifies a candidate PIN (6-digit or legacy 4–8 digit) against the stored encrypted
 * verifier while enforcing exponential backoff lockout after 5 consecutive failures.
 */
export async function verifyPin(pin: string): Promise<{
  ok: boolean;
  meta: PinLockMeta;
  waitSeconds: number;
}> {
  const meta = loadPinMeta();
  if (!meta.enabled || !meta.verifier) {
    return { ok: false, meta, waitSeconds: 0 };
  }

  const now = Date.now();
  if (meta.lockedUntil !== null && meta.lockedUntil > now) {
    const waitSeconds = Math.ceil((meta.lockedUntil - now) / 1000);
    return { ok: false, meta, waitSeconds };
  }

  if (LEGACY_PIN_FORMAT_RE.test(pin)) {
    try {
      const payload = await decryptJson<{ check?: unknown }>(meta.verifier, pin);
      if (payload && payload.check === VERIFIER_MAGIC) {
        const clearedMeta: PinLockMeta = {
          ...meta,
          failedAttempts: 0,
          lockedUntil: null,
        };
        savePinMeta(clearedMeta);
        return { ok: true, meta: clearedMeta, waitSeconds: 0 };
      }
    } catch {
      // Fall through to failed attempt tracking
    }
  }

  const failedAttempts = meta.failedAttempts + 1;
  let waitSeconds = 0;
  let lockedUntil: number | null = null;

  if (failedAttempts >= LOCKOUT_THRESHOLD) {
    const exponent = Math.min(failedAttempts - LOCKOUT_THRESHOLD, 10);
    waitSeconds = Math.min(BACKOFF_BASE_SECONDS * Math.pow(2, exponent), BACKOFF_MAX_SECONDS);
    lockedUntil = now + waitSeconds * 1000;
  }

  const updatedMeta: PinLockMeta = {
    ...meta,
    failedAttempts,
    lockedUntil,
  };
  savePinMeta(updatedMeta);

  return { ok: false, meta: updatedMeta, waitSeconds };
}

export function setPasskeyOnPinMeta(passkey: PasskeyConfig | null): PinLockMeta {
  const meta = loadPinMeta();
  const nextMeta: PinLockMeta = {
    ...meta,
    passkey,
  };
  savePinMeta(nextMeta);
  return nextMeta;
}

export function setPasskeyAutoPromptOnPinMeta(autoPrompt: boolean): PinLockMeta {
  const meta = loadPinMeta();
  if (!meta.passkey) return meta;
  const nextMeta: PinLockMeta = {
    ...meta,
    passkey: {
      ...meta.passkey,
      autoPrompt,
    },
  };
  savePinMeta(nextMeta);
  return nextMeta;
}

export function normalizeRecoveryKey(raw: string): string {
  return raw.replace(/[\s-]+/g, '').toUpperCase();
}

/**
 * Generates a readable 24-character recovery key (6 groups of 4 chars) using
 * CSPRNG rejection sampling over a Crockford-style alphabet without 0/O/1/I/L.
 */
export function generateRecoveryKey(): string {
  const maxUnbiased =
    Math.floor(256 / RECOVERY_ALPHABET.length) * RECOVERY_ALPHABET.length;
  let chars = '';
  const buf = new Uint8Array(48);
  while (chars.length < RECOVERY_KEY_LENGTH) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && chars.length < RECOVERY_KEY_LENGTH; i += 1) {
      const byte = buf[i];
      if (byte >= maxUnbiased) continue;
      chars += RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length];
    }
  }
  return chars.match(/.{1,4}/g)?.join('-') ?? chars;
}

export async function createRecoveryKeyConfig(
  pin: string,
  rawKey?: string,
): Promise<{ recoveryKey: string; config: RecoveryKeyConfig }> {
  if (!LEGACY_PIN_FORMAT_RE.test(pin)) {
    throw new Error('PIN must be 4 to 8 numeric digits.');
  }
  const recoveryKey = rawKey ? rawKey.trim().toUpperCase() : generateRecoveryKey();
  const normalized = normalizeRecoveryKey(recoveryKey);
  if (normalized.length < 16) {
    throw new Error('Recovery key must contain at least 16 characters.');
  }
  const wrappedPin = await encryptJson(
    {
      check: RECOVERY_MAGIC,
      pin,
      createdAt: new Date().toISOString(),
    },
    normalized,
  );
  return {
    recoveryKey,
    config: {
      enabled: true,
      wrappedPin,
      createdAt: new Date().toISOString(),
    },
  };
}

export function setRecoveryOnPinMeta(
  recovery: RecoveryKeyConfig | null,
): PinLockMeta {
  const meta = loadPinMeta();
  const nextMeta: PinLockMeta = {
    ...meta,
    recovery,
  };
  savePinMeta(nextMeta);
  return nextMeta;
}

export async function unwrapPinWithRecoveryKey(rawKey: string): Promise<{
  ok: boolean;
  pin?: string;
  error?: string;
}> {
  const meta = loadPinMeta();
  if (!meta.enabled || !meta.recovery?.enabled) {
    return { ok: false, error: 'No recovery key is configured on this vault.' };
  }
  const normalized = normalizeRecoveryKey(rawKey);
  if (normalized.length < 16) {
    return { ok: false, error: 'Enter your full 24-character recovery key.' };
  }
  try {
    const payload = await decryptJson<{ check?: unknown; pin?: unknown }>(
      meta.recovery.wrappedPin,
      normalized,
    );
    if (
      payload &&
      payload.check === RECOVERY_MAGIC &&
      typeof payload.pin === 'string' &&
      LEGACY_PIN_FORMAT_RE.test(payload.pin)
    ) {
      return { ok: true, pin: payload.pin };
    }
    return { ok: false, error: 'Recovery key payload is invalid.' };
  } catch {
    return { ok: false, error: 'Invalid recovery key.' };
  }
}

/**
 * Rotates the vault PIN metadata to a fresh 6-digit PIN with a fresh verifier
 * and recovery key, clearing any stale passkey that wrapped the previous PIN.
 */
export async function rotatePinMeta(
  newPin: string,
  autoLockMinutes?: number,
): Promise<{ meta: PinLockMeta; recoveryKey: string }> {
  if (!NEW_PIN_FORMAT_RE.test(newPin)) {
    throw new Error('New PIN must be exactly 6 numeric digits.');
  }
  const current = loadPinMeta();
  const nextAutoLock =
    autoLockMinutes !== undefined &&
    Number.isFinite(autoLockMinutes) &&
    autoLockMinutes > 0
      ? autoLockMinutes
      : current.autoLockMinutes;
  const verifier = await encryptJson(
    {
      check: VERIFIER_MAGIC,
      createdAt: new Date().toISOString(),
    },
    newPin,
  );
  const { recoveryKey, config: recovery } = await createRecoveryKeyConfig(newPin);
  const nextMeta: PinLockMeta = {
    enabled: true,
    autoLockMinutes: nextAutoLock,
    pinLength: FIXED_PIN_LENGTH,
    failedAttempts: 0,
    lockedUntil: null,
    verifier,
    passkey: null,
    recovery,
  };
  savePinMeta(nextMeta);
  return { meta: nextMeta, recoveryKey };
}

/**
 * Resets PIN lock metadata to the disabled default state and removes PIN-bound secrets.
 */
export function disablePinLock(): void {
  savePinMeta(createDefaultPinMeta());
  const storage = getStorage();
  if (storage) {
    storage.removeItem(BRIDGE_SECRET_KEY);
    storage.removeItem(OAUTH_CACHE_KEY);
  }
}

/**
 * Clears all sensitive local vault keys (PIN metadata, encrypted vault data,
 * local snapshots, encrypted bridge secret, and encrypted OAuth token cache) from localStorage.
 */
export function wipeLocalVault(): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  storage.removeItem(PIN_META_KEY);
  storage.removeItem(VAULT_DATA_KEY);
  storage.removeItem(SNAPSHOTS_KEY);
  storage.removeItem(BRIDGE_SECRET_KEY);
  storage.removeItem(OAUTH_CACHE_KEY);
}
