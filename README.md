# Meridian — Personal Finance & Portfolio PWA

Zero-cost, private, dark-mode iOS Progressive Web App backed by your own Google Sheet (`GOOGLEFINANCE` live quotes + SGD 50/30/20 budgeting). Works immediately offline in **Demo Mode** with the **Starter Singapore** template and syncs bi-directionally to Google Sheets once connected.

- **Live Hosting Target:** `https://iazni-sg.github.io/meridian-budget-pwa/`
- **Owner / Target Account:** `iazni-sg`
- **Running Cost:** **\$0/month** (static hosting on GitHub Pages or Vercel + your own personal Google Sheet + free Google Cloud OAuth in Testing mode)

---

## Screenshots (iPhone, Safari → Add to Home Screen)

> All screenshots show built-in **Demo Mode** sample data, not real accounts. Tabs map 1:1 to the bottom navigation bar.

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/1-login.png" alt="Vault lock screen with PIN keypad" width="240"><br><b>1. Vault Lock</b></td>
    <td align="center" width="33%"><img src="docs/screenshots/2-overview.png" alt="Budget Overview tab with net worth and 50/30/20" width="240"><br><b>2. Overview</b></td>
    <td align="center" width="33%"><img src="docs/screenshots/3-activity.png" alt="Activity tab with search, filters and transactions" width="240"><br><b>3. Activity</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/4-recurring.png" alt="Recurring payments tab" width="240"><br><b>4. Recurring</b></td>
    <td align="center"><img src="docs/screenshots/5-invest.png" alt="Investments tab with holdings and sparklines" width="240"><br><b>5. Invest</b></td>
    <td align="center"><img src="docs/screenshots/6-sheets.png" alt="Sheets and Security Vault tab" width="240"><br><b>6. Sheets</b></td>
  </tr>
</table>

| # | Screen | What it does |
|---|--------|--------------|
| 1 | **Vault Lock** | Optional 4–8 digit PIN gate. Your local data is encrypted with AES-256-GCM (PBKDF2-derived key); **Emergency Wipe Local Cache** erases everything stored on the device. |
| 2 | **Overview** | Month picker, **Net Worth** (cash & savings + investments − liabilities), monthly **Cashflow** (income, spent, saved, savings rate, unallocated), and **50 / 30 / 20** Needs/Wants/Savings progress bars. The header has fullscreen, stealth (hide amounts), sync and lock buttons; the floating **+** adds an entry from any tab. |
| 3 | **Activity** | Every transaction for the selected month with search, type chips (All / Expense / Income / Savings) and category filter, plus per-row **Edit**, **Dup**, **Split** and **Del**. The bank PDF/CSV importer lives here. |
| 4 | **Recurring** | Bills, subscriptions and DCA commitments with a monthly committed total, upcoming-in-7-days count, annualized cost, next-due badges, and one-tap **Log & Advance** that records the payment and rolls the due date forward. |
| 5 | **Invest** | Portfolio value in SGD, today's P&L, unrealized return and dividends; **Emerald/Coral** interactive performance chart across 9 ranges with `GOOGLEFINANCE` benchmarks; **Holdings** with 30-day sparklines and **Ledger** of trades. The IBKR CSV importer lives here. |
| 6 | **Sheets** | **Seamless Zero-Tap Sync (Private Google Apps Script Bridge)**, optional standard OAuth sign-in, paste/switch your Google Sheet link, copy link, Drive Version History, Sheet Doctor, snapshots, schema upgrade, and AES-256-GCM vault settings. |

---

## Key Features

- **Overview & Net Worth:**
  - Hero Net Worth (`Cash & Savings + Investments - Debt/Credit Cards`) across linked accounts (`Cash`, `Savings`, `Debt`, `CreditCard`).
  - Monthly Cashflow strip (`Income`, `Expenses`, `Savings`, `Net Cashflow`, and `Savings Rate %`).
  - **50/30/20 Allocation** tracking across `Needs` (50%), `Wants` (30%), and `Savings` (20%) with progress bars and status alerts.
  - **Stealth Mode** privacy blur (`Eye` / `EyeOff` toggle) masking all monetary figures on screen with a single tap.
  - Month Picker (`Previous` / `Next` month) and full CRUD on custom budget categories (preloaded with *HDB / Rent*, *Groceries*, *MRT & Transport*, *Utilities & Telco*, *Motorcycle Servicing & Repair*, *Hawker & Dining*, *Holiday Trips*, *Shopping & Lifestyle*, *Subscriptions*, *Emergency Fund*, *ETF Investing*) and linked accounts.
- **Activity, Quick Add & SG Bank PDF/CSV Importer:**
  - Instant keyword search (note & category) plus `All` / `Expense` / `Income` / `Savings` / `Transfers` type and category filters.
  - Built-in **SG Bank PDF & CSV Importer** running 100% locally via `pdfjs-dist` for **UOB Bank Account PDFs**, **UOB Credit Card PDFs**, **Check-MCC CSVs**, **DBS & OCBC native CSVs**, and **DBS/OCBC Beta PDFs** — with encrypted PDF password unlock, running-balance reconciliation, OWASP-safe **Download Clean CSV** export, PII scrubbing, automatic `Transfer` exclusion from 50/30/20 totals, **Recurring Schedule Sync & Overlap Check**, **Human Confirmation Diff**, `Pre-Bank Import` snapshot, and automatic Google Sheets sync.
  - Split transactions across multiple categories with a live remaining SGD balance indicator.
  - 1-tap transaction duplicate, full edit/delete, and global floating `+` Quick Add modal.
- **Recurring Bills:**
  - Monthly normalized committed total across `Weekly`, `Biweekly`, `Monthly`, `Quarterly`, and `Yearly` schedules.
  - Upcoming due alerts (`Due today`, `Due in Xd`, `Overdue`), pause/resume toggles, and full CRUD.
  - 1-tap **Log & Advance** — records the payment into `Transactions` and advances `NextDueDate` cleanly in UTC, including end-of-month clamping (e.g., `2026-01-31` → `2026-02-28`).
- **Yahoo Finance-Style Investments + IBKR CSV Importer:**
  - SGD portfolio summary (`Total Value`, `Day P&L`, `Total Return`, and `Dividends`) across 6 currencies (`SGD`, `USD`, `GBP`, `HKD`, `EUR`, `CNH`).
  - Live multi-currency FX conversion powered by `GOOGLEFINANCE("CURRENCY:...")` in Google Sheets (with deterministic offline fallback in Demo Mode and automatic `CNH` → `CNY` lookup).
  - Built-in **IBKR CSV Importer** supporting Activity Statements (**YTD** recommended, **Daily**, **Monthly**, **Annual**) and custom-date **Transaction History** dividend backfills, translating exchanges (`LSEETF` → `LON:`, `SEHK` → `HKG:`, `BATS:`, `NASDAQ:`, `NYSE:`), displaying a **4-Bucket Human Confirmation Diff** (`Added`, `Edited`, `Removed`, `Skipped`), discarding PII, deduplicating dividends, creating an automatic `Pre-IBKR Import` snapshot, and optionally auto-syncing to Sheets.
  - 30-day SVG sparklines per holding (`NYSE:VOO`, `NASDAQ:NVDA`, `SGX:D05`, `SGX:ES3`, `LON:CSPX`, plus any custom `EXCHANGE:TICKER`).
  - Tap-a-ticker detail modal featuring a **52-Week Range Bar**, `P/E Ratio`, `Market Cap`, FX rate, weighted-average cost basis, trade history, and full `BUY` / `SELL` / `DIVIDEND` ledger CRUD.
- **Latest upgrades (Stages 1–6 + Track B + Seamless Sync):**
  - **Seamless Zero-Tap Sync (Apps Script Bridge):** Pair a private 2-minute Google Apps Script Web App (`scripts/meridian-apps-script-bridge.gs`, protected by a 256-bit shared secret encrypted inside your AES-256-GCM PIN / Face ID vault) to sync both **Google Sheets** and your linked **Drive Statement Folder** automatically on unlock — zero tap prompts, no 1-hour OAuth timeout, no 7-day Testing expiration, `$0/month`. Standard OAuth also keeps a short-lived (~55 min) encrypted vault cache when PIN lock is enabled.
  - **SG Bank Recurring Sync & Overlap Merging:** Every SG Bank & Credit Card PDF/CSV upload reconciles active recurring schedules, advances `nextDueDate` monotonically without double-advancing, upgrades matching manual / *"Log & Advance"* entries in-place (strictly 1 clean transaction, zero duplicates), offers opt-in amount drift baseline updates, and surfaces deduplicated new recurring patterns across historical + uploaded statements (IBKR CSVs excluded).
  - **Vault:** 6-digit PIN with auto-unlock on the 6th digit (legacy 4–8 digit PINs still unlock; migrate in Sheets tab), **Face ID / Passkey (WebAuthn PRF)** with smart **auto-prompt on launch & foreground resume** (plus toggle & calm iOS fallback), auto/dark/light theme, and compact density.
  - **Overview:** net-worth mix bar with last-month / YTD change (green/red), cashflow bars, recurring income (salary) support and editable accounts.
  - **Activity & Recurring:** mobile-fit bank importer, mass clean-CSV export, Check-MCC link, and deduplicated recurring-payment suggestions from imported statements (review, edit, confirm).
  - **Invest:** multi-file IBKR *Smart Merge* (YTD + Transaction History without conflicts), **Emerald/Coral** interactive performance chart (`#00C896` positive / `#F43F5E` negative in Dark mode; `#047857` / `#BE123C` in Light mode across 1W–All, Value / P&L / Return %), SGD / USD / GBP display currency and CSPX / CNDX / VWRA / VALU benchmarks (VALU only from 18 Aug 2026). Benchmarks & quotes run via `=GOOGLEFINANCE(...)` inside the hidden `Price_History` tab over your existing **Google Sheets API** scope (no extra Google Cloud APIs needed); optional Twelve Data / EODHD backfill (API key is never stored). Yahoo Finance has no official API, so quotes come from `GOOGLEFINANCE`.
  - **Google Drive Statement Folder (Track B):** link any Google Drive folder by its immutable Folder ID (survives folder renames and moves) with opt-in incremental `drive.readonly` (or zero-prompt scanning via the Apps Script Bridge) + 15-min foreground auto-check on unlock/resume, an **Overview** new-statements banner, and 1-tap preloading straight into the **SG Bank** and **IBKR** confirmation modals.
- **Sheets Vault, Schema v2, Sheet Doctor & Version Control:**
  - Paste any Google Sheet URL (`https://docs.google.com/spreadsheets/d/...`) to switch workbooks, plus a **Saved Sheet Switcher** for jumping between spreadsheets.
  - 1-click **Create / Reset Sheet** and non-destructive **Upgrade Sheet to Schema v2** building all **8 tabs** (`Transactions!A1:L`, `Budgets`, `Recurring`, `Investment_Txns`, `Holdings`, `Accounts`, `Merchant_Rules`, `Import_Log`) while remaining backward-compatible with v1 6-tab sheets.
  - Direct **Drive Version History** link for native Google Drive point-in-time recovery.
  - **Sheet Doctor** health scanner (0–100 score) that detects missing tabs, invalid headers, `#REF!` / `#N/A` / `#ERROR!` cells, duplicate IDs, and malformed dates or tickers — then automatically saves a pre-repair snapshot and either repairs in place or clones salvaged rows into a clean new sheet.
  - Up to **15 local JSON Snapshots**, full workbook JSON backup import/export, and OWASP-safe CSV exports for every worksheet tab.
- **OWASP Security & Automated Security Sentinel:**
  - Optional 4–8 digit numeric PIN Lock encrypting both `localStorage` vault data and snapshots using **PBKDF2-SHA256 (600,000 iterations) + AES-256-GCM** with auto-lock inactivity timeout and exponential-backoff brute-force lockout.
  - Automated weekly & CI **Security Sentinel** (`npm run security:check`) checking `npm audit`, live **OSV.dev**, **CISA KEV**, **Node 24 LTS** status, **2026 PQC CBOM**, SHA-pinned GitHub Actions, HSTS/CSP headers, and leaked secrets, plus weekly **Dependabot** updates.
  - Memory-only Google OAuth tokens (optionally cached within their ~55-min lifetime only inside the AES-256-GCM PIN vault).
  - Strict spreadsheet/CSV formula-injection sanitization and URL/input allowlisting.

---

## Tech Stack & Architecture

| Layer | Technology | Notes |
| --- | --- | --- |
| Build & Bundler | **Vite 8** (`vite` 8.4) | Static output (`base: './'`) compatible with GitHub Pages & Vercel |
| UI Framework | **React 19** (`react` 19.3) | Single-store context (`src/store/financeStore.tsx`) with 5-tab mobile-first shell |
| Type System | **TypeScript 7** (`~7.0.2`) | Strict browser `tsconfig.app.json` + Node/build `tsconfig.node.json` |
| PDF Extraction | **`pdfjs-dist`** | Bundled Web Worker PDF text extraction (`worker-src 'self' blob:`) running 100% locally |
| Styling | **Pure Vanilla CSS** | Obsidian/slate design tokens (`tokens.css`, `global.css`, `budget.css`, `wealth.css`), iOS safe-area insets, 44px tap targets |
| Cryptography | **Web Crypto API** | Native `crypto.subtle` PBKDF2-HMAC-SHA256 + AES-256-GCM (`src/security/crypto.ts`) |
| PWA & Offline | **`vite-plugin-pwa`** | Auto-update Service Worker (`clientsClaim`, `skipWaiting`), `standalone` manifest, Workbox `NetworkOnly` for Google APIs |
| Cloud Backend | **Apps Script Bridge + Google Sheets API v4** | Zero-tap Apps Script Web App (`doPost`) + optional GIS OAuth (`spreadsheets`) |
| Quality Tooling | **Vitest 5**, **Oxlint**, **Playwright** | Comprehensive unit suite, zero-warning lint, automated mobile & desktop E2E scenarios |

### Repository Layout

```text
meridian-budget-pwa/
├── .agents/skills/security-sentinel/ # Portable multi-stack Security Sentinel skill (reusable across repos)
├── .github/workflows/                # SHA-pinned CI, Security Sentinel & GitHub Pages pipelines + Dependabot
├── docs/
│   ├── BANK_IMPORT_GUIDE.md          # Non-technical SG bank PDF/CSV import, Clean CSV & privacy guide
│   ├── IBKR_IMPORT_GUIDE.md          # Beginner step-by-step IBKR CSV download, format choice & upload guide
│   ├── QA_REPORT.md                  # Full verification matrix, E2E checks & defect triage log
│   └── SHEETS_SCHEMA.md              # Exact 8-tab Schema v2 Google Sheets tables & formulas
├── e2e/run_qa.py                     # Playwright automated mobile & desktop E2E suite
├── public/                           # Favicon & iOS/Android PWA icons (180, 192, 512)
├── scripts/
│   ├── meridian-apps-script-bridge.gs # Copy-paste private Google Apps Script Web App bridge
│   └── security-check.mjs            # Zero-dependency CVE/KEV/PQC/CI security checker
├── src/
│   ├── components/                   # UI tabs, modals, Bank/IBKR importers, PIN lock screen & sparklines
│   ├── security/                     # AES-GCM crypto, PIN lock, sanitization & URL/input validation
│   ├── services/                     # Google OAuth, Sheets API v4, PDF/CSV bank & IBKR parsers, merchant rules & Sheet Doctor
│   ├── store/financeStore.tsx        # Application state, persistence queue, auto-sync & snapshot orchestration
│   ├── styles/                       # Obsidian/emerald Vanilla CSS design system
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
npm install

# 2. Start local dev server (http://localhost:5173)
npm run dev

# 3. Run TypeScript checks, unit tests, linter & automated security scan
npm run typecheck
npm test
npm run lint
npm run security:check -- --strict

# 4. Build production PWA bundle into dist/
npm run build

# 5. Run the Playwright E2E suite against the built preview
#    (In terminal 1): npx vite preview --host 127.0.0.1 --port 4173
#    (In terminal 2): python3 e2e/run_qa.py
```

---

## Documentation

- [AGENTS.md](./AGENTS.md) — Cross-harness contributor guide (GitHub MCP PR workflow vs. terminal verification gates, SHA-256 repo notes, security invariants)
- [docs/ROADMAP.md](./docs/ROADMAP.md) — Prioritized future updates backlog & ready-to-paste continuation prompts across 5 tracks
- [SETUP.md](./SETUP.md) — Beginner-friendly step-by-step guide to push to GitHub, deploy for \$0, configure Google Cloud OAuth, and install Meridian on your iPhone
- [docs/ACCOUNTS_GUIDE.md](./docs/ACCOUNTS_GUIDE.md) — How to model bank accounts, credit cards, savings buckets, and travel/event spend
- [docs/BANK_IMPORT_GUIDE.md](./docs/BANK_IMPORT_GUIDE.md) — Step-by-step guide to importing Singapore bank/credit card PDFs and CSVs, exporting clean CSVs, transfer exclusion, and privacy protections
- [docs/IBKR_IMPORT_GUIDE.md](./docs/IBKR_IMPORT_GUIDE.md) — Non-technical guide explaining which IBKR CSV statement to download (**YTD** vs Daily vs Transaction History), how to import holdings, and privacy protections
- [SECURITY.md](./SECURITY.md) — Threat model, OWASP defenses, CSP/HTTP headers, AES-256-GCM vault cryptography, 2026 PQC CBOM, and dependency audit
- [.agents/skills/security-sentinel/README.md](./.agents/skills/security-sentinel/README.md) — How to reuse the open-source Security Sentinel Antigravity skill across any GitHub repo
- [docs/SHEETS_SCHEMA.md](./docs/SHEETS_SCHEMA.md) — Exact Google Sheets Schema v2/v3 column tables, input-only sync ranges, and `GOOGLEFINANCE` / `SUMIFS` formulas
- [docs/QA_REPORT.md](./docs/QA_REPORT.md) — Build, lint, unit test, audit, Playwright E2E, and visual mobile QA report with defect triage
- [docs/EXECUTION_LOG.md](./docs/EXECUTION_LOG.md) — Staged build execution & verification ledger
- [AGENT_LOGS.md](./AGENT_LOGS.md) — Multi-agent initial build execution ledger
- [LICENSE](./LICENSE) — MIT License
