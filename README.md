# Meridian — Personal Finance & Portfolio PWA

Zero-cost, private, dark/light-mode iOS Progressive Web App backed by your own Google Sheet (`GOOGLEFINANCE` live quotes + SGD 50/30/20 budgeting). Works immediately offline in **Demo Mode** with the **Starter Singapore** template and syncs bi-directionally to Google Sheets once connected.

- **Live PWA:** `https://iazni-sg.github.io/meridian-budget-pwa/`
- **License:** MIT (open & self-hostable)
- **Running Cost:** **\$0/month** (static hosting + your own personal Google Sheet — zero backend server, zero subscriptions)

---

## Try Meridian in 3 Ways (\$0/month)

| Path | Who It’s For | Setup Time | Account Requirements |
| --- | --- | --- | --- |
| **1. Instant Demo Mode** | Anyone exploring features & UI | **0 sec** | None — open the [Live PWA](https://iazni-sg.github.io/meridian-budget-pwa/) and explore offline sample data |
| **2. Private Apps Script Bridge (`sheets.new`)** *(Recommended)* | **Any Gmail user** who wants live personal sync & iPhone PWA auto-sync | **~2 min** | Any personal `@gmail.com` account — **zero Google Cloud Console**, **zero 100-user Testing cap**, **zero 7-day OAuth expiry**; Meridian auto-bootstraps all 8 tabs + live formulas on first connect |
| **3. Self-Hosted Fork + BYO OAuth** | Developers who want direct browser OAuth or custom hosting | **~10 min** | GitHub Pages / Vercel fork + free Google Cloud OAuth Web Client ID (*Testing* mode) |

See **[SETUP.md](./SETUP.md)** for the step-by-step quickstart.

---

## Screenshots (iPhone, Safari → Add to Home Screen)

> All screenshots show built-in **Demo Mode** sample data, not real accounts. Tabs map 1:1 to the bottom navigation bar.

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/1-login.png" alt="Vault lock screen with PIN keypad" width="240"><br><b>1. Vault Lock</b></td>
    <td align="center" width="33%"><img src="docs/screenshots/2-overview.png" alt="Budget Overview tab with net worth and monthly cashflow" width="240"><br><b>2. Overview</b></td>
    <td align="center" width="33%"><img src="docs/screenshots/3-activity.png" alt="Activity tab with search, filters and transactions" width="240"><br><b>3. Activity</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/4-recurring.png" alt="Recurring bills and 30/60/90-day bill calendar" width="240"><br><b>4. Recurring</b></td>
    <td align="center"><img src="docs/screenshots/5-invest.png" alt="Investments tab with holdings and sparklines" width="240"><br><b>5. Invest</b></td>
    <td align="center"><img src="docs/screenshots/6-sheets.png" alt="Sheets and Security Vault tab" width="240"><br><b>6. Sheets</b></td>
  </tr>
</table>

| # | Screen | What it does |
|---|--------|--------------|
| 1 | **Vault Lock** | Optional **6-digit PIN** (auto-unlocks on the 6th digit; legacy 4–8 digit PINs still unlock) and **Face ID / Passkey (WebAuthn PRF)**. Local cache & snapshots are encrypted with **AES-256-GCM** (PBKDF2-SHA256, 600,000 iterations); **Emergency Wipe Local Cache** erases everything on device. |
| 2 | **Overview** | Month picker, sticky **+ Add** pill on mobile, **Net Worth** (segmented `%` bar + Last Month / YTD deltas), monthly **Cashflow** (with **Safe-to-Spend** & `S$/day` allowance + expandable unpaid bills), **50 / 30 / 20** bars, and interactive **Cashflow Sankey**. |
| 3 | **Activity** | Every transaction for the selected month with search, type chips (`All` / `Expense` / `Income` / `Savings`), `All` / `Manual` / `Imported` source filters, subcategories, and per-row **Edit**, **Dup**, **Split**, and **Del**. Includes the local **SG Bank PDF/CSV Importer**. |
| 4 | **Recurring** | Bills, subscriptions, savings DCA, and **recurring income** (Salary), plus **30/60/90-Day Bill Calendar** with SVG cash runway chart, low-balance alert threshold line, daily bill timeline, RFC-5545 **`.ics` export**, and one-tap **Log & Advance**. |
| 5 | **Invest** | Portfolio value in SGD, today's P&L, unrealized return, and dividends; **Emerald/Coral** interactive performance chart across 9 ranges with `GOOGLEFINANCE` benchmarks; **Holdings** with 30-day sparklines and **Ledger** of trades. Includes the **IBKR CSV Importer**. |
| 6 | **Sheets** | **Seamless Zero-Tap Sync (`sheets.new` Apps Script Bridge with auto-bootstrap)**, optional standard OAuth sign-in, dynamic origin guidance, Sheet switching/reset, Drive Statement Folder linking, Sheet Doctor, snapshots, schema upgrade, and AES-256-GCM vault settings. |

---

## Key Features

- **Overview, Safe-to-Spend & Cashflow Sankey:**
  - Hero **Net Worth** (`Cash & Savings + Investments - Debt/Credit Cards`) across linked accounts with segmented `%` allocation bar and green/red Last Month & YTD deltas.
  - Monthly **Cashflow** strip (`Income`, `Expenses`, `Savings`, `Unallocated`, `Savings Rate %`) with embedded **Safe-to-Spend** (`Income - Spent - Saved - Unpaid Due Bills` + `S$/day` daily allowance and expandable unpaid bill list).
  - Interactive **Cashflow Sankey** (`Income → Needs 50% / Wants 30% / Savings 20% / Remaining` with proportional ribbons, Coral overspend indicator, click/keyboard row focus readout, and Stealth Mode privacy blur).
  - **Stealth Mode** (`Eye` / `EyeOff`), **System Auto / Dark / Light** theme, **Standard / Compact** density, raised centre **Overview** nav hero button, customizable drag/reorder **Layout Editor** (synced via optional `Settings` tab), and docked mobile **+ Add** pill.
- **Activity, Quick Add & SG Bank PDF/CSV Importer:**
  - Keyword search, type chips, category + subcategory catalog, `All | Manual | Imported` source filters, split transactions, duplicate, and edit/delete.
  - Local **SG Bank PDF & CSV Importer** via `pdfjs-dist` Web Worker for **UOB Bank Account PDFs**, **UOB Credit Card PDFs**, **Check-MCC CSVs**, **DBS & OCBC native CSVs**, and **DBS/OCBC Beta PDFs** — with password unlock, OWASP-safe **Clean CSV** & **Mass Export**, PII scrubbing, automatic `Transfer` exclusion, **Recurring Schedule Sync & Overlap Check**, **4-Bucket Human Confirmation Diff**, `Pre-Bank Import` snapshot, and auto-sync.
- **Recurring Bills, Income & 30/60/90-Day Bill Calendar:**
  - Monthly normalized totals across `Weekly`, `Biweekly`, `Monthly`, `Quarterly`, and `Yearly` schedules (`Expense`, `Savings`, and `Income`).
  - **30/60/90-Day Bill Calendar** forecasting cash runway from current liquid balance with configurable low-balance alert threshold, dashed Coral threshold line & breach banner, bill/income names per day, inactive-schedule empty state, and one-tap RFC-5545 **`.ics` calendar export**.
  - 1-tap **Log & Advance** with UTC month-end clamping (e.g., `2026-01-31` → `2026-02-28`) plus deduplicated recurring-payment suggestions from imported bank statements.
- **Yahoo Finance-Style Investments + IBKR CSV Importer:**
  - SGD portfolio summary across 6 currencies (`SGD`, `USD`, `GBP`, `HKD`, `EUR`, `CNH`) with live `GOOGLEFINANCE("CURRENCY:...")` FX conversion inside Google Sheets (deterministic offline series in Demo Mode).
  - Multi-file **IBKR CSV Importer** (*Smart Merge* for YTD Activity Statements + Transaction History dividend backfills, cross-currency dedup, exchange translation, **4-Bucket Human Confirmation Diff**, PII discard, and `Pre-IBKR Import` snapshot).
  - **Emerald/Coral** interactive performance chart (`1W`, `MTD`, `1M`, `3M`, `YTD`, `1Y`, `2Y`, `5Y`, `All`; Value / P&L / Return %; `SGD` / `USD` / `GBP`; `LON:CSPX`, `LON:CNDX`, `LON:VWRA`, `LON:VALU` benchmarks via hidden `Price_History` tab over Sheets API v4 — no extra Google Cloud APIs needed). Optional Twelve Data / EODHD backfill keys stay strictly in RAM.
- **Sheets Vault, Auto-Bootstrap, Sheet Doctor & Version Control:**
  - **Blank `sheets.new` Auto-Bootstrap:** Connecting a brand-new blank spreadsheet through the private Apps Script Bridge automatically creates all **8 core tabs** (`Transactions!A1:M`, `Budgets`, `Recurring!A1:I`, `Investment_Txns`, `Holdings`, `Accounts`, `Merchant_Rules`, `Import_Log`) plus live `SUMIFS` / `GOOGLEFINANCE` formulas and optional v3 tabs (`Settings`, `NetWorth_Log`, hidden `Price_History`) via `repairWorkbook`.
  - **Bridge-Connected Reset:** **Reset Connected Sheet via Bridge** re-initializes the linked workbook to Starter or Blank template without requiring OAuth.
  - **Google Drive Statement Folder:** Immutable Folder ID tracking with opt-in `drive.readonly` or zero-prompt Bridge proxy (`MERIDIAN_ALLOWED_FOLDER_ID`) + 15-min foreground scan.
  - **Sheet Doctor** health scanner (0–100 score) with pre-repair snapshots, **15 local JSON Snapshots**, workbook JSON backup import/export, and OWASP-safe CSV exports.
- **OWASP Security & Automated Security Sentinel:**
  - **PBKDF2-HMAC-SHA256 (600,000 iterations) + AES-256-GCM** local vault encryption, auto-lock inactivity timer, exponential-backoff lockout, and WebAuthn PRF Face ID / Passkey unlock.
  - Automated CI & weekly **Security Sentinel** (`npm run security:check -- --strict`) checking `npm audit`, live **OSV.dev**, **CISA KEV**, **Node 24 LTS**, **2026 PQC CBOM**, SHA-pinned GitHub Actions, HSTS/CSP headers, and leaked secrets, plus Dependabot.
  - Memory-only OAuth tokens, strict spreadsheet/CSV/ICS escaping, and URL/input allowlisting.

---

## Tech Stack & Architecture

| Layer | Technology | Notes |
| --- | --- | --- |
| Build & Bundler | **Vite 8** (`vite` 8.4) | Static output (`base: './'`) compatible with GitHub Pages & Vercel |
| UI Framework | **React 19** (`react` 19.3) | Single-store context (`src/store/financeStore.tsx`) with 5-tab mobile-first shell |
| Type System | **TypeScript 7** (`~7.0.2`) | Project references (`npm run typecheck` runs `tsc -b --noEmit`) |
| PDF Extraction | **`pdfjs-dist`** | Bundled Web Worker PDF text extraction (`worker-src 'self' blob:`) running 100% locally |
| Styling | **Pure Vanilla CSS** | Obsidian/slate + light tokens (`tokens.css`, `global.css`, `budget.css`, `wealth.css`), iOS safe-area insets, 44px tap targets |
| Cryptography | **Web Crypto API** | Native `crypto.subtle` PBKDF2-HMAC-SHA256 + AES-256-GCM (`src/security/crypto.ts`) |
| PWA & Offline | **`vite-plugin-pwa`** | Auto-update Service Worker (`clientsClaim`, `skipWaiting`), `standalone` manifest, Workbox `NetworkOnly` for Google APIs |
| Cloud Backend | **Apps Script Bridge + Google Sheets API v4** | Zero-tap Apps Script Web App (`doPost`) + optional GIS OAuth (`spreadsheets`) |
| Quality Tooling | **Vitest 5**, **Oxlint**, **Playwright** | Unit & component suite, 0-warning lint, 16-scenario mobile & desktop E2E suite |

### Repository Layout

```text
meridian-budget-pwa/
├── .agents/skills/                   # Workspace runbooks (security-sentinel, meridian-qa-verify, release-handoff, parser-tdd)
├── .github/workflows/                # SHA-pinned CI, Security Sentinel & GitHub Pages pipelines + Dependabot
├── docs/
│   ├── ACCOUNTS_GUIDE.md             # Modeling bank accounts, credit cards, sinking funds & salary
│   ├── BANK_IMPORT_GUIDE.md          # SG bank PDF/CSV import, Clean CSV & privacy guide
│   ├── IBKR_IMPORT_GUIDE.md          # Beginner IBKR CSV download, format choice & upload guide
│   ├── EXECUTION_PLAN.md             # Staged engineering & v2 execution blueprint
│   ├── EXECUTION_LOG.md              # Staged build execution & verification ledger
│   ├── QA_REPORT.md                  # Verification matrix, E2E checks & defect triage log
│   ├── ROADMAP.md                    # Prioritized v2 backlog (Tracks F0–F6) & continuation prompts
│   └── SHEETS_SCHEMA.md              # Exact Schema v2/v3 Google Sheets tables & formulas
├── e2e/run_qa.py                     # Playwright automated mobile & desktop E2E suite (16 scenarios)
├── public/                           # Favicon & iOS/Android PWA icons (180, 192, 512)
├── scripts/
│   ├── meridian-apps-script-bridge.gs # Copy-paste private Google Apps Script Web App bridge
│   └── security-check.mjs            # Zero-dependency CVE/KEV/PQC/CI security checker
├── src/
│   ├── components/                   # UI tabs, Sankey & Bill Calendar cards, modals, importers & PIN lock
│   ├── security/                     # AES-GCM crypto, PIN lock, passkey PRF, sanitization & validation
│   ├── services/                     # Apps Script Bridge, Google OAuth, Sheets v4, cashflowInsights, parsers & Sheet Doctor
│   ├── store/financeStore.tsx        # Application state, persistence queue, auto-sync & snapshot orchestration
│   ├── styles/                       # Dark/light Vanilla CSS design system
│   ├── types/finance.ts              # Core TypeScript domain types
│   └── utils/calculations.ts         # 50/30/20 math, FX/cost-basis holdings, net worth & UTC date math
├── index.html                        # iOS PWA meta tags & Content-Security-Policy
├── vercel.json                       # Static hosting OWASP HTTP security headers (CSP, HSTS, COOP)
└── vite.config.ts                    # Vite + Workbox PWA manifest & NetworkOnly API rules
```

---

## Quick Local Commands

Run these from the project root (`meridian-budget-pwa/`):

```bash
# 1. Install dependencies
npm ci

# 2. Start local dev server (http://localhost:5173)
npm run dev

# 3. Run TypeScript checks, linter, unit tests & automated security scan
npm run typecheck
npm run lint
npm test
npm run security:check -- --strict

# 4. Build production PWA bundle into dist/
npm run build

# 5. Run the Playwright E2E suite against the built preview
#    (In terminal 1): npx vite preview --host 127.0.0.1 --port 4173 --strictPort
#    (In terminal 2): python3 -u e2e/run_qa.py
```

---

## Documentation

- [SETUP.md](./SETUP.md) — **Start here:** 2-minute any-Gmail `sheets.new` Apps Script Bridge quickstart, iPhone install, and optional self-hosted OAuth guide
- [AGENTS.md](./AGENTS.md) — Cross-harness contributor guide (SHA-256 Git notes, verification gates, security invariants)
- [docs/ROADMAP.md](./docs/ROADMAP.md) — Prioritized v2 backlog (`Tracks F0–F6`) & ready-to-paste continuation prompts
- [docs/ACCOUNTS_GUIDE.md](./docs/ACCOUNTS_GUIDE.md) — How to model bank accounts, credit cards, savings buckets, and travel/event spend
- [docs/BANK_IMPORT_GUIDE.md](./docs/BANK_IMPORT_GUIDE.md) — Importing Singapore bank/credit card PDFs and CSVs, exporting clean CSVs, and privacy protections
- [docs/IBKR_IMPORT_GUIDE.md](./docs/IBKR_IMPORT_GUIDE.md) — Which IBKR CSV statement to download (**YTD** vs Daily vs Transaction History) and how to import holdings
- [SECURITY.md](./SECURITY.md) — Threat model, OWASP defenses, CSP/HTTP headers, AES-256-GCM vault cryptography, 2026 PQC CBOM, and dependency audit
- [docs/SHEETS_SCHEMA.md](./docs/SHEETS_SCHEMA.md) — Exact Google Sheets Schema v2/v3 column tables and `GOOGLEFINANCE` / `SUMIFS` formulas
- [docs/QA_REPORT.md](./docs/QA_REPORT.md) — Build, lint, unit test, audit, Playwright E2E, and visual mobile QA report
- [docs/EXECUTION_LOG.md](./docs/EXECUTION_LOG.md) — Staged build execution & verification ledger
- [LICENSE](./LICENSE) — MIT License
