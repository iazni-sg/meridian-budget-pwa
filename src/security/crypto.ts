import type { EncryptedEnvelope } from '../types/finance';

export const PBKDF2_ITERATIONS = 600_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const MAX_PBKDF2_ITERATIONS = 5_000_000;

let testPbkdf2IterationsOverride: number | null = null;

/**
 * Test-only override to speed up behavioral storage/PIN-lock tests under
 * parallel Vitest workers. Guarded by MODE === 'test' so production builds
 * always use the full 600,000 PBKDF2 iterations.
 */
export function __setPbkdf2IterationsForTest(iterations: number | null): void {
  if (import.meta.env.MODE !== 'test') {
    throw new Error('__setPbkdf2IterationsForTest is only allowed in test mode.');
  }
  testPbkdf2IterationsOverride = iterations;
}

function getEffectivePbkdf2Iterations(): number {
  if (import.meta.env.MODE === 'test' && testPbkdf2IterationsOverride !== null) {
    return testPbkdf2IterationsOverride;
  }
  return PBKDF2_ITERATIONS;
}

function getCrypto(): Crypto {
  if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.subtle) {
    throw new Error('Web Crypto API is not available in this environment.');
  }
  return globalThis.crypto;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  if (
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength &&
    bytes.buffer instanceof ArrayBuffer
  ) {
    return bytes.buffer;
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer as ArrayBuffer;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBytes(encoded: string): Uint8Array {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Type guard verifying the structural shape of an EncryptedEnvelope.
 */
export function isEncryptedEnvelope(val: unknown): val is EncryptedEnvelope {
  if (typeof val !== 'object' || val === null) {
    return false;
  }

  const candidate = val as Record<string, unknown>;
  return (
    candidate.v === 1 &&
    candidate.alg === 'AES-GCM' &&
    typeof candidate.iter === 'number' &&
    Number.isInteger(candidate.iter) &&
    candidate.iter > 0 &&
    typeof candidate.salt === 'string' &&
    candidate.salt.length > 0 &&
    typeof candidate.iv === 'string' &&
    candidate.iv.length > 0 &&
    typeof candidate.ct === 'string' &&
    candidate.ct.length > 0
  );
}

/**
 * Derives a non-extractable AES-GCM-256 CryptoKey from a user PIN and salt
 * using PBKDF2-HMAC-SHA256.
 */
export async function deriveKey(
  pin: string,
  salt: Uint8Array,
  iterations: number = getEffectivePbkdf2Iterations(),
): Promise<CryptoKey> {
  const cryptoApi = getCrypto();
  const pinBytes = new TextEncoder().encode(pin);

  const baseKey = await cryptoApi.subtle.importKey(
    'raw',
    toArrayBuffer(pinBytes),
    'PBKDF2',
    false,
    ['deriveKey'],
  );

  return cryptoApi.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    ['encrypt', 'decrypt'],
  );
}

/**
 * Encrypts a JSON-serializable payload with AES-256-GCM and a fresh random
 * 16-byte salt and 12-byte IV.
 */
export async function encryptJson(
  data: unknown,
  pin: string,
): Promise<EncryptedEnvelope> {
  const cryptoApi = getCrypto();
  const serialized = JSON.stringify(data);
  if (serialized === undefined) {
    throw new Error('Cannot encrypt undefined or non-JSON-serializable value.');
  }

  const salt = cryptoApi.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = cryptoApi.getRandomValues(new Uint8Array(IV_BYTES));
  const effectiveIterations = getEffectivePbkdf2Iterations();
  const key = await deriveKey(pin, salt, effectiveIterations);
  const plaintextBytes = new TextEncoder().encode(serialized);

  const cipherBuffer = await cryptoApi.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
    },
    key,
    toArrayBuffer(plaintextBytes),
  );

  return {
    v: 1,
    alg: 'AES-GCM',
    iter: effectiveIterations,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(cipherBuffer)),
  };
}

/**
 * Validates an EncryptedEnvelope, derives the AES-256-GCM key from the PIN,
 * and decrypts the JSON payload. Throws a descriptive error if invalid, wrong
 * PIN, or tampered.
 */
export async function decryptJson<T>(
  envelope: EncryptedEnvelope,
  pin: string,
): Promise<T> {
  if (!isEncryptedEnvelope(envelope)) {
    throw new Error('Invalid encrypted envelope format.');
  }

  if (envelope.iter > MAX_PBKDF2_ITERATIONS) {
    throw new Error('Encrypted envelope iteration count exceeds safe limit.');
  }

  let saltBytes: Uint8Array;
  let ivBytes: Uint8Array;
  let ctBytes: Uint8Array;
  try {
    saltBytes = base64ToBytes(envelope.salt);
    ivBytes = base64ToBytes(envelope.iv);
    ctBytes = base64ToBytes(envelope.ct);
  } catch {
    throw new Error('Encrypted envelope contains malformed base64 data.');
  }

  if (saltBytes.byteLength === 0 || ivBytes.byteLength === 0 || ctBytes.byteLength === 0) {
    throw new Error('Encrypted envelope contains empty cryptographic parameters.');
  }

  const cryptoApi = getCrypto();
  const key = await deriveKey(pin, saltBytes, envelope.iter);

  let plainBuffer: ArrayBuffer;
  try {
    plainBuffer = await cryptoApi.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(ivBytes),
      },
      key,
      toArrayBuffer(ctBytes),
    );
  } catch {
    throw new Error('Decryption failed: incorrect PIN or tampered ciphertext.');
  }

  try {
    const jsonText = new TextDecoder().decode(new Uint8Array(plainBuffer));
    return JSON.parse(jsonText) as T;
  } catch {
    throw new Error('Decryption failed: decrypted payload is not valid JSON.');
  }
}
