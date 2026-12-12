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
