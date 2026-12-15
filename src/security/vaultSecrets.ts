import type {
  AppsScriptBridgeConfig,
  CachedGoogleOAuthToken,
} from '../types/finance';
import { decryptJson, encryptJson, isEncryptedEnvelope } from './crypto';
import { BRIDGE_SECRET_KEY, OAUTH_CACHE_KEY } from './pinLock';
import {
  validateAppsScriptBridgeUrl,
  validateBridgeSecret,
} from './validation';

const CACHE_EXPIRY_SKEW_MS = 30_000;

function getStorage(): Storage | null {
  try {
    return typeof globalThis.localStorage !== 'undefined'
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

/**
 * Generates a cryptographically random 256-bit base64url shared secret
 * for authenticating Meridian against the user's private Google Apps Script bridge.
 */
export function generateBridgeSecret(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function clearStoredBridgeConfig(): void {
  const storage = getStorage();
  if (!storage) return;
  storage.removeItem(BRIDGE_SECRET_KEY);
}

export function hasStoredEncryptedBridge(): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    const raw = storage.getItem(BRIDGE_SECRET_KEY);
    if (!raw) return false;
    return isEncryptedEnvelope(JSON.parse(raw) as unknown);
  } catch {
    return false;
  }
}

export async function saveEncryptedBridgeConfig(
  config: AppsScriptBridgeConfig | null,
  pin: string,
): Promise<void> {
  if (!config) {
    clearStoredBridgeConfig();
    return;
  }
  if (!pin || !/^\d{4,8}$/.test(pin)) {
    throw new Error(
      'An unlocked PIN / Face ID vault is required to persist bridge credentials.',
    );
  }
  const cleanUrl = validateAppsScriptBridgeUrl(config.webAppUrl);
  if (!cleanUrl) {
    throw new Error('Invalid Google Apps Script Web App URL.');
  }
  const cleanSecret = config.secret.trim();
  if (!validateBridgeSecret(cleanSecret)) {
    throw new Error(
      'Bridge secret must be 32–256 non-whitespace characters.',
    );
  }

  const normalized: AppsScriptBridgeConfig = {
    webAppUrl: cleanUrl,
    secret: cleanSecret,
    ...(config.spreadsheetTitle ? { spreadsheetTitle: config.spreadsheetTitle } : {}),
    ...(config.spreadsheetId ? { spreadsheetId: config.spreadsheetId } : {}),
    ...(config.spreadsheetUrl ? { spreadsheetUrl: config.spreadsheetUrl } : {}),
    ...(config.lastVerifiedAt ? { lastVerifiedAt: config.lastVerifiedAt } : {}),
    ...(typeof config.driveReady === 'boolean' ? { driveReady: config.driveReady } : {}),
    ...(typeof config.allowedFolderLocked === 'boolean'
      ? { allowedFolderLocked: config.allowedFolderLocked }
      : {}),
  };

  const envelope = await encryptJson(normalized, pin);
  const storage = getStorage();
  if (storage) {
    storage.setItem(BRIDGE_SECRET_KEY, JSON.stringify(envelope));
  }
}

export async function loadEncryptedBridgeConfig(
  pin: string,
): Promise<AppsScriptBridgeConfig | null> {
  if (!pin) return null;
  const storage = getStorage();
  if (!storage) return null;

  try {
    const raw = storage.getItem(BRIDGE_SECRET_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isEncryptedEnvelope(parsed)) {
      return null;
    }
    const decrypted = await decryptJson<AppsScriptBridgeConfig>(parsed, pin);
    if (!decrypted || typeof decrypted !== 'object') return null;
    const cleanUrl = validateAppsScriptBridgeUrl(decrypted.webAppUrl);
    if (!cleanUrl || !validateBridgeSecret(decrypted.secret)) {
      return null;
    }
    return {
      ...decrypted,
      webAppUrl: cleanUrl,
      secret: decrypted.secret.trim(),
    };
  } catch {
    return null;
  }
}

export function clearStoredOAuthCache(): void {
  const storage = getStorage();
  if (!storage) return;
  storage.removeItem(OAUTH_CACHE_KEY);
}

export async function saveEncryptedOAuthCache(
  cache: CachedGoogleOAuthToken | null,
  pin: string,
): Promise<void> {
  if (
    !cache ||
    !pin ||
    !/^\d{4,8}$/.test(pin) ||
    typeof cache.accessToken !== 'string' ||
    !cache.accessToken.trim() ||
    !Number.isFinite(cache.expiresAt) ||
    Date.now() >= cache.expiresAt - CACHE_EXPIRY_SKEW_MS
  ) {
    clearStoredOAuthCache();
    return;
  }

  const normalized: CachedGoogleOAuthToken = {
    accessToken: cache.accessToken.trim(),
    expiresAt: cache.expiresAt,
    grantedScopes: Array.isArray(cache.grantedScopes)
      ? cache.grantedScopes.filter((s) => typeof s === 'string' && s.trim())
      : [],
  };
  const envelope = await encryptJson(normalized, pin);
  const storage = getStorage();
  if (storage) {
    storage.setItem(OAUTH_CACHE_KEY, JSON.stringify(envelope));
  }
}

export async function loadEncryptedOAuthCache(
  pin: string,
): Promise<CachedGoogleOAuthToken | null> {
  if (!pin) return null;
  const storage = getStorage();
  if (!storage) return null;

  try {
    const raw = storage.getItem(OAUTH_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isEncryptedEnvelope(parsed)) {
      clearStoredOAuthCache();
      return null;
    }
    const decrypted = await decryptJson<CachedGoogleOAuthToken>(parsed, pin);
    if (
      !decrypted ||
      typeof decrypted.accessToken !== 'string' ||
      !decrypted.accessToken.trim() ||
      typeof decrypted.expiresAt !== 'number' ||
      !Number.isFinite(decrypted.expiresAt) ||
      Date.now() >= decrypted.expiresAt - CACHE_EXPIRY_SKEW_MS
    ) {
      clearStoredOAuthCache();
      return null;
    }
    return {
      accessToken: decrypted.accessToken.trim(),
      expiresAt: decrypted.expiresAt,
      grantedScopes: Array.isArray(decrypted.grantedScopes)
        ? decrypted.grantedScopes.filter((s) => typeof s === 'string' && s.trim())
        : [],
    };
  } catch {
    return null;
  }
}
