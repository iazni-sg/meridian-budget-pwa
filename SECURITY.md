# Meridian Security Architecture & OWASP Controls

Meridian is engineered with a zero-backend, local-first security model so that your financial ledger, bank balances, and Google Sheets credentials remain strictly under your control. Every control documented below is implemented in the repository source code. These are **OWASP-aligned controls, not a certification or third-party audit**.

---

## 1. Transport, Framing & Content Security Policy (CSP)

### HTML Meta CSP (`index.html`)

[`index.html`](./index.html) enforces a strict Content Security Policy restricting scripts, styles, fonts, workers, frames, and outbound network connections to an explicit allowlist:

```text
default-src 'self';
script-src 'self' https://accounts.google.com/gsi/client;
style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
font-src 'self' https://fonts.gstatic.com;
img-src 'self' data: blob:;
connect-src 'self' https://sheets.googleapis.com https://www.googleapis.com https://accounts.google.com https://oauth2.googleapis.com https://script.google.com https://script.googleusercontent.com https://api.twelvedata.com https://eodhd.com;
frame-src https://accounts.google.com;
worker-src 'self' blob:;
object-src 'none';
base-uri 'self';
```

### HTTP Security Headers (`vercel.json`)

When hosted on Vercel (or any header-compatible static host using [`vercel.json`](./vercel.json)), every route `/(.*)` additionally serves full HTTP security headers:

| Header | Value | Protection |
| --- | --- | --- |
| `Content-Security-Policy` | Same strict policy plus `form-action 'self'; frame-ancestors 'none';` | Prevents script injection, arbitrary `fetch`/`XHR` exfiltration, form hijacking, and framing |
| `X-Content-Type-Options` | `nosniff` | Prevents MIME-type sniffing attacks |
| `X-Frame-Options` | `DENY` | Clickjacking defense |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Prevents leaking full paths or query strings cross-origin |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=()` | Disables unused sensitive device APIs |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` | Enforces HTTPS transport over HSTS preload window |
| `Cross-Origin-Opener-Policy` | `same-origin-allow-popups` | Isolates browsing context while allowing Google OAuth sign-in popups |

---

## 2. OAuth Least Privilege & Token Storage

Implemented in [`src/services/googleAuth.ts`](./src/services/googleAuth.ts), [`src/security/vaultSecrets.ts`](./src/security/vaultSecrets.ts) and [`vite.config.ts`](./vite.config.ts):

- **Minimal OAuth Scope:** Default sign-in requests only `https://www.googleapis.com/auth/spreadsheets` (`SHEETS_SCOPE`). Optional statement-folder scanning requests `https://www.googleapis.com/auth/drive.readonly` incrementally only after an explicit **Grant Drive Read-Only** action. Meridian never requests broad Drive write scopes, Gmail, contacts, or profile read permissions.
- **In-Memory Tokens by Default:** `accessToken` and `expiresAt` live in module-scoped JavaScript variables in memory and are never written to `sessionStorage`, `IndexedDB`, cookies or Service Worker caches. When a PIN/Face ID vault is enabled, the token session (access token, expiry and granted scopes) may additionally be cached in the PIN-bound AES-256-GCM `meridian_oauth_cache_v1` localStorage envelope (same expiry check, wiped on sign-out/wipe) so unlock can restore sync without a popup. Without a PIN, tokens stay in RAM only.
- **Expiry Skew & Revocation:** `getValidToken()` invalidates tokens 30 seconds before expiration (`EXPIRY_SKEW_MS = 30_000`). Signing out or wiping the local vault clears memory immediately and calls Google Identity Services `oauth2.revoke(...)`.
- **Service Worker `NetworkOnly` Exclusion:** [`vite.config.ts`](./vite.config.ts) explicitly configures Workbox runtime caching with `handler: 'NetworkOnly'` for:
  - `^https:\/\/sheets\.googleapis\.com\/.*`
  - `^https:\/\/accounts\.google\.com\/.*`
  - `^https:\/\/oauth2\.googleapis\.com\/.*`
  This guarantees authenticated Google Sheets payloads and OAuth responses are never persisted in Cache Storage.

---

## 3. Spreadsheet & CSV Formula Injection Defense

Implemented in [`src/security/sanitize.ts`](./src/security/sanitize.ts) and enforced across [`src/services/sheetsSchema.ts`](./src/services/sheetsSchema.ts) and [`src/services/csvExport.ts`](./src/services/csvExport.ts):

- **Control Character Stripping (`stripControlChars`):** Scans strings via `charCodeAt` (avoiding regex control-char pitfalls) and strips dangerous ASCII control bytes (`0x00–0x08`, `0x0B`, `0x0C`, `0x0E–0x1F`, `0x7F`) prior to evaluating formula triggers.
- **OWASP Spreadsheet Formula Guard (`sanitizeForSheetCell`):** Neutralizes values starting with `=`, `+`, `-`, `@`, `\t`, or `\r` — including payloads preceded by leading spaces, newlines, or Unicode non-breaking spaces (`\u00A0`) — by prefixing with a single apostrophe (`'`). Already-quoted values remain idempotent.
- **Safe UI Round-Tripping (`unsanitizeDisplay`):** Removes only a single leading `'` when it immediately precedes a formula trigger (`^'[=+\-@\t\r]`) for clean display in the app without mutating genuine apostrophes (e.g., `'hello` stays `'hello`).
- **RFC 4180 CSV Quoting (`sanitizeCsvField`):** Applies `sanitizeForSheetCell` to every string field (while preserving signed numeric literals passed as numbers), escapes embedded double quotes (`"` → `""`), and wraps fields containing `,`, `"`, `\n`, or `\r` in double quotes.

---

## 4. Input & URL Allowlisting

Implemented in [`src/security/validation.ts`](./src/security/validation.ts):

- **Spreadsheet URL Allowlist (`extractSpreadsheetId`):** Accepts either a valid raw spreadsheet ID (`^[a-zA-Z0-9-_]{20,120}$`) or an exact HTTPS URL matching:
  - Protocol: `https:` only (rejects `http:`, `javascript:`, `data:`, `file:`)
  - Hostname: `docs.google.com` only (rejects spoofed subdomains/hosts)
  - Port & Userinfo: empty (`parsed.port === ''`, `parsed.username === ''`, `parsed.password === ''`)
  - Path: `/spreadsheets/d/<id>`
- **Strict Exchange-Qualified Tickers (`validateExchangeTicker`):** Enforces `EXCHANGE:TICKER` syntax (`^[A-Z0-9.-]{1,10}:[A-Z0-9.-]{1,15}$`), preventing bare tickers or injection strings from entering `GOOGLEFINANCE(...)` formulas.
- **Calendar-Accurate ISO Dates (`validateISODate`):** Validates `YYYY-MM-DD` format and round-trips through UTC `Date` to reject impossible dates (`2026-02-30`, `2026-02-29` in non-leap years).
- **Finite Number & Client ID Validation:** `validatePositiveNumber`, `validateNonNegativeNumber`, and `validateClientId` (`*.apps.googleusercontent.com`) guard all financial inputs and OAuth configuration.

---

## 5. Local Vault Encryption & Brute-Force Protection

Implemented in [`src/security/crypto.ts`](./src/security/crypto.ts), [`src/security/pinLock.ts`](./src/security/pinLock.ts), [`src/services/snapshots.ts`](./src/services/snapshots.ts), and [`src/store/financeStore.tsx`](./src/store/financeStore.tsx):

- **Key Derivation (PBKDF2-HMAC-SHA256):**
  - `PBKDF2_ITERATIONS = 600_000` (OWASP-recommended minimum work factor for PBKDF2-HMAC-SHA256, backward-compatible when decrypting existing `v: 1` envelopes saved at `210_000` iterations).
  - Non-extractable 256-bit `AES-GCM` `CryptoKey` derived via `window.crypto.subtle.deriveKey(..., false, ['encrypt', 'decrypt'])`.
  - `MAX_PBKDF2_ITERATIONS = 5_000_000` guard on decryption prevents CPU DoS from tampered envelopes.
- **Authenticated Encryption (`AES-256-GCM`):**
  - Fresh cryptographically random **16-byte salt** (`SALT_BYTES = 16`) and **12-byte IV** (`IV_BYTES = 12`) per `encryptJson` call via `crypto.getRandomValues`.
  - Stored in a versioned envelope (`{ v: 1, alg: 'AES-GCM', iter, salt, iv, ct }`) across both `meridian_vault_data_v1` (all app data) and `meridian_snapshots_v1` (up to 15 local snapshots).
  - While locked, in-memory React state holds only an empty template (`createBlankTemplateData()`) so unauthenticated inspection reveals zero financial records.
- **Encryption Activation Caveat (Local Vault):** Local vault data and snapshots are stored **unencrypted** in browser `localStorage` until the user sets a 6-digit PIN (`setupPin` / `enablePinLock`). Setting the PIN switches vault data, snapshots and PIN-bound bridge/OAuth caches to AES-256-GCM envelopes; Demo Mode uses synthetic data, but Local Vault users should set a PIN before entering real data.
- **Recovery Key:** `createRecoveryKeyConfig` generates a 24-character CSPRNG key (Crockford-style alphabet) that wraps the PIN in a separate encrypted envelope. The lock screen **Forgot PIN?** flow can reset a forgotten PIN without losing local vault data while recovery is enrolled; older vaults with no Recovery Key enrolled must wipe the local cache and re-sync from the Sheet or a JSON backup.
- **Zero Plaintext PIN Storage:**
  - New PINs are fixed 6 numeric digits (`^\d{6}$`, instant auto-unlock on the 6th digit); legacy 4–8 digit PINs remain accepted for unlock/backward compatibility.
  - `enablePinLock` persists only an encrypted verifier envelope (`VERIFIER_MAGIC = 'MERIDIAN_VAULT_OK'`) in `meridian_pin_meta_v1`; the PIN itself is never written to storage and is cleared from `activePinRef` on lock.
  - `setupPin` and `removePin` await full `localStorage` encryption/decryption persistence before flipping UI state (`QA-001` fix).
- **Brute-Force Lockout, Auto-Lock & Emergency Wipe:**
  - After **5 consecutive failed PIN attempts** (`LOCKOUT_THRESHOLD = 5`), `verifyPin` enforces exponential backoff cooldowns:
    $$\text{waitSeconds} = \min\left(30 \times 2^{(\text{failedAttempts} - 5)},\ 900\right)$$
    starting at 30s and capping at 900s (15 minutes).
  - Configurable inactivity auto-lock timer (`1`, `5`, `15`, or `30` minutes; default `5` min) listening to `pointerdown`, `keydown`, and `touchstart`.
  - Manual **Lock App Now** button in both the Top Bar and Sheets Vault, plus two-tap **Wipe Local Vault** / **Emergency Wipe Local Cache** (`wipeLocalVault()`) that deletes `meridian_pin_meta_v1`, `meridian_vault_data_v1`, `meridian_snapshots_v1`, `meridian_prefs_v1`, and revokes any active OAuth token.

---

## 6. 2026 Post-Quantum Cryptography (PQC) Readiness & Threat Triage (CBOM)

| Component / Layer | Cryptographic Primitive / Security Vector | 2026 Status & Mitigation |
| --- | --- | --- |
| **Vault Data at Rest** | `AES-256-GCM` + `PBKDF2-HMAC-SHA256` (`600,000` iter) | **Quantum-resistant primitives, PIN-bounded strength.** Grover does not break AES-256 or PBKDF2-HMAC-SHA256 with practical cost and app-layer RSA/ECDH is absent, but the effective vault-key strength is bounded by the 6-digit PIN entropy (~20 bits) plus 600k PBKDF2 iterations. The 5-attempt lockout resists online guessing; it cannot stop offline guessing of a copied local vault file — rely on a strong device passcode/biometrics and keep backups safe. |
| **TLS Transport** | Chrome / Edge / Firefox / iOS 26 + GitHub Pages / Vercel | Browser & CDN edge negotiate hybrid **X25519MLKEM768** (NIST FIPS 203 ML-KEM) automatically. Monitor W3C WebCrypto PQC (`ML-KEM`, `ML-DSA` FIPS 204) before adding future cloud key sharing. |
| **Vite Dev Server RCE (`CVE-2026-140097`)** | CISA KEV added `2026-12-11` (`GHSA-p4f5-76q4-ffq7`) | **Patched / Mitigated:** Locked `vite@8.4.4` (`package.json` `^8.4.4`), past fixed `8.3.7` / `8.4.x` line; app deploys as a static bundle without exposing dev server (`--host`). |
| **CI Supply Chain (`CVE-2026-48027` / May 2026)** | GitHub Actions tag-redirect credential theft | **Mitigated:** Every Action in `.github/workflows/` (`setup-node`, `upload-pages-artifact`, `deploy-pages`, `github-script`) is pinned to its immutable 40-char commit SHA with minimal `permissions:`. |
| **Node.js Runtime CVEs (`CVE-2026-111497` Brotli / Oct–Nov 2026)** | Node 20 EOL & runtime compression/parser patches | **Mitigated:** All CI workflows upgraded to **Node 24 LTS**. |
| **PHP `php2shell` (`CVE-2026-109618`, `CVE-2026-109619`)** | CISA October 2026 critical PHP RCE | **Not Applicable:** Zero PHP runtime or code paths in Meridian (100% static browser PWA). |
| **Microsoft IIS `NemesIIS` (`CVE-2026-142748`)** | CISA December 2026 ASP.NET pre-auth RCE | **Not Applicable:** Zero IIS / .NET workloads in Meridian. |

---

## 7. Automated Security Watchdog & Dependency Audit Summary

Meridian runs **continuous automated checks**:
- **Local / CI CLI (`npm run security:check`):** Executes [`scripts/security-check.mjs`](./scripts/security-check.mjs), auditing **503 packages** (as of 2026-12-26) live against OSV.dev, `npm audit`, live **CISA KEV** (last 90 days), **Node.js** LTS security lines, **PQC CBOM**, GitHub Actions SHA pins, HTTP headers, and secret exposure.
- **GitHub Actions Workflow ([`.github/workflows/security.yml`](./.github/workflows/security.yml)):** Runs on every push/PR and **every Monday at 10:00 SGT (`02:00 UTC`)**, automatically opening or commenting on a `[Security Sentinel]` GitHub Issue if any unmitigated `HIGH`/`CRITICAL` finding appears.
- **Dependabot ([`.github/dependabot.yml`](./.github/dependabot.yml)) & Repo Alerts:** Weekly PRs for both `npm` packages and `github-actions` commit SHAs, plus GitHub Dependabot vulnerability alerts & secret-scanning push protection enabled.
- **Portable Antigravity Skill ([`.agents/skills/security-sentinel`](./.agents/skills/security-sentinel/SKILL.md)):** Packaged so you and other GitHub users can apply this exact auditor + patcher across any stack (JS/TS, PHP, Python, Go, Rust, .NET).

| Check | Result | Scope & Details |
| --- | --- | --- |
| `npm audit` | **0 vulnerabilities** | Audited full dependency tree via `glob@^15.0.3` and `minimatch@^11.0.12` `overrides`: `0` info, `0` low, `0` moderate, `0` high, `0` critical. |
| `npm run security:check -- --strict` | **PASS — 0 unmitigated findings** (as of 2026-12-26) | Verified 503 lockfile packages against OSV.dev + CISA KEV `2026.12.23` + Actions SHA pins + PQC CBOM. |

## Stage 5 additions (price history & benchmarks)
- CSP `connect-src` additionally allows `https://api.twelvedata.com` and `https://eodhd.com`, used only when the user opts in to a historical price backfill. API keys are held in memory for the request and never persisted or synced.
- Workbox serves both hosts `NetworkOnly` (never cached).
- The hidden `Price_History` tab is written through the same formula-injection sanitizer as all other tabs. OAuth tokens stay in memory by default (PIN-encrypted `meridian_oauth_cache_v1` cache only when a PIN vault is enabled); the PIN is 6 digits (PBKDF2-SHA256 600k + AES-256-GCM).

## Stage 6 additions (auto-trigger Face ID / Passkey)
- When a vault is locked on cold launch or inactivity timeout and `PasskeyConfig.autoPrompt` is enabled (default `true`, toggleable in Sheets Vault), `PinLockScreen` issues a single abortable WebAuthn PRF assertion (`navigator.credentials.get` with `AbortController`) after a 150ms mount/foreground-resume delay — skipped after a manual **Lock App Now** tap.
- PIN entry remains unblocked during auto-prompt (typing any digit aborts the pending biometric request immediately), and WebKit `NotAllowedError` / cancellation yields a calm status hint (`#pin-biometric-hint`) rather than leaking errors or altering brute-force lockout counters.

## Track B additions (Google Drive statement folder linking)
- **CSP & Workbox:** [`index.html`](./index.html) and [`vercel.json`](./vercel.json) extend CSP `connect-src` with `https://www.googleapis.com` for Google Drive API v3 metadata queries and media downloads; [`vite.config.ts`](./vite.config.ts) enforces Workbox `handler: 'NetworkOnly'` on `/^https:\/\/www\.googleapis\.com\/.*/i` so authenticated Drive file listings and downloaded statements are never written to Service Worker Cache Storage.
- **Opt-In Incremental `drive.readonly` OAuth:** Implemented in [`src/services/googleAuth.ts`](./src/services/googleAuth.ts). Default Sheets sign-in (`signInWithGoogle` and `trySilentGoogleSignIn`) continues requesting only `https://www.googleapis.com/auth/spreadsheets`. Incremental `authorizeGoogleDriveReadOnly()` (`include_granted_scopes: true`) requests `https://www.googleapis.com/auth/drive.readonly` solely on explicit user action, grants zero Drive write or delete permissions, validates that `drive.readonly` was actually granted in `response.scope`, and holds `accessToken` + `grantedScopes` in memory by default (PIN-encrypted `meridian_oauth_cache_v1` cache only when PIN vault enabled; cleared on expiry, `signOutGoogle()` or wipe).
- **RAM-Only Statement Downloads & Metadata Capping:** [`src/services/driveStatements.ts`](./src/services/driveStatements.ts) skips Google Workspace Docs/Sheets MIME types (`application/vnd.google-apps.*`), enforces a 25 MB file size limit (`MAX_DRIVE_FILE_BYTES`), keeps downloaded statement bytes solely in in-memory browser `File` objects for local parsing, and stores only deduplication metadata (`fileId`, `modifiedTime`, `md5Checksum`, `status` capped at 200 `seenFiles` entries via `capSeenFilesRecord`) in preferences / Google Sheets `Settings`.
- **Strict Drive Folder ID Allowlist:** [`extractDriveFolderId`](./src/security/validation.ts) accepts only strict HTTPS `drive.google.com` paths (`/drive/folders/<id>`, `/drive/u/<n>/folders/<id>`, `/drive/mobile/folders/<id>`, `/open?id=<id>`) with empty port/userinfo or raw folder IDs matching `^[a-zA-Z0-9-_]{10,120}$`.

## Seamless Zero-Tap Sync Bridge & Encrypted Vault Token Cache
- **Bridge Transport & CSP Allowlist:** [`index.html`](./index.html) and [`vercel.json`](./vercel.json) allow outbound HTTPS connections to `https://script.google.com` and `https://script.googleusercontent.com`; [`vite.config.ts`](./vite.config.ts) excludes both hosts from Cache Storage via Workbox `handler: 'NetworkOnly'`. Client calls in [`src/services/appsScriptBridge.ts`](./src/services/appsScriptBridge.ts) use CORS simple `Content-Type: text/plain;charset=utf-8` `POST` payloads and redact the shared secret from any thrown error messages.
- **Strict Web App URL & Secret Validation:** [`validateAppsScriptBridgeUrl`](./src/security/validation.ts) permits only exact HTTPS URLs on `script.google.com` matching `/macros/s/<id>/exec` with empty port/userinfo; [`validateBridgeSecret`](./src/security/validation.ts) enforces 32–256 non-whitespace characters (`generateBridgeSecret()` produces 256-bit base64url keys via `crypto.getRandomValues`).
- **Bound Apps Script Isolation (`scripts/meridian-apps-script-bridge.gs`):** Runs strictly inside the user's own bound Google Sheet (`Execute as: Me`), validates every `doPost` payload with constant-time comparison (`constantTimeEquals_`) against `MERIDIAN_BRIDGE_SECRET` in `ScriptProperties`, enforces optional `MERIDIAN_ALLOWED_FOLDER_ID` restriction on Drive queries, verifies file containment (`folderContainsFile_`) within depth `2` before base64 download, skips Google Docs/Sheets MIME types, and caps downloads at `25 MB`.
- **PIN-Bound AES-256-GCM Storage (`src/security/vaultSecrets.ts`):** When a 6-digit PIN / Face ID vault is enabled, `saveEncryptedBridgeConfig` and `saveEncryptedOAuthCache` encrypt credentials under the user's PIN using PBKDF2-SHA256 (`600,000` iter) + `AES-256-GCM` (`meridian_bridge_vault_v1`, `meridian_oauth_cache_v1`). When PIN lock is disabled, bridge credentials and OAuth tokens remain strictly in RAM for the current tab session and are wiped automatically by `disablePinLock()`, `wipeLocalVault()`, and `disconnectAppsScriptBridge()`.
