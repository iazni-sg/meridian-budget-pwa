# Meridian PWA — Staged Upgrade Execution Plan (Stages 0–6)

> **Purpose:** Machine- and human-resumable engineering plan with strict verification gates, read-only user data protection, and Git checkpoints. Point any future session at [`docs/EXECUTION_LOG.md`](./EXECUTION_LOG.md) to resume cleanly from the exact last completed stage.

---

## Global Rules & Safety Invariants

1. **Repository:** `/home/antigravity/meridian-budget-pwa-sha256` (Git SHA-256 object format, branch `main`, remote `origin`).
2. **Read-Only Reference Workbook:** NEVER mutate the user's shared spreadsheet during development or automated tests. All write/sync tests execute against local Demo Mode or isolated synthetic mocks.
3. **Zero PII Guarantee:** Never commit real personal names, masked/unmasked card/account numbers, raw real statement descriptions, personal balances, or broker account IDs into source files, fixtures, tests, docs, or screenshots.
4. **Security & Cryptography Invariants:**
   - Google OAuth 2.0 access tokens stay strictly in-memory (`src/services/googleAuth.ts`) — never persisted to `localStorage`, `sessionStorage`, or Service Worker caches.
   - Local vault encryption keeps **PBKDF2-SHA256 (600,000 iterations) + AES-256-GCM** while remaining backward-compatible with `210,000`-iteration envelopes and legacy 4–8 digit PINs.
   - Optional WebAuthn PRF Passkey / Face ID unlock wraps a vault key without weakening local AES-256-GCM encryption and retains PIN fallback.
   - OWASP CSV/Sheets formula-injection sanitization applies to every new column and CSV export.
   - Optional external market-data backfill APIs (`api.twelvedata.com`, `eodhd.com`, if configured by user key) require explicit `connect-src` allowlisting in `index.html` & `vercel.json` and `NetworkOnly` Workbox handling in `vite.config.ts`.
5. **Per-Stage Verification Gate (Required before every Git push):**
   - `npx tsc --noEmit` (0 errors)
   - `npx oxlint` (0 warnings, 0 errors)
   - `npx vitest run` (0 failures)
   - `npx vite build` (clean production build)
   - `npm run security:check -- --strict` (exit 0)
   - Playwright E2E + iPhone `390×844` horizontal overflow & overlap checks against `vite preview --host 127.0.0.1 --port 4173`
   - PII audit across modified/added files
   - Append verifiable checkpoint record to [`docs/EXECUTION_LOG.md`](./EXECUTION_LOG.md) before pushing `main`.

---

## Stage 0 Audit Findings (Read-Only Structural Diagnosis)

1. **`GOOGLEFINANCE` Historical Query Behaviour:** `Holdings!Q2:Q15` using `JOIN(",", QUERY(GOOGLEFINANCE(...)))` evaluates and returns 21–22 real closing prices over Sheets API v4 (whereas direct raw `GOOGLEFINANCE` date-range arrays without `JOIN` fail over API). Combining formula-backed `Price_History` columns + static `ManualLog_JSON` auto-logging + optional free API backfill gives resilient multi-range history (`1W`–`All`).
2. **Starter Demo Contamination:** 12 leftover demo transactions (`txn-dec-*`, `txn-nov-*`) + demo `Recurring` items remained alongside 1,106 imported UOB rows, pulling default Overview month to `2026-12` (zero salary rows in that month). Fix: starter-template deletion confirmation checklist + smarter `deriveInitialActiveMonth`.
3. **Broker Savings vs. Transfers:** `rule-transfer-broker` (`INTERACTIVE BROKERS|IBKR|...`) tagged broker transfers as `entryStatus: 'Transfer'`, omitting them from `Monthly Cashflow → Saved` and `Savings 20%`. Fix: mark broker investments as `type: 'Savings', entryStatus: 'Cleared'`, keeping card repayments and own-account transfers as `Transfer`.
4. **Unbudgeted Expense Roll-up Bug:** `computeMonthlySummary` included unbudgeted expenses in `Spent` while dropping them from `50 / 30 / 20` buckets. Fix: roll unmatched `Cleared` expenses into `Wants` and expose `unbudgetedSpentSgd` so buckets reconcile cleanly.
5. **Blank `Budgets` Formula Row:** Guard `Budgets!E:F` formulas with `=IF(B${r}="","",...)` and clear unused trailing formula cells on sync.
6. **IBKR YTD vs. Transaction History Conflict:** Mixing Activity Statement (`USD` dividends + Open Positions) with custom-date Transaction History (`SGD` base-currency dividends + raw historical trades) duplicated dividends across currencies and wiped/doubled shares. Also closed US tickers (`V`, `BABA`, `DIS`, `VTI`) fell back to `NASDAQ:` instead of `NYSE:`/`NYSEARCA:`, causing `#N/A`.
7. **Header Chip Overlap on iPhone:** `src/main.tsx` imported `App.tsx` (loading `budget.css`) before `global.css`, so `.icon-btn { display: inline-flex }` overrode `.top-bar-wide-only { display: none }` on 390px viewports.
8. **Bank Import Modal Width Overflow:** `BankImportModal.tsx` referenced non-existent `.ibkr-upload-zone` & `.sr-only-input` classes and `wealth.css` referenced undefined `--accent-rose`.
9. **Invest Toolbar Crush:** `.investments-toolbar` lacked `flex-wrap: wrap` on narrow viewports.
10. **Manage Accounts Mobile Cramming:** Narrow 390px rows squeezed balance + 2 icon buttons and edited the bottom form without scrolling it into view.

---

## Locked-In Staged Milestones

- **Stage 0 (Checkpoint 0):** Create `docs/EXECUTION_PLAN.md` & `docs/EXECUTION_LOG.md`; record read-only audit findings.
- **Stage 1 (Push 1 — Foundation, Auth, Theme, Density, Auto-Sync, Sticky Date & Search):**
  - Fix CSS cascade in `src/main.tsx` + `.icon-btn.top-bar-wide-only` + `.sheet-pill-inner` flex truncation so header has zero overlap on `375px` / `390px`.
  - Add System `Auto` / `Dark` / `Light` theme (`tokens.css` light variables + OS `prefers-color-scheme` listener + toggle) and `Standard` / `Compact` density mode.
  - Upgrade Vault Lock to fixed **6-digit PIN** with instant auto-unlock on the 6th digit (preserving legacy 4–8 digit unlock + one-time 6-digit migration prompt) + preferred **Face ID / Passkey (WebAuthn PRF)** unlock (`src/security/passkey.ts`).
  - Add silent Google reconnect (`trySilentGoogleSignIn`), dismissible Overview reconnect banner, and debounced background auto-sync (`3s` debounce + flush on tab switch/background + 5-min throttled pull).
  - Add standardized sticky top-right date pill on date-bearing tabs and search inputs across all 5 tabs.
- **Stage 2 (Push 2 — Raised Centre Overview Nav & Customizable Layout):**
  - Move **Overview** to centre position (slot 3 of 5) with a raised circular hero button (`is-hero`), keeping floating `+` clear on `390×844`.
  - Build `LayoutEditorModal.tsx` (drag handles + accessible Up/Down buttons + Hide/Show toggles + Reset to Default) for both tabs and cards, synced locally (`APP_PREFS_KEY`) and to Google Sheets optional `Settings` tab.
- **Stage 3 (Push 3 — Overview Charts, Accounts Fix & Guide, Integrity Fixes, Template Cleanup & Categories/Subcategories):**
  - `NetWorthCard`: coloured segmented `%` bar + **Last Month & YTD** green/red `S$` deltas backed by `NetWorth_Log` checkpoints + imported bank balance/investment history backfill.
  - Monthly Cashflow card: visual bar comparison + **Last Month `S$`** delta.
  - Fix `rule-transfer-broker`, unbudgeted-category 50/30/20 roll-up, `Budgets!E:F` blank guard, and smart `deriveInitialActiveMonth`.
  - Fix `AccountsModal` 390px row layout, scroll-to-edit focus, and add in-app **Accounts Usage Guide** + `docs/ACCOUNTS_GUIDE.md` (bank accounts, credit cards, travel sinking funds, salary pointer).
  - Add `TemplateCleanupModal.tsx` (checklist confirmation on first real add/import + manual trigger in Vault).
  - Add optional `Subcategory` (`Transactions!M`), Singapore category/subcategory catalog (`categoryCatalog.ts`), and `All | Manual | Imported` source filters & badges across tabs.
- **Stage 4 (Push 4 — Bank Importer Mobile Fix, Mass CSV Export, Check-MCC Link & Smart Recurring):**
  - Define `.bank-upload-zone` & `.sr-only-input`, fix `--accent-coral`, make **Choose Bank PDF / CSV Files** CTA prominent, verify zero 390px modal overflow.
  - Add **Mass Export All Clean CSVs** (combined master CSV + multi-file export) and explicit **Check-MCC Bank Statement Parser** external link with guidance.
  - Add **Recurring Income** (`Type: Income | Expense | Savings`, `Recurring!I`) so Salary & side income work in Recurring, plus `recurringDetector.ts` auto-scanning uploaded PDFs/CSVs for deduplicated Recurring suggestions with Edit/Review/Confirm UI.
- **Stage 5 (Push 5 — Invest Toolbar Fix, IBKR Smart Auto-Merge & Interactive Performance Charts):**
  - Fix `.investments-toolbar` wrapping & button sizing on `390px`.
  - Upgrade IBKR importer (`ibkrParser.ts`, `IbkrImportModal.tsx`) for multi-file upload + Smart Auto-Merge (YTD authoritative for Open Positions; Transaction History defaults to multi-year Dividend backfill with ±1-day cross-currency `USD`/`SGD` dedup; Full Trade Ledger mode strips `[IBKR] Snapshot` rows; expanded `NYSE`/`NYSEARCA`/`LON` lookup dictionary; closed 0-share tickers excluded from `Holdings` formulas). Document Yahoo Finance API limitation transparently.
  - Build Hybrid `Price_History` engine (`priceHistory.ts` + Sheets `Price_History` tab + daily live logger + optional Twelve Data/EODHD API backfill + deterministic Demo Mode 5Y series), `portfolioPerformance.ts` (Time-Weighted Return TWR %, Value, P&L, `SGD`/`USD`/`GBP` FX conversion), and interactive `PerformanceChart.tsx` (`1W, MTD, 1M, 3M, YTD, 1Y, 2Y, 5Y, All` + coloured `LON:CSPX`, `LON:CNDX`, `LON:VWRA`, `LON:VALU` benchmarks with `VALU` auto-hidden beyond inception `2026-08-18`) inside both `InvestmentsTab` and `TickerDetailModal`.
- **Stage 6 (Push 6 — Full iOS Visual QA, Retaken Demo Screenshots & Docs Sync):**
  - Expand `e2e/run_qa.py` to test every new workflow at `390×844` (Dark, Light, Compact, Auto-unlock, Layout Editor, Overview charts, Accounts, Bank Import, Recurring suggestions, IBKR merge, Performance charts).
  - Retake clean Demo Mode mobile screenshots into `docs/screenshots/`, visually inspect all 6 PNGs for zero overlap/clipping/PII, update `README.md`, `SECURITY.md`, `docs/SHEETS_SCHEMA.md`, `docs/BANK_IMPORT_GUIDE.md`, `docs/IBKR_IMPORT_GUIDE.md`, `docs/ACCOUNTS_GUIDE.md`, `docs/QA_REPORT.md`, confirm GitHub Actions CI & Pages green, and mark `EXECUTION_LOG.md` `COMPLETE`.

---

## v2 Execution Plan — Track F0 (Multi-User Readiness) + Track F1 (Safe-to-Spend, Cashflow Sankey & 30/60/90-Day Bill Calendar)

### Multi-User Readiness Audit Findings
1. **Pure Zero-Owner Codebase:** `src/` contains zero hardcoded personal emails, real Spreadsheet IDs, or owner OAuth Client IDs.
2. **External Gmail Sign-In Reality (`$0` Tier):** A free Google Cloud OAuth Consent Screen in *Testing* mode limits OAuth tokens to 100 manually added Gmail test users, while Production verification for `spreadsheets` + `drive.readonly` scopes requires paid third-party CASA security assessment. Therefore, Meridian's public tester paths are:
   - **Instant Zero-Login Demo Mode** (`createStarterSingaporeData()`),
   - **2-Minute Private Apps Script Bridge (`sheets.new`)** — works with **any Gmail account** at `$0/month` with zero Google Cloud Console setup, and
   - **Self-Hosted Fork / BYO OAuth Client ID**.
3. **3 Concrete Onboarding Blockers Identified to Fix in Track F0:**
   - Connecting a brand-new blank `sheets.new` workbook (`["Sheet1"]`, missing all `REQUIRED_TABS`) via `configureAppsScriptBridge` pulls empty data instead of auto-bootstrapping the 8 tabs + formulas; `syncWorkbookViaBridge` only ensures `OPTIONAL_V2_TABS` instead of `ALL_WORKBOOK_TABS`; and `createFreshSheet` checks only OAuth (`getValidToken()`), ignoring `bridgeConfigRef.current`.
   - `SheetsVaultTab.tsx` displays a hardcoded origin string in OAuth setup hints instead of dynamic `window.location.origin`.
   - `README.md` and `SETUP.md` read like single-owner repo docs rather than 2-minute public quickstart guides.

### Locked Track F1 Product Specs (`/grill-me` Approved)
- **Zero Google Sheets Schema Changes:** Everything computes client-side from existing `Transactions`, `Budgets`, `Recurring`, and `Accounts`.
- **Safe-to-Spend Formula (PocketGuard Monthly "In My Pocket"):**
  - Active month `Income` − `Spent` − `Saved` − **remaining unpaid active Recurring bills due within that active month** (`dueDate` after reference date or not yet paid in the month's transactions, converted to SGD).
  - Divide remaining disposable Safe-to-Spend by remaining days in the active month (`>= 1`) to surface `S$/day` daily allowance alongside positive/tight status framing.
- **Cashflow Sankey Diagram (`overview-sankey`):** Interactive 3-column SVG flow (`Income` -> `Total Cash` -> `Needs 50%` / `Wants 30%` / `Savings 20%` / `Remaining`) honoring Stealth Mode privacy blur and explicit theme hex colors (`#00C896` Dark / `#047857` Light Emerald, `#F43F5E` / `#BE123C` Coral, `#38BDF8` Sky).
- **30/60/90-Day Bill Calendar (`recurring-calendar`):** Forecasts upcoming `Recurring` inflows/outflows over `30`, `60`, or `90` days starting from current liquid cash balance, renders an interactive SVG balance runway chart with configurable low-balance alert threshold, lists scheduled dates cleanly, and provides a one-tap `.ics` RFC-5545 calendar export (fulfilling Track D2).
- **Overview FAB Clearance (`<=480px`):** Fix mobile padding/layout so `#fab-quick-add` never overlaps `Unallocated Cashflow` on `390×844` screens (resolving Track E1).

### Track F0 + F1 Staged 6-Milestone Blueprint

- [x] **Milestone M1 — Multi-User Bridge Auto-Bootstrap & Dynamic Origin:**
  - Update `syncWorkbookViaBridge` in `src/services/appsScriptBridge.ts` to ensure `ALL_WORKBOOK_TABS` instead of only `OPTIONAL_V2_TABS`.
  - Export `initializeWorkbookViaBridge(cfg, cleanData, settings?)` in `src/services/appsScriptBridge.ts` ensuring `ALL_WORKBOOK_TABS` + optional `Settings` / `NetWorth_Log` / `Price_History` + `Budgets` & `Holdings` formulas via `repairWorkbook`.
  - Update `configureAppsScriptBridge` in `src/store/financeStore.tsx` to detect blank uninitialized sheets missing all `REQUIRED_TABS` and auto-bootstrap them via `initializeWorkbookViaBridge`; update `createFreshSheet` to support Bridge-connected live resets/creations without requiring OAuth.
  - Update `src/components/SheetsVaultTab.tsx` to display dynamic `window.location.origin`, document blank `sheets.new` auto-bootstrap in `#bridge-setup-guide`, and adjust `#btn-create-fresh-sheet` copy when connected via Bridge.
- [x] **Milestone M2 — Pure Engine (`src/services/cashflowInsights.ts`, Strict Red-Green TDD):**
  - [x] **Track F1a (`computeSafeToSpend`):** Shipped conservative active-month Safe-to-Spend (`Income - Spent - Saved - unpaid active Expense & Savings recurring occurrences`, overdue-in-month bills, Weekly/Biweekly projection, `S$/day` allowance, and `comfortable`/`tight`/`overspent`/`closed` states) with unit tests (`src/services/__tests__/cashflowInsights.test.ts`).
  - [x] **Track F1b / F1c remaining exports:** Implement and unit-test `buildCashflowSankeyData`, `buildCashflowForecast`, and `exportRecurringToIcs` (`.ics` uses RFC-5545 escaping only — `sanitizeForSheetCell` would corrupt calendar text; precedent is `csvExport.ts`'s `sanitizeCsvField`).
- [x] **Milestone M3 — Interactive UI Cards, Layout Wiring & Overview FAB Clearance:**
  - [x] **Track F1a UI & Track E1 FAB Clearance:** Embedded `#overview-safe-to-spend` inside `Monthly Cashflow` in `src/components/OverviewTab.tsx` (status badge, `S$/day`, expandable `#btn-toggle-safe-bills` list) and docked `#fab-quick-add` as a sticky `+ Add` pill beside `.sticky-date-pill` at `<=480px` (`src/styles/budget.css`), keeping fixed bottom-right circular FAB above `480px`.
  - [x] **Track F1b / F1c UI remaining:** Add `'overview-sankey'` and `'recurring-calendar'` in `src/services/layoutConfig.ts`; build `<CashflowSankeyCard />` (`#card-overview-sankey`, `#sankey-focus-readout`, Stealth Mode) and `<RecurringCalendarCard />` (`#card-recurring-calendar`, `30d`/`60d`/`90d` toggle, `#input-forecast-threshold`, `#forecast-balance-svg`, daily bill timeline, `#btn-export-recurring-ics`), wired into `OverviewTab.tsx`, `RecurringTab.tsx`, and `src/styles/wealth.css`.
- [x] **Milestone M4 — Tests, Playwright E2E & Mobile Visual Audit:**
  - [x] **Track F1a verified:** Added `src/services/__tests__/cashflowInsights.test.ts` (5 unit tests), updated `e2e/run_qa.py` with 2D FAB non-overlap + Safe-to-Spend + Stealth Mode checks (13/13 passed), and verified `390×844` Dark (`docs/screenshots/2-overview.png`) & Light screenshots.
  - [x] **Remaining F0 + F1b + F1c verification:** Extended `cashflowInsights.test.ts` & `appsScriptBridge.test.ts`, extended `e2e/run_qa.py` for `#card-overview-sankey` (click-to-focus), `#card-recurring-calendar` (`30d`/`60d`/`90d` + threshold + `.ics` download), and Scenario 13 blank `"Sheet1"` Bridge auto-bootstrap + reset; retook `docs/screenshots/2-overview.png`, `4-recurring.png`, & `6-sheets.png`.
- [x] **Milestone M5 — Public Tester Documentation & Logs:**
  - Rewrote `README.md` ("Try Meridian in 3 Ways" quickstart + screenshot tour) and `SETUP.md` (any-Gmail `sheets.new` Apps Script Bridge quickstart first, followed by iPhone install & self-hosted OAuth).
  - Updated `docs/QA_REPORT.md`, `docs/ROADMAP.md`, `docs/EXECUTION_PLAN.md`, and `docs/EXECUTION_LOG.md`.
- [x] **Milestone M6 — Final Gates, PII Audit, Push & CI Watch:**
  - Ran final `meridian-qa-verify` + PII grep (`PII_CLEAN`), pushed milestone commits to `main`, verified `CI`, `Security Sentinel`, and `Deploy PWA to GitHub Pages` all green, and proposed the canonical Notion `Memories` checkpoint update for user approval.

