const RAW_SPREADSHEET_ID_RE = /^[a-zA-Z0-9-_]{20,120}$/;
const SHEETS_PATH_RE = /^\/spreadsheets\/d\/([a-zA-Z0-9-_]{20,120})(?:\/|$)/;
const RAW_DRIVE_FOLDER_ID_RE = /^[a-zA-Z0-9-_]{10,120}$/;
const DRIVE_FOLDER_PATH_RE =
  /^\/drive(?:\/u\/\d+|\/mobile)?\/folders\/([a-zA-Z0-9-_]{10,120})(?:\/|$)/;
const EXCHANGE_TICKER_RE = /^[A-Z0-9.-]{1,10}:[A-Z0-9.-]{1,15}$/;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const GOOGLE_CLIENT_ID_RE =
  /^[a-zA-Z0-9](?:[a-zA-Z0-9_-]|\.(?=[a-zA-Z0-9_-]))*\.apps\.googleusercontent\.com$/;

/**
 * Extracts and validates a Google Drive Folder ID from either a strict HTTPS
 * drive.google.com folder URL (/drive/folders/<id>, /drive/u/0/folders/<id>,
 * /drive/mobile/folders/<id>, or /open?id=<id>) or a raw folder ID.
 */
export function extractDriveFolderId(input: string): string | null {
  if (typeof input !== 'string') {
    return null;
  }

  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }

  if (RAW_DRIVE_FOLDER_ID_RE.test(trimmed)) {
    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname.toLowerCase() !== 'drive.google.com' ||
    parsed.port !== '' ||
    parsed.username !== '' ||
    parsed.password !== ''
  ) {
    return null;
  }

  const folderMatch = DRIVE_FOLDER_PATH_RE.exec(parsed.pathname);
  if (folderMatch) {
    return folderMatch[1];
  }

  if (parsed.pathname === '/open') {
    const idParam = parsed.searchParams.get('id')?.trim() ?? '';
    if (RAW_DRIVE_FOLDER_ID_RE.test(idParam)) {
      return idParam;
    }
  }

  return null;
}

/**
 * Extracts and validates a Google Spreadsheet ID from either a full HTTPS
 * docs.google.com URL or a raw spreadsheet ID. Rejects unsafe protocols and hosts.
 */
export function extractSpreadsheetId(input: string): string | null {
  if (typeof input !== 'string') {
    return null;
  }

  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }

  if (RAW_SPREADSHEET_ID_RE.test(trimmed)) {
    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname.toLowerCase() !== 'docs.google.com' ||
    parsed.port !== '' ||
    parsed.username !== '' ||
    parsed.password !== ''
  ) {
    return null;
  }

  const match = SHEETS_PATH_RE.exec(parsed.pathname);
  return match ? match[1] : null;
}

/**
 * Normalizes and validates an exchange-qualified ticker symbol (e.g. NASDAQ:NVDA).
 */
export function validateExchangeTicker(input: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = input.trim().toUpperCase();

  if (!normalized) {
    return {
      valid: false,
      normalized,
      error: 'Ticker is required. Include an exchange prefix such as NASDAQ:NVDA or SGX:D05.',
    };
  }

  if (!normalized.includes(':')) {
    return {
      valid: false,
      normalized,
      error:
        'Missing ":" — include the exchange prefix (e.g. NASDAQ:NVDA, NYSE:VOO, SGX:D05).',
    };
  }

  if (!EXCHANGE_TICKER_RE.test(normalized)) {
    return {
      valid: false,
      normalized,
      error:
        'Invalid format. Use EXCHANGE:TICKER with alphanumeric characters, dots, or hyphens (e.g. NASDAQ:NVDA).',
    };
  }

  return { valid: true, normalized };
}

/**
 * Validates strict YYYY-MM-DD syntax and verifies that it represents an actual
 * calendar date (rejecting dates like 2026-02-30 or 2026-02-29).
 */
export function validateISODate(date: string): boolean {
  if (typeof date !== 'string') {
    return false;
  }

  const match = ISO_DATE_RE.exec(date);
  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const check = new Date(0);
  check.setUTCFullYear(year, month - 1, day);

  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/**
 * Returns true when val is a finite number strictly greater than zero.
 */
export function validatePositiveNumber(val: number): boolean {
  return typeof val === 'number' && Number.isFinite(val) && val > 0;
}

/**
 * Returns true when val is a finite number greater than or equal to zero.
 */
export function validateNonNegativeNumber(val: number): boolean {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0;
}

/**
 * Validates a Google OAuth 2.0 Web Client ID ending with .apps.googleusercontent.com.
 */
export function validateClientId(id: string): boolean {
  if (typeof id !== 'string' || id.length === 0) {
    return false;
  }
  return GOOGLE_CLIENT_ID_RE.test(id);
}

const APPS_SCRIPT_PATH_RE = /^\/macros\/s\/[a-zA-Z0-9_-]{20,200}\/exec$/;

/**
 * Validates and normalizes a deployed Google Apps Script Web App URL.
 * Accepts only https://script.google.com/macros/s/<id>/exec with no port, query, hash, or userinfo.
 */
export function validateAppsScriptBridgeUrl(input: string): string | null {
  if (typeof input !== 'string') {
    return null;
  }
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname.toLowerCase() !== 'script.google.com' ||
    parsed.port !== '' ||
    parsed.username !== '' ||
    parsed.password !== ''
  ) {
    return null;
  }
  if (!APPS_SCRIPT_PATH_RE.test(parsed.pathname)) {
    return null;
  }
  return `${parsed.origin}${parsed.pathname}`;
}

/**
 * Validates a shared bridge secret (32..256 chars, no whitespace).
 */
export function validateBridgeSecret(secret: string): boolean {
  if (typeof secret !== 'string') {
    return false;
  }
  const trimmed = secret.trim();
  return trimmed.length >= 32 && trimmed.length <= 256 && !/\s/.test(trimmed);
}

