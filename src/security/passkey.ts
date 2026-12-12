import type { EncryptedEnvelope, PasskeyConfig } from '../types/finance';

const PRF_HKDF_INFO = new TextEncoder().encode('meridian-webauthn-prf-v1');
const WEBAUTHN_RP_NAME = 'Meridian Personal Finance';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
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

function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlToBytes(encoded: string): Uint8Array {
  const padded =
    encoded.replace(/-/g, '+').replace(/_/g, '/') +
    '==='.slice((encoded.length + 3) % 4);
  return base64ToBytes(padded);
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer as ArrayBuffer;
}

export function isPasskeySupportedInBrowser(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  return (
    window.isSecureContext &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator.credentials?.create === 'function' &&
    typeof navigator.credentials?.get === 'function' &&
    typeof crypto !== 'undefined' &&
    Boolean(crypto.subtle)
  );
}

export async function isPlatformAuthenticatorAvailable(): Promise<boolean> {
  if (!isPasskeySupportedInBrowser()) return false;
  try {
    if (
      typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable ===
      'function'
    ) {
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return true;
  } catch {
    return false;
  }
}

async function deriveAesKeyFromPrfSecret(
  prfOutput: ArrayBuffer,
  saltBytes: Uint8Array,
): Promise<CryptoKey> {
  const hkdfKey = await crypto.subtle.importKey(
    'raw',
    prfOutput,
    'HKDF',
    false,
    ['deriveKey'],
  );

  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(saltBytes),
      info: toArrayBuffer(PRF_HKDF_INFO),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

interface PrfExtensionOutput {
  prf?: {
    enabled?: boolean;
    results?: {
      first?: ArrayBuffer | Uint8Array;
    };
  };
}

function extractPrfFirst(cred: PublicKeyCredential): ArrayBuffer | null {
  const ext = cred.getClientExtensionResults() as PrfExtensionOutput;
  const first = ext?.prf?.results?.first;
  if (!first) return null;
  if (first instanceof ArrayBuffer) return first;
  if (ArrayBuffer.isView(first)) {
    const view = new Uint8Array(first.buffer, first.byteOffset, first.byteLength);
    return toArrayBuffer(view);
  }
  return null;
}

async function encryptPinWithPrfOutput(
  pin: string,
  prfOutput: ArrayBuffer,
  prfSalt: Uint8Array,
): Promise<EncryptedEnvelope> {
  const wrapSalt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKeyFromPrfSecret(prfOutput, wrapSalt);
  const plaintext = new TextEncoder().encode(JSON.stringify({ pin }));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(plaintext),
  );
  return {
    v: 1,
    alg: 'AES-GCM',
    iter: 1,
    salt: `${bytesToBase64(wrapSalt)}.${bytesToBase64(prfSalt)}`,
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(ct)),
  };
}

async function decryptPinWithPrfOutput(
  envelope: EncryptedEnvelope,
  prfOutput: ArrayBuffer,
): Promise<string> {
  const wrapSaltPart = envelope.salt.split('.')[0] ?? envelope.salt;
  const wrapSalt = base64ToBytes(wrapSaltPart);
  const iv = base64ToBytes(envelope.iv);
  const ct = base64ToBytes(envelope.ct);
  const key = await deriveAesKeyFromPrfSecret(prfOutput, wrapSalt);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(ct),
  );
  const parsed = JSON.parse(new TextDecoder().decode(new Uint8Array(plain))) as {
    pin?: unknown;
  };
  if (typeof parsed.pin !== 'string' || !/^\d{4,8}$/.test(parsed.pin)) {
    throw new Error('Decrypted passkey payload is invalid.');
  }
  return parsed.pin;
}

/**
 * Registers a platform Passkey (Face ID / Touch ID) with WebAuthn PRF extension
 * to encrypt the unlocked PIN so biometrics can unlock the AES-GCM vault in 1 tap.
 */
export async function enrollPasskeyForPin(
  pin: string,
  label = 'Face ID / Passkey',
): Promise<PasskeyConfig> {
  if (!isPasskeySupportedInBrowser()) {
    throw new Error(
      'Face ID / Passkey requires HTTPS (or localhost) with WebAuthn support.',
    );
  }

  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const userId = crypto.getRandomValues(new Uint8Array(16));
  const prfSalt = crypto.getRandomValues(new Uint8Array(32));

  const createOptions = {
    publicKey: {
      challenge: toArrayBuffer(challenge),
      rp: {
        name: WEBAUTHN_RP_NAME,
        id: window.location.hostname,
      },
      user: {
        id: toArrayBuffer(userId),
        name: 'meridian-vault@local',
        displayName: 'Meridian Vault User',
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 }, // ES256
        { type: 'public-key', alg: -257 }, // RS256
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        residentKey: 'preferred',
        userVerification: 'required',
      },
      timeout: 60_000,
      attestation: 'none',
      extensions: {
        prf: {
          eval: {
            first: toArrayBuffer(prfSalt),
          },
        },
      },
    } as PublicKeyCredentialCreationOptions,
  };

  const created = (await navigator.credentials.create(
    createOptions,
  )) as PublicKeyCredential | null;

  if (!created) {
    throw new Error('Passkey registration was cancelled.');
  }

  const credentialId = bytesToBase64Url(new Uint8Array(created.rawId));
  let prfOutput = extractPrfFirst(created);

  // Many Safari/WebKit versions only return PRF results on assertion (get), not on create
  if (!prfOutput) {
    const verifyChallenge = crypto.getRandomValues(new Uint8Array(32));
    const asserted = (await navigator.credentials.get({
      publicKey: {
        challenge: toArrayBuffer(verifyChallenge),
        rpId: window.location.hostname,
        allowCredentials: [
          {
            type: 'public-key',
            id: toArrayBuffer(new Uint8Array(created.rawId)),
          },
        ],
        userVerification: 'required',
        timeout: 60_000,
        extensions: {
          prf: {
            eval: {
              first: toArrayBuffer(prfSalt),
            },
          },
        },
      } as PublicKeyCredentialRequestOptions,
    })) as PublicKeyCredential | null;

    if (!asserted) {
      throw new Error('Passkey biometric check was cancelled.');
    }
    prfOutput = extractPrfFirst(asserted);
  }

  if (!prfOutput) {
    throw new Error(
      'This browser/OS does not expose WebAuthn PRF key derivation yet. Use your 6-digit PIN instead.',
    );
  }

  const wrappedPin = await encryptPinWithPrfOutput(pin, prfOutput, prfSalt);
  return {
    enabled: true,
    credentialId,
    prfSalt: bytesToBase64(prfSalt),
    wrappedPin,
    autoPrompt: true,
    label,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Returns true when WebAuthn rejection represents a silent dismiss / lack of user gesture
 * on auto-prompt so the UI can show a calm fallback hint rather than an error alert.
 */
export function isPasskeySilentDismissError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const maybe = err as { name?: unknown; message?: unknown };
  const name = typeof maybe.name === 'string' ? maybe.name : '';
  if (
    name === 'NotAllowedError' ||
    name === 'AbortError' ||
    name === 'NotSupportedError' ||
    name === 'SecurityError'
  ) {
    return true;
  }
  const msg = typeof maybe.message === 'string' ? maybe.message : '';
  return /cancel|not allowed|aborted/i.test(msg);
}

/**
 * Prompts Face ID / Touch ID / Passkey and unwraps the encrypted PIN using
 * WebAuthn PRF output so the caller can decrypt the AES-256-GCM vault.
 */
export async function unlockWithPasskeyConfig(
  config: PasskeyConfig,
  options?: { signal?: AbortSignal },
): Promise<string> {
  if (!isPasskeySupportedInBrowser()) {
    throw new Error('Passkey unlock is unavailable in this browser context.');
  }
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const credentialIdBytes = base64UrlToBytes(config.credentialId);
  const prfSaltBytes = base64ToBytes(config.prfSalt);

  const asserted = (await navigator.credentials.get({
    publicKey: {
      challenge: toArrayBuffer(challenge),
      rpId: window.location.hostname,
      allowCredentials: [
        {
          type: 'public-key',
          id: toArrayBuffer(credentialIdBytes),
        },
      ],
      userVerification: 'required',
      timeout: 60_000,
      extensions: {
        prf: {
          eval: {
            first: toArrayBuffer(prfSaltBytes),
          },
        },
      },
    } as PublicKeyCredentialRequestOptions,
    ...(options?.signal ? { signal: options.signal } : {}),
  })) as PublicKeyCredential | null;

  if (!asserted) {
    throw new Error('Biometric unlock cancelled.');
  }

  const prfOutput = extractPrfFirst(asserted);
  if (!prfOutput) {
    throw new Error(
      'Biometric key derivation returned empty output. Enter your PIN to unlock.',
    );
  }

  return decryptPinWithPrfOutput(config.wrappedPin, prfOutput);
}
