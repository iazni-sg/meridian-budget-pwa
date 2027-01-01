# Meridian — Private Personal Finance PWA for Singapore

Meridian is a free, installable Progressive Web App (PWA) for budgeting, bills, CPF/SRS tracking and investing. It runs entirely in your browser, keeps your data in a Google Sheet you own (or only on your device), and costs **$0/month** to run — no backend, no subscription, no ads.

- **Live app:** <https://iazni-sg.github.io/meridian-budget-pwa/>
- **Version:** `1.0.0`
- **License:** MIT — free to use, self-host and inspect
- **Runtime cost:** `$0/month` (static hosting + your own Google Sheet; works offline without any Google account)

> **Educational tool, not financial advice.** Meridian helps you see your own numbers; it does not recommend products, connect to banks, or place trades.

---

## Screenshots (390×844 iPhone, Demo Mode)

All screenshots use Meridian's built-in **synthetic Demo Mode** data — never real accounts. Dark mode is shown first; Light-mode samples follow.

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/1-login.png" alt="Meridian Vault Lock screen with a 6-digit PIN keypad and Forgot PIN recovery" width="240"><br><b>Vault Lock</b> — PIN keypad, Face ID and recovery</td>
    <td align="center" width="33%"><img src="docs/screenshots/2-overview.png" alt="Meridian Home tab showing Safe-to-Spend, paired Expenses donut and Cash Flow, Net Worth Split, Smart Insights, and Recent Activity" width="240"><br><b>Home</b> — Safe-to-Spend, spending, net worth &amp; recent activity</td>
    <td align="center" width="33%"><img src="docs/screenshots/3-activity.png" alt="Meridian Activity feed with Today pill, slim month totals strip, collapsed scheduled bills and grouped transactions" width="240"><br><b>Activity</b> — Today pill, month strip and daily feed</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/4-recurring.png" alt="Meridian Budgets Recurring view showing committed bills, recurring income and suggested schedules" width="240"><br><b>Budgets → Recurring</b> — bills and income</td>
    <td align="center"><img src="docs/screenshots/5-invest.png" alt="Meridian Accounts Portfolio view showing total portfolio wealth, returns and performance chart" width="240"><br><b>Accounts → Portfolio</b> — holdings and returns</td>
    <td align="center"><img src="docs/screenshots/6-sheets.png" alt="Meridian Vault Sync screen with Sync, Backup, Security and Display tabs and a Google Apps Script Bridge connection card" width="240"><br><b>Vault</b> — sync, backup, security and display</td>
  </tr>
</table>

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/7-overview-light.png" alt="Meridian Home dashboard in Light mode showing Safe-to-Spend, Expenses donut, Cash Flow, and Net Worth Split" width="240"><br><b>Light mode — Home</b></td>
    <td align="center" width="50%"><img src="docs/screenshots/8-home-light.png" alt="Meridian Activity feed in Light mode showing Today pill, slim month totals strip, and daily transaction groups" width="240"><br><b>Light mode — Activity</b></td>
  </tr>
</table>

---

## Try Meridian in 3 Ways (`$0/month`)

| Path | Best for | Setup | What you need |
| --- | --- | --- | --- |
| **1. Demo Mode / Local-Only Private Mode** | Trying the app or budgeting with zero cloud connection | **0 sec** | Nothing. Demo Mode is preloaded with synthetic data; switch to **Local Vault** for a browser-only ledger. Until you set a 6-digit PIN in **Vault → Security**, local vault data and snapshots are stored unencrypted in this browser; setting the PIN enables AES-256-GCM encryption and generates a 24-character Recovery Key. |
| **2. Private Apps Script Bridge** *(recommended for live sync)* | **Any personal Google account** that wants automatic iPhone ↔ Google Sheets sync | **~2 min** | A blank `sheets.new` sheet and a copy-pasted Apps Script web app with a generated 256-bit secret. **No Google Cloud project, no OAuth consent screen, no 100-user testing cap.** |
| **3. Self-hosted fork + BYO OAuth** | Developers who want direct browser OAuth or custom hosting | **~10 min** | Your own GitHub Pages/Vercel fork and a free Google Cloud OAuth Web Client ID. External **Testing** apps are capped at **100 test users** and authorizations expire after **7 days** — fine for personal use, not for a public audience. |

Full step-by-step instructions (including iPhone installation, starter workbook import and troubleshooting) are in **[SETUP.md](./SETUP.md)**. Prefer no Google account at all? Start in **Demo Mode**, tap **No Google Sheets API? View Guide → Start Local-Only Private Mode** (then set a 6-digit PIN in **Vault → Security** to encrypt local data), and back up with **Vault → Backup → Export JSON / Export All CSVs**. The synthetic 12-tab fixture in [`fixtures/starter-workbook/`](./fixtures/starter-workbook/) loads into either Demo Mode or a real Sheet.

### Install on iPhone (Safari)

1. Open the live app in **Safari** (not an in-app browser).
2. Tap **Share → Add to Home Screen → Add**.
3. Launch **Meridian** from your Home Screen — it runs full-screen with offline caching after the first load. No Mac, Xcode or 7-day sideload expiry required.

### For developers (local setup)

Requirements: **Git with SHA-256 object-format support** (Git ≥ 2.40; if a plain `git clone` fails on older Git, use the `git init --object-format=sha256` bootstrap described in [AGENTS.md](./AGENTS.md)), **Node.js 24 LTS** (the version pinned in GitHub Actions) and npm.

```bash
git clone https://github.com/iazni-sg/meridian-budget-pwa.git
cd meridian-budget-pwa
npm ci

npm run dev              # local dev server (http://localhost:5173)
npm run build            # tsc -b + Vite production build into dist/ with Workbox SW
npm run preview          # serve the production build
npm run verify:quiet     # low-token 1-line-per-step full gate (recommended for agents)
npm run test:fast        # pure node-only unit/parser tests (~3.9s, no jsdom)
npm run verify           # verbose full gate (typecheck, lint, test, build, PII, security:check --strict)
npm run fixtures:check   # verify the synthetic starter workbook matches its generator
npm run e2e:smoke        # fast 390×844 Dark/Light smoke check against :4173 (runs in CI)
npm run e2e              # after npm run build; preview on :4173 + full Playwright E2E
```

`npm run verify:quiet` / `npm run verify` run the static verification gates: `typecheck`, `lint` (`oxlint --deny-warnings`), `test` (Vitest split into `node` `unit` and `jsdom` `dom` projects), `build`, `check:pii`, `check:pii:test` and `security:check -- --strict` (OSV.dev, npm audit, CISA KEV, PQC CBOM). GitHub Actions runs `verify` + `fixtures:check` + `e2e-smoke` in the `CI` workflow, and runs the strict security scan in `Security Sentinel`. See **[docs/TESTING_GUIDELINES.md](./docs/TESTING_GUIDELINES.md)** for the full T0–T4 pyramid.

---

## What Meridian Does

Meridian is a five-tab mobile-first PWA: **Home · Accounts · Activity · Budgets · Vault**.

### Budget, spend and cashflow
- **Compact 5-card Home dashboard:** opens on the current local calendar month with a one-tap **Today** button — **Safe-to-Spend & Pace** (daily allowance + unpaid bills), paired **Expenses donut & Cash Flow** (tap for interactive **Cashflow Sankey** + **6-month Income Trend**), **Net Worth Split**, auto-compact **Smart Insights**, and **Recent Activity** (`See all` jumps to Activity).
- **Slim Activity feed:** one-line month totals strip, **Today** button, **collapsible Upcoming Scheduled Bills**, **collapsible Incoming future-date roll-up** (blurred in Stealth Mode), search/bank import/CSV export toolbar, and daily grouped transactions right above the fold — tap a row (or horizontal touch swipe left) to reveal Edit / Split / Delete actions.
- **50/30/20 and Flex budgets**, per-category rollover envelopes, live **Layout Editor** reordering/visibility on Home & Activity, and a **Quick UI Switcher** (Auto/Dark/Light theme, Standard/Compact density, Full/Simple preset).
- **Spending-pace chart**, **Age of Money**, **Quick Add** with a safe built-in calculator (for example `12+8`), split transactions, duplicates, edits and subcategories.
- **Goals, sinking funds, emergency-fund runway, and debt Snowball vs Avalanche simulator**.

### Bills and recurring money
- Recurring **Expense, Income and Savings** schedules across Weekly/Biweekly/Monthly/Quarterly/Yearly cycles.
- **30/60/90-day bill calendar** with projected cash runway, low-balance threshold line and **RFC-5545 `.ics` export**.
- One-tap **Log & Advance**, statement-based recurring suggestions, and overlap-aware bank reconciliation.

### Investments, CPF, SRS and Singapore wealth
- Multi-currency portfolio in SGD across **SGD, USD, GBP, EUR, HKD and CNH**, with performance chart, TWR/XIRR, benchmarks and a dividend calendar / yield-on-cost view.
- **CPF OA/SA/MA/RA and SRS** account kinds kept separate from liquid cashflow, plus a 2026 CPF contribution split estimator and tax-relief tracker (estimates only — see Limitations).
- **Insurance & Protection** card for policy metadata, premiums and renewal reminders; cash surrender value is kept non-liquid and policy numbers are redacted.
- Household **Owner** tags/filter, offline merge-conflict resolution with pre-conflict snapshots, and **Sheet Doctor** repair/clone tools.

### Imports and exports
- **Singapore bank statements** parsed entirely in the browser: verified UOB bank/card PDFs, Check-MCC CSVs and DBS/OCBC native CSVs; beta synthetic-first DBS/POSB, OCBC, Citibank SG and HSBC SG PDFs plus Citibank/HSBC CSVs.
- **Investments**: IBKR CSV Smart Merge plus beta Moomoo SG, Syfe, Endowus and StashAway importers; **Spendee CSV** migration for budgets and transactions.
- Every import shows a **4-bucket human confirmation diff**, saves a **pre-import snapshot**, and scrubs account numbers/card numbers before anything is stored.
- Clean CSV export with spreadsheet-formula-injection protection.

### Privacy and offline-first design
- **No Meridian backend.** Computation and PDF parsing happen in your browser; optional sync talks directly to your own Google Sheet or your own Apps Script web app. OAuth access tokens stay in memory by default; when PIN lock is enabled a PIN-encrypted localStorage cache (`meridian_oauth_cache_v1`) can restore the live token session until it expires. Bridge URL/secret use the PIN-encrypted `meridian_bridge_vault_v1` envelope.
- **Local vault encryption:** setting a 6-digit PIN in **Vault → Security** encrypts local vault data and snapshots in this browser with PBKDF2-HMAC-SHA256 (600,000 iterations) + AES-256-GCM, with instant unlock, optional Face ID/Passkey (WebAuthn PRF), a generated 24-character Recovery Key, inactivity auto-lock, exponential lockout and emergency wipe. **Until a PIN is set, Local Vault data and snapshots are stored unencrypted in browser storage** (Demo Mode uses synthetic data only).
- **Offline PWA:** service worker precaches the app; Google API hosts are excluded from the cache (`NetworkOnly`); conflicting offline edits raise a merge banner instead of silently overwriting.
- **OWASP-aligned controls** (not a certification or third-party audit): strict meta Content-Security-Policy everywhere, full HTTP security headers when self-hosting on Vercel/header-compatible hosts via `vercel.json`, formula-injection sanitizers for every Sheet/CSV output, strict URL/ticker/date allowlists, PII redaction, secret-free exports and memory-only OAuth tokens by default. See **[SECURITY.md](./SECURITY.md)** for the canonical detail, caveats and PQC/KEV posture.

---

## Google APIs and Permissions Requested

Meridian is not a Google Cloud app at all in Demo/Local or Apps Script Bridge mode. The table below lists every Google API or scope the code can use, and when it is used.

| API / scope | What it is used for | When it is required | Least-privilege notes |
| --- | --- | --- | --- |
| **Google Sheets API v4** — `https://www.googleapis.com/auth/spreadsheets` | Read/write your chosen Google Sheet workbook and create/repair tabs and formulas | **Only** for the direct browser OAuth path (Way 3 / BYO OAuth). Not used in Demo/Local or Apps Script Bridge mode | Single scope; no Drive write, Gmail, Contacts, Calendar or profile scopes. Tokens have ~1-hour expiry and stay in memory by default (PIN-encrypted localStorage token cache only if you enable PIN lock). |
| **Google Drive API v3** — `https://www.googleapis.com/auth/drive.readonly` | Optional statement-folder scanner: list PDF/CSV files and download them in memory for local parsing | **Optional** for OAuth users only, after you tap **Grant Drive Read-Only**. The Bridge path uses its own folder allowlist instead | Read-only incremental consent (`include_granted_scopes`); no write/delete; skips Google Docs/Sheets; 25 MB file cap; files never persisted outside memory. |
| **Google Identity Services (OAuth 2.0)** — `accounts.google.com/gsi/client` | Browser sign-in popups for the BYO OAuth path | **Only** for the BYO OAuth path; you supply your own free Google Cloud project client ID. Meridian has no auth server or client secret | Testing-mode External projects allow at most **100 listed test users** and test-user authorizations expire after **7 days** (Google docs: [OAuth app state](https://support.google.com/cloud/answer/15549945), [refresh-token expiration](https://developers.google.com/identity/protocols/oauth2#expiration)). Use the Apps Script Bridge for personal sync without these OAuth limits (normal Google Sheets/Apps Script quotas still apply). |
| **`=GOOGLEFINANCE(...)`** — evaluated inside **your own Sheet** | Live security prices, exchange rates and benchmarks (`CURRENCY:USDSGD`, `LON:CSPX`, etc.) | **Optional** for live market data; Demo Mode uses built-in sample prices | **No Google Finance API key or Google Cloud API exists/needed.** Google evaluates the formulas in your Sheet; Meridian reads computed values through the Sheets API (or your Apps Script Bridge). |
| **Google Fonts** — `fonts.googleapis.com` / `fonts.gstatic.com` | Loads the Inter and JetBrains Mono web fonts used for page styling | Requested by `index.html` on first load (allowed by CSP); no account or financial data is sent | No Meridian server involved; the app is cached for offline use after first load. |
| **Apps Script Bridge** — your own bound web app (`script.google.com`) | Two-way sync without a Google Cloud project or OAuth consent screen | **Recommended for personal live sync**; zero Cloud setup | Browser sends authenticated `POST` requests with a 256-bit secret; script runs as you in your Sheet with constant-time secret checks. Optional `MERIDIAN_ALLOWED_FOLDER_ID` limits Drive scanning. |
| *Non-Google, optional:* **Twelve Data / EODHD** | Optional historical price backfill for the performance chart | Only if you paste your own API key into the backfill drawer | Key is held in memory for the request and never stored or synced; CSP allows `api.twelvedata.com` and `eodhd.com`. |

**Not requested:** Gmail, Contacts, Calendar, Drive write/delete, Google profile, Analytics, advertising or any Meridian-owned server.

---

## Limitations and Things to Know

- **Beta statement layouts:** Only UOB bank/card PDFs, Check-MCC CSVs and DBS/OCBC native CSVs are verified. DBS/POSB, OCBC, Citibank SG and HSBC SG PDFs and Citibank/HSBC CSVs are **beta, synthetic-first** parsers — review every row and Debit/Credit direction before confirming. Spendee, Moomoo SG, Syfe, Endowus and StashAway CSV importers are also beta. Scanned/image-only PDFs are not supported (no OCR).
- **Google OAuth is bring-your-own:** The direct OAuth path requires your own free Google Cloud project in **Testing** mode: up to **100 test users** and **7-day re-authorization**. That is acceptable for a personal app, not for public multi-user distribution. The Apps Script Bridge avoids these limits but requires you to paste/deploy the script once.
- **Your Google Sheet is the source of truth:** Live prices, FX and benchmarks depend on `GOOGLEFINANCE` formulas evaluating in your Sheet; quotes can show `#N/A` / loading states until Google refreshes, and FX falls back to static approximate rates if no live rate is available. Sheets API quotas, Google account security and Sheet edits/deletions are outside Meridian's control. Keep backups (Snapshots / Export JSON).
- **No bank, broker or trading integrations:** Meridian imports CSV/PDF files only — it never logs into banks, places trades or moves money.
- **Offline conflicts are manual:** Offline edits on two devices are detected and shown in a banner; you choose Smart Merge, Keep Local or Use Sheet. Local snapshots are capped (15), so export backups for long-term retention.
- **Demo screenshots and fixtures:** All repo screenshots and fixtures use synthetic Demo Mode data. Demo Mode is an illustration, not your data.
- **PWA quirks:** Install from Safari on iPhone; OAuth popups may be blocked by Safari if popups are disabled for the site (the Apps Script Bridge does not use popups). There is no native App Store app; clearing browser storage wipes unbacked local data. Local Vault/snapshots are unencrypted until you set a 6-digit PIN, and the client-side PIN lockout cannot stop offline guessing of a copied vault file — use a strong device passcode and keep backups safe.
- **Estimates, not advice:** CPF/SRS/tax/retirement numbers are dated educational estimates with assumptions shown in-app, not official statements or financial advice. Verify with CPF Board, IRAS and your Sheet. The **F8** (FIRE, CPF age-55 projector, ILP/insurance needs-gap) and **F9a** (CPF LIFE payout tables, SRS decumulation tax projection, retirement drawdown stress bands, optional non-liquid property equity bucket) estimators are wired into the compact **SG Planning & FIRE** card inside **Accounts → Accounts & CPF** with Beta/Educational disclaimers (read-only local illustrations; MediSave excluded from CPF LIFE basis; property equity excluded unless toggled on; see [`docs/ROADMAP.md`](./docs/ROADMAP.md)).
- **Security scope:** The local vault protects data on your device while Meridian is locked; it does not protect a compromised Google account or a malicious browser extension. Security testing is automated and disclosed, not a third-party certification or audit.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Build / PWA | Vite 8 + `vite-plugin-pwa` 2 (Workbox service worker, installable manifest) |
| UI | React 19 + TypeScript 7, vanilla CSS design tokens, 390×844 mobile-first shell |
| Local vault | Web Crypto: PBKDF2-HMAC-SHA256 (600,000 iterations) + AES-256-GCM; WebAuthn PRF passkeys |
| Data sync | User-owned Google Sheet via Sheets API v4 or private Apps Script Bridge |
| Local parsing | `pdfjs-dist` web worker; no server upload |
| Quality | Vitest 5 (`node` `unit` / `jsdom` `dom` projects), oxlint zero-warning gate, Playwright E2E + CI smoke, custom security + PII checkers |

---

## Documentation Map

- **[SETUP.md](./SETUP.md)** — detailed install, 3 ways to start, iPhone Add to Home Screen, starter workbook, optional OAuth and troubleshooting
- **[SECURITY.md](./SECURITY.md)** — canonical security architecture, CSP/headers, vault cryptography, OWASP-aligned controls, PQC CBOM and KEV triage
- **[fixtures/starter-workbook/README.md](./fixtures/starter-workbook/README.md)** — synthetic 12-tab starter workbook (`.xlsx`, `.json`, 12 CSVs) for testing
- **[docs/TESTING_GUIDELINES.md](./docs/TESTING_GUIDELINES.md)** — T0–T4 testing pyramid, `verify:quiet`, `node` vs `jsdom` rules, and path-gated E2E matrix
- **[docs/ROADMAP.md](./docs/ROADMAP.md)** — contributor engineering backlog and next slices (includes Track F9b & F10; app release version is 1.0.0)
- **[docs/EXECUTION_LOG.md](./docs/EXECUTION_LOG.md)** — dated implementation and verification ledger
- **[docs/QA_REPORT.md](./docs/QA_REPORT.md)** — test matrix, E2E coverage and resolved defects
- **[docs/SHEETS_SCHEMA.md](./docs/SHEETS_SCHEMA.md)** — Google Sheets tabs, columns and `GOOGLEFINANCE` / `SUMIFS` formulas
- **[docs/ACCOUNTS_GUIDE.md](./docs/ACCOUNTS_GUIDE.md)** — modelling bank accounts, cards, savings and salary
- **[docs/BANK_IMPORT_GUIDE.md](./docs/BANK_IMPORT_GUIDE.md)** — Singapore bank statement import and privacy notes
- **[docs/IBKR_IMPORT_GUIDE.md](./docs/IBKR_IMPORT_GUIDE.md)** — IBKR statement choice and import workflow
- **[docs/SGFIREPLANNER-RESEARCH.md](./docs/SGFIREPLANNER-RESEARCH.md)** — research notes behind the Singapore FIRE/CPF/ILP engines
- **[AGENTS.md](./AGENTS.md)** — contributor and AI-agent workflow, verification gates and repo conventions
- **[LICENSE](./LICENSE)** — MIT License
