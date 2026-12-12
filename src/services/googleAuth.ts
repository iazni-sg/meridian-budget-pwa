const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const EXPIRY_SKEW_MS = 30_000;

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
  scope?: string;
}

interface GisErrorResponse {
  type?: string;
  message?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GisOAuth2Namespace {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: GisTokenResponse) => void;
    error_callback?: (error: GisErrorResponse) => void;
  }) => GisTokenClient;
  revoke?: (token: string, done?: () => void) => void;
}

interface GoogleGlobal {
  accounts?: {
    oauth2?: GisOAuth2Namespace;
  };
}

// Strictly memory-only OAuth state (never persisted to localStorage, sessionStorage, or cookies).
let accessToken: string | null = null;
let expiresAt = 0;
let gisLoadPromise: Promise<void> | null = null;

function getGoogleOAuth2(): GisOAuth2Namespace | null {
  if (typeof window === 'undefined') return null;
  const g = (window as unknown as { google?: GoogleGlobal }).google;
  return g?.accounts?.oauth2 ?? null;
}

function loadGisScript(): Promise<void> {
  if (getGoogleOAuth2()) {
    return Promise.resolve();
  }
  if (typeof document === 'undefined') {
    return Promise.reject(new Error('Google sign-in requires a browser environment.'));
  }
  if (gisLoadPromise) {
    return gisLoadPromise;
  }

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_URL}"]`,
    );
    if (existing) {
      if (getGoogleOAuth2()) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => {
        if (getGoogleOAuth2()) {
          resolve();
        } else {
          gisLoadPromise = null;
          reject(new Error('Google Identity Services failed to initialize.'));
        }
      }, { once: true });
      existing.addEventListener('error', () => {
        gisLoadPromise = null;
        reject(new Error('Failed to load Google Identity Services script.'));
      }, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (getGoogleOAuth2()) {
        resolve();
      } else {
        gisLoadPromise = null;
        reject(new Error('Google Identity Services failed to initialize.'));
      }
    };
    script.onerror = () => {
      gisLoadPromise = null;
      script.remove();
      reject(new Error('Failed to load Google Identity Services (check network/CSP).'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

async function requestTokenWithPrompt(
  clientId: string,
  promptValue: '' | 'none',
  timeoutMs = 10_000,
): Promise<string> {
  const trimmedClientId = clientId.trim();
  if (!trimmedClientId) {
    throw new Error('Google OAuth Client ID is required.');
  }

  await loadGisScript();
  const oauth2 = getGoogleOAuth2();
  if (!oauth2) {
    throw new Error('Google OAuth2 client is unavailable.');
  }

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    const timer =
      promptValue === 'none'
        ? setTimeout(() => {
            if (!settled) {
              settled = true;
              reject(new Error('Silent Google reconnect timed out.'));
            }
          }, timeoutMs)
        : null;

    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      fn();
    };

    const client = oauth2.initTokenClient({
      client_id: trimmedClientId,
      scope: SHEETS_SCOPE,
      callback: (response) => {
        if (response.error || !response.access_token) {
          finish(() =>
            reject(
              new Error(
                response.error_description ||
                  response.error ||
                  'Google authorization did not return an access token.',
              ),
            ),
          );
          return;
        }
        const expiresInSec = Number(response.expires_in) || 3600;
        const tok = response.access_token;
        accessToken = tok;
        expiresAt = Date.now() + expiresInSec * 1000;
        finish(() => resolve(tok));
      },
      error_callback: (err) => {
        finish(() =>
          reject(
            new Error(err.message || err.type || 'Google sign-in popup closed or failed.'),
          ),
        );
      },
    });

    client.requestAccessToken({ prompt: promptValue });
  });
}

export async function signInWithGoogle(clientId: string): Promise<string> {
  return requestTokenWithPrompt(clientId, '');
}

/**
 * Attempts a non-interactive Google OAuth access token refresh using prompt:'none'.
 * Returns null quietly if iOS/browser blocks the popup or Google requires consent.
 */
export async function trySilentGoogleSignIn(
  clientId: string,
  timeoutMs = 4500,
): Promise<string | null> {
  const existing = getValidToken();
  if (existing) return existing;
  try {
    return await requestTokenWithPrompt(clientId, 'none', timeoutMs);
  } catch {
    return null;
  }
}

export function getValidToken(): string | null {
  if (!accessToken) return null;
  if (Date.now() >= expiresAt - EXPIRY_SKEW_MS) {
    accessToken = null;
    expiresAt = 0;
    return null;
  }
  return accessToken;
}

export function isSignedIn(): boolean {
  return getValidToken() !== null;
}

export function signOutGoogle(): void {
  const tokenToRevoke = accessToken;
  accessToken = null;
  expiresAt = 0;

  if (tokenToRevoke) {
    try {
      const oauth2 = getGoogleOAuth2();
      oauth2?.revoke?.(tokenToRevoke, () => {});
    } catch {
      // Ignore revoke failures when offline
    }
  }
}
