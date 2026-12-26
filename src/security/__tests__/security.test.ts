import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  __setPbkdf2IterationsForTest,
  decryptJson,
  deriveKey,
  encryptJson,
  isEncryptedEnvelope,
} from '../crypto';
import {
  isPasskeySilentDismissError,
  unlockWithPasskeyConfig,
} from '../passkey';
import {
  APP_PREFS_KEY,
  BRIDGE_SECRET_KEY,
  OAUTH_CACHE_KEY,
  PIN_META_KEY,
  SNAPSHOTS_KEY,
  VAULT_DATA_KEY,
  createRecoveryKeyConfig,
  disablePinLock,
  enablePinLock,
  generateRecoveryKey,
  loadPinMeta,
  normalizeRecoveryKey,
  rotatePinMeta,
  savePinMeta,
  setPasskeyAutoPromptOnPinMeta,
  setPasskeyOnPinMeta,
  setRecoveryOnPinMeta,
  unwrapPinWithRecoveryKey,
  verifyPin,
  wipeLocalVault,
} from '../pinLock';
import {
  sanitizeCsvField,
  sanitizeForSheetCell,
  unsanitizeDisplay,
} from '../sanitize';
import {
  extractDriveFolderId,
  extractSpreadsheetId,
  validateAppsScriptBridgeUrl,
  validateBridgeSecret,
  validateClientId,
  validateExchangeTicker,
  validateISODate,
  validateNonNegativeNumber,
  validatePositiveNumber,
} from '../validation';
import {
  clearStoredBridgeConfig,
  clearStoredOAuthCache,
  generateBridgeSecret,
  loadEncryptedBridgeConfig,
  loadEncryptedOAuthCache,
  saveEncryptedBridgeConfig,
  saveEncryptedOAuthCache,
} from '../vaultSecrets';

describe('sanitize', () => {
  describe('sanitizeForSheetCell', () => {
    it('neutralizes OWASP formula-injection payloads', () => {
      expect(sanitizeForSheetCell('=SUM(1,1)')).toBe("'=SUM(1,1)");
      expect(sanitizeForSheetCell("+cmd|'/C calc'!A0")).toBe("'+cmd|'/C calc'!A0");
      expect(sanitizeForSheetCell('-2+3')).toBe("'-2+3");
      expect(sanitizeForSheetCell('@SUM(1,1)')).toBe("'@SUM(1,1)");
      expect(sanitizeForSheetCell('\t=1+1')).toBe("'\t=1+1");
      expect(sanitizeForSheetCell('\r=1+1')).toBe("'\r=1+1");
      expect(sanitizeForSheetCell(' =HYPERLINK("https://evil.com","click")')).toBe(
        '\' =HYPERLINK("https://evil.com","click")',
      );
      expect(sanitizeForSheetCell('   -cmd')).toBe("'   -cmd");
    });

    it('is idempotent when already prefixed with single quote', () => {
      expect(sanitizeForSheetCell("'=SUM(1,1)")).toBe("'=SUM(1,1)");
      expect(sanitizeForSheetCell("'already quoted")).toBe("'already quoted");
    });

    it('strips dangerous ASCII control characters before evaluating formula triggers', () => {
      expect(sanitizeForSheetCell('\x00=SUM(1,1)')).toBe("'=SUM(1,1)");
      expect(sanitizeForSheetCell('Coffee\x07\x0B\x0C\x1F\x7F Break')).toBe('Coffee Break');
      expect(sanitizeForSheetCell('Line 1\nLine 2')).toBe('Line 1\nLine 2');
    });

    it('leaves benign strings untouched', () => {
      expect(sanitizeForSheetCell('Hawker lunch')).toBe('Hawker lunch');
      expect(sanitizeForSheetCell('12.50')).toBe('12.50');
    });
  });

  describe('unsanitizeDisplay', () => {
    it('strips only a single leading quote directly before formula triggers', () => {
      expect(unsanitizeDisplay("'=SUM(1,1)")).toBe('=SUM(1,1)');
      expect(unsanitizeDisplay("'+cmd")).toBe('+cmd');
      expect(unsanitizeDisplay("'-2+3")).toBe('-2+3');
      expect(unsanitizeDisplay("'@SUM")).toBe('@SUM');
      expect(unsanitizeDisplay("'\tfoo")).toBe('\tfoo');
      expect(unsanitizeDisplay("'\rfoo")).toBe('\rfoo');
    });

    it('preserves leading apostrophes not immediately followed by trigger characters', () => {
      expect(unsanitizeDisplay("'hello")).toBe("'hello");
      expect(unsanitizeDisplay("''=1")).toBe("''=1");
      expect(unsanitizeDisplay('normal')).toBe('normal');
    });
  });

  describe('sanitizeCsvField', () => {
    it('does not prefix negative numeric values passed as numbers', () => {
      expect(sanitizeCsvField(-123.45)).toBe('-123.45');
      expect(sanitizeCsvField(0)).toBe('0');
      expect(sanitizeCsvField(42.5)).toBe('42.5');
    });

    it('applies formula-injection guard to strings and escapes CSV special characters', () => {
      expect(sanitizeCsvField('-123.45')).toBe("'-123.45");
      expect(sanitizeCsvField('=SUM(1,1)')).toBe('"\'=SUM(1,1)"');
      expect(sanitizeCsvField('=HYPERLINK("https://evil.com","click")')).toBe(
        '"\'=HYPERLINK(""https://evil.com"",""click"")"',
      );
      expect(sanitizeCsvField('Food, Dining')).toBe('"Food, Dining"');
      expect(sanitizeCsvField('Note with "quotes"')).toBe('"Note with ""quotes"""');
      expect(sanitizeCsvField('Line 1\nLine 2')).toBe('"Line 1\nLine 2"');
      expect(sanitizeCsvField('\r=1')).toBe('"\'\r=1"');
      expect(sanitizeCsvField('Simple')).toBe('Simple');
    });
  });
});

describe('validation', () => {
  describe('extractSpreadsheetId', () => {
    const validId = '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms';

    it('accepts valid HTTPS docs.google.com spreadsheet URLs and raw IDs', () => {
      expect(
        extractSpreadsheetId(
          `  https://docs.google.com/spreadsheets/d/${validId}/edit#gid=0  `,
        ),
      ).toBe(validId);
      expect(
        extractSpreadsheetId(`https://docs.google.com/spreadsheets/d/${validId}`),
      ).toBe(validId);
      expect(extractSpreadsheetId(`  ${validId}  `)).toBe(validId);
    });

    it('rejects javascript:, data:, non-HTTPS, non-docs.google.com, and malformed inputs', () => {
      expect(extractSpreadsheetId('javascript:alert(1)')).toBeNull();
      expect(
        extractSpreadsheetId(
          `javascript:https://docs.google.com/spreadsheets/d/${validId}`,
        ),
      ).toBeNull();
      expect(extractSpreadsheetId('data:text/html,<script>alert(1)</script>')).toBeNull();
      expect(
        extractSpreadsheetId(`http://docs.google.com/spreadsheets/d/${validId}/edit`),
      ).toBeNull();
      expect(
        extractSpreadsheetId(`https://evil.com/spreadsheets/d/${validId}/edit`),
      ).toBeNull();
      expect(
        extractSpreadsheetId(
          `https://docs.google.com.evil.com/spreadsheets/d/${validId}/edit`,
        ),
      ).toBeNull();
      expect(
        extractSpreadsheetId(`https://docs.google.com/document/d/${validId}/edit`),
      ).toBeNull();
      expect(extractSpreadsheetId('too_short_id')).toBeNull();
      expect(extractSpreadsheetId('a'.repeat(121))).toBeNull();
      expect(extractSpreadsheetId('')).toBeNull();
    });
  });

  describe('extractDriveFolderId', () => {
    const validFolderId = '1AbCdEfGhIjKlMnOpQrStUvWxYz';

    it('accepts valid HTTPS drive.google.com folder URLs and raw IDs', () => {
      expect(
        extractDriveFolderId(
          `https://drive.google.com/drive/folders/${validFolderId}?usp=sharing`,
        ),
      ).toBe(validFolderId);
      expect(
        extractDriveFolderId(
          `https://drive.google.com/drive/u/1/folders/${validFolderId}`,
        ),
      ).toBe(validFolderId);
      expect(
        extractDriveFolderId(
          `https://drive.google.com/drive/mobile/folders/${validFolderId}`,
        ),
      ).toBe(validFolderId);
      expect(
        extractDriveFolderId(`https://drive.google.com/open?id=${validFolderId}`),
      ).toBe(validFolderId);
      expect(extractDriveFolderId(`  ${validFolderId}  `)).toBe(validFolderId);
    });

    it('rejects unsafe schemes, spoofed domains, ports, userinfo, and invalid IDs', () => {
      expect(extractDriveFolderId('javascript:alert(1)')).toBeNull();
      expect(
        extractDriveFolderId(`http://drive.google.com/drive/folders/${validFolderId}`),
      ).toBeNull();
      expect(
        extractDriveFolderId(
          `https://drive.google.com.evil.com/drive/folders/${validFolderId}`,
        ),
      ).toBeNull();
      expect(
        extractDriveFolderId(
          `https://drive.google.com:8443/drive/folders/${validFolderId}`,
        ),
      ).toBeNull();
      expect(
        extractDriveFolderId(
          `https://user@drive.google.com/drive/folders/${validFolderId}`,
        ),
      ).toBeNull();
      expect(extractDriveFolderId('short_id')).toBeNull();
      expect(extractDriveFolderId('')).toBeNull();
    });
  });

  describe('validateExchangeTicker', () => {
    it('normalizes and accepts valid EXCHANGE:TICKER symbols', () => {
      expect(validateExchangeTicker(' nasdaq:nvda ')).toEqual({
        valid: true,
        normalized: 'NASDAQ:NVDA',
      });
      expect(validateExchangeTicker('NYSE:VOO')).toEqual({
        valid: true,
        normalized: 'NYSE:VOO',
      });
      expect(validateExchangeTicker('SGX:D05')).toEqual({
        valid: true,
        normalized: 'SGX:D05',
      });
      expect(validateExchangeTicker('LON:VWRA.L')).toEqual({
        valid: true,
        normalized: 'LON:VWRA.L',
      });
      expect(validateExchangeTicker('NYSE:BRK-B')).toEqual({
        valid: true,
        normalized: 'NYSE:BRK-B',
      });
    });

    it('returns helpful error messages when missing exchange prefix or invalid', () => {
      const missingColon = validateExchangeTicker('nvda');
      expect(missingColon.valid).toBe(false);
      expect(missingColon.normalized).toBe('NVDA');
      expect(missingColon.error?.toLowerCase()).toContain('exchange');

      expect(validateExchangeTicker(':NVDA').valid).toBe(false);
      expect(validateExchangeTicker('NASDAQ:').valid).toBe(false);
      expect(validateExchangeTicker('NASDAQ: NVDA').valid).toBe(false);
      expect(validateExchangeTicker('VERY_LONG_EXCH:NVDA').valid).toBe(false);
      expect(validateExchangeTicker('').valid).toBe(false);
    });
  });

  describe('validateISODate', () => {
    it('validates strict YYYY-MM-DD and real calendar dates', () => {
      expect(validateISODate('2026-01-15')).toBe(true);
      expect(validateISODate('2024-02-29')).toBe(true);
      expect(validateISODate('2000-02-29')).toBe(true);
    });

    it('rejects impossible calendar dates and non-strict formatting', () => {
      expect(validateISODate('2026-02-30')).toBe(false);
      expect(validateISODate('2026-02-29')).toBe(false);
      expect(validateISODate('1900-02-29')).toBe(false);
      expect(validateISODate('2026-04-31')).toBe(false);
      expect(validateISODate('2026-13-01')).toBe(false);
      expect(validateISODate('2026-00-15')).toBe(false);
      expect(validateISODate('2026-2-5')).toBe(false);
      expect(validateISODate(' 2026-01-15')).toBe(false);
      expect(validateISODate('2026/01/15')).toBe(false);
    });
  });

  describe('numeric validators', () => {
    it('validates positive numbers strictly', () => {
      expect(validatePositiveNumber(0.01)).toBe(true);
      expect(validatePositiveNumber(100)).toBe(true);
      expect(validatePositiveNumber(0)).toBe(false);
      expect(validatePositiveNumber(-1)).toBe(false);
      expect(validatePositiveNumber(Number.NaN)).toBe(false);
      expect(validatePositiveNumber(Number.POSITIVE_INFINITY)).toBe(false);
    });

    it('validates non-negative numbers strictly', () => {
      expect(validateNonNegativeNumber(0)).toBe(true);
      expect(validateNonNegativeNumber(150.25)).toBe(true);
      expect(validateNonNegativeNumber(-0.01)).toBe(false);
      expect(validateNonNegativeNumber(Number.NaN)).toBe(false);
      expect(validateNonNegativeNumber(Number.NEGATIVE_INFINITY)).toBe(false);
    });
  });

  describe('validateClientId', () => {
    it('accepts valid Google OAuth client IDs and rejects malformed ones', () => {
      expect(
        validateClientId('123456789012-abc123def456.apps.googleusercontent.com'),
      ).toBe(true);
      expect(validateClientId('meridian-pwa.apps.googleusercontent.com')).toBe(true);

      expect(validateClientId('')).toBe(false);
      expect(validateClientId('.apps.googleusercontent.com')).toBe(false);
      expect(validateClientId('bad id.apps.googleusercontent.com')).toBe(false);
      expect(
        validateClientId('123-abc.apps.googleusercontent.com.evil.com'),
      ).toBe(false);
      expect(
        validateClientId('https://123-abc.apps.googleusercontent.com'),
      ).toBe(false);
      expect(validateClientId('<script>.apps.googleusercontent.com')).toBe(false);
    });
  });
});

describe('crypto', () => {
  beforeEach(() => {
    __setPbkdf2IterationsForTest(null);
  });

  it('derives an AES-GCM 256-bit key using PBKDF2-SHA256', async () => {
    const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
    const key = await deriveKey('1234', salt);
    expect(key.algorithm.name).toBe('AES-GCM');
    expect((key.algorithm as AesKeyAlgorithm).length).toBe(256);
    expect(key.extractable).toBe(false);
  }, 15_000);

  it('encrypts and decrypts JSON payloads round-trip with fresh salt and IV', async () => {
    const payload = {
      balance: 12345.67,
      currency: 'SGD',
      notes: ['Rent', 'Salary'],
    };
    const env1 = await encryptJson(payload, '246810');
    const env2 = await encryptJson(payload, '246810');

    expect(isEncryptedEnvelope(env1)).toBe(true);
    expect(env1.v).toBe(1);
    expect(env1.alg).toBe('AES-GCM');
    expect(env1.iter).toBe(600000);
    expect(env1.salt).not.toBe(env2.salt);
    expect(env1.iv).not.toBe(env2.iv);
    expect(env1.ct).not.toBe(env2.ct);

    const decrypted = await decryptJson<typeof payload>(env1, '246810');
    expect(decrypted).toEqual(payload);
  }, 15_000);

  it('decrypts legacy 210,000-iteration v1 envelopes cleanly for backward compatibility', async () => {
    const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey('246810', salt, 210_000);
    const encoded = new TextEncoder().encode(JSON.stringify({ legacy: true, total: 99 }));
    const cipherBuf = await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      encoded,
    );
    const toB64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
    const legacyEnv = {
      v: 1 as const,
      alg: 'AES-GCM' as const,
      iter: 210_000,
      salt: toB64(salt),
      iv: toB64(iv),
      ct: toB64(new Uint8Array(cipherBuf)),
    };
    const decoded = await decryptJson<{ legacy: boolean; total: number }>(
      legacyEnv,
      '246810',
    );
    expect(decoded).toEqual({ legacy: true, total: 99 });
  }, 15_000);

  it('rejects wrong PIN with a descriptive error', async () => {
    const envelope = await encryptJson({ secret: 'meridian' }, '1357');
    await expect(decryptJson(envelope, '9999')).rejects.toThrow(
      /incorrect PIN|tampered/i,
    );
  }, 15_000);

  it('rejects tampered ciphertext, IV, or malformed envelopes', async () => {
    const envelope = await encryptJson({ secret: 'meridian' }, '1357');
    const decodedCt = atob(envelope.ct);
    const flippedFirstChar = String.fromCharCode(decodedCt.charCodeAt(0) ^ 0xff);
    const tamperedCt = btoa(flippedFirstChar + decodedCt.slice(1));

    await expect(
      decryptJson({ ...envelope, ct: tamperedCt }, '1357'),
    ).rejects.toThrow(/incorrect PIN|tampered/i);

    const decodedIv = atob(envelope.iv);
    const tamperedIv = btoa(
      String.fromCharCode(decodedIv.charCodeAt(0) ^ 0x01) + decodedIv.slice(1),
    );
    await expect(
      decryptJson({ ...envelope, iv: tamperedIv }, '1357'),
    ).rejects.toThrow(/incorrect PIN|tampered/i);

    expect(isEncryptedEnvelope(null)).toBe(false);
    expect(isEncryptedEnvelope({ ...envelope, v: 2 })).toBe(false);
    expect(isEncryptedEnvelope({ ...envelope, alg: 'AES-CBC' })).toBe(false);
    expect(isEncryptedEnvelope({ ...envelope, ct: '' })).toBe(false);
  }, 15_000);
});

describe('pinLock', () => {
  beforeEach(() => {
    localStorage.clear();
    __setPbkdf2IterationsForTest(1000);
  });

  afterEach(() => {
    __setPbkdf2IterationsForTest(null);
    vi.useRealTimers();
  });

  it('loads safe disabled default when storage is empty or corrupted', () => {
    expect(loadPinMeta()).toEqual({
      enabled: false,
      autoLockMinutes: 5,
      failedAttempts: 0,
      lockedUntil: null,
      verifier: null,
      passkey: null,
      recovery: null,
    });

    localStorage.setItem(PIN_META_KEY, '{not-valid-json');
    expect(loadPinMeta().enabled).toBe(false);
  });

  it('enforces 6-digit PIN format on setup, preserves legacy 4-digit verify, never stores plaintext PIN', async () => {
    await expect(enablePinLock('123')).rejects.toThrow();
    await expect(enablePinLock('1234')).rejects.toThrow();
    await expect(enablePinLock('1234567')).rejects.toThrow();
    await expect(enablePinLock('12ab56')).rejects.toThrow();

    const meta = await enablePinLock('482910', 15);
    expect(meta.enabled).toBe(true);
    expect(meta.pinLength).toBe(6);
    expect(meta.autoLockMinutes).toBe(15);
    expect(meta.failedAttempts).toBe(0);
    expect(meta.lockedUntil).toBeNull();
    expect(isEncryptedEnvelope(meta.verifier)).toBe(true);

    const rawStored = localStorage.getItem(PIN_META_KEY) ?? '';
    expect(rawStored).not.toContain('482910');

    const okResult = await verifyPin('482910');
    expect(okResult.ok).toBe(true);
    expect(okResult.waitSeconds).toBe(0);
    expect(okResult.meta.failedAttempts).toBe(0);

    // Legacy 4-digit verifier remains unlockable until upgraded
    const legacyVerifier = await encryptJson({ check: 'MERIDIAN_VAULT_OK' }, '2468');
    savePinMeta({
      enabled: true,
      autoLockMinutes: 5,
      failedAttempts: 0,
      lockedUntil: null,
      verifier: legacyVerifier,
      passkey: null,
    });
    const loadedLegacy = loadPinMeta();
    expect(loadedLegacy.pinLength).toBeUndefined();
    const legacyOk = await verifyPin('2468');
    expect(legacyOk.ok).toBe(true);
  });

  it('enforces exponential backoff cooldown after 5 failed attempts and resets on success', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T12:00:00Z'));

    await enablePinLock('258014');

    // Attempts 1..4: no cooldown
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const res = await verifyPin('000000');
      expect(res.ok).toBe(false);
      expect(res.meta.failedAttempts).toBe(attempt);
      expect(res.waitSeconds).toBe(0);
      expect(res.meta.lockedUntil).toBeNull();
    }

    // Attempt 5: 30s lockout
    const fifth = await verifyPin('000000');
    expect(fifth.ok).toBe(false);
    expect(fifth.meta.failedAttempts).toBe(5);
    expect(fifth.waitSeconds).toBe(30);
    expect(fifth.meta.lockedUntil).toBe(Date.now() + 30_000);

    // During active cooldown, even valid PIN is blocked without incrementing failedAttempts
    vi.advanceTimersByTime(10_000);
    const duringLockout = await verifyPin('258014');
    expect(duringLockout.ok).toBe(false);
    expect(duringLockout.waitSeconds).toBe(20);
    expect(duringLockout.meta.failedAttempts).toBe(5);

    // After cooldown expires, 6th wrong PIN triggers 60s, 7th -> 120s, capped at 900s
    vi.advanceTimersByTime(21_000);
    const sixth = await verifyPin('000000');
    expect(sixth.meta.failedAttempts).toBe(6);
    expect(sixth.waitSeconds).toBe(60);

    vi.advanceTimersByTime(61_000);
    const seventh = await verifyPin('000000');
    expect(seventh.meta.failedAttempts).toBe(7);
    expect(seventh.waitSeconds).toBe(120);

    // Jump straight to 10th+ failure cap check (30 * 2^5 = 960 -> capped at 900)
    savePinMeta({
      ...seventh.meta,
      failedAttempts: 9,
      lockedUntil: null,
    });
    const tenth = await verifyPin('000000');
    expect(tenth.meta.failedAttempts).toBe(10);
    expect(tenth.waitSeconds).toBe(900);

    // After 900s cooldown expires, correct PIN succeeds and clears lockout
    vi.advanceTimersByTime(901_000);
    const recovered = await verifyPin('258014');
    expect(recovered.ok).toBe(true);
    expect(recovered.waitSeconds).toBe(0);
    expect(recovered.meta.failedAttempts).toBe(0);
    expect(recovered.meta.lockedUntil).toBeNull();
  }, 15_000);

  it('disables PIN lock and wipes sensitive localStorage keys cleanly', async () => {
    await enablePinLock('112233');
    localStorage.setItem(VAULT_DATA_KEY, '{"encrypted":true}');
    localStorage.setItem(SNAPSHOTS_KEY, '[]');
    localStorage.setItem(APP_PREFS_KEY, '{"theme":"obsidian"}');

    disablePinLock();
    expect(loadPinMeta().enabled).toBe(false);
    expect(loadPinMeta().verifier).toBeNull();

    wipeLocalVault();
    expect(localStorage.getItem(PIN_META_KEY)).toBeNull();
    expect(localStorage.getItem(VAULT_DATA_KEY)).toBeNull();
    expect(localStorage.getItem(SNAPSHOTS_KEY)).toBeNull();
    expect(localStorage.getItem(APP_PREFS_KEY)).toBe('{"theme":"obsidian"}');
  });

  it('persists passkey autoPrompt toggle cleanly through loadPinMeta', async () => {
    await enablePinLock('135790');
    const wrappedPin = await encryptJson({ pin: '135790' }, '135790');
    setPasskeyOnPinMeta({
      enabled: true,
      credentialId: 'AQID',
      prfSalt: 'AAAA',
      wrappedPin,
      autoPrompt: true,
      createdAt: '2026-12-12T00:00:00Z',
    });
    expect(loadPinMeta().passkey?.autoPrompt).toBe(true);

    const disabledMeta = setPasskeyAutoPromptOnPinMeta(false);
    expect(disabledMeta.passkey?.autoPrompt).toBe(false);
    expect(loadPinMeta().passkey?.autoPrompt).toBe(false);

    setPasskeyAutoPromptOnPinMeta(true);
    expect(loadPinMeta().passkey?.autoPrompt).toBe(true);
  });

  it('classifies WebAuthn silent dismissals separately from payload errors and forwards AbortSignal', async () => {
    expect(
      isPasskeySilentDismissError(new DOMException('Not allowed', 'NotAllowedError')),
    ).toBe(true);
    expect(
      isPasskeySilentDismissError(new DOMException('Aborted', 'AbortError')),
    ).toBe(true);
    expect(isPasskeySilentDismissError(new Error('Biometric unlock cancelled.'))).toBe(
      true,
    );
    expect(
      isPasskeySilentDismissError(new Error('Decrypted passkey payload is invalid.')),
    ).toBe(false);

    const wrappedPin = await encryptJson({ pin: '246810' }, '246810');
    const ctrl = new AbortController();
    const origSecure = window.isSecureContext;
    const origPKC = window.PublicKeyCredential;
    const origCreds = navigator.credentials;
    let capturedSignal: AbortSignal | undefined;

    Object.defineProperty(window, 'isSecureContext', {
      configurable: true,
      value: true,
    });
    Object.defineProperty(window, 'PublicKeyCredential', {
      configurable: true,
      value: function MockPublicKeyCredential() {},
    });
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: {
        create: vi.fn(),
        get: vi.fn(async (opts?: CredentialRequestOptions) => {
          capturedSignal = opts?.signal;
          throw new DOMException('Aborted', 'AbortError');
        }),
      },
    });

    try {
      await expect(
        unlockWithPasskeyConfig(
          {
            enabled: true,
            credentialId: 'AQID',
            prfSalt: 'AAAA',
            wrappedPin,
            autoPrompt: true,
            createdAt: '2026-12-12T00:00:00Z',
          },
          { signal: ctrl.signal },
        ),
      ).rejects.toThrow();
      expect(capturedSignal).toBe(ctrl.signal);
    } finally {
      Object.defineProperty(window, 'isSecureContext', {
        configurable: true,
        value: origSecure,
      });
      Object.defineProperty(window, 'PublicKeyCredential', {
        configurable: true,
        value: origPKC,
      });
      Object.defineProperty(navigator, 'credentials', {
        configurable: true,
        value: origCreds,
      });
    }
  });

  it('generates readable 24-char recovery keys, unwraps PIN, rotates PIN & recovery key, and clears on disable/wipe', async () => {
    const key = generateRecoveryKey();
    expect(key).toMatch(/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}(-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}){5}$/);
    expect(normalizeRecoveryKey(`  ${key.toLowerCase()}  `)).toBe(
      key.replace(/-/g, ''),
    );

    await enablePinLock('246810');
    const { recoveryKey, config } = await createRecoveryKeyConfig('246810', key);
    setRecoveryOnPinMeta(config);
    expect(loadPinMeta().recovery?.enabled).toBe(true);

    // Wrong recovery key fails cleanly
    const badUnwrap = await unwrapPinWithRecoveryKey('AAAA-BBBB-CCCC-DDDD-EEEE-FFFF');
    expect(badUnwrap.ok).toBe(false);
    expect(badUnwrap.pin).toBeUndefined();

    // Valid recovery key unwraps PIN regardless of case/spaces/hyphens
    const goodUnwrap = await unwrapPinWithRecoveryKey(
      ` ${recoveryKey.toLowerCase().replace(/-/g, ' ')} `,
    );
    expect(goodUnwrap.ok).toBe(true);
    expect(goodUnwrap.pin).toBe('246810');

    // Rotate PIN -> rejects old PIN & old recovery key, accepts new PIN & new recovery key
    const rotated = await rotatePinMeta('135790', 10);
    expect(rotated.meta.autoLockMinutes).toBe(10);
    expect(rotated.meta.passkey).toBeNull();
    expect(rotated.recoveryKey).not.toBe(recoveryKey);
    expect((await verifyPin('246810')).ok).toBe(false);
    expect((await verifyPin('135790')).ok).toBe(true);
    expect((await unwrapPinWithRecoveryKey(recoveryKey)).ok).toBe(false);
    expect((await unwrapPinWithRecoveryKey(rotated.recoveryKey)).pin).toBe('135790');

    // Clearing recovery metadata on disable/wipe
    disablePinLock();
    expect(loadPinMeta().recovery ?? null).toBeNull();

    await enablePinLock('654321');
    const { config: rec2 } = await createRecoveryKeyConfig('654321');
    setRecoveryOnPinMeta(rec2);
    wipeLocalVault();
    expect(loadPinMeta().recovery ?? null).toBeNull();
  }, 20_000);
});

describe('vaultSecrets & bridge validation', () => {
  beforeEach(() => {
    localStorage.clear();
    __setPbkdf2IterationsForTest(1000);
  });

  afterEach(() => {
    __setPbkdf2IterationsForTest(null);
  });

  it('validates Apps Script Web App URLs and 256-bit bridge secrets strictly', () => {
    expect(
      validateAppsScriptBridgeUrl(
        'https://script.google.com/macros/s/AKfycbxValidDeploymentId123456/exec',
      ),
    ).toBe(
      'https://script.google.com/macros/s/AKfycbxValidDeploymentId123456/exec',
    );
    expect(
      validateAppsScriptBridgeUrl(
        'https://script.google.com/macros/s/AKfycbxValidDeploymentId123456/exec/',
      ),
    ).toBeNull();
    expect(
      validateAppsScriptBridgeUrl(
        'http://script.google.com/macros/s/AKfycbxValidDeploymentId123456/exec',
      ),
    ).toBeNull();
    expect(
      validateAppsScriptBridgeUrl(
        'https://evil.example.com/macros/s/AKfycbxValidDeploymentId123456/exec',
      ),
    ).toBeNull();

    const secret = generateBridgeSecret();
    expect(secret.length).toBeGreaterThanOrEqual(40);
    expect(validateBridgeSecret(secret)).toBe(true);
    expect(validateBridgeSecret('too-short')).toBe(false);
    expect(validateBridgeSecret(`${secret} has space`)).toBe(false);
  });

  it('encrypts bridge config & OAuth cache with AES-256-GCM and clears them cleanly on disablePinLock / wipeLocalVault', async () => {
    await enablePinLock('246810');
    localStorage.setItem(APP_PREFS_KEY, '{"theme":"obsidian"}');

    const secret = generateBridgeSecret();
    await saveEncryptedBridgeConfig(
      {
        webAppUrl:
          'https://script.google.com/macros/s/AKfycbxTestBridge123456/exec',
        secret,
        spreadsheetId: 'sheet-xyz',
        spreadsheetTitle: 'Test Sheet',
        driveReady: true,
      },
      '246810',
    );

    const rawBridge = localStorage.getItem(BRIDGE_SECRET_KEY);
    expect(rawBridge).toBeTruthy();
    expect(rawBridge).not.toContain(secret);

    const loadedBridge = await loadEncryptedBridgeConfig('246810');
    expect(loadedBridge?.secret).toBe(secret);
    expect(loadedBridge?.spreadsheetTitle).toBe('Test Sheet');
    expect(await loadEncryptedBridgeConfig('999999')).toBeNull();

    await saveEncryptedOAuthCache(
      {
        accessToken: 'oauth-short-lived-token',
        expiresAt: Date.now() + 10 * 60_000,
        grantedScopes: ['https://www.googleapis.com/auth/spreadsheets'],
      },
      '246810',
    );
    const rawOAuth = localStorage.getItem(OAUTH_CACHE_KEY);
    expect(rawOAuth).toBeTruthy();
    expect(rawOAuth).not.toContain('oauth-short-lived-token');
    const loadedOAuth = await loadEncryptedOAuthCache('246810');
    expect(loadedOAuth?.accessToken).toBe('oauth-short-lived-token');

    await saveEncryptedOAuthCache(
      {
        accessToken: 'expired-token',
        expiresAt: Date.now() + 5_000,
        grantedScopes: [],
      },
      '246810',
    );
    expect(localStorage.getItem(OAUTH_CACHE_KEY)).toBeNull();

    await saveEncryptedOAuthCache(
      {
        accessToken: 'oauth-to-wipe',
        expiresAt: Date.now() + 10 * 60_000,
        grantedScopes: [],
      },
      '246810',
    );
    clearStoredBridgeConfig();
    clearStoredOAuthCache();
    expect(localStorage.getItem(BRIDGE_SECRET_KEY)).toBeNull();
    expect(localStorage.getItem(OAUTH_CACHE_KEY)).toBeNull();

    await saveEncryptedBridgeConfig(
      {
        webAppUrl:
          'https://script.google.com/macros/s/AKfycbxTestBridge123456/exec',
        secret,
      },
      '246810',
    );
    await saveEncryptedOAuthCache(
      {
        accessToken: 'oauth-2',
        expiresAt: Date.now() + 10 * 60_000,
        grantedScopes: [],
      },
      '246810',
    );

    disablePinLock();
    expect(localStorage.getItem(BRIDGE_SECRET_KEY)).toBeNull();
    expect(localStorage.getItem(OAUTH_CACHE_KEY)).toBeNull();

    await saveEncryptedBridgeConfig(
      {
        webAppUrl:
          'https://script.google.com/macros/s/AKfycbxTestBridge123456/exec',
        secret,
      },
      '246810',
    );
    wipeLocalVault();
    expect(localStorage.getItem(BRIDGE_SECRET_KEY)).toBeNull();
    expect(localStorage.getItem(OAUTH_CACHE_KEY)).toBeNull();
    expect(localStorage.getItem(APP_PREFS_KEY)).toBe('{"theme":"obsidian"}');
  });
});

