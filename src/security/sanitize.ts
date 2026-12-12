const FORMULA_TRIGGER_START_RE = /^[=+\-@\t\r]/;
const LEADING_SPACE_BEFORE_TRIGGER_RE = /^[ \n\u00A0]*[=+\-@\t\r]/;
const UNSANITIZE_DISPLAY_RE = /^'[=+\-@\t\r]/;
const CSV_NEEDS_QUOTES_RE = /[,"\n\r]/;

function stripControlChars(value: string): string {
  let result = '';
  let lastIndex = 0;

  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (
      code <= 0x08 ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f) ||
      code === 0x7f
    ) {
      if (i > lastIndex) {
        result += value.slice(lastIndex, i);
      }
      lastIndex = i + 1;
    }
  }

  if (lastIndex === 0) {
    return value;
  }

  return result + value.slice(lastIndex);
}

/**
 * Strips dangerous ASCII control characters and neutralizes OWASP spreadsheet
 * formula injection by prefixing formula-like values with a leading single quote.
 */
export function sanitizeForSheetCell(value: string): string {
  const cleaned = stripControlChars(value);

  if (cleaned.startsWith("'")) {
    return cleaned;
  }

  if (
    FORMULA_TRIGGER_START_RE.test(cleaned) ||
    LEADING_SPACE_BEFORE_TRIGGER_RE.test(cleaned) ||
    FORMULA_TRIGGER_START_RE.test(cleaned.trimStart())
  ) {
    return `'${cleaned}`;
  }

  return cleaned;
}

/**
 * Removes a single leading apostrophe inserted solely to neutralize formula
 * triggers (`=`, `+`, `-`, `@`, `\t`, `\r`) for clean UI presentation.
 */
export function unsanitizeDisplay(value: string): string {
  if (UNSANITIZE_DISPLAY_RE.test(value)) {
    return value.slice(1);
  }
  return value;
}

/**
 * Formats a cell value safely for CSV export: guards string values against
 * formula injection, escapes quotes per RFC 4180, and wraps fields when needed.
 */
export function sanitizeCsvField(value: string | number): string {
  const safeValue =
    typeof value === 'number' ? String(value) : sanitizeForSheetCell(value);

  if (CSV_NEEDS_QUOTES_RE.test(safeValue)) {
    return `"${safeValue.replace(/"/g, '""')}"`;
  }

  return safeValue;
}
