# Meridian — Personal Finance & Portfolio PWA

Zero-cost, private, dark/light-mode iOS Progressive Web App backed by your own Google Sheet (`GOOGLEFINANCE` live quotes + SGD 50/30/20 budgeting). Works immediately offline in **Demo Mode** with the **Starter Singapore** template and syncs bi-directionally to Google Sheets once connected.

- **Live PWA:** `https://iazni-sg.github.io/meridian-budget-pwa/`
- **License:** MIT (open & self-hostable)
- **Running Cost:** **\$0/month** (static hosting + your own personal Google Sheet — zero backend server, zero subscriptions)

---

## Try Meridian in 3 Ways (\$0/month)

| Path | Who It’s For | Setup Time | Account Requirements |
| --- | --- | --- | --- |
| **1. Instant Demo / Local-Only Private Mode** | Anyone exploring or using Meridian offline **without Google Sheets API** | **0 sec** | None — start **Local-Only Private Mode** (`Local Vault` pill) with 6-digit PIN + 24-char Recovery Key & JSON/CSV backups |
| **2. Private Apps Script Bridge (`sheets.new`)** *(Recommended)* | **Any Gmail user** who wants live personal sync & iPhone PWA auto-sync | **~2 min** | Any personal `@gmail.com` account — **zero Google Cloud Console**, **zero 100-user Testing cap**, **zero 7-day OAuth expiry**; Meridian auto-bootstraps tabs + live formulas on first connect |
| **3. Self-Hosted Fork + BYO OAuth** | Developers who want direct browser OAuth or custom hosting | **~10 min** | GitHub Pages / Vercel fork + free Google Cloud OAuth Web Client ID (*Testing* mode) |

See **[SETUP.md](./SETUP.md)** for the step-by-step quickstart — including **Using Meridian Without Google Sheets API** and importing the synthetic 12-tab starter test workbook in [`fixtures/starter-workbook/`](./fixtures/starter-workbook/).

---

## Screenshots (iPhone, Safari → Add to Home Screen)

> All screenshots show built-in **Demo Mode** sample data, not real accounts. Tabs map 1:1 to the bottom navigation bar.

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/1-login.png" alt="Vault lock screen with PIN keypad and Forgot PIN recovery" width="240"><br><b>1. Vault Lock</b></td>
    <td align="center" width="33%"><img src="docs/screenshots/2-overview.png" alt="Budget Overview tab with Quick UI Switcher and Cashflow/Goals toggle" width="240"><br><b>2. Overview</b></td>
    <td align="center" width="33%"><img src="docs/screenshots/3-activity.png" alt="Activity tab with search, filters and transactions" width="240"><br><b>3. Activity</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/4-recurring.png" alt="Recurring bills and 30/60/90-day bill calendar" width="240"><br><b>4. Recurring</b></td>
    <td align="center"><img src="docs/screenshots/5-invest.png" alt="Investments tab with holdings and sparklines" width="240"><br><b>5. Invest</b></td>
    <td align="center"><img src="docs/screenshots/6-sheets.png" alt="Sheets and Security Vault with 4 sub-tabs" width="240"><br><b>6. Sheets Vault</b></td>
  </tr>
</table>

| # | Screen | What it does |
|---|--------|--------------|
| 1 | **Vault Lock** | Optional **6-digit PIN** (auto-unlocks on the 6th digit; legacy 4–8 digit PINs still unlock), **Face ID / Passkey (WebAuthn PRF)**, and **Forgot PIN?** recovery drawer supporting **24-char Recovery Key reset** (preserves local data) or **Reset Local Vault & Re-Sync**. Local cache & snapshots stay encrypted with **AES-256-GCM** (PBKDF2-SHA256, 600,000 iterations). |
| 2 | **Overview** | TopBar **Quick UI Switcher**, sticky **+ Add** pill on mobile, **Cashflow \| Goals & Debt** sub-view toggle, **Net Worth**, **Safe-to-Spend** (`S$/day` + unpaid bills), **50/30/20 \| Flex Mode** toggle, **Rollover** carry-in pills, **Cashflow Sankey**, **Spending Pace SVG** + **Age of Money**, **Emergency Fund Runway**, **Goals & Sinking Funds**, and **Debt Snowball vs. Avalanche** simulator. |
| 3 | **Activity** | Every transaction for the selected month with search, type chips (`All` / `Expense` / `Income` / `Savings`), `All` / `Manual` / `Imported` source filters, subcategories, and per-row **Edit**, **Dup**, **Split**, and **Del**. Includes the local **SG Bank PDF/CSV Importer**. |
| 4 | **Recurring** | Bills, subscriptions, savings DCA, and **recurring income** (Salary), plus **30/60/90-Day Bill Calendar** with SVG cash runway chart, low-balance alert threshold line, daily bill timeline, RFC-5545 **`.ics` export**, and one-tap **Log & Advance**. |
| 5 | **Invest** | Portfolio value in SGD, today's P&L, unrealized return, and dividends; **Emerald/Coral** interactive performance chart across 9 ranges with `GOOGLEFINANCE` benchmarks; **Holdings** with 30-day sparklines and **Ledger** of trades. Includes the **IBKR CSV Importer**. |
| 6 | **Sheets Vault** | Organized into **4 sub-tabs (`Sync` \| `Backup` \| `Security` \| `Display`)** with smart cross-tab search: Apps Script Bridge auto-bootstrap, optional OAuth, Drive Statement Folder, Sheet Doctor, 15 JSON Snapshots, **Change PIN + Recovery Key**, Appearance/Density/Budget Mode/**Full \| Simple** UI preset, and **No Google Sheets API** guide. |

---

## Key Features

- **Overview, Safe-to-Spend, Sankey, Spending Pace & Age of Money (Tracks F1 & F3):**
  - Hero **Net Worth** (`Cash & Savings + Investments - Debt/Credit Cards`) with segmented `%` bar and Last Month / YTD deltas.
  - Monthly **Cashflow** strip with embedded **Safe-to-Spend** (`Income - Spent - Saved - Unpaid Due Bills` + `S$/day` allowance and expandable unpaid bills).
  - Toggleable **50 / 30 / 20** vs. **Flex Mode** (`Fixed Bills`, `Non-Monthly / Sinking`, `Flexible Spend`, `Savings & Investing`) inline on Overview, in the **Quick UI Switcher**, or in **Sheets → Display** (`Settings` synced).
  - Per-category **Rollover unused cap** flag carrying unspent allowance forward safely (starting from earliest transaction month only).
  - Interactive **Cashflow Sankey** (`Income → Needs / Wants / Savings / Remaining`) and **Spending Pace SVG** (daily cumulative expenses vs. pro-rata budget ceiling) paired with FIFO **Age of Money** (`days`).
  - **Quick UI Switcher** modal in the TopBar for instant **Auto / Dark / Light**, **Standard / Compact**, **50/30/20 / Flex**, **Full / Simple** complexity preset (hides Sankey & Spending Pace in Simple mode), **Stealth Mode**, **Reorder Cards**, and the **No Google Sheets API** guide.
- **Goals, Sinking Funds & Debt Payoff Planner (Track F2):**
  - **Emergency Fund Runway** calculated from liquid `Cash` + `Savings` accounts and average completed-month `Needs` burn (falling back to budgets/recurring).
  - **Goals & Sinking Funds** CRUD with monthly pacing badges (`On Track`, `Behind`, `Funded`) and **Spend** drawdown logging (`Excluded` `Expense` txn tagged `goal-drawdown:<id>` so operating spend is never distorted).
  - **Debt Snowball vs. Avalanche Simulator** (600-month cap, negative-amortization guard, extra monthly payment slider, total interest & Avalanche savings comparison).
- **Activity, Quick Add & SG Bank PDF/CSV Importer:**
  - Keyword search, type chips, category + subcategory catalog, `All | Manual | Imported` source filters, split transactions, duplicate, and edit/delete.
  - Local **SG Bank PDF & CSV Importer** via `pdfjs-dist` Web Worker for **UOB Bank Account PDFs**, **UOB Credit Card PDFs**, **Check-MCC CSVs**, **DBS & OCBC native CSVs**, and **DBS/OCBC Beta PDFs** — with password unlock, OWASP-safe **Clean CSV** & **Mass Export**, PII scrubbing, automatic `Transfer` exclusion, **Recurring Schedule Sync & Overlap Check**, **4-Bucket Human Confirmation Diff**, `Pre-Bank Import` snapshot, and auto-sync.
- **Recurring Bills, Income & 30/60/90-Day Bill Calendar:**
  - Monthly normalized totals across `Weekly`, `Biweekly`, `Monthly`, `Quarterly`, and `Yearly` schedules (`Expense`, `Savings`, and `Income`).
  - **30/60/90-Day Bill Calendar** forecasting cash runway with configurable low-balance alert threshold, dashed Coral threshold line & breach banner, bill/income names per day, inactive-schedule empty state, and one-tap RFC-5545 **`.ics` calendar export**.
  - 1-tap **Log & Advance** with UTC month-end clamping plus deduplicated recurring-payment suggestions from imported bank statements.
- **Yahoo Finance-Style Investments + IBKR CSV Importer:**
  - SGD portfolio summary across 6 currencies (`SGD`, `USD`, `GBP`, `HKD`, `EUR`, `CNH`) with live `GOOGLEFINANCE("CURRENCY:...")` FX conversion inside Google Sheets.
  - Multi-file **IBKR CSV Importer** (*Smart Merge* for YTD Activity Statements + Transaction History dividend backfills, cross-currency dedup, exchange translation, **4-Bucket Human Confirmation Diff**, PII discard, and `Pre-IBKR Import` snapshot).
  - **Emerald/Coral** interactive performance chart across 9 ranges and 4 `LON:` benchmarks via hidden `Price_History` tab over Sheets API v4. Optional Twelve Data / EODHD backfill keys stay strictly in RAM.
- **3-Path PIN Recovery, Vault Sub-Tabs & No-API Local-Only Private Mode:**
  - **Path 1 — Change PIN** inside `Sheets → Security` (verifies current PIN, re-encrypts vault/snapshots/bridge/OAuth cache, rotates Recovery Key).
  - **Path 2 — One-Time 24-Char Recovery Key** (CSPRNG alphabet, PBKDF2-600k + AES-256-GCM wrapped PIN) generated on setup/rotation and accepted in Lock Screen **Forgot PIN?** to reset your PIN **without losing local vault data**.
  - **Path 3 — Reset Local Vault & Re-Sync** from the Lock Screen (two-step confirmation wipes local device cache so you can re-sync cleanly from Google Sheets or import a JSON backup).
  - **No Google API? Guide Modal** (`#modal-no-api-guide`) + 1-tap **Start Local-Only Private Mode** (`Local Vault` pill) for offline encrypted budgeting with JSON/CSV backups.
- **Singapore Wealth, Multi-Currency Cash & Household Insights (Track F4):**
  - Dedicated **CPF OA / SA / MA / RA & SRS** account kinds kept strictly separate from liquid cashflow and Emergency Fund Runway, displayed with a violet Net Worth segment, 2026 CPF contribution split estimator (`S$8,000`/mo OW ceiling), and Singapore tax-relief progress tracker (SRS, RSTU, overall cap).
  - Native **USD / GBP / EUR / HKD / CNH** `Cash` & `Savings` account balances converted automatically via live `CURRENCY:*SGD` rates (including `CURRENCY:EURSGD` in `Price_History`).
  - **Custom `EXCHANGE:TICKER` Benchmarks** (up to 6, synced via `Settings` key `custom_benchmarks`) and a 12-month **Dividend Calendar & Yield-on-Cost** heatmap derived from `Investment_Txns`.
  - Optional **`Owner` / `Member`** tag filter synced across **Overview**, **Activity**, **Quick Add**, and **Accounts** (`Transactions!N`, `Accounts!J`) for shared household spreadsheets.
  - **Offline Merge Conflict Resolution Banner** with deterministic workbook fingerprinting, remote-divergence pause before overwriting, `Smart Merge (Recommended)` / `Keep Local` / `Use Sheet` actions, automatic `Pre-Conflict` rollback snapshots, and a **Simulate Conflict Test** button inside **Sheets → Backup**.
- **Sheets Vault, Auto-Bootstrap, Sheet Doctor & 12-Tab Synthetic Starter Workbook:**
  - **Blank `sheets.new` Auto-Bootstrap** via private Apps Script Bridge creates all core tabs + live `SUMIFS` / `GOOGLEFINANCE` formulas and optional v3 tabs (`Settings`, `NetWorth_Log`, hidden `Price_History`, `Goals`) via `repairWorkbook`, plus **Reset Connected Sheet via Bridge**.
  - **Backward-compatible Schema v3:** Optional `Budgets!G:H` (`Rollover`, `FlexGroup`), `Goals` tab (`A1:K`), `Transactions!M:N` (`Subcategory`, `Owner`), and `Accounts!H:J` (`Currency`, `NativeBalance`, `Owner`); legacy v1/v2 sheets keep a **`100/100`** Sheet Doctor health score.
  - **Repo Starter Test Workbook:** [`fixtures/starter-workbook/`](./fixtures/starter-workbook/) ships a 100% synthetic 12-tab `.xlsx` (live `<f>` formulas), `.json` backup, and 12 OWASP-sanitized CSVs (including CPF/SRS, Wise USD, and household `owner` tags) generated cleanly via `npm run fixtures:starter`.
- **OWASP Security & Automated Security Sentinel:**
  - **PBKDF2-HMAC-SHA256 (600,000 iterations) + AES-256-GCM** local vault encryption, auto-lock inactivity timer, exponential-backoff lockout, and WebAuthn PRF Face ID / Passkey unlock.
  - Automated CI & weekly **Security Sentinel** (`npm run security:check -- --strict`) checking `npm audit`, live **OSV.dev**, **CISA KEV** (refined NPM-ecosystem matcher), **Node 24 LTS**, **2026 PQC CBOM**, SHA-pinned GitHub Actions, HSTS/CSP headers, and leaked secrets.

---

## Tech Stack & Architecture

| Layer | Technology | Notes |
| --- | --- | --- |
| Build & Bundler | **Vite 8** (`vite` 8.4) | Static output (`base: './'`) compatible with GitHub Pages & Vercel |
| UI Framework | **React 19** (`react` 19.3) | Single-store context (`src/store/financeStore.tsx`) with 5-tab mobile-first shell |
| Type System | **TypeScript 7** (`~7.0.2`) | Project references (`npm run typecheck` runs `tsc -b --noEmit`) |
| PDF Extraction | **`pdfjs-dist`** | Bundled Web Worker PDF text extraction (`worker-src 'self' blob:`) running 100% locally |
| Styling | **Pure Vanilla CSS** | Obsidian/slate + daylight light tokens (`tokens.css`, `global.css`, `budget.css`, `wealth.css`), iOS safe-area insets, 44px tap targets |
| Cryptography | **Web Crypto API** | Native `crypto.subtle` PBKDF2-HMAC-SHA256 + AES-256-GCM (`src/security/crypto.ts`, `pinLock.ts`) |
| PWA & Offline | **`vite-plugin-pwa`** | Auto-update Service Worker (`clientsClaim`, `skipWaiting`), `standalone` manifest, Workbox `NetworkOnly` for Google APIs |
| Cloud Backend | **Apps Script Bridge + Google Sheets API v4** | Optional — works 100% offline in Local-Only Private Mode or syncs via Apps Script / GIS OAuth |
| Quality Tooling | **Vitest 5**, **Oxlint**, **Playwright** | **18 test files / 183 tests**, 0-warning lint, **18-scenario** mobile & desktop E2E suite |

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
│   └── SHEETS_SCHEMA.md              # Exact 12-tab Schema v2/v3 Google Sheets tables & formulas
├── e2e/run_qa.py                     # Playwright automated mobile & desktop E2E suite (18 scenarios)
├── fixtures/starter-workbook/        # Synthetic 12-tab .xlsx, .json, 12 csv/*.csv & README (zero PII)
├── public/                           # Favicon & iOS/Android PWA icons (180, 192, 512)
├── scripts/
│   ├── generate-starter-sheet.mjs    # Zero-dep Vite SSR + node:zlib generator for starter workbook fixtures
│   ├── meridian-apps-script-bridge.gs # Copy-paste private Google Apps Script Web App bridge
│   └── security-check.mjs            # Zero-dependency CVE/KEV/PQC/CI security checker
├── src/
│   ├── components/                   # Tabs, Sankey, SpendingPace, GoalsDebt, Bill Calendar, QuickUiSwitcher, NoApiGuideModal
│   ├── security/                     # AES-GCM crypto, PIN lock + Recovery Key, passkey PRF, sanitization & validation
│   ├── services/                     # Apps Script Bridge, Sheets v4, goalsAndDebt, budgetModes, cashflowInsights, parsers, Doctor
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

# 3. Regenerate synthetic 12-tab starter test workbook (.xlsx, .json, 12 CSVs)
npm run fixtures:starter

# 4. Run TypeScript checks, linter, unit tests & automated security scan
npm run typecheck
npm run lint
npm test
npm run security:check -- --strict

# 5. Build production PWA bundle into dist/
npm run build

# 6. Run the Playwright E2E suite against the built preview
#    (In terminal 1): npx vite preview --host 127.0.0.1 --port 4173 --strictPort
#    (In terminal 2): python3 -u e2e/run_qa.py
```

---

## Documentation

- [SETUP.md](./SETUP.md) — **Start here:** Local-Only No-API Mode, 2-minute any-Gmail `sheets.new` Apps Script Bridge quickstart, iPhone install, starter `.xlsx`/`.json` import, and optional self-hosted OAuth guide
- [fixtures/starter-workbook/README.md](./fixtures/starter-workbook/README.md) — How to load the synthetic 12-tab test workbook into Google Sheets or Meridian
- [AGENTS.md](./AGENTS.md) — Cross-harness contributor guide (SHA-256 Git notes, verification gates, security invariants)
- [docs/ROADMAP.md](./docs/ROADMAP.md) — Prioritized v2 backlog (`Tracks F0–F6`, F0–F3 complete) & ready-to-paste Track F4 prompt
- [docs/ACCOUNTS_GUIDE.md](./docs/ACCOUNTS_GUIDE.md) — How to model bank accounts, credit cards, savings buckets, and travel/event spend
- [docs/BANK_IMPORT_GUIDE.md](./docs/BANK_IMPORT_GUIDE.md) — Importing Singapore bank/credit card PDFs and CSVs, exporting clean CSVs, and privacy protections
- [docs/IBKR_IMPORT_GUIDE.md](./docs/IBKR_IMPORT_GUIDE.md) — Which IBKR CSV statement to download (**YTD** vs Daily vs Transaction History) and how to import holdings
- [SECURITY.md](./SECURITY.md) — Threat model, OWASP defenses, CSP/HTTP headers, AES-256-GCM vault cryptography, 2026 PQC CBOM, and dependency audit
- [docs/SHEETS_SCHEMA.md](./docs/SHEETS_SCHEMA.md) — Exact 12-tab Google Sheets Schema v2/v3 column tables and `GOOGLEFINANCE` / `SUMIFS` formulas
- [docs/QA_REPORT.md](./docs/QA_REPORT.md) — Build, lint, unit test, audit, Playwright E2E, and visual mobile QA report
- [docs/EXECUTION_LOG.md](./docs/EXECUTION_LOG.md) — Staged build execution & verification ledger
- [LICENSE](./LICENSE) — MIT License
