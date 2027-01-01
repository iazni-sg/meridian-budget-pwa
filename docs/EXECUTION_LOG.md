# Meridian PWA — Execution & Observability Log

```yaml
PROJECT: meridian-budget-pwa
SCHEMA_TARGET: Schema v3 (backward-compatible with v1/v2)
CURRENT_STAGE: TRACK_F9B_PRS_IN_REVIEW
LAST_COMPLETED_STAGE: Tracks S6 + F11 complete (PR #37, #39, #40, #41, #42); F9b PR-A #43 (Light audit, bank-guide clipping fix, verified-vs-beta layout table) and stacked F9b PR-B (touch swipe actions on Activity rows)
NEXT_STAGE: Review/merge stacked F9b PR-A #43 then PR-B `feat/f9b-swipe-actions`; verified native DBS/POSB, OCBC, Citibank SG & HSBC SG layouts remain blocked on fixtures
RESUME_FROM: docs/ROADMAP.md (Track F9b)
READONLY_USER_SHEET_ENFORCED: true
```

---

## Stage 0 — Codebase Audit, Read-Only Sheet Diagnostics & Plan Initialization
- **Timestamp:** 2026-12-12T06:35:00Z
- **Status:** COMPLETE
- **Baseline Commit:** `1e57109`
- **Verification Summary:**
  - Read-only structural audit completed on reference Google Sheet (0 mutations, 0 PII committed).
  - Confirmed `Holdings!Q2:Q15` `JOIN(",", QUERY(GOOGLEFINANCE(...)))` returns 21–22 evaluated points over Sheets API v4 (including `LON:VALU`).
  - Identified 10 concrete UI/data root causes (`main.tsx` CSS cascade, `BankImportModal` missing `.ibkr-upload-zone` / `--accent-rose`, `.investments-toolbar` flex-wrap, `rule-transfer-broker` skipping `Savings`, unbudgeted expenses omitted from 50/30/20, `Budgets` trailing blank row, IBKR cross-currency dividend/snapshot conflict + missing `NYSE:` lookup, `AccountsModal` 390px layout & scroll-to-edit).
  - Locked all 6 `/grill-me` architecture decisions into `docs/EXECUTION_PLAN.md`.

---

## Stage 1 — Foundation, 6-Digit PIN & Passkey, Auto/Dark/Light Theme, Compact Density, Auto-Sync, Sticky Date & Search
- **Timestamp:** 2026-12-12T06:51:00Z
- **Status:** COMPLETE
- **Implemented Changes:**
  - Fixed 390px header chip/icon overlap (`src/main.tsx` CSS cascade order, `.icon-btn.top-bar-wide-only`, `.sheet-pill-inner` flex truncation).
  - Upgraded Vault Lock to fixed **6-digit PIN** with instant auto-unlock on the 6th digit (backward-compatible unlock for legacy 4–8 digit PINs + one-time upgrade banner), plus preferred **Face ID / Passkey (WebAuthn PRF)** unlock (`src/security/passkey.ts`).
  - Added **System Auto / Dark / Light** theme (`src/styles/tokens.css`, TopBar cycle button, Card 6 radio selector) and **Standard / Compact** UI density.
  - Added silent non-interactive Google reconnect (`trySilentGoogleSignIn` + dismissible Overview banner) and silent debounced Google Sheets auto-sync (`3s` debounce, immediate flush on tab switch/background, 5-min throttled pull on resume; memory-only OAuth token preserved).
  - Standardized sticky top-right date bar (`.sticky-date-bar`) on Overview & Activity, plus search inputs across all 5 tabs (`Overview`, `Activity`, `Recurring`, `Investments`, `Sheets Vault`).
- **Verification Gate Results:**
  - `npx tsc --noEmit`: 0 errors
  - `npx oxlint`: 0 warnings, 0 errors (50 files)
  - `npx vitest run`: 5 test files, 76/76 passed
  - `npx vite build`: PASS (dist + Workbox SW built cleanly)
  - `npm run security:check -- --strict`: PASS (0 critical, 0 high, 0 medium; 501 packages audited; 0 KEV matches)
  - Playwright `e2e/run_qa.py`: 12/12 scenarios passed on 390×844 / 820×1180 / 1440×900 (including header chip clearance assertion, search inputs, Light/Dark & Compact density toggles, and 6-digit instant auto-unlock).
- **Next Action:** Execute Stage 2 (Raised centre Overview nav button, FAB clearance, drag/accessible Layout Editor modal, per-tab/per-card customization persisted locally & in optional Google Sheet `Settings` tab).

---

## Stage 2 — Raised Centre Overview Nav Button, FAB Clearance & Customizable Layout Sync
- **Timestamp:** 2026-12-12T07:03:00Z
- **Status:** COMPLETE
- **Implemented Changes:**
  - Reordered default bottom navigation slots (`activity`, `recurring`, `overview`, `investments`, `sheets`) with circular raised centre hero button styling (`.bottom-nav-btn.is-hero`) and safe `#fab-quick-add` vertical clearance (`bottom: calc(84px + var(--safe-bottom))`) on `390×844`.
  - Created `src/services/layoutConfig.ts` & `src/components/LayoutEditorModal.tsx` supporting drag-and-drop, accessible Up/Down buttons, Hide/Show card toggles, per-tab reset, and full layout reset.
  - Extended `sheetsSchema.ts`, `sheetsApi.ts`, `csvExport.ts`, `sheetDoctor.ts`, and `financeStore.tsx` with backward-compatible optional Schema v3 `Settings` tab (`Key | Value | UpdatedAt`) so each family member syncs theme, density, and card/tab layout per Sheet while preserving v1/v2 workbook compatibility.
- **Verification Gate Results:**
  - `npx tsc --noEmit`: 0 errors
  - `npx oxlint`: 0 warnings, 0 errors (52 files)
  - `npx vitest run`: 5 test files, 78/78 passed
  - `npx vite build`: PASS (dist + Workbox SW built cleanly)
  - `npm run security:check -- --strict`: PASS (0 critical, 0 high, 0 medium; 501 packages audited; 0 KEV matches)
  - Playwright `e2e/run_qa.py`: 12/12 scenarios passed on 390×844 / 820×1180 / 1440×900 (verified centre nav slot 2 hero position, zero FAB/nav overlap, LayoutEditor hide/reorder/reset persistence, 0 console errors, 0 horizontal overflow).
  - PII grep audit: `PII_CLEAN`.
- **Next Action:** Execute Stage 3 (Net Worth segmented % bar & MoM/YTD deltas, Monthly Cashflow bar chart, broker savings & unbudgeted roll-up integrity fixes, `Budgets!E:F` blank guard, Accounts Modal 390px fix + Usage Guide, Template Cleanup modal, Category→Subcategory catalog & Manual/Imported source filters).

---

## Stage 3 — Overview Charts, Integrity Fixes, Accounts Guide, Cleanup & Subcategories
- **Timestamp:** 2026-12-12T07:20:20Z
- **Status:** COMPLETE
- **Implemented Changes:**
  - Data & formula fixes: marked `rule-transfer-broker` (`INTERACTIVE BROKERS|IBKR|...`) as `Cleared` `Savings`, rolled unbudgeted `Cleared` expenses into `Wants` (`unbudgetedSpentSgd`), added smart `deriveInitialActiveMonth` preferring real non-starter months, guarded `Budgets!E:F` formulas with `=IF(B${r}="","",...)`, and cleared trailing unused `Budgets!E:F` cells on sync.
  - Created `src/services/netWorthHistory.ts` & optional `NetWorth_Log` Schema v3 tab; upgraded `NetWorthCard.tsx` with coloured segmented `%` allocation bar and green/red Last Month & YTD `S$` deltas; added Monthly Cashflow comparison bar chart + MoM delta pill in `OverviewTab.tsx`.
  - Fixed `AccountsModal.tsx` `390px` row wrapping, added `formRef` scroll-to-edit focus, embedded collapsible Accounts/Credit Card/Travel/Salary usage guide, and published `docs/ACCOUNTS_GUIDE.md`.
  - Created `src/services/templateCleanup.ts` & `src/components/TemplateCleanupModal.tsx` with one-time auto-prompt after first real entry/import plus manual `#btn-open-template-cleanup` trigger in Vault (keeping 50/30/20 budgets intact).
  - Created `src/services/categoryCatalog.ts` Singapore Category→Subcategory taxonomy, extended `Transactions` with optional col `M` (`Subcategory`) while preserving Schema v1/v2 health score 100 compatibility, added Quick-Add Subcategory picker/chips, and added `All | Manual | Imported` filters & source badges in `ActivityTab.tsx`.
- **Verification Gate Results:**
  - `npx tsc --noEmit`: 0 errors
  - `npx oxlint`: 0 warnings, 0 errors (56 files)
  - `npx vitest run`: 5 test files, 82/82 passed
  - `npx vite build`: PASS (`dist/` + Workbox SW built cleanly)
  - `npm run security:check -- --strict`: PASS (0 critical, 0 high, 0 medium; 501 packages audited; 0 KEV matches)
  - Playwright `e2e/run_qa.py`: 12/12 scenarios passed on 390×844 / 820×1180 / 1440×900 (0 console errors, 0 page errors, 0 horizontal overflow)
  - PII grep audit: `PII_CLEAN`.
- **Next Action:** Execute Stage 4 (BankImportModal 390px layout fix + Mass CSV export + Check-MCC link, Recurring Income `Recurring!I` Salary support, and deduplicated `recurringDetector.ts`).

---

## Stage 4 — Bank Importer Mobile Fix, Mass CSV Export, Check-MCC Link & Smart Recurring
- **Timestamp:** 2026-12-12T07:33:30Z
- **Status:** COMPLETE
- **Implemented Changes:**
  - Bank statement upload & CSV export (`src/services/bankStatementParser.ts`, `src/components/BankImportModal.tsx`, `src/styles/wealth.css`): defined `.sr-only-input`, `.bank-upload-zone`, prominent `.bank-upload-cta` button, `.bank-modal-sheet` `390px` responsive layout fixes, and `--accent-coral`; added external Check-MCC parser link (`#link-check-mcc-parser`), clarified Cleared Savings broker funding copy, added Subcategory datalist input on review rows, and added **Mass Export All Clean CSVs** (`exportCombinedBankStatementsToCsv`, `#btn-mass-export-bank-csv`).
  - Recurring Income & Savings (`src/types/finance.ts`, `src/services/sheetsSchema.ts`, `sheetsApi.ts`, `sheetDoctor.ts`, `csvExport.ts`, `calculations.ts`, `demoData.ts`, `financeStore.tsx`, `src/components/RecurringTab.tsx`): extended `Recurring` schema with optional col `I` (`Type: Income | Expense | Savings`) while preserving score-100 compatibility on legacy 8-column workbooks; added Income/Expense/Savings schedule type toggle, Monthly Recurring Income hero split, and starter Salary income entry.
  - Smart Auto-Detection (`src/services/recurringDetector.ts`): added pattern + multi-month variance recurring suggestion engine deduplicated against existing schedules and dismissed keys, wired into both `BankImportModal.tsx` (`#bank-recurring-suggestions`) and `RecurringTab.tsx` (`#recurring-suggestions-card`).
- **Verification Gate Results:**
  - `npx tsc --noEmit`: 0 errors
  - `npx oxlint`: 0 warnings, 0 errors (58 files, 116 rules)
  - `npx vitest run`: 6 test files, 86/86 passed (including `recurringDetector.test.ts` + combined CSV + Recurring col `I` round-trip)
  - `npx vite build`: PASS (`dist/` + Workbox SW 15 precached entries)
  - `npm run security:check -- --strict`: PASS (0 critical, 0 high, 0 medium; 501 packages audited; 0 KEV matches)
  - Playwright `e2e/run_qa.py`: 12/12 scenarios passed (including Check-MCC link, prominent bank CTA, Mass CSV download, Recurring `Income` schedule logging, and deduplicated bank recurring suggestions) with 0 console errors, 0 page errors, and 0 horizontal overflow on `390×844`, `820×1180`, and `1440×900`.
  - PII grep audit (`src`, `e2e`, `docs`, `SECURITY.md`): 0 statement/account matches (`PII_CLEAN`).
- **Next Action:** Execute Stage 5 (Investments toolbar mobile fix, Yahoo Finance 2026 note, IBKR multi-file Smart Auto-Merge + expanded exchange dictionary + closed-ticker filter, Hybrid `Price_History` + `portfolioPerformance.ts` + interactive `PerformanceChart.tsx`).



---

## Stage 5 — IBKR Smart Merge, Price_History & Interactive Performance Charts
- Invest toolbar wraps at 390px; IBKR modal accepts multiple files (Smart Merge: authoritative positions, cross-currency dividend dedup, exchange dictionary).
- Optional hidden `Price_History` tab (GOOGLEFINANCE LET/BYROW formulas + manual log); store `syncPriceHistoryToSheet`, `backfillPriceHistoryWithApi` (Twelve Data / EODHD; API key never persisted); daily price snapshots on checkpoint.
- `PerformanceChart` (9 ranges, value/P&L/TWR, SGD/USD/GBP, CSPX/CNDX/VWRA/VALU benchmarks, VALU gated to 2026-08-18) on portfolio and ticker modal. Yahoo Finance: disclosure only (no official API).
- Gate: tsc 0 errors, oxlint 0/0 (62 files), vitest 7 files 93/93, vite build PASS, security:check --strict exit 0, Playwright e2e 12/12 incl. chart interactions, 0 console errors.
- **Next Action:** Stage 6 retake screenshots + docs sync.

---

## Stage 6 — CI Build Fixes, Auto-Face ID, Retaken Screenshots, Cross-Harness Handoff & Docs Sync
- **Timestamp:** 2026-12-12T11:08:00Z
- **Status:** COMPLETE
- **Commit 1 SHA (`package.json`, `src/`, `e2e/`):** `87d8411`
- **Implemented Changes:**
  - Fixed CI `tsc -b` build blockers (`package.json` `typecheck` → `tsc -b --noEmit`; added `netMonthlyRecurringSgd` to `RecurringMonthlySummary` in `src/utils/calculations.ts` — also fixing Recurring tab `Net Recurring Delta` displaying `+S$3,643.02` instead of `S$0.00`; added `fromLiveFormula: false` to demo holdings passed to `createDemoPriceHistory` in `src/services/demoData.ts`).
  - Added smart **auto-trigger Face ID / Passkey** on cold launch & foreground resume (`PinLockScreen.tsx`, `pinLock.ts`, `passkey.ts`, `financeStore.tsx`, `SheetsVaultTab.tsx`) with `VaultLockReason` (`startup` / `inactivity` vs `manual` Lock App Now skip), `AbortController` cancellation on digit input, `#toggle-passkey-auto-prompt`, and calm non-red `#pin-biometric-hint` fallback on iOS WebKit `NotAllowedError`.
  - Redacted personal email across public `README.md` and `SETUP.md`; clarified `=GOOGLEFINANCE(...)` benchmarks require no extra Google Cloud APIs beyond Google Sheets API.
  - Created [`AGENTS.md`](../AGENTS.md) and [`docs/ROADMAP.md`](./ROADMAP.md) for cross-harness handoff (GitHub MCP PR workflow + shell harness gates + 5 prioritized future tracks with ready-to-paste prompts).
- **Verification Summary:**
  - `npm run typecheck` (`tsc -b --noEmit`): 0 errors · `npm run lint`: 0/0 (62 files, 116 rules) · `npm test`: 7 files, 96/96 passed · `npm run build`: PASS · `npm run security:check -- --strict`: exit 0 (501 packages, 0 KEV matches).
  - Playwright `e2e/run_qa.py`: 12/12 scenarios passed across `390×844`, `820×1180`, `1440×900` (incl. cold-launch auto-Face ID test), 0 console errors, 0 page errors, 0 horizontal overflow.
  - All 6 retaken `390×844` screenshots (`docs/screenshots/1-login.png` – `6-sheets.png`) visually inspected (`4-recurring.png` shows `+S$3,643.02`); final gate & CI verified below.
- **Next Action:** NONE — future improvements tracked in [`docs/ROADMAP.md`](./ROADMAP.md).

---

## Track B — Google Drive Statement Folder Linking & Semi-Automated Watch
- **Timestamp:** `2026-12-12T11:37:21Z`
- **Status:** COMPLETE
- **Implemented Changes:**
  - **Allowlist & Domain Types (`src/types/finance.ts`, `src/security/validation.ts`):** Added `DriveStatementFolderConfig`, `DriveScanItem`, `DriveSeenFileRecord`, and `extractDriveFolderId` accepting only strict HTTPS `drive.google.com` paths (`/drive/folders/<id>`, `/drive/u/<n>/folders/<id>`, `/drive/mobile/folders/<id>`, `/open?id=<id>`) or raw folder IDs (`^[a-zA-Z0-9-_]{10,120}$`).
  - **CSP, Workbox & Opt-In Incremental OAuth (`index.html`, `vercel.json`, `vite.config.ts`, `src/services/googleAuth.ts`):** Added `https://www.googleapis.com` to CSP `connect-src` with Workbox `NetworkOnly`; kept `signInWithGoogle` / `trySilentGoogleSignIn` strictly `spreadsheets`-only while adding opt-in incremental `authorizeGoogleDriveReadOnly()` + `hasDriveReadScope()` (`https://www.googleapis.com/auth/drive.readonly`, memory-only tokens).
  - **Drive Scanner & Deduplication (`src/services/driveStatements.ts`):** Implemented `verifyDriveFolder` (immutable ID, refreshes renamed/moved folder names), `listDriveStatementFiles` (BFS up to depth 2, skips `application/vnd.google-apps.*`, 25 MB cap), `classifyDriveStatementKind` (filename + CSV header sniffing), `classifyDriveFileStatus` (`md5Checksum`/`modifiedTime`), `downloadDriveFileAsFile` (RAM-only `File`), `capSeenFilesRecord` (200 max) + `mergeDriveFolderConfigs`, and offline Demo scan bundle.
  - **Store, Modals & UI (`src/store/financeStore.tsx`, `src/components/SheetsVaultTab.tsx`, `src/components/OverviewTab.tsx`, `src/components/BankImportModal.tsx`, `src/components/IbkrImportModal.tsx`, `src/services/layoutConfig.ts`, `src/styles/wealth.css`):** Synced `drive_statement_folder` via Sheets `Settings` tab + local vault prefs; added 15-min throttled foreground auto-scan on unlock/resume, Overview `#banner-drive-new-statements`, `#card-vault-drive` controls, and 1-tap preload into Bank & IBKR **4-Bucket Human Confirmation Diff** modals.
- **Verification Summary:**
  - `npm run typecheck` (`tsc -b --noEmit`): `0` errors · `npm run lint` (`oxlint`): `0` warnings / `0` errors (`64` files, `116` rules).
  - `npm test` (`vitest run`): `8` test files, `105/105` passed (`security.test.ts`, `sheets.test.ts`, `calculations.test.ts`, `driveStatements.test.ts`, `portfolioPerformance.test.ts`, `ibkrParser.test.ts`, `bankStatementParser.test.ts`, `recurringDetector.test.ts`).
  - `npm run build` (`tsc -b && vite build`): PASS (`15` Workbox precache entries) · `npm run security:check -- --strict`: PASS (exit `0`, `501` packages audited, `0` KEV matches).
  - Playwright `e2e/run_qa.py`: `12/12` scenarios passed across `390×844`, `820×1180`, `1440×900` (`0` console/page errors, `0` horizontal overflow), including full Track B Drive folder link, Demo scan, Overview banner jump, Bank preload confirm, Ignore dedup, and Unlink flow.
  - PII grep audit (`src`, `e2e`, `docs`, `README.md`, `SECURITY.md`, `SETUP.md`, `AGENTS.md`): `PII_CLEAN`.
- **Next Action:** Track B shipped; remaining tracks (A, C, D, E) tracked in [`docs/ROADMAP.md`](./docs/ROADMAP.md).

---

## Upgrade Release — Zero-Tap Apps Script Bridge, Recurring Overlap Sync & Emerald Invest Charts
- **Timestamp:** `2026-12-15T06:55:00Z`
- **Status:** COMPLETE
- **Implemented Changes:**
  - **Invest Chart Colors & CSS Tokens (`src/styles/wealth.css`, `src/components/PerformanceChart.tsx`, `src/components/TickerDetailModal.tsx`, `src/components/InvestmentsTab.tsx`):** Removed undefined `--accent-teal` / `--bg-card` tokens causing black SVG strokes; resolved Emerald green (`#00C896` dark / `#047857` light) positive and Coral red (`#F43F5E` dark / `#BE123C` light) negative chart colors and active pill accents.
  - **Seamless Zero-Tap Sync & Encrypted Vault Cache (`index.html`, `vercel.json`, `vite.config.ts`, `scripts/meridian-apps-script-bridge.gs`, `src/services/appsScriptBridgeTemplate.ts`, `src/services/appsScriptBridge.ts`, `src/security/vaultSecrets.ts`, `src/security/pinLock.ts`, `src/security/validation.ts`, `src/services/googleAuth.ts`, `src/store/financeStore.tsx`, `src/components/SheetsVaultTab.tsx`, `src/components/OverviewTab.tsx`, `src/components/IbkrImportModal.tsx`):** Added copy-paste private Apps Script Web App bridge covering Sheets + read-only Drive scanning (`MERIDIAN_BRIDGE_SECRET` constant-time auth + optional `MERIDIAN_ALLOWED_FOLDER_ID`), AES-256-GCM PIN/Face ID encrypted storage (`meridian_bridge_vault_v1`, `meridian_oauth_cache_v1`), automatic zero-tap unlock sync, `#bridge-sync-section` UI, and `#banner-google-reconnect` suppression when connected.
  - **SG Bank & Credit Card Recurring Reconciliation & Overlap Merge (`src/services/recurringDetector.ts`, `src/store/financeStore.tsx`, `src/components/BankImportModal.tsx`, `src/styles/wealth.css`):** Added 1-to-1 reconciliation against active recurring schedules, in-place upgrade of overlapping manual / *"Log & Advance"* entries (strictly 1 row, zero double-advance on `nextDueDate`), opt-in drift updates, combined deduplicated multi-month new recurring schedule detection + `#chk-bank-new-rec-*` confirm opt-in, `#bank-recurring-sync-panel`, and updated Diff Summary.
- **Verification Summary:**
  - `npm run typecheck` (`tsc -b --noEmit`): `0` errors · `npm run lint` (`oxlint`): `0` warnings / `0` errors (`68` files, `116` rules).
  - `npm test` (`vitest run`): `9` test files, `115/115` passed.
  - `npm run build` (`tsc -b && vite build`): PASS (`15` Workbox precache entries) · `npm run security:check -- --strict`: PASS (`0` critical/high/medium, `501` packages, `0` KEV matches).
  - Playwright `e2e/run_qa.py`: `13/13` scenarios passed across `390×844`, `820×1180`, and `1440×900` (`0` console errors, `0` page errors, `0` horizontal overflow).
  - Visual screenshot inspection (`docs/screenshots/1-login.png` – `6-sheets.png`): all 6 retaken `390×844` (`2x`) dark Demo Mode screenshots inspected cleanly (`5-invest.png` Emerald 1Y chart, `6-sheets.png` Seamless Bridge panel).
- **Next Action:** NONE.

---

## Workflow & Planning Milestone — Meridian Skills Stack, Pragmatic Superpowers Calibration & v2 Roadmap Plan
- **Timestamp:** `2026-12-18T13:33:00Z`
- **Status:** COMPLETE
- **Implemented Changes:**
  - **Public-Safe Workspace Skills (`.agents/skills/`):** Added `meridian-qa-verify`, `meridian-release-handoff`, and `meridian-parser-tdd` alongside `security-sentinel` for cross-harness verification (`tsc -b`, `oxlint`, Vitest, `security:check --strict`, PII audit, Playwright port `4173`, `390×844` visual audit, CI watch, milestone commits, and synthetic-fixture Red-Green parser TDD).
  - **Agent & Superpowers Calibration (`AGENTS.md`):** Documented workspace skills, recommended `$0` plugins (`superpowers`, `context7`, `modern-web-guidance-plugin`, `chrome-devtools-plugin`, `github`), and **Pragmatic Superpowers** rules (brainstorming -> plan -> strict TDD on pure services/parsers/security; Playwright + mobile visual checks for UI; skip `using-git-worktrees` in inherited cloud VM workspaces). Kept all personal memory tooling & private notes strictly external to the public repo.
  - **v2 `$0/mo` Roadmap & Track F0/F1 Blueprint (`docs/ROADMAP.md`, `docs/EXECUTION_PLAN.md`):** Documented the 2026 finance app competitor benchmark (PocketGuard, Monarch, Rocket Money, YNAB, Copilot, NerdWallet, Actual Budget, Dobin/Spendee/DBS), the 6-track `$0/month` v2 roadmap (`F0`–`F6`), multi-user Bridge auto-bootstrap audit findings, locked Monthly Safe-to-Spend / Cashflow Sankey / 30-60-90-Day Bill Calendar specs (`M1`–`M6`), and fresh session continuation prompts.
- **Verification Summary (Docs & Skills Milestone):**
  - Cleanly reverted 1-line partial pre-edit in `src/services/appsScriptBridge.ts` before committing docs & skills milestone independently (`src/` unmodified).
  - `npm run typecheck`: `0` errors · `npm run lint`: `0` warnings / `0` errors (`68` files, `116` rules) · `npm test`: `9` files, `115/115` passed · `npm run build`: PASS (`15` Workbox precache entries) · `npm run security:check -- --strict`: exit `0` (`501` packages audited, `0` KEV matches) · PII & Notion-leakage grep: `PII_CLEAN`.
- **Next Action:** Connect 5 Antigravity plugins -> Start fresh session -> Execute **Track F0 + Track F1** starting at `docs/EXECUTION_PLAN.md` (`Milestone M1`).

---

## Track F1a — Monthly Safe-to-Spend & Overview Mobile FAB Clearance
- **Timestamp:** `2026-12-18T14:22:00Z`
- **Status:** COMPLETE
- **Implemented Changes:**
  - **Pure Safe-to-Spend Engine (`src/services/cashflowInsights.ts`, `src/services/__tests__/cashflowInsights.test.ts`):** Implemented `computeSafeToSpend` via strict Red-Green TDD using conservative actual-income accounting (`unallocatedCashflowSgd - unpaidBillsSgd`), deducting unpaid active `Expense` and `Savings` recurring occurrences inside the active month (including same-month overdue-unpaid items and multi-occurrence Weekly/Biweekly projections with prior-cycle protection), excluding already-paid items (`recurringId` or unlinked amount+name match), and computing `daysRemaining`, `dailyAllowanceSgd`, and `comfortable`/`tight`/`overspent`/`closed` status states.
  - **Overview Card & `<=480px` FAB Clearance (`src/components/OverviewTab.tsx`, `src/styles/budget.css`):** Embedded `#overview-safe-to-spend` inside the `Monthly Cashflow` card (headline Safe-to-Spend, status pill, `S$/day · N days left`, and expandable `#btn-toggle-safe-bills` / `#safe-to-spend-bills-list` with `Overdue`/`Savings` tags and Stealth Mode privacy blur). Moved `#fab-quick-add` inside `.sticky-date-bar.has-quick-add` so it docks as a `44px`-tall sticky `+ Add` pill beside `.sticky-date-pill` at `<=480px` (eliminating Track E1 `Unallocated Cashflow` overlap) while retaining the fixed bottom-right circular FAB above `480px`.
  - **E2E, Docs & Screenshot Sync (`e2e/run_qa.py`, `docs/screenshots/2-overview.png`, `docs/QA_REPORT.md`, `docs/ROADMAP.md`, `docs/EXECUTION_PLAN.md`):** Upgraded Scenario 1 & 2 with full 2D non-overlap assertions, Safe-to-Spend bill-list assertions, and Stealth blur check; retook & visually audited `390×844` Dark + Light Overview screenshots.
- **Verification Summary:**
  - `npm run typecheck` (`tsc -b --noEmit`): `0` errors · `npm run lint` (`oxlint`): `0` warnings / `0` errors (`70` files, `116` rules).
  - `npm test` (`vitest run`): `10` test files, `120/120` passed.
  - `npm run build` (`tsc -b && vite build`): PASS (`dist/` + `15` Workbox precache entries).
  - `npm run security:check -- --strict`: PASS (exit `0`, `501` packages audited, `0` critical/high/medium, `0` KEV matches).
  - Playwright `e2e/run_qa.py`: `13/13` passed on `390×844` / `820×1180` / `1440×900` (`0` console errors, `0` page errors, `0` horizontal overflow).
  - Visual audit (`docs/screenshots/2-overview.png` Dark + Light & expanded bills captures): zero overlap over `Unallocated Cashflow`, clean `+ Add` pill beside `< December 2026 >`, crisp Dark & Light contrast.
- **Next Action:** Execute remaining **v2 Execution Plan** slices (`Track F0` Multi-User Bridge Auto-Bootstrap + `Track F1b` Cashflow Sankey + `Track F1c` 30/60/90-Day Bill Calendar + `.ics` export) from `docs/EXECUTION_PLAN.md` (`Milestone M1` / remaining `M2–M3`).

---

## Track F1b/F1c — Cashflow Sankey, 30/60/90-Day Bill Calendar & `.ics` Export
- **Timestamp:** `2026-12-18T17:00:00Z`
- **Status:** COMPLETE
- **Implemented Changes:**
  - **Shared occurrence expansion (`src/services/cashflowInsights.ts`):** Extracted the `nextDueDate` expansion loop out of `computeSafeToSpend` into a module-private `expandOccurrences(item, windowStart, windowEnd)` so the forecast and `.ics` export reuse the same windowing (400-iteration cap, non-advancing-frequency break) instead of re-deriving it. Pure refactor — F1a tests stayed green untouched.
  - **`buildCashflowSankeyData` (`cashflowInsights.ts`):** Bands read `BucketSummary.actualSgd`, not `budgetedSgd` — the Sankey shows where money *went*, while the existing 50/30/20 card already shows targets. `targetPct` is retained separately as a guide. `Remaining` may be negative and is reported as overspend rather than clamped. A `totalIncomeSgd <= 0` month returns an explicit empty state instead of `NaN`/`Infinity` band widths.
  - **`buildCashflowForecast` (`cashflowInsights.ts`):** Day-by-day projection over 30/60/90 days from `referenceDate` (same regex-guarded contract as `computeSafeToSpend`). Skips non-finite/non-positive amounts so one bad recurring row cannot poison the running balance. Reports `minBalanceSgd`, `minBalanceDate`, and `firstBreachDate` (strict `< threshold`, set once).
  - **`exportRecurringToIcs` (`cashflowInsights.ts`):** RFC 5545 output with `\` `;` `,` escaping, 75-octet folding that never splits a multi-byte character, CRLF terminators, and stable `UID`/`DTSTART;VALUE=DATE`. **Deliberately does NOT use `sanitizeForSheetCell`** — that helper prefixes formula triggers with an apostrophe and strips control characters, which corrupts calendar text and does nothing for RFC 5545's actual requirements. Mirrors `csvExport.ts`'s separate `sanitizeCsvField` precedent.
  - **`<CashflowSankeyCard />` / `<RecurringCalendarCard />`:** Sankey renders one row per outflow (Needs/Wants/Savings + Remaining) with a label gutter; the Remaining rail is a first-class series. Calendar scales the runway Y-axis to the actual balance range (anchoring to zero flattened it), defaults the alert threshold to `0` for reproducible screenshots, and downloads the `.ics` via a Blob anchor.
  - **Layout registration (`src/services/layoutConfig.ts`):** Added `overview-sankey` and `recurring-calendar`. `overview-sankey` is deliberately **last** in the default overview order — see the mobile defect below.
  - **E2E (`e2e/run_qa.py`):** Scenarios 14–16 added. The launcher no longer hardcodes `/usr/bin/google-chrome`, falling back to Playwright's bundled Chromium so the suite runs off the Linux image.
- **Verification Summary:**
  - `npm run typecheck` (`tsc -b --noEmit`): `0` errors · `npm run lint` (`oxlint`): `0` warnings / `0` errors (`75` files, `116` rules).
  - `npm test` (`vitest run`): `13` test files, `141/141` passed at original commit, `143/143` after F1-005, and **`156/156`** after the draft-PR review hardening below (2026-12-19).
  - `npm run build`: PASS (`15` Workbox precache entries) · `npm run security:check -- --strict`: exit `0` (`501` packages, `0` critical/high/medium).
  - PII audit: all `IBKR`/card/Sheet-ID grep matches are pre-existing synthetic fixtures in files this milestone did not touch; the one external Sheet ID is Google's public sample sheet.
  - Playwright `e2e/run_qa.py`: **`16/16` passed** on `390×844` / `820×1180` / `1440×900` (`0` console errors, `0` page errors, `0` horizontal overflow).
  - Populated `.ics` path verified in-browser by exporting after Scenario 5 (before later scenarios strip recurring rows): `8` VEVENTs with correct `UID:rec-salary-2027-01-01@meridian`, `DTSTART;VALUE=DATE:20270101`, `SUMMARY:Monthly Salary`. The `0 VEVENT` result later in the run is correct for that state (Scenario 13 reloads onto a mock bridge workbook with no recurring rows).
  - `390×844` Dark + Light screenshot inspection (Sankey and Bill Calendar): initially revealed clipped labels, overlapping nodes, a flat runway and a chromeless export button — all fixed in `1e9174a`, then re-inspected clean.
- **Defects Found & Fixed:**
  - `F1-001` (**HIGH**, E2E Scenario 1): Inserting the Sankey card ahead of the categories card pushed `#overview-safe-to-spend` 291px down the document, so scrolling to the categories search left the sticky Quick-Add bar (screen `69–113px`) sitting over Safe-to-Spend (screen `11–120px`) at `390×844`. Confirmed by measuring a pristine `fac926a` checkout (`scrollY 477`) against the branch (`scrollY 767`) — identical geometry apart from the inserted card. **Fix:** `overview-sankey` moved to the end of the default overview order, pinned by a `layoutConfig` test. Branch now matches baseline exactly.
  - `F1-002` (**MEDIUM**, screenshot audit): Sankey band labels clipped at the card edge ("Savings 20%" cut off) and right-hand nodes overlapped their labels. **Fix:** label gutter (`150px`) reserved in the SVG, one row per outflow, nodes fill their row.
  - `F1-003` (**MEDIUM**, screenshot audit): Bill Calendar runway rendered as a near-flat line with ~40% dead space because the Y axis was anchored to `0`. **Fix:** scale to the actual balance range with 15% headroom; shorter viewBox.
  - `F1-004` (**LOW**, screenshot audit): `Export .ics` rendered as bare text with no button chrome. **Fix:** `btn btn-secondary btn-full`.
  - `F1-005` (**HIGH**, fresh whole-branch review in `0368ebe`): Sankey ribbons all had equal height and bands displayed target allocations rather than actual spend, so the chart encoded no magnitude. **Fix:** ribbon height proportional to `actualSgd` with actual SGD labels and readout.
- **Review hardening — draft PR [#1](https://github.com/iazni-sg/meridian-budget-pwa/pull/1) (2026-12-19):**
  - **Change Reviewer + Security Reviewer dispatched on `fac926a..d7810e5`.** Change Reviewer reported 2 High, 4 Medium, 3 Low; Security Reviewer reported 1 Medium, 2 Low plus 2 defense-in-depth notes. All confirmed items fixed in the follow-up commit on `feat/track-f1bc-sankey-bill-calendar`, each with a regression test (13 new tests).
  - `F1-006` (**HIGH**, Change): default `.ics` `DTSTAMP` kept ISO hyphens/colons, violating RFC-5545 §3.3.5. **Fix:** strict compact UTC formatter (invalid/unsafe `dtStampUtc` falls back to now) + test.
  - `F1-007` (**HIGH**, Change): Sankey ribbons ended at `MID_X` overlapping on the left and left right-hand bucket nodes disconnected. **Fix:** one Income→Total ribbon plus one stacked bound ribbon per row from `MID_X+NODE_W` (`314`) to `RIGHT_X` (`476`); geometry test + 390×844 Dark/Light visual inspection.
  - `F1-008` (**MEDIUM**, Change): month-end anchor drift in `expandOccurrences` (`Jan 31 → Feb 28 → Mar 28`). **Fix:** compute each occurrence from the original anchor day; tests pin `Jan 31 → Feb 28 → Mar 31` in forecast and `.ics`.
  - `F1-009` (**MEDIUM**, Change): `minBalanceSgd`/`minBalanceDate` seeded from pre-day-0 opening even when Day 0 had net inflow, producing a false low and hiding the true trough. **Fix:** derive minimum from actual daily balances; regression test covers Day-0 income + later expense.
  - `F1-010` (**MEDIUM**, Change + Security): Stealth Mode blurred the readout but not Sankey per-bucket amounts or the calendar breach threshold. **Fix:** `stealth-value` on all Sankey amounts and breach threshold span; component tests added.
  - `F1-011` (**MEDIUM**, Change): controlled numeric threshold snapped empty/partial input (`''`, `'-'`) back to `0`, blocking clearing and negative thresholds. **Fix:** raw string state with finite-number derivation; test covers clear and `-1500`.
  - `F1-012` (**MEDIUM** Security, **LOW** Change): `.ics` CRLF/property injection via unsanitized `item.id` in `UID`, retained ASCII control chars, and raw line breaks in folder. **Fix:** UID token sanitizer, RFC-5545 control-char stripping (incl. U+2028/U+2029), defensive CR/LF strip in `foldIcsLine`; injection test added.
  - `F1-013` (**LOW**, Change): `isValidIsoDate` accepted impossible dates (`2026-02-30`); untrimmed `nextDueDate` could drop the first occurrence. **Fix:** reuse `validateISODate`, trim occurrence anchor; tests added.
  - `F1-014` (**LOW**, Change): both cards imported `budget.css` while all their rules live in `wealth.css`. **Fix:** import `../styles/wealth.css`.
  - `F1-015` (**LOW**, Security): public spec/plan docs contained personal workspace metadata (agent spend cap/reset, Notion database/page names, Supermemory container ID). **Fix:** scrubbed the two docs at HEAD to generic external-notes wording. **Residual:** earlier pushed branch commits still carry the old text in Git history; squash/rewrite before merge if history must be clean.
  - **Defense-in-depth also applied:** `expandOccurrences` trims due dates; `horizonDays` is runtime-clamped to `1..366`; `escapeIcsText` strips additional control/line-separator chars; `foldIcsLine` strips raw CR/LF.
  - **Docs drift fixed (Launch Coordinator flag):** this section now records F1-005 and the final `156/156` unit-test count.
- **Re-verification after review fixes (2026-12-19):**
  - `npm run typecheck`: `0` errors · `npm run lint` (`oxlint`): exit `0`, clean.
  - `npm test`: `13` test files, **`156/156`** passed.
  - `npm run build`: PASS (`15` Workbox precache entries) · `npm run security:check -- --strict`: exit `0`, `501` packages, `0` critical/high/medium, `0` KEV.
  - PII audit: matches are synthetic fixtures only (`U0000000`, `0000-0000-0000-1234`, placeholder/sample Sheet URLs).
  - Playwright `e2e/run_qa.py`: **`16/16`** passed, `0` console errors, `0` page errors, `0` horizontal overflow; 390×844 Dark/Light Sankey and Bill Calendar screenshots re-captured and inspected clean.
  - Draft PR [#1](https://github.com/iazni-sg/meridian-budget-pwa/pull/1) updated with review outcomes; still draft, not merged, not deployed.
- **Antigravity Review, Polish & Merge Hardening (2026-12-19):**
  - Fixed remaining UX/correctness gaps across `CashflowSankeyCard.tsx`, `RecurringCalendarCard.tsx`, `cashflowInsights.ts`, `wealth.css`: switched card headings to `.section-heading`, added Coral `.sankey-ribbon-3.is-over` overspend styling, `2px` hairline height for `$0` buckets, interactive click/keyboard focus readout toggle inside `#sankey-focus-readout`, bill/income names in Calendar timeline, dashed Coral `.forecast-threshold-line`, `.forecast-empty` state for inactive recurring schedules, `isValidIsoDate` validation in `computeSafeToSpend`, `unsanitizeDisplay` before `.ics` escaping, and `stripIcsControlChars` (zero `oxlint` warnings without disable comments).
  - Hardened CI coverage in `e2e/run_qa.py`: Scenario 5 now asserts populated `.ics` download (`>= 1` `VEVENT` with `UID`, `DTSTART;VALUE=DATE:`, `SUMMARY`); Scenario 14 asserts click-to-focus readout toggle and `aria-pressed` state.
  - Fixed CISA KEV false positive in `scripts/security-check.mjs` (`CVE-2026-155117` Mitel MiCollab `"NuPoint Unified Messaging (NPM)"` acronym matched `\bnpm\b`) while keeping `CVE-2026-140097` Vite mitigated tracking intact.
  - Scrubbed residual local/personal notes in `docs/superpowers/specs/2026-12-18-track-f1bc-agent-operating-model-design.md` and updated `AGENTS.md` / `CLAUDE.md` `.ics` notes; squash-merged PR `#1` to erase earlier branch commit messages/metadata.
  - Final Milestone A gates: `tsc -b` `0` errors · `oxlint` `0` warnings / `0` errors (`75` files, `116` rules) · `vitest` `13` files, `163/163` passed · `vite build` PASS (`15` precache entries) · `security:check --strict` exit `0` (`501` packages, `0` KEV) · Playwright `16/16` passed (`0` console/page errors, `0` overflow) · toast-free `390×844` Dark/Light screenshots inspected (`2-overview.png`, `4-recurring.png`, Sankey, Calendar w/ dashed threshold at `33000`).
- **Next Action:** Execute **Track F0** (Multi-User Bridge Auto-Bootstrap via bound-script `repairWorkbook` on blank `sheets.new` workbooks — no `spreadsheets.create` required — plus dynamic `window.location.origin` and rewritten `README.md`/`SETUP.md` quickstarts) directly on `main`.

---

## Track F0 — Multi-User Bridge Auto-Bootstrap, Dynamic Origin & Public Quickstarts
- **Timestamp:** `2026-12-19T00:46:00Z`
- **Status:** COMPLETE
- **Implemented Changes:**
  - **Bridge Auto-Bootstrap (Red-Green TDD, `src/services/appsScriptBridge.ts` & `src/services/__tests__/appsScriptBridge.test.ts`):** Updated `syncWorkbookViaBridge` to ensure all 8 `ALL_WORKBOOK_TABS` (instead of only `OPTIONAL_V2_TABS`). Added and exported `initializeWorkbookViaBridge(cfg, cleanData, { settings?, includePriceHistory? })`, posting `action: 'repairWorkbook'` with `ensureTabs`, `clearRanges`, headers, sanitized rows, `Budgets!E:F` formula rows (`buildBudgetFormulaRow`), `40` `Holdings` formula rows (`buildHoldingsFormulaRows(40)`), and optional v3 tabs (`Settings`, `NetWorth_Log`, hidden `Price_History`).
  - **Store & Vault Wiring (`src/store/financeStore.tsx`, `src/components/SheetsVaultTab.tsx`):** Relocated `latestDataRef`, `buildSettingsPayload`, and `latestSettingsRef` above `configureAppsScriptBridge`; updated `configureAppsScriptBridge` to detect blank `sheets.new` workbooks missing all `REQUIRED_TABS` and auto-bootstrap them via `initializeWorkbookViaBridge` (falling back safely to `seedData` if fetched tabs are empty); added Bridge-connected reset branch in `createFreshSheet` without requiring OAuth; replaced hardcoded origin in `SheetsVaultTab.tsx` with dynamic `window.location.origin`; updated `#bridge-setup-guide` Step 1 for `sheets.new` auto-bootstrap and `#btn-create-fresh-sheet` copy to `"Reset Connected Sheet via Bridge"` when `bridgeConnected && !signedIn`.
  - **Public Tester Quickstarts (`README.md`, `SETUP.md`):** Rewrote `README.md` with open self-hostable framing, **"Try Meridian in 3 Ways (`$0/month`)"**, Track F0/F1 features, and removed broken `./AGENT_LOGS.md` link. Rewrote `SETUP.md` to lead with **Option 1 (2-Min Any-Gmail `sheets.new` Apps Script Bridge — Zero Google Cloud Console)** followed by iPhone PWA install and **Option 2 (Optional Self-Hosted Fork + Free Google Cloud OAuth Testing Mode)**.
  - **E2E (`e2e/run_qa.py`, `AGENTS.md`, `CLAUDE.md`):** Scenario 13 now returns `tabTitles: ["Sheet1"]` on initial `ping`, asserts `repairWorkbook` runs before `fetchWorkbook` with all 8 core tabs & `Budgets`/`Holdings` formulas, and asserts `#btn-create-fresh-sheet` triggers `repairWorkbook` over Bridge without OAuth.
- **Verification Summary:**
  - `npm run typecheck` (`tsc -b --noEmit`): `0` errors · `npm run lint` (`oxlint`): `0` warnings / `0` errors (`75` files, `116` rules).
  - `npm test` (`vitest run`): `13` test files, `164/164` passed.
  - `npm run build` (`tsc -b && vite build`): PASS (`dist/` + `15` Workbox precache entries).
  - `npm run security:check -- --strict`: PASS (exit `0`, `501` packages audited, `0` critical/high/medium, `0` unmitigated CISA KEV matches).
  - Playwright `e2e/run_qa.py`: `16/16` passed on `390×844` / `820×1180` / `1440×900` (`0` console errors, `0` page errors, `0` horizontal overflow; Scenario 14 exercised populated 3-band Sankey + click-to-focus toggle; Scenario 16 exported `6 VEVENT(s)`).
  - Visually inspected retaken toast-free `docs/screenshots/6-sheets.png` (`390×844`, `2x` DPR, Dark Demo Mode); port `4173` released cleanly.
- **Next Action:** Begin **Track F2 — Savings Goals, Sinking Funds & Debt Payoff Planner** from `docs/ROADMAP.md`.

---

## Milestone 1 — 3-Path PIN Recovery, Quick UI Switcher, Vault Sub-Tabs & No-API Mode (`c417e2a`)
- **Timestamp:** `2026-12-19T02:02:00Z`
- **Status:** COMPLETE
- **Implemented Changes:**
  - **3-Path PIN Reset & Recovery (`pinLock.ts`, `PinLockScreen.tsx`, `financeStore.tsx`, `SheetsVaultTab.tsx`):** Added in-app Change PIN, one-time 24-char Recovery Key generation/rotation (`pendingRecoveryKey` kept strictly in RAM), and Lock Screen `"Forgot PIN?"` unwrap/wipe/re-sync path.
  - **Targeted UI Rework (`QuickUiSwitcher.tsx`, `TopBar.tsx`, `SheetsVaultTab.tsx`, `OverviewTab.tsx`):** Added TopBar Palette Quick UI Switcher modal (`Simple | Full`, Theme, Density, Budget Mode), reorganized Sheets Vault into 4 sub-tabs (`Sync | Backup | Security | Display`) with cross-tab search, and hid `'overview-sankey'` in Simple preset.
  - **First-Class No-API Local Vault Mode (`NoApiGuideModal.tsx`, `SheetsVaultTab.tsx`):** Added `"No Google API?"` modal guide and 1-tap `Start Local-Only Private Mode` (`Local Vault` pill).
- **Verification Summary:**
  - `tsc -b` `0` errors · `oxlint` `0/0` (`77` files, `116` rules) · `vitest` `13` files, `165/165` passed · `vite build` PASS (`15` precache entries) · `security:check -- --strict` exit `0` (`501` pkgs, `0` KEV) · Playwright `16/16` passed (`0` errors, `0` overflow).
  - Visually audited `390×844` Dark/Light captures and fixed 4 wrapping/clipping defects.

---

## Milestone 2 — Track F2 (Goals/Debt/Runway) & Track F3 (Flex Mode/Rollovers/Age of Money/Spending Pace) (`50a4e91`)
- **Timestamp:** `2026-12-19T02:20:00Z`
- **Status:** COMPLETE
- **Implemented Changes:**
  - **Track F2 (`goalsAndDebt.ts`, `GoalsDebtPanel.tsx`, `src/types/finance.ts`):** Added YNAB-style monthly pacing badges, Monarch-style `"Spend from a Goal"` (`Excluded` `Expense`, `externalRef: 'goal-drawdown:<id>'`), Emergency Fund Runway (months of core Needs), and Debt Snowball vs. Avalanche payoff simulator inside Overview's `Cashflow | Goals & Debt` sub-view.
  - **Track F3 (`budgetModes.ts`, `SpendingPaceCard.tsx`, `CategoryModal.tsx`, `OverviewTab.tsx`, `layoutConfig.ts`):** Added inline `50/30/20 | Flex` toggle, per-category rollover carry-in from earliest transaction month, FIFO Age of Money metric, and cumulative linear Spending Pace SVG (`overview-pace`, hidden in Simple preset).
  - **Backward-Compatible Schema v3 (`sheetsSchema.ts`, `sheetsApi.ts`, `appsScriptBridge.ts`, `meridian-apps-script-bridge.gs`, `csvExport.ts`, `sheetDoctor.ts`):** Added optional `Goals` tab (`A1:K`), optional `Budgets!G:H` (`Rollover`, `FlexGroup`), and `Settings` keys (`budget_mode`, `ui_preset`) while keeping `INPUT_COLUMN_RANGES.Budgets` at `'A2:D'` and legacy 6-col `Budgets` at `100/100` Sheet Doctor score.
- **Verification Summary:**
  - `tsc -b` `0` errors · `oxlint` `0/0` (`85` files, `116` rules) · `vitest` `17` files, `180/180` passed · `vite build` PASS (`15` precache entries, `2927.22 KiB`) · `security:check -- --strict` exit `0` (`501` pkgs, `0` KEV) · Playwright `18/18` passed (`0` errors, `0` overflow; Scenarios 17–18 added).

---

## Milestone 3 — Synthetic 12-Tab Starter Test Workbook, Browser-Pure Fixture Test & Docs Refresh
- **Timestamp:** `2026-12-19T06:06:00Z`
- **Status:** COMPLETE
- **Implemented Changes:**
  - **Synthetic 12-Tab Starter Workbook (`scripts/generate-starter-sheet.mjs`, `package.json`, `fixtures/starter-workbook/`):** Added zero-dep `npm run fixtures:starter` generator producing deterministic `meridian-starter-test-workbook.xlsx` (`21297` bytes, live `<f>` `SUMIFS` + `GOOGLEFINANCE` formulas, hidden `Price_History`), `meridian-starter-test-workbook.json` (`307126` bytes), 12 OWASP-sanitized CSVs, and `fixtures/starter-workbook/README.md`.
  - **Snapshot Validation Parity (`src/services/snapshots.ts`):** Preserved `rollover`, `flexGroup`, `subcategory`, `Recurring.type`, `settings`, `netWorthLog`, `priceHistory`, and `goals` during JSON import/snapshot validation.
  - **Browser-Pure Fixture Test (`src/services/__tests__/starterFixture.test.ts`, `vitest.config.ts`):** Verified JSON import, all 12 CSVs scoring `100/100` `healthy` in Sheet Doctor, and OOXML `.xlsx` structure/formulas/hidden tab using Vite `?raw`/`?inline` imports and Web `DecompressionStream('deflate-raw')` (zero Node built-ins; `tsconfig.app.json` stays browser-pure).
  - **E2E, Screenshots & Full Docs Refresh (`e2e/run_qa.py`, `docs/screenshots/`, `README.md`, `SETUP.md`, `docs/SHEETS_SCHEMA.md`, `docs/ROADMAP.md`, `docs/QA_REPORT.md`, `.agents/skills/security-sentinel/README.md`):** Extended Scenario 18 to upload the starter `.json` fixture via `#input-import-json`; refreshed all READMEs/guides/roadmap (Tracks F2/F3 marked complete, Track F4 promoted); retook & inspected toast-free `390×844` `@2x` Dark `1-login.png`, `2-overview.png`, and `6-sheets.png`.
- **Verification Summary:**
  - `npm run fixtures:starter`: PASS (`12` tabs, `xlsx=21297` bytes).
  - `npm run typecheck` (`tsc -b --noEmit`): `0` errors · `npm run lint` (`oxlint`): `0` warnings / `0` errors (`87` files, `116` rules).
  - `npm test` (`vitest run`): `18` test files, `183/183` passed.
  - `npm run build` (`tsc -b && vite build`): PASS (`15` Workbox precache entries, `2928.67 KiB`).
  - `npm run security:check -- --strict`: PASS (exit `0`, `501` packages audited, `0` critical/high/medium, `0` unmitigated CISA KEV matches).
  - Playwright `e2e/run_qa.py`: `18/18` passed (`0` console errors, `0` page errors, `0` horizontal overflow); port `4173` released cleanly.
- **Next Action:** Begin **Track F4 — Singapore Wealth & Household Insights** from `docs/ROADMAP.md`.

---

## Track F4a — CPF/SRS Wealth, Multi-Currency Cash, Custom Benchmarks & Dividend Calendar (`4fb0f93`)
- **Timestamp:** `2026-12-19T06:53:26Z`
- **Status:** COMPLETE
- **Implemented Changes:**
  - **Schema v3 Backward-Compatible Extensions (`src/types/finance.ts`, `sheetsSchema.ts`, `sheetsApi.ts`, `appsScriptBridge.ts`, `csvExport.ts`, `snapshots.ts`, `sheetDoctor.ts`):** Extended `AccountKind` (`CPF_OA`, `CPF_SA`, `CPF_MA`, `CPF_RA`, `SRS`), `Transactions!N` (`Owner`), `Accounts!H:J` (`Currency`, `NativeBalance`, `Owner`), and `Settings` key `custom_benchmarks`. Legacy 13-col `Transactions` / 7-col `Accounts` score `100/100` (`info` `SCHEMA_UPGRADE_AVAILABLE`).
  - **Red-Green TDD Engines (`src/services/singaporeWealth.ts`, `dividendInsights.ts`, `priceHistory.ts`, `portfolioPerformance.ts`, `utils/calculations.ts`):** Kept CPF/SRS strictly distinct from liquid cashflow & Emergency Fund Runway, added 2026 CPF estimator (`S$8,000`/mo OW ceiling) & SG tax-relief tracker, added `CURRENCY:EURSGD` live/demo FX, custom `EXCHANGE:TICKER` benchmarks (up to 6), and 12-month Dividend Calendar/YoC heatmap.
  - **UI Wiring (`AccountsModal.tsx`, `NetWorthCard.tsx`, `SingaporeWealthCard.tsx`, `DividendCalendarCard.tsx`, `PerformanceChart.tsx`):** Added violet CPF/SRS Net Worth segment, FX live preview for foreign-currency cash accounts, CPF/SRS/Tax card in Overview `Goals & Debt`, Dividend Calendar card (`invest-dividends`), and custom benchmark add/remove pills.
- **Verification Summary:**
  - `tsc -b` `0` errors · `oxlint` `0/0` (`95` files, `116` rules) · `vitest` `22` files, `198/198` passed · `vite build` PASS (`15` precache entries, `2962.51 KiB`) · `security:check -- --strict` exit `0` (`501` pkgs, `0` KEV) · `PII_CLEAN`.
  - GitHub Actions (`4fb0f93`): CI `50456764676` (`success`), Security Sentinel `50456764698` (`success`), Deploy PWA to GitHub Pages `50456764705` (`success`).

---

## Track F4b — Household Owner Filter, Offline Sync Conflict Banner, Starter Fixture & E2E (`20/20`)
- **Timestamp:** `2026-12-19T07:13:00Z`
- **Status:** COMPLETE
- **Implemented Changes:**
  - **Red-Green TDD Conflict Engine (`src/services/syncConflict.ts`, `syncConflict.test.ts`):** Deterministic order-independent workbook fingerprinting (`computeWorkbookFingerprint`), remote divergence detection (`detectWorkbookDivergence`), and prefer-local union merge (`mergeWorkbooksPreferLocal`).
  - **Store & UI (`financeStore.tsx`, `SyncConflictBanner.tsx`, `QuickAddModal.tsx`, `OverviewTab.tsx`, `ActivityTab.tsx`, `SheetsVaultTab.tsx`):** Added synced `ownerFilter`/`availableOwners`, `isOffline` listeners, `lastSyncedFingerprintRef` pre-push & resume conflict guard, `resolveSyncConflict('merge' | 'keep_local' | 'use_remote')` (always saves `Pre-Conflict` snapshot first), `#btn-simulate-conflict`, compact `#household-owner-filter` strip (filtering cashflow/NetWorth/SafeToSpend/Sankey/Pace/SingaporeWealth), `#select-activity-owner-filter` + owner pills, and `#input-txn-owner`.
  - **Starter Fixture & Docs (`fixtures/starter-workbook/`, `starterFixture.test.ts`, `e2e/run_qa.py`, `README.md`, `docs/SHEETS_SCHEMA.md`, `docs/ROADMAP.md`, `docs/QA_REPORT.md`):** Regenerated 12-tab starter fixture (`21940` bytes) with CPF/SRS, Wise USD `nativeBalance`, and household `owner` tags; added E2E Scenarios 19–20 (`20/20` total); completed `390×844` Dark/Light visual audit (shortened CPF/residency labels, darkened Light `.dividend-cell.lvl-4` to `#047857`, refreshed `2-overview.png` & `5-invest.png`).
- **Verification Summary:**
  - `npm run fixtures:starter`: PASS (`12` tabs, `xlsx=21940` bytes).
  - `tsc -b` `0` errors · `oxlint` `0/0` (`99` files, `116` rules) · `vitest` `24` files, `203/203` passed · `vite build` PASS (`15` precache entries, `2974.93 KiB`) · `security:check -- --strict` exit `0` (`501` pkgs, `0` KEV).
  - Playwright `e2e/run_qa.py`: `20/20` passed (`0` console errors, `0` page errors, `0` horizontal overflow); port `4173` released cleanly.
- **Next Action:** Begin **Track F5 — Smart Local Automation & Power UX** from `docs/ROADMAP.md`.

---

## Track U1 — Spendee + Yahoo Finance UI Revamp & Import UX (`d309019`, `a01d5dd`, `dc169aa`)
- **Timestamp:** `2026-12-19T08:31:00Z`
- **Status:** COMPLETE
- **Implemented Changes:**
  - **M1 (`d309019`):** OLED dark tokens (`#000000` / `#161618`) + Light parity (`#f4f5f7` / `#ffffff`), offline Lucide category icon/color registry (`visualRegistry.ts`, `Settings.category_styles` — 0 new Sheet columns) + SG bank/brand monograms, compact Bank/IBKR Import modals (collapsible banners, scrollable filter chips + bulk buttons, 2-line tap-to-expand review rows, sticky non-overflowing footer).
  - **M2 (`a01d5dd`):** 5-tab Spendee shell (`home | accounts | overview | budgets | vault`) with legacy v1/v2 `layoutConfig` migration, floating frosted pill dock + emerald `+` FAB, `HomeTab.tsx` (month pills, 6-mo cashflow bars, scheduled strip, grouped feed), and `QuickAddModal.tsx` with safe zero-eval calculator (`calculatorEval.ts`).
  - **M3 (`dc169aa`):** `AccountsInvestTab.tsx` (`Portfolio | Accounts & CPF | Trades`, `portfolioInsights.ts` drivers + Asset/Currency stacked bars, Dividend Calendar, wallet cards + `SingaporeWealthCard`), compact tap-to-open `>` `OverviewTab.tsx` cards + `DetailSheetModal.tsx` (Sankey, Safe-to-Spend/Pace, Expenses, Income), and `BudgetsGoalsTab.tsx` (`Budgets | Goals & Debt | Recurring`).
  - **M4:** Fixed nested `RecurringTab` / `InvestmentsTab` card order so all Recurring/Bill Calendar and Trades cards render inside sub-tabs; polished floating pill dock opacity & OLED label; updated `e2e/run_qa.py` (`10/10` passed incl. mandatory `.ics` download, Bank Import footer clearance, Quick-Add `12+8→20`, Light parity, `820×1180`/`1440×900`); refreshed `docs/screenshots/`.
- **Verification Summary:**
  - `tsc -b` `0` errors · `oxlint` `0/0` · `vitest` `27` files, `222/222` passed · `vite build` PASS (`15` precache entries, `3011.36 KiB`) · `security:check -- --strict` exit `0` (`501` pkgs, `0` KEV) · `PII_CLEAN`.
  - Playwright `e2e/run_qa.py`: `10/10` passed (`0` console/page errors, `0` horizontal overflow); port `4173` released cleanly.
- **Next Action:** Review/merge parallel external PR `feat/f5-f6-pure-engines` (`anomalyDetector`, `refundLinker`, `quickAddUrl`, `aiSnapshotExport`) and wire into Track U1 UI (Track F5).

---

## Post-U1 Merges — PR #3, #2, #4 & #5 (Beta Citi/HSBC SG)
- **Timestamp:** `2026-12-19T16:47:00Z`
- **Status:** COMPLETE (lint caveat closed; `oxlint` verified `0` warnings / `0` errors on `121` files)
- **Merge Order & Verified CI (`CI` / `Security Sentinel` / `Pages` all `success`):**
  1. **PR #3 (`fix/lint-category-styles-deps` → `a1db4e7`):** Added missing `categoryStyles` dep in `src/store/financeStore.tsx:2036` — closed the `88d394a` `oxlint` warning caveat (`0/0` on `111` files, `27` files / `222/222` tests). Actions: `50512020531` / `50512020440` / `50512020484`.
  2. **PR #2 (`feat/f5-f6-pure-engines` → `e2a0550`):** Merged `anomalyDetector.ts`, `refundLinker.ts`, `quickAddUrl.ts`, `aiSnapshotExport.ts` + tests (`29` files / `244/244` tests on PR branch, `oxlint` `0/0`). Actions: `50512249865` / `50512249805` / `50512249817`.
  3. **PR #4 (`feat/broker-parsers` → `e58f906`):** Merged beta synthetic-first Moomoo SG / Syfe / Endowus CSV parsers (`brokerParsers.ts` + test, `28` files / `229/229` tests on PR branch). Actions: `50512431641` / `50512431607` / `50512431684`.
  4. **PR #5 (`feat/sg-bank-parsers-citi-hsbc` → `9621d96`):** Rebuilt cleanly on `main` (Builder's local branch was unpushed); synthetic-first **beta** routing for Citibank SG & HSBC SG CSV/PDF statements with explicit user warnings (`src/types/finance.ts`, `bankStatementParser.ts`, `bankStatementParser.test.ts`). Full gate on combined `main` + Slice 3: `tsc -b` `0`, `oxlint` `0/0` (`121` files), `vitest` **`32` files / `263/263` passed**, `vite build` PASS (`15` precache, `3012.31 KiB`), `security:check -- --strict` exit `0` (`501` pkgs, `0` KEV), `PII_CLEAN`. Actions: `50513048589` / `50513048591` / `50513048594`.
- **Next Action:** Slice 4 — wire PR #2 pure engines (`anomalyDetector`, `refundLinker`, `quickAddUrl`, `aiSnapshotExport`) into Track U1 UI on a dedicated branch + PR (engines only, no swipe/split work).




---

## Slice 5 & Slice 4 — Repo Automation, Modal Code-Splitting & F5 UI Wiring (`3e6b5fa`, `5a28d73`, Slice 4b)
- **Timestamp:** `2026-12-20T00:18:00Z`
- **Status:** COMPLETE
- **Implemented Changes:**
  - **Slice 5 (`3e6b5fa` — CI/Automation/Cleanup):** Switched `npm run lint` to `oxlint --deny-warnings`; added `scripts/check-pii.mjs` (`check:pii`), `scripts/run-e2e.mjs` (`e2e`), `scripts/check-fixtures.mjs` (`fixtures:check`), `.githooks/` (`pre-commit`, `pre-push`, `hooks:install`), and `npm run verify`; added `check:pii` & `fixtures:check` to `.github/workflows/ci.yml`; aligned `vite.config.ts` manifest colors to OLED `#000000`; deleted dead `src/components/ActivityTab.tsx`; regenerated stale U1 `fixtures/starter-workbook/` (`12` tabs, `21925` bytes `.xlsx`); lazy-loaded `BankImportModal`, `IbkrImportModal`, and `SheetDoctorModal` (`pdfjs-dist` split out of main chunk). *(Reverted `pool: 'vmThreads'` in `vitest.config.ts` because Node VM contexts drop Web Crypto `crypto.subtle` in jsdom.)* Actions: CI `50557991396`, Security `50557991393`, Pages `50557991363` (all `success`).
  - **Slice 4a (`5a28d73` — Smart Insights & AI Snapshot Export):** Added 6th Overview card `#ov-card-insights` + `Smart Insights` `DetailSheetModal` (`detectAnomalies` + `linkRefunds`: price hikes, duplicates/spikes, matched refunds & gross vs. net spend); added `#card-ai-snapshot` inside Vault Backup (`#chk-ai-include-amounts` unchecked by default; Markdown stays ratios-only, JSON respects opt-in); added `Slice4Wiring.test.tsx`. Actions: CI `50558349747`, Security `50558349820`, Pages `50558349753` (all `success`).
  - **Slice 4b (`?quickAdd=1` URL Prefill, E2E Scenario 11 & Docs):** Lazily parsed `parseQuickAddUrl(window.location.search)` in `App.tsx`, wired `urlPrefill` into `QuickAddModal.tsx` (preserving `Savings` type, custom category/account fallback, clearing query string on consume/close), extended `Slice4Wiring.test.tsx`, added E2E Scenario 11 in `e2e/run_qa.py`, and refreshed `docs/screenshots/2-overview.png`.
- **Verification Summary:**
  - `npm run verify`: `tsc -b` `0` errors · `oxlint --deny-warnings` `0/0` · `vitest` **`33` files / `266/266` passed** · `vite build` PASS (`18` precache entries, `3033.98 KiB`; main chunk `814.09 kB`, lazy `BankImportModal` `556.88 kB`) · `PII_CLEAN (181 text files scanned)` · `security:check -- --strict` exit `0` (`501` pkgs, `0` KEV).
  - `npm run fixtures:check`: `FIXTURES_CLEAN` (`12` tabs, `xlsx=21925` bytes).
  - `npm run e2e`: **`11/11` passed** (`0` console/page errors, `0` horizontal overflow); port `4173` released cleanly.
- **Next Action:** Review queued OpenBot PRs (`feat/spendee-csv-importer`, `feat/stashaway-parser`, `feat/aia-policy-engine`) in the morning without merging overnight.

---

## OpenBot Overnight PRs Reviewed, Fixed & Merged — PR #6, #7, #8 & #9 (`ad237fe`, `74102cc`, `f874219`, `0e3265a`)
- **Timestamp:** `2026-12-20T00:44:00Z`
- **Status:** COMPLETE & LIVE
- **Merge Order & Review Fixes (all PR CI + Security Sentinel green before squash-merge):**
  1. **PR #6 (`feat/spendee-csv-importer` → `ad237fe`, fix `ff4d4a6`):** `spendeeImporter.ts` + tests. Fixed unsupported non-SGD currency flagging (`rawCurrency`, e.g. `JPY`), cleared `needsFxConversion` when `fxToSgd` converts, sanitized `categoryMap` overrides, and anonymized test names (`Alex`/`Sam`).
  2. **PR #7 (`feat/stashaway-parser` → `74102cc`, fix `3d0aff7`):** Beta synthetic-first `stashawayParser.ts` + tests. Added `round6` for fractional ETF shares, matched standalone `Fee` action, sanitized `symbol`/`exchangeTicker` against formula prefixes, and skipped zero-amount cash rows.
  3. **PR #8 (`feat/aia-policy-engine` → `f874219`, fix `d6f3a80`):** `insurancePolicies.ts` + tests. Updated digit redaction regex to `/(?<!\d)\d{7,}(?!\d)/g` (catches letter-prefixed SG policy numbers like `G123456789`), sanitized `policy.id` and `buildPolicyRenewalReminders` text fields, included in-force `Paid-Up` sum assured in `ProtectionSummary` (still excluded from active premiums), and anonymized test names.
  4. **PR #9 (`feat/sgfireplanner-research` → `0e3265a`):** Merged `docs/SGFIREPLANNER-RESEARCH.md` (exploration candidates only, zero PII, unverified SG formulas clearly flagged).
- **Combined Verification on `main` (`0e3265a`):**
  - `npm run verify`: `tsc -b` `0` errors · `oxlint --deny-warnings` `0/0` · `vitest` **`36` files / `288/288` passed** · `vite build` PASS (`18` precache entries, `3033.98 KiB`) · `PII_CLEAN (188 text files scanned)` · `security:check --strict` exit `0` (`501` pkgs, `0` KEV).
  - `npm run fixtures:check`: `FIXTURES_CLEAN` (`12` tabs, `xlsx=21925` bytes).
- **Next Action:** Wire `spendeeImporter.ts`, `stashawayParser.ts`, and `insurancePolicies.ts` into the UI when ready (or start `#9 sgReferenceTables.ts` / `#3 FIRE solver` from `docs/SGFIREPLANNER-RESEARCH.md`).

---

## Standard 15-Category Taxonomy, OLED/PWA Fix & Annualized XIRR (`ebfeb93` + Commit 2)
- **Timestamp:** `2026-12-21T05:42:00Z`
- **Status:** COMPLETE
- **Implemented Changes:**
  - **Commit 1 (`ebfeb93`):** Standard 15-Expense / 3-Savings / 5-Income taxonomy (`categoryTaxonomy.ts` + tests), budget-first auto-matching (`merchantRules.ts`, `spendeeImporter.ts`, `categoryCatalog.ts`, `visualRegistry.ts`), cascade rename in `updateCategory`, zero-schema `CategoryRemapModal` (`Pre-Category Remap` rollback snapshots) + `#btn-remap-categories` in `BudgetsGoalsTab.tsx`, regenerated `fixtures/starter-workbook/` (`12` tabs, `21885` bytes), `#000000` `theme-color` / `dotHaloStroke` parity (`index.html`, `financeStore.tsx`, `PerformanceChart.tsx`), and SW `controllerchange` auto-reload (`src/main.tsx`). Actions: CI `50736565099` / Security `50736565102` / Pages `50736565160` (all `success`).
  - **Commit 2 (XIRR + E2E `12/12`):** Pure browser-safe `src/services/xirr.ts` (ACT/365 damped Newton-Raphson + bisection fallback nearest `0`, `>=90d` gate, historical FX, `BUY`/`SELL`/`DIVIDEND` parity) + `xirr.test.ts` (`11/11`); wired into `portfolioPerformance.ts`, `PerformanceChart.tsx` (`1Y`/`2Y`/`5Y`/`All` show `TWR · XIRR`), `AccountsInvestTab.tsx` (`#kpi-portfolio-xirr`), and `TickerDetailModal.tsx` (`#ticker-detail-xirr`); added `CategoriesAndXirr.test.tsx` (`3/3`), E2E Scenario 12 (`12/12`), and refreshed `docs/screenshots/`.
- **Verification Summary (Commit 2):**
  - `npm run verify`: `tsc -b` `0` errors · `oxlint --deny-warnings` `0/0` (`136` files, `116` rules) · `vitest` **`39` files / `306/306` passed** · `vite build` PASS (`18` precache entries, `3058.43 KiB`, main chunk `839.33 kB`) · `PII_CLEAN (194 text files scanned)` · `security:check --strict` exit `0` (`501` pkgs, `0` KEV).
  - `npm run fixtures:check`: `FIXTURES_CLEAN` (`12` tabs, `xlsx=21885` bytes).
  - `npm run e2e`: **`12/12` passed** (`0` console/page errors, `0` horizontal overflow); port `4173` released cleanly.
- **Next Action:** Wire `spendeeImporter.ts`, `stashawayParser.ts`, and `insurancePolicies.ts` into UI, or run Track F5/F6 polish (Light screenshot audit, swipe actions, verified SG bank layouts).

---

## Housekeeping & Track F7–F9 Roadmap Ratification (`377f9bd`, `f38ba9f`, `57ca9b9`)
- **Timestamp:** `2026-12-24T12:27:00Z`
- **Status:** COMPLETE (docs-only + Dependabot maintenance)
- **Implemented Changes:**
  - Squash-merged green Dependabot PRs: `#10` (`377f9bd`, `actions/upload-pages-artifact` `5.0.1`), `#11` (`f38ba9f`, 5 dev-dependency bumps), and `#12` (`57ca9b9`, `lucide-react` `1.94.0`).
  - Deleted stale closed-PR remote branch `test/live-pipeline-2026-12-22` (PR `#13` closed unmerged).
  - Ratified **Track F7** (zero-new-tab UI wiring for `spendeeImporter`, `brokerParsers`, `stashawayParser`, `insurancePolicies`), **Track F8** (Task 0 local-path check in `scripts/check-pii.mjs` + pure SG FIRE/CPF/ILP engines from `docs/SGFIREPLANNER-RESEARCH.md`), and **Track F9** (deferred retirement scenarios, Light visual audit, swipe actions, verified SG bank layouts) in [`docs/ROADMAP.md`](./ROADMAP.md) with refreshed continuation prompts.
- **Verification:** Docs-only change verified via `npm run check:pii` (`PII_CLEAN`); full CI + Security Sentinel + Pages deploy verified on push to `main`.
- **Next Action:** Execute Task 0 (`scripts/check-pii.mjs` local-path guard) and Track F8a–F8d pure engines on feature-branch PRs, followed by Track F7a–F7b UI wiring PRs.

---

## MausBot PRs Merged — Task 0 & Track F8a (`7f1328a`, `386fbee`, `ef6171d`, `c962ac3`)
- **Timestamp:** `2026-12-24T14:51:00Z`
- **Status:** COMPLETE
- **Merge Order (all PR CI + Security Sentinel green before squash-merge):**
  1. **PR `#17` (`7f1328a`):** Replaced stale local workspace path in `docs/EXECUTION_PLAN.md`.
  2. **PR `#14` (`386fbee`):** Extended `scripts/check-pii.mjs` to reject local user home paths (`/Users/<name>`, `C:\Users\<name>`, `/home/<name>` outside generic placeholders) + added `scripts/check-pii.test.mjs`.
  3. **PR `#16` (`ef6171d`):** Added `npm run check:pii:test --if-present` to `.github/workflows/ci.yml`.
  4. **PR `#15` (`c962ac3`):** Added `src/services/sgReferenceTables.ts` (dated 2026 CPF OW ceiling & official contribution bands, BRS/FRS/ERS 2025–2027, SRS/RSTU caps, IRAS YA2024+ tax brackets with official source URLs) + tests; refactored `singaporeWealth.ts` (preserving legacy `CPF_ESTIMATOR_RATES` marked `provisional: true`).
- **Verification:** `npm run check:pii && npm run check:pii:test` locally + full CI (`verify`, `security-sentinel`, `Deploy PWA to GitHub Pages`) verified on `main`.
- **Next Action:** Run Track F8b (`firePlanner.ts`) → F8c (`cpfProjector.ts`) → F8d (`ilpAnalyser.ts`) → Track F7a/F7b UI wiring PRs.

---

## Refactor pilot baseline (2026-12-25, base ec74232)

- **Scope packet:** Meridian Refactor Pilot — Slice C (`getCell` / `isBlankRow` extract), Packets 1+2; trace `c9647219a63f16749e482cb61bc24584`.
- **Branch / base:** `feat/refactor-sheetrows-pilot` created from current `origin/main` (`ec74232`); full base SHA `ec742329c74f55a96f00bc882cfd1005607a29dd166702ff649ec6a49a86eeca`.
- **Environment note:** host PATH had no `node`/`npm` binary; package.json scripts were run unchanged through a temporary host wrapper around the app's bundled Node `v24.22.3` (`npm test` reported `vitest v5.1.2`). No dependency, lockfile, or `package.json` change. `node_modules` in the working clone was copied from an existing matching worktree (identical `package.json`/`package-lock.json`).

| # | Metric | Baseline result (before edits) |
|---|---|---|
| B1 | Tree state | clean (`git status --short` empty); branch `feat/refactor-sheetrows-pilot`; base `ec74232` |
| B2 | File LOC | `src/services/sheetsSchema.ts` **1,170**; `src/services/sheetDoctor.ts` **948**; `src` total **54,676** lines |
| B3 | Typecheck | `npm run typecheck` exit **0** (0 errors) |
| B4 | Lint | `npm run lint` exit **0** (0 warnings / 0 errors) |
| B5 | Unit tests | `npm test` exit **0**: **40** test files, **316/316** passed |
| B6 | Build + bundle | `npm run build` exit **0**; assets listed below; asset total **2,838,927** bytes; `dist` `3.1M` |
| B7 | PII check | `npm run check:pii` exit **0**: `PII_CLEAN (197 text files scanned)` |
| B8 | Security sentinel | `npm run security:check -- --strict` exit **0**: `Status: PASS — 0 Unmitigated Security Findings Detected`, 0 active KEV matches |
| B9 | Duplication scan | `function getCell` + `function isBlankRow`: **2 definitions each** (1 in `sheetsSchema.ts`, 1 in `sheetDoctor.ts`); `diff` of each body pair **IDENTICAL** |
| B10 | Screenshot set | 390×844 Dark + Light Sheets & Security Vault (Sync top; Backup → Sheet Doctor entry; synthetic corruption Sheet Doctor modal), Demo Mode: 6 screenshots captured, **0 console errors / 0 page errors**; full `e2e/run_qa.py`: **12/12 passed**, 0 console/page errors; port `4173` released |

**B9 exact output (at base):**
```text
$ grep -rn "function getCell\|function isBlankRow" src/
src//services/sheetsSchema.ts:317:function getCell(row: string[], index: number): string {
src//services/sheetsSchema.ts:321:function isBlankRow(row: string[]): boolean {
src//services/sheetDoctor.ts:28:function getCell(row: string[], index: number): string {
src//services/sheetDoctor.ts:32:function isBlankRow(row: string[]): boolean {
getCell diff: IDENTICAL
isBlankRow diff: IDENTICAL
function getCell(row: string[], index: number): string {
  return String(row[index] ?? '').trim();
}
function isBlankRow(row: string[]): boolean {
  return row.every((cell) => String(cell ?? '').trim() === '');
}
```

**B6 baseline asset bytes (`npm run build && wc -c dist/assets/* && du -sh dist`):**
```text
  555416 dist/assets/BankImportModal-MYzE5uLG.js
   19430 dist/assets/IbkrImportModal-CrtlSAHx.js
    5804 dist/assets/SheetDoctorModal-SigH21y8.js
  102957 dist/assets/index-2adfgkhZ.css
  827729 dist/assets/index-dFaF6HlX.js
 1327591 dist/assets/pdf.worker.min-B5Yc7dP4.mjs
 2838927 total
3.1M	dist
```

**B10 baseline screenshots (390×844, Demo Mode; inspected Dark and Light):**
- Dark: Vault Sync top (`Sheets & Security Vault`), Backup → `3. Sheet Doctor & Recovery` (`Run Sheet Doctor`, `Simulate Corruption Test`), synthetic corruption modal (`Sheet Doctor Report`, 40/100, 10 scanned / 7 salvageable / 3 corrupted, 9 issues).
- Light: same three screens via Quick UI Switcher; no overlap, text wrapping intact, both themes readable.

**Baseline checkpoint verdict:** B3/B4/B5/B6/B7/B8/B10 green at base; B1 clean; B9 byte-identical; no stop trigger.

**Packet 1 characterization commit:** `77a7214` (`test(sheets): add refactor pilot characterization cases`) — `src/services/__tests__/sheets.test.ts` **+192 lines only** (4 new `it` cases; 0 existing lines changed/deleted). Cases pin: `getCell` trim/out-of-range/whitespace-only via `parseWorkbookRawTabs`; `isBlankRow` whitespace-only + `[]` skipped and single-cell mixed row not blank via `parseWorkbookRawTabs` + `diagnoseWorkbook`; `salvageCleanData`/`diagnoseWorkbook` row counts and first/last rows on `createCorruptedDemoRawTabs()`.
- Green on unmodified production code: `vitest run src/services/__tests__/sheets.test.ts` → **35/35 passed**; full `npm test` → **40 files, 320/320 passed**.
- Note: negative-index behavior of `getCell` has no public call path through `parseWorkbookRawTabs`, so it is pinned in the direct helper test added in Packet 2 (`src/services/__tests__/sheetRows.test.ts`).

---

## Refactor pilot after — Packets 1+2 (2026-12-25, base ec74232)

**Packet 2 extraction + rewire (move-only):**
- New `src/services/sheetRows.ts` (7 lines): exports only `getCell(row: string[], index: number): string` and `isBlankRow(row: string[]): boolean`, exact bodies copied from base; **imports nothing** (`grep -n "^import\|require(" src/services/sheetRows.ts` → `NONE`).
- `src/services/sheetsSchema.ts`: one import line added, both private helper definitions deleted. Diff: `1 insertion(+), 8 deletions(-)` (import line + helper block incl. blank line); no call-site edits.
- `src/services/sheetDoctor.ts`: one import line added, both private helper definitions deleted. Diff: `1 insertion(+), 8 deletions(-)`; no call-site edits.
- New `src/services/__tests__/sheetRows.test.ts` (33 lines): direct tests for trim, surrounding spaces, out-of-range index, negative index, whitespace-only cell, `[]` blank (true), mixed/single-cell row not blank.
- `docs/EXECUTION_LOG.md` updated (this entry). No forbidden file touched: `financeStore.tsx`, components/UI, schema/tab/header constants, `package.json`, dependencies all untouched.

**Diff audit (`git diff --stat ec74232 -- src/` before committing Packet 2):**
```text
 src/services/__tests__/sheets.test.ts | 192 ++++++++++++++++++++++++++++++++++
 src/services/sheetDoctor.ts           |   9 +-
 src/services/sheetsSchema.ts          |   9 +-
 3 files changed, 194 insertions(+), 16 deletions(-)
```
`sheets.test.ts` diff vs base is **additions only** (`git diff ec74232..HEAD -- src/services/__tests__/sheets.test.ts | grep -E "^-[^-]"` → empty; Packet 1 commit `77a7214` changed 1 file, +192/-0).

**Per-edit gates (B3+B4+B5) after each edit:**
| Edit | B3 typecheck | B4 lint | B5 unit tests |
|---|---|---|---|
| 1. Create `sheetRows.ts` | exit 0 | exit 0 | exit 0 — 40 files, 320/320 |
| 2. Rewire `sheetsSchema.ts` | exit 0 | exit 0 | exit 0 — 40 files, 320/320 |
| 3. Rewire `sheetDoctor.ts` | exit 0 | exit 0 | exit 0 — 40 files, 320/320 |
| 4. Add `sheetRows.test.ts` | exit 0 | exit 0 | exit 0 — **41 files, 325/325** |

**Checkpoint gates after (Packet 2, final code):**
- **B3/B4/B5 re-run:** typecheck exit 0; lint exit 0; `npm test` exit 0 — **41 test files, 325/325 passed**.
- **B6:** `npm run build` exit 0; asset count **6** (unchanged; 4 content-hash filenames renamed, no new chunk/asset), asset total **2,838,778** bytes vs baseline **2,838,927** → delta **−149 bytes (−0.0052%)**, well inside +1% gate. JS-only (excluding `.mjs` worker): 1,408,230 vs 1,408,379 = **−149 bytes (−0.0106%)**; including `pdf.worker` `.mjs`: 2,735,821 vs 2,735,970 = **−149 bytes (−0.0054%)**.
- **B7:** `npm run check:pii` exit 0 — `PII_CLEAN (199 text files scanned)`.
- **B8:** `npm run security:check -- --strict` exit 0 — `Status: PASS — 0 Unmitigated Security Findings Detected`, 0 active KEV matches.
- **B10:** preview on `127.0.0.1:4173` (production build) → `python3 -u e2e/run_qa.py` **12/12 passed**, 0 console/page errors; dedicated 390×844 Dark/Light Sheets/Vault + Sheet Doctor entry + corruption modal run: **6/6 screenshots byte-identical to baseline (SHA-256 match each)**, 0 console/page errors; preview stopped and **port 4173 confirmed released** (`lsof` empty).

**B9 after:**
```text
$ grep -rn "function getCell\|function isBlankRow" src/
src//services/sheetRows.ts:1:export function getCell(row: string[], index: number): string {
src//services/sheetRows.ts:5:export function isBlankRow(row: string[]): boolean {
getCell body vs base: IDENTICAL
isBlankRow body vs base: IDENTICAL
sheetRows imports: NONE
```
Definition counts: `getCell` 2 → **1** (only `src/services/sheetRows.ts`), `isBlankRow` 2 → **1** (only `src/services/sheetRows.ts`); duplicates **2 → 0**.

**Baseline vs after table:**
| # | Metric | Baseline (`ec74232`) | After (working tree) |
|---|---|---|---|
| B1 | Tree state | clean at `ec74232` | feature branch `feat/refactor-sheetrows-pilot`; Packet 1 commit `77a7214` |
| B2 | LOC | `sheetsSchema.ts` 1,170 · `sheetDoctor.ts` 948 · repo 54,676 | `sheetsSchema.ts` 1,163 · `sheetDoctor.ts` 941 · repo 54,894 (+ new `sheetRows.ts` 7 + `sheetRows.test.ts` 33; `wc` slice files 2,144 incl. new module/tests) |
| B3 | Typecheck | exit 0 | exit 0 |
| B4 | Lint | exit 0 | exit 0 |
| B5 | Tests | 40 files / 316 passed | **41 files / 325 passed** |
| B6 | Build bundle | exit 0 · 2,838,927 B assets | exit 0 · **2,838,778 B assets (−149 B, −0.0052%)** |
| B7 | PII | exit 0 · 197 files clean | exit 0 · 199 files clean |
| B8 | Security | exit 0 · PASS | exit 0 · PASS |
| B9 | Definitions each helper | 2 (`sheetsSchema.ts`, `sheetDoctor.ts`) | **1** (`sheetRows.ts`); duplicates **0** |
| B10 | Screenshots / E2E | 6 shots inspected; E2E 12/12 | 6 shots inspected, **all byte-identical**; E2E 12/12 |

**B6 after asset bytes:**
```text
  555416 dist/assets/BankImportModal-RfDJb8z4.js
   19430 dist/assets/IbkrImportModal-DXl1Rl40.js
    5804 dist/assets/SheetDoctorModal-C9dLQ90e.js
  102957 dist/assets/index-2adfgkhZ.css
  827580 dist/assets/index-D-Oi_YAb.js
 1327591 dist/assets/pdf.worker.min-B5Yc7dP4.mjs
 2838778 total
3.1M	dist
```

**B10 after screenshot parity (SHA-256 baseline vs after):**
```text
dark-sheets-vault-top:     PIXEL-BYTE-IDENTICAL 8877a75dad4c029274297def8e40decfd51d90cb3b1dc844124d3b4d67ff2697
dark-sheets-doctor-entry:  PIXEL-BYTE-IDENTICAL aeeebccdfbf3d401032b57f0e96c738087d9fcd561f7112beb7504161561a390
dark-doctor-modal:         PIXEL-BYTE-IDENTICAL 70762be8ca531f90bd8a6f44cd5e67408c92c98f33165f26bace65e4f3b62a01
light-sheets-vault-top:    PIXEL-BYTE-IDENTICAL 255c1693e9541e19b15191e822e96ad8b5d98b13388853ff80a331ab88fe546a
light-sheets-doctor-entry: PIXEL-BYTE-IDENTICAL d7fa00e20a9e9fa45a5dc932adab3d72d5f0ec09b51009bba2bd2654c118116a
light-doctor-modal:        PIXEL-BYTE-IDENTICAL a00dfab7e1b8ea1f66a8dcb13608c071f40ed35246ba6474f77ec8d11c507675
```

**Pre-registered adopt/kill gates (§5):**
- Kill triggers: none observed — all mandatory gates green (B3–B8), B10 screens identical (no diff), no existing assertion changed/deleted (`sheets.test.ts` additions only), characterization test unmodified after move, bundle **decreased** (−149 B, no new chunk/asset), review-round count not yet started (independent PR Reviewer + Security Reviewer pending; no security-blocking finding from Builder gates).
- Adopt conditions: all gates green; definition count 1 each in `sheetRows.ts`, 0 in source pair; duplication 2→0; tests strengthened 316→325; no LOC win claimed (repo +218 lines incl. tests/new module).
- **Builder verdict: measurable gates pass / no kill trigger; final adopt-kill decision awaits Chief + independent PR Reviewer + Security Reviewer (not self-approved).**

**Gates run / not run:** Ran B1–B10 (including B10 custom 390×844 Dark/Light Sheets/Doctor capture + full `e2e/run_qa.py`, preview stopped, port released), per-edit B3–B5 after every Packet 2 edit, Packet 1 characterization green pre-move. Not run by Builder: independent PR Reviewer and Security Reviewer passes (Chief to dispatch), remote GitHub Actions CI (will be triggered by PR; not awaited in this session), no Notion/Supermemory writes, no Sheet writes.

**Actuals:** harness did not report executor input/output token counts or review rounds; none invented. Wall-clock window observed from task timestamps: ~08:47–09:10 SGT (`01:10Z`), single session. Existing test baseline: 40 files/316 tests.

---

## Refactor pilot 2 (A-narrow) baseline (2026-12-25, base 1717d63)

Scope packet: `meridian-refactor-pilot2-anarrow-scope.md` (RATIFIED §6 Option 1; locale stays `undefined`; module `src/utils/displayFormat.ts`; bundle tolerance 1%).

**B1 — tree state + base pin:** branch `feat/refactor-a-narrow-display-format` created from `origin/main`; clean tree; base `1717d639150577e76a8a2dec9cdd03249f0ea446665ddb6354244586548b68c9` (`1717d63`).

**B2 — LOC baseline:**
```text
    2715 src/components/SheetsVaultTab.tsx
   54894 total (src *.ts/*.tsx)
```

**Baseline gates (B3–B9):**
| Gate | Result |
|---|---|
| B3 typecheck | exit 0 (`tsc -b --noEmit`) |
| B4 lint | exit 0 (`oxlint --deny-warnings`) |
| B5 unit tests | exit 0 — **41 test files, 325/325 passed** |
| B6 build + bundle | exit 0; 6 assets; **2,838,778 bytes** total; `3.1M dist` |
| B7 PII | exit 0 — `PII_CLEAN (199 text files scanned)` |
| B8 security | exit 0 — `Status: PASS — 0 Unmitigated Security Findings Detected`; 0 active KEV matches |
| B9 definitions/calls | 1+1 definitions (`SheetsVaultTab.tsx:64,75`); call sites 4+1 (lines 1125, 1271, 1443, 1655 timestamp; line 1444 size) |

**B6 baseline asset bytes:**
```text
  555416 dist/assets/BankImportModal-RfDJb8z4.js
   19430 dist/assets/IbkrImportModal-DXl1Rl40.js
    5804 dist/assets/SheetDoctorModal-C9dLQ90e.js
  102957 dist/assets/index-2adfgkhZ.css
  827580 dist/assets/index-D-Oi_YAb.js
 1327591 dist/assets/pdf.worker.min-B5Yc7dP4.mjs
 2838778 total
```

**B10 call-site map + navigation steps (all 5 call sites reachable via public surface, Demo Mode):**
| Call site | Vault screen / seed path |
|---|---|
| 1125 `formatTimestamp(sheet.lastSyncedAt)` | Sync subtab → `2. Paste & Switch Google Sheet` → `Saved Sheet Switcher` → `.saved-sheet-meta`. Seed `localStorage['meridian_prefs_v1'].savedSheets[]` (synthetic `mock-sheet-refactor-*`). |
| 1271 `formatTimestamp(driveFolder.lastScannedAt)` | Sync subtab → `Google Drive Statement Folder` (`#card-vault-drive`) → `.drive-id-chip`. Seed prefs `driveFolder` (`mock-drive-folder-0001`, fixed `lastScannedAt`). |
| 1443 `formatTimestamp(item.file.modifiedTime)` | Sync subtab → click `#btn-scan-drive-folder` (`Scan Demo Folder`) → `#drive-scan-results .drive-scan-row .drive-scan-meta`. Demo scan uses `createDemoDriveScanBundle()`; `driveScanItems` is not persisted. |
| 1444 `formatDriveFileSize(item.file.sizeBytes)` | Same demo Drive scan rows as 1443; emitted sizes resolved to `201 B` and `606 B` for the two synthetic demo files. |
| 1655 `formatTimestamp(snap.createdAt)` | Backup subtab (`#btn-vault-tab-backup`) → `4. Snapshots & Portability` → `.snapshot-row .snapshot-meta`. Seed `localStorage['meridian_snapshots_v1']` with a valid synthetic `SnapshotRecord`. |

B10 navigation: open app in Demo Mode → bottom nav `Vault` (`#nav-vault`) → Sync subtab (default) for call sites 1125/1271/1443/1444; `Backup` subtab for 1655; entry control = Vault Sync top with fresh empty Demo Mode state. 390×844 viewport, Dark and Light, `themeMode` seeded explicitly per theme.

**Packet 1 characterization (commit `000508d`):**
- Added `describe('Refactor pilot 2 (A-narrow) pre-move characterization')` to `src/components/__tests__/Slice4Wiring.test.tsx`: **+267 lines, 0 deleted**, 6 new `it` cases (all 5 call sites pinned; Layer 1 oracle + Layer 2 `vi.spyOn(Date.prototype, 'toLocaleString')` + invalid passthrough for `''`/`not-a-date` at line-1125 site; exact size strings `201 B` / `606 B` at line-1444 site).
- **First proof (unmodified production code):** spy interception confirmed under Vitest 5.1.2 + jsdom; expected call args `(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })`, exact 4 keys; invalid inputs call `toLocaleString` 0 times. All pre-move reachability checks passed; Packet 1 stop triggers did not fire.
- Targeted run: `npx vitest run src/components/__tests__/Slice4Wiring.test.tsx` → **9/9 passed** (3 existing + 6 new).
- After test commit: B3 exit 0, B4 exit 0, B5 exit 0 — **41 files, 331/331 passed**. Diff audit: `Slice4Wiring.test.tsx` +267/-0, zero production files changed. Commit `000508d` is test-only.

## Refactor pilot 2 (A-narrow) after — Packet 2 move-only extraction (2026-12-25, base 1717d63)

**Extraction + rewire:**
- New `src/utils/displayFormat.ts` (17 lines): exports only `formatTimestamp(iso: string): string` and `formatDriveFileSize(sizeBytes: number): string`; imports **NONE**. Diff of lines 64–80 at base vs new module shows only `function` → `export function` on the two definitions (2 hunks, no other delta).
- `src/components/SheetsVaultTab.tsx`: one import line added (`import { formatDriveFileSize, formatTimestamp } from '../utils/displayFormat';`) and the two private definitions deleted. Diff audit: **`1 insertion(+), 18 deletions(-)`** = import line + 17 definition lines + one separating blank line; no call-site, JSX, copy, state, or ordering changes.
- New `src/utils/__tests__/displayFormat.test.ts` (91 lines): reuses Packet 1 assertions verbatim against imports — Layer 1 oracle (5 valid ISO inputs), Layer 2 spy (`undefined` locale + exact 4-key options), invalid passthrough (`''`, `'not-a-date'`, `'2026-13-45'`, zero calls), exact size table (14 cases incl. `0/-1/NaN/±Infinity → '—'`, `512.5 → '512.5 B'`, `1048575 → '1024.0 KB'`, `1048576 → '1.0 MB'`, `1024 MiB → '1024.0 MB'`, `2.5 GiB → '2560.0 MB'`).
- Packet 1 characterization unchanged post-move: `git diff 000508d -- src/components/__tests__/Slice4Wiring.test.tsx | wc -l` → `0`.

**Per-edit gates (B3+B4+B5 after each edit):**
| Edit | B3 typecheck | B4 lint | B5 unit tests |
|---|---|---|---|
| 1. Create `src/utils/displayFormat.ts` | exit 0 | exit 0 | exit 0 — 331/331 |
| 2. Rewire `SheetsVaultTab.tsx` (import + delete defs) | exit 0 | exit 0 | exit 0 — 331/331 |
| 3. Add `src/utils/__tests__/displayFormat.test.ts` | exit 0 | exit 0 | exit 0 — **42 files, 354/354 passed** |
| Final re-run | exit 0 | exit 0 | exit 0 — **42 files, 354/354 passed** |

**Checkpoint gates (B6–B10):**
- **B6:** `npm run build` exit 0; asset count 6 (unchanged; hash filenames renamed, no new chunk/asset); asset total **2,838,778 bytes** vs baseline **2,838,778** → delta **0 bytes (0.0000%)**, within +1% gate.
- **B7:** `npm run check:pii` exit 0 — `PII_CLEAN (201 text files scanned)`.
- **B8:** `npm run security:check -- --strict` exit 0 — `Status: PASS — 0 Unmitigated Security Findings Detected`, 0 active KEV matches.
- **B9 after (working tree, production scan):**
```text
src/utils/displayFormat.ts:1:export function formatTimestamp(iso: string): string {
src/utils/displayFormat.ts:12:export function formatDriveFileSize(sizeBytes: number): string {
src/components/SheetsVaultTab.tsx:1108: Synced {formatTimestamp(sheet.lastSyncedAt)}
src/components/SheetsVaultTab.tsx:1254: • Scanned ${formatTimestamp(driveFolder.lastScannedAt)}
src/components/SheetsVaultTab.tsx:1426: {formatTimestamp(item.file.modifiedTime)} •
src/components/SheetsVaultTab.tsx:1427: {formatDriveFileSize(item.file.sizeBytes)}
src/components/SheetsVaultTab.tsx:1638: {formatTimestamp(snap.createdAt)} •
```
Definition counts: `formatTimestamp` **1** (`displayFormat.ts`; 0 in `SheetsVaultTab.tsx`), `formatDriveFileSize` **1** (`displayFormat.ts`; 0 in `SheetsVaultTab.tsx`); production call sites unchanged **5** (4 timestamp + 1 size). Module imports: `NONE`.
- **B10:** dedicated 390×844 Dark/Light capture (fresh Chrome process per screen, software-render flags, frozen clock `2026-12-25T01:00:00Z`, `document.fonts.ready` awaited before capture, toasts/caret hidden; full-page Vault screens; e2e harness not edited). Baseline captured from a clean detached `1717d63` worktree build; after captured from final build. Same-build repeatability verified 3/3 byte-identical before baseline capture. **All 8 screens PIXEL-BYTE-IDENTICAL baseline vs after** (4 states × Dark/Light):
```text
dark-01-entry-control:     eeb6d829f7b6c56ce1eaa760acf4151121e6a7dbc7ed63c3f091d4be9af45b91
dark-02-sync-seeded:       eab6128b49264ead9c62543225194185d71202a89742d72ffc79a0d7db6885af
dark-03-sync-scanned:      1b580194b6cf6d5a2dd5965cee19620687e3c96825136e03f17d84c09ac1f6d6
dark-04-backup-snapshot:   d32e92185f7380c28b56f64bb19263f281a1d2b4fc7f68f9752281953be98337
light-01-entry-control:    be2c6b2009de6986fc3e8522bcff5ab5066eb6d2648e63edf41a14d77e12e121
light-02-sync-seeded:      e89565bd46823098e1d2a16bcec64d91e9da935f2a2287a718f9e98e2a8da25f
light-03-sync-scanned:     c8e563a855ec97888a68ee3aca9d1ca864b90dfe57d0060e9767e84d00048b8f
light-04-backup-snapshot:  6c4035b2a81e893132f23bf8ec2ae3db9abf53e099aa99a2f5e9214015d4777f
```
B10 screens inspected (Dark + Light): entry control, seeded Sync (Saved Sheet Switcher timestamps incl. `not-a-date` passthrough; Drive folder `Scanned` timestamp), Demo Drive scan rows (`201 B` / `606 B`), Backup snapshot row; no overlap/wrapping regression. Full `python3 -u e2e/run_qa.py` on built preview: **12/12 scenarios passed**, 0 console/page errors. Preview stopped; **port 4173 confirmed released** (`lsof` empty). E2E's rewritten tracked `docs/screenshots/*.png` were restored to base so PR diff stays scoped.

**Baseline vs after table:**
| # | Metric | Baseline (`1717d63`) | After (working tree) |
|---|---|---|---|
| B1 | Branch/base | `feat/refactor-a-narrow-display-format` @ `1717d63` clean | + test commit `000508d`; code edits uncommitted |
| B2 | LOC | `SheetsVaultTab.tsx` 2,715 · src total 54,894 | `SheetsVaultTab.tsx` 2,698 · `displayFormat.ts` 17 · `displayFormat.test.ts` 91 · src total 55,252 |
| B3 | Typecheck | exit 0 | exit 0 |
| B4 | Lint | exit 0 | exit 0 |
| B5 | Tests | 41 files / 325 passed | **42 files / 354 passed** |
| B6 | Build bundle | 2,838,778 B · 6 assets | 2,838,778 B · 6 assets (**0 B, 0.0000%**) |
| B7 | PII | exit 0 · 199 files clean | exit 0 · 201 files clean |
| B8 | Security | exit 0 · PASS | exit 0 · PASS |
| B9 | Definitions | 1+1 in `SheetsVaultTab.tsx` | **1+1 in `displayFormat.ts`; 0 in `SheetsVaultTab.tsx`**; call sites 5 |
| B10 | Screens / E2E | 8 screens captured (baseline) | **8/8 byte-identical**; E2E 12/12 |

**Pre-registered adopt/kill gates (§5):**
- Kill triggers: none observed — B3–B8 all green; B10 all 8 screens byte-identical (no pixel/text diff outside timestamp spans); no existing assertion edited/deleted; Packet 1 characterization byte-unchanged post-move; locale argument remains literally `undefined`, options unchanged, invalid passthrough unchanged; bodies verbatim (only `export` delta); definition counts 1+1 in new module and 0 remaining in component; bundle delta 0 B and no new chunk/asset; Builder's review-round count zero so far (independent reviewers pending), no security-blocking finding from Builder gates.
- Adopt conditions: all gates green; structure delta honest — `SheetsVaultTab.tsx` loses its 17-line private helper block (+ separator blank) and gains one import line; `displayFormat.ts` dependency-free; repo LOC grows (no LOC win claimed); direct unit cover goes 0 → §2 tables; locale-bearing UI-adjacent method survived characterization-before-move.
- **Builder verdict: measurable gates pass / no kill trigger; final adopt-kill decision awaits Chief + independent PR Reviewer + Security Reviewer (not self-approved).**

**Gates run / not run:** Ran B1–B10 (B10 dedicated 390×844 Dark/Light capture + full `e2e/run_qa.py`), per-edit B3–B5 after every Packet 2 edit, Packet 1 characterization green pre-move, preview stopped with port 4173 released. Not run by Builder: independent PR Reviewer and Security Reviewer passes (Chief to dispatch), remote GitHub Actions CI (triggered by PR; not awaited in this session), no Notion/Supermemory writes, no Sheet writes, no skill drafted.

**Actuals:** harness did not report executor input/output token counts or review rounds; none invented. Wall-clock window observed from task timestamps: ~09:41–10:21 SGT (`01:41Z–02:21Z`), single session. Baseline test suite: 41 files / 325 tests.

---

## Tracks F8b–F8d & F7a–F7b Complete — Pure Engines, Importers & Insurance Card (`2026-12-26`)
- **Timestamp:** 2026-12-26T13:42:00Z
- **Status:** COMPLETE (merged on `main` at `8e31137`)
- **Merged PRs (independent, zero-conflict squash merges):**
  - **PR `#20` (`2017d3e`, Track F8b):** `src/services/firePlanner.ts` + `src/services/__tests__/firePlanner.test.ts` (`+34` tests) — pure FIRE number, Fisher real return, closed-form years-to-FI (positive/zero/negative real returns), target retirement-age solver (Coast FIRE floor + bracketed-bisection return solver), individual/couple toggle, and `MonthlySummary`/`NetWorthSummary` adapter (`includeRetirementWealth: false` default).
  - **PR `#21` (`40fd0cc`, Track F8c):** `src/services/cpfProjector.ts` + `src/services/__tests__/cpfProjector.test.ts` (`+12` tests) — beta CPF OA/SA/MA projector to age 55 reusing `sgReferenceTables.ts` (pinned 2025–2027 BRS/FRS/ERS, escalated post-2027 cohorts, `S$8,000` OW ceiling, `+1%` extra interest on first `S$60k` combined / `S$20k` OA credited to SA `<55`), CPF Board source links, and explicit `beta: true` disclaimer.
  - **PR `#22` (`a3a234c`, Track F8d):** `src/services/ilpAnalyser.ts` + `src/services/__tests__/ilpAnalyser.test.ts` (`+10` tests) — educational-only ILP fee-drag / DIY-vs-ILP illustrator (`4.5% / 6.5% / 8.5%` gross scenarios, exit-charge schedule, `diyStartMode`, term-insurance deduction, `sanitizePolicyText` redaction) and coverage-multiple needs-gap arithmetic reusing `computeProtectionSummary`.
  - **PR `#23` (`c4442a9`, Track F7a):** `src/components/BankImportModal.tsx`, `src/components/IbkrImportModal.tsx`, `src/components/InvestmentsTab.tsx`, `src/components/__tests__/TrackF7aImporters.test.tsx` (`+3` tests) — Spendee CSV toggle with live FX rates, budget-first matching, and `FX review needed` row badges; *"Broker / IBKR Import"* modal with wrapping flex beta selector (`IBKR`, `Moomoo (Beta)`, `Syfe (Beta)`, `Endowus (Beta)`, `StashAway (Beta)`) and skipped cash-movement warnings.
  - **PR `#24` (`8e31137`, Track F7b):** `src/components/InsuranceProtectionCard.tsx`, `src/store/financeStore.tsx`, `src/components/AccountsInvestTab.tsx`, `src/components/__tests__/InsuranceProtectionCard.test.tsx` (`+4` tests) — compact tap-to-expand card (`#card-insurance-protection`) in `Accounts & CPF` persisted under `Settings.insurance_policies`, redacting 7+ digit policy numbers via `sanitizePolicyText`, with cash surrender value kept strictly separate from liquid net worth / emergency runway.
- **Combined Verification on `main` (`8e31137`):**
  - `npm run typecheck` (`tsc -b --noEmit`): exit 0
  - `npm run lint` (`oxlint --deny-warnings`): `0 warnings and 0 errors` (`152` files, `116` rules)
  - `npm test` (`vitest run`): **`47/47` files, `417/417` passed** (note 1st combined run hit a `5000ms` PBKDF2 timeout flake in unrelated `security.test.ts` at `5026ms` under 47 parallel jsdom workers; passed cleanly on rerun)
  - `npm run build`: clean Vite + Workbox (`18` precache entries, `3092.59 KiB`)
  - `npm run check:pii`: `PII_CLEAN (210 text files scanned)` · `npm run check:pii:test`: `12/12` passed
  - `npm run security:check -- --strict`: `Status: PASS — 0 Unmitigated Security Findings Detected` (`503` pkgs OSV.dev, `0` active KEV)
  - `npm run fixtures:check`: `FIXTURES_CLEAN`
  - Playwright E2E (per UI PRs `#23` & `#24`): `12/12` scenarios passed (`0` console/page errors); `390×844` Dark/Light visual audit passed (caught & fixed `.revamp-subtabs` truncation on `#broker-source-selector` in `#23`; pre-existing narrow-width clipping on `#btn-toggle-bank-guide` logged under Track F9).
  - Remote GitHub Actions (`8e31137`): CI `51955605422` (`success`), Security Sentinel `51955605415` (`success`), Deploy PWA to GitHub Pages `51955605423` (`success`).
- **Next Action:** Track F9 polish/decumulation items (after primary-source CPF/IRAS verification pass) or optional compact UI cards wiring F8b/F8c/F8d calculators.

---

## Fix A — Single Passkey Auto-Prompt per Lock Episode (`2026-12-26`)
- **Timestamp:** 2026-12-26T14:22:00Z
- **Status:** IN PROGRESS (feature branch `fix/passkey-single-autoprompt`, PR pending against `main`; not merged)
- **Base:** `origin/main` `8dfa1f6`
- **Root cause (proven):** `src/components/PinLockScreen.tsx` has one `#btn-unlock-passkey` render site (DOM check = 1 button), and `passkey.ts` calls `navigator.credentials.get()` once per `unlockWithPasskeyConfig`. The duplicate prompt came from the `visibilitychange` hidden handler resetting `autoAttemptedRef.current = false` after the auto-attempt had already consumed this lock episode. Returning to `visible` therefore re-armed `triggerAutoPasskey` and fired a second `credentials.get()`.
- **Failing-first regression test:** `src/components/__tests__/PinLockScreen.test.tsx` — `renders one passkey button and auto-prompts only once per lock episode across visibility changes` failed before the fix with `expected "vi.fn()" to be called 1 times, but got 2 times` (pre-fix counts: DOM buttons `1`, `credentials.get` calls `1` on mount → `2` after hidden→visible).
- **Fix (one focused change):** removed the hidden-handler reset of `autoAttemptedRef`, added an in-flight guard in `triggerAutoPasskey`, and consumed the episode on deliberate manual passkey taps so visibility changes cannot auto-prompt again while a manual tap still works. Preserved cooldown checks, silent-dismiss hint, and abort on PIN input/unmount.
- **Post-fix evidence:**
  - Unit/component: `PinLockScreen.test.tsx` `4/4` passed (visibility cycle stays at 1 call; manual tap after dismissal reaches 2 calls; typing PIN aborts pending prompt; StrictMode double-mount still 1 call/1 button).
  - Built-preview browser instrumentation (`390×844`, mocked `navigator.credentials.get`): `{"initial_auto_calls":1,"passkey_buttons_in_dom":1,"calls_after_visibility_cycle":1,"calls_after_manual_tap":2,"dark_overflow":0,"light_overflow":0,"console_errors":0,"page_errors":0}`.
  - `390×844` Dark and Light lock-screen screenshots with passkey enabled inspected: one passkey button, one prompt state, zero overlap/clipping, `0` console/page errors.
- **Gates run:**
  - `npm run typecheck` (`tsc -b --noEmit`): exit `0`
  - `npm run lint` (`oxlint --deny-warnings`): exit `0` (0 warnings, 0 errors)
  - `npm test` (`vitest run`): `48` files / `421` tests passed
  - `npm run build`: PASS (`18` Workbox precache entries, `3078.75 KiB`)
  - `npm run security:check -- --strict`: PASS — `0` Unmitigated Security Findings (`503` packages via OSV.dev, `0` active KEV matches)
  - `npm run check:pii`: `PII_CLEAN (211 text files scanned)` · `check:pii:test`: `12/12` · `fixtures:check`: `FIXTURES_CLEAN`
  - Playwright `e2e/run_qa.py` (built preview port `4173`): `12/12` scenarios passed, `0` console/page errors; preview stopped and port released.
- **Not run:** remote GitHub Actions CI/Security Sentinel are triggered by the PR and reported there; no merge/deploy.

---

## T1 Rebase Addendum — Fix A (`2026-12-26`, rebased onto `main` `1bb681e`)
- **Rebased head:** `fix/passkey-single-autoprompt` rebased cleanly (0 conflicts) onto `1bb681e` (T1 `#30` + U2 `#31`).
- **T1 alignment:** `PinLockScreen.test.tsx` (behavioral PIN-lock/Passkey suite) now uses `__setPbkdf2IterationsForTest(1000)` in `beforeEach` and resets to `null` in `afterEach`, per `docs/TESTING_GUIDELINES.md` §3; the real `describe('crypto')` suite in `security.test.ts` remains on real 600,000 iterations.
- **Gates run:**
  - `npm run test:dom -- src/components/__tests__/PinLockScreen.test.tsx`: **1 file / 4 tests passed** (`3.37s`).
  - `npm run test:dom`: **15 files / 120 tests passed** (`15.61s`).
  - `npm run verify:quiet`: `PASS typecheck (902ms)` · `PASS lint (1.1s)` · `PASS test (20.7s) — 49 files / 425 tests` · `PASS build (4.5s)` · `PASS check:pii (255ms)` · `PASS check:pii:test (4.1s)` · `PASS security:check (2.7s)` · `PASS fixtures:check (1.2s)` · `ALL PASS (35.5s)`.
  - Bundle audit: `NO_TEST_HOOK_LEAK`; `6e5` retained (`2` hits in `dist/assets/index-*.js`), `600000` literal `0` hits; production hook absent.
  - `npm run e2e:smoke`: **PASS** (`dark + light, 5 tabs, 390x844, 0 errors, 0 overflow`).
  - `python3 -u e2e/run_qa.py`: **12/12** scenarios passed, `0` console/page errors; preview stopped/port released.
  - Built-preview passkey instrumentation: `{"initial_auto_calls":1,"passkey_buttons_in_dom":1,"calls_after_visibility_cycle":1,"calls_after_manual_tap":2,"dark_overflow":0,"light_overflow":0,"console_errors":0,"page_errors":0}`; fresh Dark/Light lock-screen screenshots inspected (single passkey button/prompt state, clean).
- **Not run:** no merge/deploy; final visual E2E remains with Antigravity/I. M. per protected security-lock-screen rule; historical pre-T1 entry above untouched.

## Track F9a — Pure Retirement Decumulation Engines (`2026-12-26`)
- **Timestamp:** 2026-12-26T14:00:00Z
- **Status:** IN PROGRESS (feature branch `feat/f9a-retirement-decumulation`, PR pending against `main`; not merged)
- **Base:** `origin/main` `8dfa1f6` (PR `#25` docs sync; branch started from `8e31137` and rebased cleanly onto `8dfa1f6` before final commits)
- **Scope decision:** First independently testable Track F9 slice — pure decumulation engines only. F9 UI cards (F8b/F8c/F8d and F9a), automated `390×844` Light-mode screenshot audit, `#btn-toggle-bank-guide` narrow-width clipping fix, touch swipe actions, and verified native DBS/POSB/OCBC/Citibank SG/HSBC SG layouts are explicitly deferred (bank layouts blocked on verified fixtures; existing beta warnings remain).
- **Design & plan docs:** `docs/superpowers/specs/2026-12-26-track-f9a-retirement-decumulation-design.md`, `docs/superpowers/plans/2026-12-26-track-f9a-implementation.md`.
- **Primary-source verification (2026-12-26, public government pages only):**
  - CPF Board — "How much CPF payouts can I get every month?" (`https://www.cpf.gov.sg/service/article/how-much-cpf-payouts-can-i-get-every-month`): pinned official 2026 Standard Plan table rows for S$50,000 / S$110,200 / S$150,000 / S$220,400 / S$300,000 / S$440,800 RA at 55, male member, payouts from 65 and 70.
  - CPF Board — CPF LIFE pages: payouts start ages 65–70, up to 7% higher per deferred year, Escalating starts ~20% lower and grows 2%/year, Basic uses ~10%–20% RA premium and pays from RA until 90 with payouts falling when combined balances drop below S$60,000, auto-inclusion needs at least S$60,000 RA. CPF publishes no Basic/Escalating payout table → labelled `official_rule_estimate` / `illustrative_model` with editable assumptions and warnings.
  - IRAS — "Tax on SRS withdrawals": 50% taxable + no 5% penalty on/after prescribed retirement age over a 10-year window; 100% taxable + 5% penalty on early withdrawals; remaining balance after the window deemed withdrawn (50% taxable); prescribed retirement age 64 from 1 Jul 2026.
- **Implemented files (created):**
  - `src/services/cpfLifePayout.ts` — verified Standard table + lookup/interpolation, all three plan projections, confidence labels, disclaimers/sources/warnings.
  - `src/services/propertyEquity.ts` — non-liquid net equity bucket, explicit `includeInRetirementPlan` toggle, lease remaining years / short-lease warnings, CPF-monies informational note.
  - `src/services/srsDecumulation.ts` — IRAS withdrawal tax helper reusing resident tax brackets, level/fixed annual withdrawal projection, early rows, 10-year window deemed withdrawal, growth support.
  - `src/services/retirementDecumulation.ts` — income-floor drawdown simulation, baseline/early-bear/late-bear/sustained-low scenarios, min/median/max stress bands, explicit property-equity integration toggle.
  - `src/services/__tests__/cpfLifePayout.test.ts` (`11` tests), `propertyEquity.test.ts` (`6`), `srsDecumulation.test.ts` (`13`), `retirementDecumulation.test.ts` (`14`) — synthetic-only Red-Green TDD (`+44` tests).
  - `docs/superpowers/specs/2026-12-26-track-f9a-retirement-decumulation-design.md`, `docs/superpowers/plans/2026-12-26-track-f9a-implementation.md`.
- **Per-edit gate evidence (after each task):**
  - Task 1 (`cpfLifePayout`): `npm run typecheck` exit 0 · `npm run lint` exit 0 · `npm test` 48 files / 428 tests passed.
  - Task 2 (`propertyEquity`): `npm run typecheck` exit 0 · `npm run lint` exit 0 · `npm test` 49 files / 434 tests passed.
  - Task 3 (`srsDecumulation`): `npm run typecheck` exit 0 · `npm run lint` exit 0 · `npm test` 50 files / 447 tests passed.
  - Task 4 (`retirementDecumulation`): `npm run typecheck` exit 0 · `npm run lint` exit 0 · `npm test` 51 files / 461 tests passed.
- **Checkpoint verification (exact outputs):**
  - `npm run typecheck` (`tsc -b --noEmit`): exit `0` (no diagnostics).
  - `npm run lint` (`oxlint --deny-warnings`): exit `0` (no diagnostics; `0` warnings, `0` errors).
  - `npm test` (`vitest run`): `Test Files  51 passed (51)` · `Tests  461 passed (461)` · exit `0`.
  - `npm run build` (`tsc -b && vite build`): exit `0`; `✓ built in 1.37s`; `PWA v2.0.0` `precache  18 entries (3078.73 KiB)`; `files generated: dist/sw.js, dist/workbox-abeb32eb.js` (non-fatal Vite chunk-size warning only).
  - `npm run security:check -- --strict`: exit `0`; `Status: PASS — 0 Unmitigated Security Findings Detected`; `Packages Audited: 503 via OSV.dev`; `Unmitigated Active KEV Matches: 0`; local runtime `v24.15.0`, CI workflow Node major `v24`.
  - `npm run check:pii`: exit `0` — `PII_CLEAN (220 text files scanned)`.
  - `npm run check:pii:test`: exit `0` — `12/12 cases passed`.
  - `npm run fixtures:check`: exit `0` — `FIXTURES_CLEAN (fixtures/starter-workbook/ matches generator output)`.
  - PII grep audit (`U[0-9]{7}`, 16-digit card pattern, spreadsheet URLs): only pre-existing synthetic fixtures matched (`U0000000`, `0000-0000-0000-1234`, placeholder/sample Sheet URLs); zero matches in new F9a files.
- **Gates not run:** Playwright `e2e/run_qa.py` and `390×844` Dark/Light screenshot inspection — not applicable because this slice changed only pure `src/services/` modules and docs (no UI, routing, store, PWA config, or security screen). Remote GitHub Actions CI/Security Sentinel are triggered by the PR; status reported on the PR rather than awaited in-session.
- **Next Action:** Open/merge the F9a PR after independent review; then schedule a UI-wiring slice for the F9a engines and the remaining Track F9 polish items (F8 calculator cards, Light screenshot audit + `#btn-toggle-bank-guide` clipping fix, swipe actions, verified native SG bank layouts once fixtures are available).

---

## T1 Rebase Addendum — Fix/Track F9a (`2026-12-26`, rebased onto `main` `1bb681e`)
- **Rebased head:** `feat/f9a-retirement-decumulation` rebased cleanly (0 conflicts) onto `1bb681e` (T1 `#30` + U2 `#31`).
- **Tiered classification:** all 4 new service test files classify into Vitest `unit` (node) project — `cpfLifePayout.test.ts`, `propertyEquity.test.ts`, `srsDecumulation.test.ts`, `retirementDecumulation.test.ts` (`4 files / 44 tests` in `unit`).
- **Gates run:**
  - `npm run test:fast`: **38 files / 349 tests passed** (`5.45s`).
  - `npm run verify:quiet`: `PASS typecheck (1.3s)` · `PASS lint (1.7s)` · `PASS test (22.1s) — 52 files / 465 tests` · `PASS build (5.8s)` · `PASS check:pii (299ms)` · `PASS check:pii:test (4.1s)` · `PASS security:check (2.7s)` · `PASS fixtures:check (1.1s)` · `ALL PASS (39.0s)`.
  - Bundle audit: `NO_TEST_HOOK_LEAK`; `6e5` retained (`2` hits in `dist/assets/index-*.js`), `600000` literal `0` hits.
- **Not run:** Playwright local E2E not required for pure services per `docs/TESTING_GUIDELINES.md` path-gated matrix (CI `e2e-smoke` runs in GitHub Actions); historical pre-T1 entry above untouched.
## Fix B — Home Current-Month Default & Incoming Roll-up (`2026-12-26`)
- **Timestamp:** 2026-12-26T14:32:00Z
- **Status:** IN PROGRESS (feature branch `fix/home-current-month-incoming`, PR pending against `main`; not merged)
- **Base:** `origin/main` `8dfa1f6`
- **Bug 2 — Home opened on latest-input month instead of current month**
  - **Root cause (proven):** `src/utils/calculations.ts` `deriveInitialActiveMonth` returned the latest rich/real/valid transaction month (e.g., future April 2027), and `financeStore.tsx` initialised `activeMonth` from persisted `prefs.activeMonth` before deriving. Both paths let future/past input steer the opening month.
  - **Failing-first tests:** `calculations.test.ts` — future/past latest-input month ignored, empty list returns current month, local-date boundary (`2026-12-31 23:30` → `2026-12`, `2027-01-01 00:30` → `2027-01`); `HomeTab.test.tsx` — opens current month with persisted `activeMonth: '2027-04'` and future input; Today button returns from a manually viewed month.
  - **Fix:** `getCurrentYearMonth(now)` uses local `getFullYear`/`getMonth`; new `getLocalIsoDate`; `deriveInitialActiveMonth` always returns current local month; FinanceProvider startup ignores persisted `activeMonth`. Home `#btn-home-today` ("Today") returns to current month; Home-only per report — Overview shares `activeMonth` so startup-overview is also current, with no separate Overview Today button added.
- **Bug 3 — Future-dated Home cards rolled up as "Incoming"**
  - **Root cause (proven):** `HomeTab.tsx` rendered every `groupedByDate` date group directly; dates after local today were indistinguishable from posted days.
  - **Failing-first tests:** `HomeTab.test.tsx` — future groups collapsed under Incoming, expand shows rows, all-future month shows no false empty state, filters partition Incoming, today/yesterday remain visible.
  - **Fix:** date groups partition after owner/search/type/category filtering using local today (`group.date > todayIso`); one collapsible roll-up labelled exactly `Incoming` with count/net summary, `aria-expanded`/`aria-controls`, collapsed by default per viewed month; expanded keeps per-date subheads/rows; empty state only when both posted and incoming are empty; existing `Scheduled Upcoming` strip untouched.
- **Screenshot-review catch & fix:** first Dark capture showed Today button pushing active December pill off-screen; narrowed Home pill range to `-2..+1` and corrected `.home-today-pill` specificity; re-captured and re-inspected clean.
- **Gates run:**
  - `npm run typecheck`: exit `0` · `npm run lint`: exit `0` (0 warnings/errors)
  - `npm test`: `48` files / `424` tests passed (`+7` tests: 3 updated calculations + 5 new HomeTab)
  - `npm run build`: PASS (`18` Workbox precache entries, `3080.42 KiB`)
  - `npm run security:check -- --strict`: PASS — `0` Unmitigated Security Findings (`503` packages via OSV.dev, `0` active KEV)
  - `npm run check:pii`: `PII_CLEAN (211 text files scanned)` · `check:pii:test`: `12/12` · `fixtures:check`: `FIXTURES_CLEAN`
  - Playwright `e2e/run_qa.py` on built preview port `4173`: `12/12` scenarios passed, `0` console/page errors; preview stopped and port released.
  - Built-preview browser checks (`390×844`): `{"home_overflow_initial":0,"today_button_visible":true,"jan_header_after_pill":"Net Cash Flow · January 2027","header_after_today_button":"Net Cash Flow · December 2026","incoming_visible_after_future_add":true,"incoming_aria_expanded_before":"false","incoming_aria_expanded_after":"true","incoming_summary":"Incoming | 1 entry · -S$50.00","light_overflow":0,"dark_overflow_end":0,"console_errors":0,"page_errors":0}`.
  - Dark and Light `390×844` Home screenshots inspected (Today button, current month pill visible, Incoming collapsed and expanded) — zero overflow/overlap, `0` console/page errors.
- **Not run:** remote GitHub Actions CI/Security Sentinel triggered by PR; no merge/deploy; no Sheet schema change.

---

## T1/U2 Rebase Addendum — Fix B (`2026-12-26`, rebased onto `main` `1bb681e`)
- **Rebased head:** `fix/home-current-month-incoming` rebased onto `1bb681e` (T1 `#30` + U2 `#31`). One expected conflict in `src/components/HomeTab.tsx` resolved; `revamp.css` auto-merged with Today/Incoming styles retained.
- **U2 integration (resolved conflict):** preserved U2's Tab 1 Home dashboard (`OverviewTab`, 5 locked cards, live Layout Editor), Tab 3 Activity feed (`HomeTab`), slim `#activity-month-strip`, collapsible `#activity-scheduled-card`, `data-activity-card-id` ordering, and mounts. Integrated fix: local-current-month startup ignoring persisted month, Today button (`#btn-home-today`) in Activity month-pill strip, collapsed Incoming future-group roll-up (`#btn-toggle-incoming`, `aria-expanded`/`aria-controls`) inside the `activity-feed` card, Today/Incoming state preserved across layout ordering. **Semantics decision:** Today/Incoming live in the feed now labelled **Activity**; new Home dashboard (`OverviewTab`) shares current-month startup but has no duplicate Today button (verified in test).
- **Tests adapted:** `HomeTab.test.tsx` updated from legacy hero/card assertions to U2 Activity DOM (`#activity-month-strip`, no hero), added Home-dashboard current-month/no-Today regression; `calculations.test.ts`, `TrackU2LayoutAndTabs.test.tsx`, `layoutConfig.test.ts` green.
- **Gates run:**
  - `npm run test:fast`: **34 files / 307 tests passed** (`4.83s`).
  - `npm run test:dom`: **15 files / 122 tests passed** (`15.75s`).
  - `npm run verify:quiet`: `PASS typecheck (1.2s)` · `PASS lint (1.2s)` · `PASS test (19.5s) — 49 files / 429 tests` · `PASS build (4.8s)` · `PASS check:pii (265ms)` · `PASS check:pii:test (4.1s)` · `PASS security:check (3.6s)` · `PASS fixtures:check (1.1s)` · `ALL PASS (35.8s)`.
  - Bundle audit: `NO_TEST_HOOK_LEAK`; `6e5` retained (`2` hits), `600000` literal `0` hits.
  - `npm run e2e:smoke`: PASS (`dark + light, 5 tabs, 390x844, 0 errors, 0 overflow`); `python3 -u e2e/run_qa.py`: **12/12** scenarios passed (`0` console/page errors).
  - Fresh built-preview checks (`390×844`): Home dashboard visible (`#overview-safe-to-spend`, `#home-card-recent`), **0** Today buttons on Home dashboard, overflow `0`; Activity Today visible, Incoming `aria-expanded false → true`, Jan strip `Jan +S$0.00 -S$0.00 +S$0.00` → Today returns to `Dec +S$6,500.00 -S$2,738.30 +S$2,261.70`; Light overflow `0`; `0` console/page errors. Dark/Light Home-dashboard and Activity-feed/Incoming screenshots inspected clean.
- **Not run:** no merge/deploy; protected store + UI remain flagged for Antigravity/I. M. final visual E2E; historical pre-T1 entry above untouched.
## Public README, SETUP/SECURITY Consistency, Version 1.0.0 & Fresh Screenshots (`2026-12-26`)
- **Timestamp:** 2026-12-26T14:55:00Z
- **Status:** IN PROGRESS (feature branch `docs/readme-public-refresh`, stacked on `fix/home-current-month-incoming` PR `#28` so Home screenshots show the fixed Today/current-month UI; PR pending against `main`; not merged)
- **Version decision:** `package.json` / `package-lock.json` bumped from `0.0.0` to **`1.0.0`** and shown identically in `README.md`. Evidence: live PWA on GitHub Pages, Tracks F0–F8 merged on `main` (PRs `#20–#25`), no git tags/releases exist, no breaking API or storage change. No tag/release/deploy created; bump takes effect when the PR merges.
- **README restructure:** Human-readable intro, live link, version 1.0.0, curated 390×844 Dark screenshots (Vault Lock, Overview, Home, Budgets → Recurring, Accounts → Portfolio, Vault) + Light parity samples (Overview, Home); 3 ways consistent with SETUP (Demo/Local, Apps Script Bridge, self-hosted BYO OAuth); user + developer install steps verified against `package.json`/CI (Node 24, SHA-256 Git note, no invented commands); distilled feature summary; verified Google APIs/permissions table (Sheets API v4 `spreadsheets`, optional Drive API v3 `drive.readonly`, Google Identity Services, `=GOOGLEFINANCE` inside user Sheet, Apps Script Bridge, optional Twelve Data/EODHD, disclosed Google Fonts); honest privacy/OWASP section; sourced limitations; documentation map.
- **SETUP/SECURITY consistency fixes:** unified way numbering (Way 2 Bridge / Way 3 self-hosted fork), replaced stale `Sheets`/`Activity`/`Invest` navigation references with `Vault`/`Home`/`Accounts → Portfolio → IBKR`, disclosed Local Vault/snapshots are unencrypted until PIN is set, clarified OAuth token storage (memory-only by default; PIN-encrypted `meridian_oauth_cache_v1` when PIN enabled), removed PQC `128-bit equivalent` overclaim and documented PIN-bounded strength + offline-guess caveat, documented 24-char Recovery Key, dated 503-package/KEV snapshot, tightened Bridge quota wording. In-app `NoApiGuideModal.tsx` copy updated to match (`Vault → Backup/Sync`, any Google account, PIN-encryption prerequisite). `docs/ROADMAP.md` stale F6 "UI queued in F7" labels updated and engineering-backlog note added (no F7/F8 checkbox re-sync).
- **Screenshots (production build, Demo Mode synthetic data only, 390×844 @2x = 780×1688):** `1-login.png`, `2-overview.png`, `3-activity.png` (Home with fixed Today button/current month pill), `4-recurring.png`, `5-invest.png`, `6-sheets.png`, `7-overview-light.png`, `8-home-light.png`. All 8 visually inspected: single passkey/PIN lock layout, no header/nav/FAB overlap, charts proportional, clean Dark/Light parity, zero horizontal overflow, `0` console/page errors. Screenshot PII audit: Demo Mode synthetic data only.
- **Reader test (fresh no-context subagent):** Answered 8 visitor questions (what/cost/iPhone+3 ways/Google permissions/privacy/limitations/developer quickstart/docs map). Confirmed no broken relative links or screenshot paths and consistent version/OAuth limits/PIN length/scopes. Gaps found and fixed: unencrypted Local Vault before PIN caveat, stale `Sheets`/`Activity`/`Invest` routes, conflicting Option/Way numbering, PQC overclaim, stale SECURITY token-storage lines, Bridge "unlimited" wording, missing Recovery Key docs, Google Fonts disclosure, stale ROADMAP F6 text, e2e prerequisites/Git wording, SETUP `\$` escaping, PWA expansion. Residual noted: `NoApiGuideModal` option headings still use "Option" internally while README uses "Way" (numbers 1–3 now align), no `CONTRIBUTING.md` (AGENTS.md remains contributor guide), and engineering-history jargon in ROADMAP/AGENTS is intentional for contributors.
- **Gates run (final code):**
  - `npm run verify` (`typecheck` + `lint` + `test` + `build` + `check:pii` + `check:pii:test` + `security:check -- --strict`): exit `0`
  - `npm run typecheck` exit `0` · `npm run lint` exit `0` (0 warnings/errors)
  - `npm test`: `48` test files / `424` tests passed
  - `npm run build`: PASS (`18` Workbox precache entries, `3080.53 KiB`)
  - `npm run security:check -- --strict`: PASS — `0` Unmitigated Security Findings (`503` packages via OSV.dev, `0` active KEV)
  - `npm run check:pii`: `PII_CLEAN (211 text files scanned)` · `check:pii:test`: `12/12` · `fixtures:check`: `FIXTURES_CLEAN`
  - Relative link/screenshot existence check (README/SETUP/SECURITY): `62` links checked, `0` missing; `8/8` screenshots present at `780×1688`.
  - Playwright `e2e/run_qa.py` on built preview port `4173`: `12/12` scenarios passed, `0` console/page errors; preview stopped and port released.
- **Not run:** remote GitHub Actions CI/Security Sentinel triggered by the PR; no merge/tag/release/deploy; no Notion/Supermemory/Sheet writes.

---

## Track F10 — SG Planning & FIRE Card Wiring (`2026-12-26`)
- **Timestamp:** 2026-12-26T15:18:00+08:00
- **Status:** IN REVIEW (feature branch `feat/f10-sg-planning-fire` from `main` `2c77211`; PR pending; not merged)
- **Implemented:** New `src/components/SgPlanningFireCard.tsx` mounted in `AccountsInvestTab.tsx` Accounts & CPF sub-tab after `InsuranceProtectionCard` (`#card-sg-planning-fire`), zero new tabs, zero Sheet/store/persistence changes. Segmented tabs `#btn-f10-tab-fire/cpf/ilp/later` (role tab/tablist, aria-selected, `FIRE` default):
  - **FIRE:** `buildFireInputFromAggregates` + `computeFirePlan`; household Individual/Couple toggle, editable current/target age; empty state for insufficient inputs.
  - **CPF (Beta):** `buildCpfProjectionInputFromAccounts` + `projectCpfToAge55`; projected OA+SA at 55 and BRS/FRS/ERS gap/surplus; empty state without CPF balances.
  - **ILP (Educational):** `analyseIlpFeeDrag` on recorded ILP policy + `computeInsuranceNeedsGap` on recorded policies with Low/Mid/High scenario select and engine educational disclaimers; empty state without policies.
  - **Later (Beta):** `computeCpfLifePayouts` surfacing confidence labels (Standard = `Official 2026 table`; Escalating = `Estimate (CPF rule)`; Basic = `Illustrative model`), `computeRetirementDrawdown` baseline + early-bear ending balances, `projectSrsDecumulation` level withdrawal/tax (empty without SRS), `computePropertyEquityBucket` non-liquid bucket with explicit `#chk-f10-include-property` default OFF and property value/mortgage inputs; property never added to liquid totals.
  - **Defaults chosen:** age 35, target retirement 55, CPF contributions disabled (wage not derivable), ILP 24 months paid / 15-yr projection / 1.5% policy fee / 1.2% fund OCF on first ILP policy, drawdown 30-yr horizon from current monthly expenses ×12, SRS start age 65 / 10-yr window / other chargeable income 0, property value/mortgage 0. All synthetic/derived read-only inputs; controls are local component state.
- **Tests (Red-Green first):** `src/components/__tests__/SgPlanningFireCard.test.tsx` — 5 tests (default FIRE + 4 tabs; tab switching + Beta/Educational/confidence labels; property toggle default off + non-liquid label; empty states for no CPF/no policies/no SRS; insufficient FIRE inputs). Initial test run failed missing module before implementation.
- **Gates run:**
  - `npm run verify:quiet`: `PASS typecheck (916ms)` · `PASS lint (1.1s)` · `PASS test (22.6s) — 54 files / 475 tests` · `PASS build (5.3s)` · `PASS check:pii (307ms)` · `PASS check:pii:test (4.1s)` · `PASS security:check (3.3s)` · `PASS fixtures:check (1.2s)` · `ALL PASS (38.9s)`.
  - Bundle audit: `NO_TEST_HOOK_LEAK`; `6e5` retained (`2` hits).
  - `npm run e2e:smoke`: PASS (`dark + light, 5 tabs, 390x844, 0 errors, 0 overflow`).
  - `python3 -u e2e/run_qa.py`: **12/12** scenarios passed, `0` console/page errors; preview stopped/port released.
  - Built-preview `390×844` Dark (FIRE/CPF/ILP/Later) + Light (Later) screenshots inspected; all tabs `overflow 0` and card `scrollWidth-clientWidth 0`; card mounted after Insurance (`after_insurance: true`); `0` console/page errors; labels, confidence tags and property toggle render cleanly without clipping.
- **Not run:** no merge/deploy; UI/CSS protected PR flagged for Antigravity/I. M. final visual E2E; remote CI/Security Sentinel status on PR.

---

## Track S6 — Security Sentinel Transitive Dependency Patch (`2027-01-01`)
- **Timestamp:** 2027-01-01T06:15:00Z
- **Status:** IN REVIEW (feature branch `chore/s6-security-overrides`, PR `#37` against `main`; not merged)
- **Base:** `origin/main` `6d42e88` (S6a/S6b spec sync; includes PR `#35` `lucide-react@1.96.0` merged as `a0f80ca` while S6 was being prepared; original spec base `1babd8d`).
- **Dependency remediation:** Raised `package.json` `overrides` to `"glob": "^15.0.14"` and `"minimatch": "^11.0.25"`; regenerated `package-lock.json` via `npm install` (no `npm audit fix --force`, preserving `vite-plugin-pwa@2.0.0` / Vite 8). `npm ls glob minimatch @isaacs/nonrecursive-glob-match` resolved `glob@15.0.21`, `minimatch@11.0.33`, `@isaacs/nonrecursive-glob-match@1.1.15` (all at/above patched floors; no third override needed). `npm audit`: `found 0 vulnerabilities`.
- **S6b date-rollover blocker fixed deterministically:** On 2027-01-01, `npm run fixtures:check` failed identically locally and in CI `53098598621` on `main` `a0f80ca` because `csvExport.ts` used the live UTC calendar month for `Budgets` spend rollups while the committed synthetic starter fixture is pinned to `2026-12`. Added optional `ExportTabCsvOptions { currentMonth?, nowIso? }` to `exportTabCsv` (defaults unchanged live `new Date()` for app exports), used `nowIso` for Settings CSV, and passed `{ currentMonth: FIXED_TIMESTAMP.slice(0, 7), nowIso: FIXED_TIMESTAMP }` from `scripts/generate-starter-sheet.mjs`; added a `sheets.test.ts` regression assertion covering both Budgets and Settings. Committed `fixtures/starter-workbook/` remains byte-for-byte unchanged and `fixtures:check` is now date-independent.
- **Gates run:**
  - `npm run verify:quiet`: `PASS typecheck (3.2s)` · `PASS lint (2.0s)` · `PASS test (30.5s) — Test Files 55 passed (55) | Tests 487 passed (487)` · `PASS build (5.4s)` · `PASS check:pii (551ms)` · `PASS check:pii:test (4.9s)` · `PASS security:check (4.0s)` · `PASS fixtures:check (1.5s)` · `ALL PASS (52.1s)`.
  - `security:check -- --strict`: exit `0` (OSV.dev + npm audit + CISA KEV clean; `0` unmitigated findings); build emitted Workbox `dist/sw.js` precache intact.
  - Bundle audit: `NO_TEST_HOOK_LEAK` (`__setPbkdf2IterationsForTest` 0 hits in `dist/`), `6e5` retained (`2` hits in `dist/assets/index-*.js`), `600000` literal `0` hits.
  - `npm run e2e:smoke` (temporary `npx vite preview --host 127.0.0.1 --port 4173 --strictPort`): `PASS e2e:smoke (dark + light, 5 tabs, 390x844, 0 errors, 0 overflow)`; preview stopped and port `4173` confirmed released.
- **Not run:** full `e2e/run_qa.py` (not required for dependency/docs-only slice per path-gated matrix); no merge/deploy/tag/main push. Remote GitHub Actions CI/Security Sentinel status is reported on the PR. Supersedes Dependabot PR `#36` (bumps only `minimatch`, leaving `glob@15.0.3` vulnerable); PRs `#34`/`#35` untouched.

---

## Track F11a — Pure Statement Reconciliation & Shortcut URL Engines (`2027-01-01`)
- **Timestamp:** 2027-01-01T06:22:00Z
- **Status:** IN REVIEW (feature branch `feat/f11a-reconciler-engines`, stacked on S6 `chore/s6-security-overrides` head `cda14d0` / PR `#37`; PR pending against the S6 branch; not merged)
- **Scope:** Pure engines only — zero UI/store/schema changes.
- **Red-first tests (T1 `node` project):** Added synthetic `src/services/__tests__/statementReconciler.test.ts` and extended `src/services/__tests__/quickAddUrl.test.ts` before implementation. Initial Red run failed on missing reconciler module and missing alias/template exports (`5 failed | 8 passed`), then Green after implementation.
- **Implemented files:**
  - `src/services/statementReconciler.ts` — `findStatementConflicts` (exact SGD amount, `-1..+5` day window checking both `date`/`postDate`, ±3% FX tolerance gated by bank FX indicator/foreign-currency note, 1-to-1 greedy optimal matching, High `>=85` vs Possible `60–84` scoring with reason pills), `buildHybridMergedTransaction` (preserves tap date/category/subcategory/note/owner/splitGroupId/recurringId, attaches bank externalRef/accountName when blank or matched/entryStatus `Cleared`, optional `useBankPostDate`), `findLedgerConflicts` (manual vs bank-linked ledger pairs), `parseDismissedConflictPairs`/`serializeDismissedConflictPairs` (JSON + legacy delimited tolerance, dedupe/trim, 200-key cap), pair-key helpers, and exported thresholds/constants.
  - `src/services/quickAddUrl.ts` — added `merchant`→`note`, `card`→`account`, `source` aliases with canonical precedence and OWASP sanitization; added `buildApplePayShortcutUrlTemplate` (zero-PII placeholders, sanitized base/source via `sanitizeForSheetCell`, fully encoded source).
  - `src/services/__tests__/statementReconciler.test.ts` + updated `src/services/__tests__/quickAddUrl.test.ts` — `31` tests covering post-date delay windows, `postDate` candidate checking, FX gating/boundary, greedy 1-to-1 matching, hybrid precedence/toggle, ledger conflicts, dismissal cap/round-trip, alias parsing, formula-injection sanitization, and template instantiation round-trip.
- **Gates run:**
  - `npm run test:fast -- src/services/__tests__/statementReconciler.test.ts src/services/__tests__/quickAddUrl.test.ts`: `2` files / `31` tests passed (`342ms`).
  - `npm run verify:quiet` (final, rebased onto S6 `c464504`): `PASS typecheck (1.3s)` · `PASS lint (1.8s)` · `PASS test (31.1s) — Test Files 56 passed (56) | Tests 510 passed (510)` · `PASS build (6.4s)` · `PASS check:pii (658ms)` · `PASS check:pii:test (7.7s)` · `PASS security:check (5.0s)` · `PASS fixtures:check (1.8s)` · `ALL PASS (55.7s)`.
  - `security:check -- --strict`: exit `0` (`0` unmitigated findings); build emitted Workbox `dist/sw.js` precache intact.
- **Not run:** Playwright local E2E not required for pure services per `docs/TESTING_GUIDELINES.md` path-gated matrix (CI `e2e-smoke` runs in GitHub Actions). Remote CI/Security Sentinel status reported on the stacked PR. No merge/deploy/main push.

---

## Track F11a Rework — Shortcut Capture Refs as Manual-Side Candidates (`2027-01-01`)
- **Timestamp:** 2027-01-01T06:53:00Z
- **Status:** IN REVIEW (rework on `feat/f11a-reconciler-engines`, PR `#39`; not merged)
- **PR Reviewer finding fixed (HIGH):** Background `appendQuickAdd` webhook writes `externalRef: 'shortcut-<uuid>'`, but `statementReconciler.ts` skipped any txn with `externalRef` in `findStatementConflicts` and classified any ref'd txn as bank in `findLedgerConflicts` — hiding background captures from reconciliation (double-count on import).
- **Red-first tests added in `statementReconciler.test.ts`:** shortcut-* tap vs bank row yields statement conflict (High) and ledger conflict; foreground `?quickAdd=1` tap without ref still matches; genuine bank-linked txns still skipped in statement matching; exact same bank ref still dedupes; two shortcut txns never pair as bank-vs-bank. Initial Red: `2 failed | 18 passed`; after fix: `20/20` passed.
- **Fix:** Added `isShortcutCaptureRef` helper (`shortcut-` case-insensitive prefix). `findStatementConflicts` still skips exact same `externalRef` duplicate and genuine bank-linked txns, but allows shortcut-* captures to be evaluated as manual-side. `findLedgerConflicts` classifies shortcut-* and empty refs as manual candidates, genuine refs as bank. Hybrid merge continues replacing shortcut ref with bank `externalRef`.
- **Gates run:**
  - `npm run test:fast -- src/services/__tests__/statementReconciler.test.ts`: `20/20` passed.
  - `npm run typecheck` exit 0 · `npm run lint` exit 0.
  - `npm run verify:quiet`: `PASS typecheck (1.1s)` · `PASS lint (1.3s)` · `PASS test (25.9s) — Test Files 56 passed (56) | Tests 512 passed (512)` · `PASS build (6.6s)` · `PASS check:pii (448ms)` · `PASS check:pii:test (4.3s)` · `PASS security:check (4.9s)` · `PASS fixtures:check (1.3s)` · `ALL PASS (45.8s)`.
- **Not run / follow-up:** Playwright not required for pure-engine diff (`docs/TESTING_GUIDELINES.md` path matrix); #40/#41 will be rebased on this head and re-gated (including E2E). Remote CI on PR `#39` (base `main`) to be reported after push.

---

## Track F11b — Silent Bridge `appendQuickAdd` & In-App iOS Shortcuts Guide (`2027-01-01`)
- **Timestamp:** 2027-01-01T06:30:00Z
- **Status:** IN REVIEW (feature branch `feat/f11b-shortcut-bridge-guide`, stacked on F11a head `b9981a3`; PR pending against `feat/f11a-reconciler-engines`; not merged). **Security Reviewer required; do not self-approve.**
- **Red-first tests:** Added `src/services/__tests__/appsScriptBridgeTemplate.test.ts` (node `vm` execution of the Apps Script template with mocked Properties/Spreadsheet/Cache/Content/Drive APIs), extended `src/services/__tests__/appsScriptBridge.test.ts`, added `src/services/__tests__/quickAddAutoCategory.test.ts`, and added `src/components/__tests__/QuickAddShortcutGuide.test.tsx`. Initial Red run: `13 failed | 6 passed` (node) and `2 failed` (DOM) before implementation.
- **Implemented files:**
  - `src/services/appsScriptBridgeTemplate.ts` — added `appendQuickAdd` branch BEFORE bridge-secret auth and isolated behind `MERIDIAN_SHORTCUT_TOKEN` (constant-time `constantTimeEquals_`, 32+ chars configured), rejecting shortcut tokens for `ping`/`fetchWorkbook`/`syncWorkbook`/`repairWorkbook`/Drive actions. `handleAppendQuickAdd_` is strictly append-only (`Transactions` `appendRow` only; no `insertSheet`, read ranges, sync/repair or Drive APIs), validates amount/date/type, applies `sanitizeCell_` (control-char strip + OWASP formula neutralization) to every written cell, writes 14-column Transactions row with `entryStatus: Cleared`, and uses `CacheService` recent `externalRef` idempotency (6h TTL) to ignore webhook retries. Added optional `MERIDIAN_SHORTCUT_TOKEN` setup note in template header.
  - `src/services/appsScriptBridge.ts` — added typed `appendQuickAdd` client/validator helpers: `validateQuickAddShortcutToken`, `validateAppendQuickAddInput` (amount/date/type/text validation + `sanitizeForSheetCell`), `buildQuickAddShortcutJsonTemplate` (zero-PII placeholders), and `appendQuickAddViaBridge` (`text/plain` POST, `shortcutToken` never `secret`, token redaction from transport/server errors, duplicate response support).
  - `src/services/merchantRules.ts` — added `guessQuickAddCategory` (merchant rule match resolved against budget categories, type-safe).
  - `src/App.tsx` + `src/components/QuickAddModal.tsx` — `?quickAdd=1` prefill now auto-guesses category from `merchantRules`/`budgets` when `category` is absent (both App parse-time and QuickAddModal fallback), and persists prefill `source` as `importSource`.
  - `src/components/SheetsVaultTab.tsx` — added compact collapsible `<details id="apple-pay-shortcuts-guide">` inside Google Connection & Auth (zero new top-level tabs; search keywords updated) explaining foreground `?quickAdd=1` URL template and optional silent `appendQuickAdd` background POST, with copyable URL (`#btn-copy-shortcut-url`/`#shortcut-url-template`) and JSON (`#btn-copy-shortcut-json`/`#shortcut-json-template`) templates using zero-PII placeholders; no secrets persisted to git/localStorage.
  - `e2e/run_qa.py` — Scenario 8 opens the guide, verifies collapsible default-closed/expanded state, URL/JSON template placeholders, and `390×844` zero overflow.
- **Security test evidence:** VM harness proves only `ss.getSheetByName` + `sheet.appendRow` + cache calls occur in the append path (no read/insert/Drive), formula payloads are apostrophe-prefixed across ID/date/type/category/note/card/source/externalRef/status/owner, retries with same `externalRef` append once (`duplicate: true` second call), missing/wrong/short tokens never touch the spreadsheet, bridge secret cannot authorize `appendQuickAdd`, and shortcut tokens cannot invoke any other action. Bundle audit: `NO_TEST_HOOK_LEAK`, `6e5` retained (`2` hits), `600000` literal `0` hits.
- **Gates run:**
  - `npm run test:fast -- src/services/__tests__/appsScriptBridgeTemplate.test.ts src/services/__tests__/appsScriptBridge.test.ts src/services/__tests__/quickAddAutoCategory.test.ts`: `3` files / `19` tests passed (`622ms`).
  - `npm run test:dom -- src/components/__tests__/QuickAddShortcutGuide.test.tsx`: `1` file / `2` tests passed (`1.86s`).
  - `npm run verify:quiet`: `PASS typecheck (1.4s)` · `PASS lint (2.4s)` · `PASS test (50.3s) — Test Files 59 passed (59) | Tests 525 passed (525)` · `PASS build (10.7s)` · `PASS check:pii (615ms)` · `PASS check:pii:test (6.6s)` · `PASS security:check (4.4s)` · `PASS fixtures:check (1.8s)` · `ALL PASS (78.2s)`.
  - `npm run e2e:smoke`: `PASS e2e:smoke (dark + light, 5 tabs, 390x844, 0 errors, 0 overflow)`.
  - `python3 -u e2e/run_qa.py` against built preview `:4173`: `12/12` scenarios passed, `0` console/page errors; guide expand/template assertions passed; preview stopped and port `4173` released.
- **Visual audit:** Built-preview `390×844` Dark and Light screenshots of the expanded `#apple-pay-shortcuts-guide` inspected: both themes render the summary, foreground URL template, copy button, append-only explanation, and JSON template cleanly with `page_overflow=0` and `card_overflow=0`, `0` page errors; no clipping or overlap in the card itself.
- **Not run / review flags:** No merge/deploy/main push. UI/CSS changes flagged for Antigravity/I. M. final visual E2E; Security Reviewer must inspect `appsScriptBridgeTemplate.ts` scoped token path before merge. Remote CI/Security Sentinel status reported on PR.

---

## Track F11b Rework — Remove Static `externalRef` from Shortcut JSON Template (`2027-01-01`)
- **Timestamp:** 2027-01-01T06:57:00Z
- **Status:** IN REVIEW (rework on `feat/f11b-shortcut-bridge-guide`, rebased onto F11a `5c4ffb9`; PR `#40`; not merged)
- **PR Reviewer finding fixed (MEDIUM):** `buildQuickAddShortcutJsonTemplate` shipped a static `externalRef: 'applepay-[UUID]'`; used literally, every distinct purchase inside the 6h CacheService dedupe window would be dropped as a duplicate.
- **Fix:** Removed `externalRef` entirely from the JSON template (server generates a unique `shortcut-<uuid>` per row); updated `SheetsVaultTab.tsx` guide copy to explicitly say **"Never reuse a static idempotency key per purchase"** — omit `externalRef` or send a fresh UUID each time; updated guide/JSON tests and E2E Scenario 8 to assert no `externalRef` in the template. No webhook/token surface changes (Security Reviewer re-clear not required beyond template removal).
- **Red-first evidence:** Updated `appsScriptBridge.test.ts` + `QuickAddShortcutGuide.test.tsx` first; Red: node `1 failed | 9 passed`, DOM `1 failed | 1 passed`; Green after fix: node `10/10`, DOM `2/2`.
- **App auto-category LOW noted (no code change):** `FinanceProvider` computes initial data synchronously before `App` mounts; while PIN-locked the prefill parses against blank data, and `QuickAddModal` re-guesses from loaded `merchantRules`/`budgets` via its own fallback when unlocked (covered by DOM test), so no extra guard is needed.
- **Gates run:**
  - `npm run verify:quiet`: `PASS typecheck (1.1s)` · `PASS lint (1.3s)` · `PASS test (24.3s) — Test Files 59 passed (59) | Tests 527 passed (527)` · `PASS build (5.3s)` · `PASS check:pii (446ms)` · `PASS check:pii:test (4.3s)` · `PASS security:check (4.1s)` · `PASS fixtures:check (1.3s)` · `ALL PASS (42.2s)`.
  - `e2e:smoke`: PASS (`dark + light, 5 tabs, 390x844, 0 errors, 0 overflow`).
  - `e2e/run_qa.py`: `12/12` passed (`0` console/page errors), including Scenario 8 `externalRef` absence assertion; run against preview on port `4174` via temp script copy because port `4173` was occupied by an existing PR Reviewer preview process (`pr-review/wt41`); our preview stopped and port `4174` released.
- **Not run:** No merge/deploy/main push by me; #41 will be rebased on this head and re-gated.

---

## Track F11c — Import Conflict Resolver UI & Post-Import Duplicate Cleanup Sheet (`2027-01-01`)
- **Timestamp:** 2027-01-01T06:45:00Z
- **Status:** IN REVIEW (feature branch `feat/f11c-conflict-resolver-ui`, stacked on F11b head `7700535`; PR pending against `feat/f11b-shortcut-bridge-guide`; not merged)
- **Red-first tests:** Added `src/components/__tests__/ConflictResolution.test.tsx` covering store `resolveLedgerConflict`, mandatory snapshot ordering, Settings dismissal persistence, ConflictCleanupModal rendering/actions/stealth figures, OverviewTab Smart Insights + HomeTab Activity mounts, BankImportModal Conflicts chip/bulk action/expandable comparison/hybrid merge. Initial Red run failed on missing `ConflictCleanupModal`/types; Green after implementation (`7` tests passed).
- **Implemented files:**
  - `src/types/finance.ts` — added `BankImportConflictAction`, `BankImportConflictResolution`, extended `BankImportApplyInput`/`BankImportApplyResult` (`mergedConflictCount`, `skippedConflictCount`), and `LedgerConflictAction`/`ResolveLedgerConflictInput`.
  - `src/store/financeStore.tsx` — `importBankStatements` accepts `conflictResolutions` and performs hybrid merges with `buildHybridMergedTransaction` (skip/keep-both/merge, optional `useBankPostDate`, counts/toast/log); added single-threaded `resolveLedgerConflict`: `not_dup` prepends the pair key to `Settings.conflict_dismissed_pairs` (parsed/serialized via 200-cap helper, no snapshot/mutation), while `merge`/`delete` create and persist a mandatory **`Pre-Conflict Cleanup`** snapshot (`pre-repair`) **before** mutating transactions. `buildSettingsPayload` and bridge inline settings now include normalized `conflict_dismissed_pairs` when present.
  - `src/components/BankImportModal.tsx` — uses `findStatementConflicts` over non-exact-dup rows with `Settings.conflict_dismissed_pairs`; added `Conflicts (N)` filter chip separate from `Exact Dup (N)`, `Merge N High-Confidence Matches` bulk action, side-by-side expandable conflict cards with `Use bank post date` toggle and `Merge & Keep Category` / `Keep Both` / `Skip` actions, conflict badges on rows, and sends `conflictResolutions` into `importBankStatements`.
  - `src/components/ConflictCleanupModal.tsx` (new) — post-import conflict sheet with rollback safety badge (`#conflict-cleanup-rollback-badge`), side-by-side tap vs bank cards, all SGD figures wrapped in `.stealth-value`, `Merge` / `Delete` (duplicate bank row) / `Not a Dup` actions, busy states, Escape/backdrop close, empty state.
  - `src/components/OverviewTab.tsx` — Smart Insights subtitle/pill count conflicts; added `Statement Conflicts` section + `Review Conflicts (N)` button (`#btn-open-conflict-cleanup-insights`) opening `ConflictCleanupModal`; Smart Insights card subtitle/pill reflects conflicts.
  - `src/components/HomeTab.tsx` — Activity feed renders `#activity-conflict-banner` with `Review Conflicts` button (`#btn-open-conflict-cleanup-activity`) when ledger conflicts exist and mounts `ConflictCleanupModal`.
  - `src/styles/wealth.css` — compact responsive `.conflict-cleanup-*` / `.bank-conflict-*` styles (2-col compare collapses to 1-col at `<=420px`), `activity-conflict-banner`.
  - `docs/SHEETS_SCHEMA.md` — documented optional `Settings.conflict_dismissed_pairs` JSON array capped at 200 (backward compatible default none).
  - `e2e/run_qa.py` — added Scenario 13: Check-MCC conflict import bulk-merge, second import `Keep Both`, Activity banner → ConflictCleanupModal (rollback badge + `.stealth-value` + 0 overflow), close, Home Smart Insights → ConflictCleanupModal → Merge → empty state; total suite now `13/13`.
- **Snapshot ordering hand-check:** `resolveLedgerConflict` captures `data` and builds `createSnapshotRecord(data, 'Pre-Conflict Cleanup', 'pre-repair', sheetTitle)`, sets/persists snapshot list, and only after `await persistSnapshotList(...)` applies transaction mutations; modal disables actions while busy (single-threaded).
- **Gates run:**
  - `npm run test:dom -- src/components/__tests__/ConflictResolution.test.tsx`: `1` file / `7` tests passed.
  - `npm run verify:quiet`: `PASS typecheck (1.5s)` · `PASS lint (2.0s)` · `PASS test (30.3s) — Test Files 60 passed (60) | Tests 532 passed (532)` · `PASS build (5.7s)` · `PASS check:pii (539ms)` · `PASS check:pii:test (4.4s)` · `PASS security:check (5.1s)` · `PASS fixtures:check (1.6s)` · `ALL PASS (51.1s)`.
  - Bundle audit: `NO_TEST_HOOK_LEAK` (`__setPbkdf2IterationsForTest` 0 hits in `dist/`), `6e5` retained (`2` hits), `600000` literal `0` hits.
  - `npm run e2e:smoke`: `PASS e2e:smoke (dark + light, 5 tabs, 390x844, 0 errors, 0 overflow)`.
  - `python3 -u e2e/run_qa.py` against built preview `:4173`: **13/13** scenarios passed, `0` console/page errors; preview stopped and port `4173` released.
  - `390×844` Dark/Light visual audit: Conflict Cleanup modal and expanded Bank Import conflict panel both `page_overflow=0`, `modal/card_overflow=0`, `bank_panel_overflow=0`, `2` `.stealth-value` SGD figures in cleanup modal, `0` page errors; screenshots inspected clean in both themes.
- **Not run / review flags:** No merge/deploy/main push. UI/CSS + store changes flagged for Antigravity/I. M. final visual E2E; remote CI/Security Sentinel status reported on PR. Screenshots generator (`run_qa.py`) modified repo screenshots during run and were restored (no intentional screenshot churn committed).

---

## Track F11c Rework — Count Wording, 200-Cap Copy, Latest-State Cleanup, Safety Low Fixes (`2027-01-01`)
- **Timestamp:** 2027-01-01T07:03:00Z
- **Status:** IN REVIEW (rework on `feat/f11c-conflict-resolver-ui`, rebased onto F11b `0fc3068`; PR `#41`; not merged)
- **PR Reviewer LOW (a) fixed — merge counts/wording:** `BankImportModal` `added` no longer adds `conflictMergeCount` (no new txn created by conflict merge); confirm-enabled checks explicitly include `conflictMergeCount`; footer label now renders clean parts (`Import (1 conflict merge)` instead of `Import (0 + 1 conflict merge)` or counting merge as added). Red-first DOM assertion failed on old `Import (0 + 1 conflict merge)`, now passes.
- **PR Reviewer LOW (b) fixed — accurate copy:** `ConflictCleanupModal` copy changed from “remembers this pair forever” to “remembers this pair (capped at 200 saved dismissals)”; DOM test asserts cap copy present and `forever` absent.
- **PR Reviewer LOW (c) fixed — latest-state cleanup after snapshot:** `resolveLedgerConflict` now applies merge/delete through functional `setData(prev => …)` after `await persistSnapshotList`, rebuilding from the latest transactions so concurrent edits in the snapshot window are preserved. Added deterministic Red-Green race test (starts merge then synchronously adds a concurrent transaction; asserts merged tap + concurrent txn remain, bank duplicate removed, snapshot still has pre-conflict 2 txns).
- **Security LOW fixed — snapshot failure catch:** `ConflictCleanupModal.handleResolve` catches snapshot/persist failures, shows an error toast, releases busy state, and leaves ledger untouched (mutation aborts before `setData`). Added DOM test simulating `SNAPSHOTS_KEY` write failure: toast shown and both original transactions remain.
- **Security LOW fixed — base URL validation:** `buildApplePayShortcutUrlTemplate` now validates `baseUrl` is a plain `http(s)` origin/path, rejecting `javascript:`/`data:`/formula strings, credentials, query, and hash; source sanitization preserved. Added node tests for valid http/https/default/path and each rejected case.
- **Red-first evidence:** DOM `ConflictResolution.test.tsx` Red `4 failed | 5 passed` → Green `9/9`; `quickAddUrl.test.ts` Red `1 failed` → Green `14/14`; targeted node (`quickAddUrl` + `statementReconciler` + `appsScriptBridge`) `43/43`. No global `persistSnapshotList` PIN semantics changed.
- **Gates run:**
  - `npm run verify:quiet`: `PASS typecheck (1.7s)` · `PASS lint (1.6s)` · `PASS test (27.1s) — Test Files 60 passed (60) | Tests 536 passed (536)` · `PASS build (5.4s)` · `PASS check:pii (460ms)` · `PASS check:pii:test (4.4s)` · `PASS security:check (5.2s)` · `PASS fixtures:check (1.3s)` · `ALL PASS (47.3s)`.
  - `e2e:smoke`: PASS (`dark + light, 5 tabs, 390x844, 0 errors, 0 overflow`).
  - `e2e/run_qa.py`: **13/13** scenarios passed (`0` console/page errors), run on preview port `4174` via temp script copy because port `4173` remains occupied by PR Reviewer's preview process (`pr-review/wt41`); our preview stopped and port `4174` released.
  - `390×844` Dark/Light visual audit refreshed after copy/label UI changes: cleanup modal `overflow=0/0` with `200` cap copy and no `forever`; import conflict panel `overflow=0/0`, footer label `Import (1 conflict merge)`, `0` page errors; screenshots inspected clean.
- **Not run:** No merge/deploy/main push by me; screenshot churn not committed. Remote CI status reported on PR.

---

## Post-Merge Sync — Track S6 & Track F11 COMPLETE (`2027-01-01`)
- **Timestamp:** 2027-01-01T07:30:00Z
- **Status:** COMPLETE (merged on `main`; docs-only sync, no code/schema changes)
- **Track S6:** PR `#37` merged as `46327b9fbd1fd1323c717a3008543471fcb9a206f56a2741ef46f69c8ced6713` (`46327b9`, 2027-01-01T06:23:50Z); resolved `glob@15.0.21`, `minimatch@11.0.33`, `@isaacs/nonrecursive-glob-match@1.1.15`; `npm audit` 0 vulnerabilities; `verify:quiet` ALL PASS (`487` tests), `e2e:smoke` PASS; CI runs `53099576197` (`verify`, `e2e-smoke`) and `53099576198` (`security-sentinel`) green. S6b deterministic `Budgets.csv`/Settings fixture month folded in with no fixture churn. Dependabot PR `#36` superseded and closed.
- **Track F11 — three-slice stack merged:**
  - **F11a PR `#39`** (squash) merged as `0e7db6a54301140877c0e3cf637eaedd122a7d7dba40ddd1d6fca3aa5636023e` (`0e7db6a54`, 2027-01-01T07:19:56Z); CI `verify`/build/security/PII/fixtures PASS with `56` files / `512` tests; runs `53103250027` (`verify`, `e2e-smoke`) and `53103249939` (`security-sentinel`) SUCCESS.
  - **F11b PR `#40`** merged via merge commit `30f7208660c8a01139c13ee5e44e0d7f7ad14fb011cbd658f02867867a33d43a` (`30f720866`, 2027-01-01T07:22:38Z); CI `verify`/build/security/PII/fixtures PASS with `59` files / `527` tests; runs `53106185873` (`verify`, `e2e-smoke`) and `53106185876` (`security-sentinel`) SUCCESS.
  - **F11c PR `#41`** merged as `2294cc065ab572fa5036014ede8aa291934ea72964a0b036dc8345ce62d8121d` (`2294cc065`, 2027-01-01T07:24:05Z); CI `verify`/build/security/PII/fixtures PASS with `60` files / `536` tests; runs `53106401722` (`verify`, `e2e-smoke`) and `53106401748` (`security-sentinel`) SUCCESS.
- **Review evidence:** PR Reviewer approved F11a and F11b after rework; F11c escalation resolved by owner/I. M. and merged; Security Reviewer CLEAR overall. F11a includes shortcut-* manual-side reconciliation; F11b scoped append-only `MERIDIAN_SHORTCUT_TOKEN` webhook + zero-PII guide template; F11c import/post-import conflict resolver with `Pre-Conflict Cleanup` rollback snapshots and optional `Settings.conflict_dismissed_pairs` (200 cap).
- **Docs sync:** `docs/ROADMAP.md` marks Track S6 and Track F11 COMPLETE with F11a/b/c merge commits and Dependabot #36 close-out; `docs/SHEETS_SCHEMA.md` already documents optional `Settings.conflict_dismissed_pairs` from F11c. No branches deleted, no code/schema changes in this docs PR.

---

## Track F11 Post-Merge Audit & Hardening (`2027-01-01`, base `bcbb12c`)
Audited MausBot's Track S6 & Track F11 PRs (`#37–#42`) against React 19 derived-state rules, WAI-ARIA dialog focus guidelines, GitHub Pages subpath routing, real iOS Wallet Apple Pay formats, and ledger reconciliation accuracy. Fixed 9 verified defects:
1. **GitHub Pages 404 in Shortcut URL (`SheetsVaultTab.tsx`):** Preserved `window.location.pathname` subpath in `shortcutBaseUrl` (keeping `currentOrigin` origin-only for OAuth Authorized JS Origins).
2. **Merchant text similarity (`statementReconciler.ts`):** Added `normalizeMerchantStem`-based `merchantsMatch`, `'Merchant match'` reason pill, and `merchantMatched` tie-breaker in `compareCandidates` right after `score` (avoiding `+10` inflation into High confidence or capping at `100`).
3. **Overlapping bank-vs-bank conflicts (`statementReconciler.ts`):** Added `conflictKind: 'tap_vs_bank' | 'bank_vs_bank'` and greedy 1-to-1 overlapping statement duplicate detection in `findLedgerConflicts` using canonical `ref:`/`id:` pair keys (requiring merchant match or same card + `<= 2d`).
4. **Recurring advancement on conflict merge (`financeStore.tsx`):** Attached `recurringId` and pushed `appliedReconciliations` when `importBankStatements` merges a statement conflict matching a recurring proposal.
5. **Bulk & row checkbox sync (`BankImportModal.tsx`):** Guarded `Select New` against re-including rows marked `'merge'`/`'skip'` and kept `conflictDecisions` synced when toggling a conflicted row checkbox directly.
6. **React 19 derived state (`App.tsx`, `merchantRules.ts`):** Removed eager pre-unlock `guessQuickAddCategory` call from `App.tsx` (deferring to `QuickAddModalBody` after PIN unlock) and returned `undefined` when `entryStatus === 'Transfer'`.
7. **Real iOS Apple Pay formats & retry idempotency (`quickAddUrl.ts`, `appsScriptBridge.ts`, `appsScriptBridgeTemplate.ts`):** Accepted `SGD`/`S$`/`$` with optional whitespace, changed default fallback category from `'General Expense'` to canonical `'Shopping'`, and added a 60s `mqa:sig:` content-dedup cache key when `externalRef` is omitted.
8. **`ConflictCleanupModal` controls & focus (`ConflictCleanupModal.tsx`):** Added `Statement A`/`Statement B` labels + `Overlapping Statements` pill for `bank_vs_bank`, per-card `Use bank/Statement B date` toggle, explicit `Delete Tap` / `Delete Bank` / `Delete Duplicate` buttons, and WAI-ARIA focus move/restore on open/close.
9. **Smart Insights deduplication & docs alignment (`OverviewTab.tsx`, `docs/TESTING_GUIDELINES.md`):** Excluded `anomalyReport` duplicates overlapping with actionable `ledgerConflicts` from `alertCount` and rendered list; updated `TESTING_GUIDELINES.md` T4 scenario count from `18` to `13`.
- **Verification:** `npm run verify:quiet` ALL PASS (`41.3s`, `60/60` files, `544/544` tests, `typecheck` `1.6s`, `lint` `931ms`, `build` `6.3s`, `PII_CLEAN`, `check:pii:test` `12/12`, `security:check --strict` PASS, `FIXTURES_CLEAN`); `e2e:smoke` PASS; `e2e/run_qa.py` `13/13` PASS (`0` console/page errors); `390×844` Dark/Light screenshots inspected (`0px` overflow).

---

## Track F9b PR-A — Automated 390×844 Light Visual Audit, Bank-Guide Clipping Fix & Verified Layouts Status (`2027-01-01`)
- **Timestamp:** 2027-01-01T09:20:00Z
- **Status:** IN REVIEW (stacked PR-A `feat/f9b-light-audit-clipping`, base `main`; stacked PR-B `feat/f9b-swipe-actions` follows; not merged)
- **Root-cause reproduction (Red):** `#btn-toggle-bank-guide` inherited `.btn { white-space: nowrap; flex-shrink: 0 }` inside flex-wrap `.bank-guide-toggle-row`, so at 390px the button rendered `width=386.7px` with `right=405.7px` (clipped past the 390px viewport) and `span right=392.7px`; same at 375px. Captured pre-fix Dark/Light scratch screenshots and metrics before changing CSS. Added E2E Scenario 14 clipping gate; Red run failed at 390px closed-guide label (`withinViewport: false`, `wraps: false`) and Green after fix.
- **Implemented:**
  - `src/styles/wealth.css`: `.bank-guide-toggle-row > .btn` now `flex: 0 1 auto; min-width: 0; max-width: 100%; height: auto; padding-block: 8px; white-space: normal; text-align: left; line-height: 1.3`, icon `flex-shrink: 0`, label span `white-space: normal; overflow-wrap: anywhere`.
  - `e2e/run_qa.py`: added helper `assert_no_nan_svg` and `assert_guide_button_unclipped`; added Scenario 14 390×844 Light-mode audit capturing `SCRATCH_DIR/f9b-light-{home,activity,accounts-cpf-fire,budgets,goals-debt,vault,bank-import-guide,bank-import-guide-375}.png`; gates 0 horizontal overflow, no NaN/undefined SVG geometry, non-empty surfaces, non-blurred stealth-off audit mode, and guide label fully visible/wrapped at 390px and 375px in closed + expanded states; existing smoke Dark+Light pass unchanged. Suite now `14/14`.
  - `docs/BANK_IMPORT_GUIDE.md`: audited `bankStatementParser.ts` + `src/services/__tests__/bankStatementParser.test.ts` (inline synthetic fixtures, no real statements) and replaced support table with per-bank × format status: Verified — UOB bank/card PDFs, Check-MCC CSV, DBS/POSB & OCBC native CSVs; Beta (warnings kept) — DBS/POSB PDF, OCBC PDF, Citibank SG CSV/PDF, HSBC SG CSV/PDF; scanned image PDFs Not Supported. Verified native DBS/POSB, OCBC, Citibank SG & HSBC SG layouts explicitly blocked on verified fixtures in ROADMAP.
  - `docs/ROADMAP.md`: restructured F9b subitems; corrected stale F8b/F8c/F8d/F9a UI-cards text (already delivered by F10 PR #33); F9b-A ticked; F9b-B swipe pending PR-B; F9b-C verified layouts left unchecked/blocked on fixtures.
  - `docs/EXECUTION_LOG.md`: refreshed stale header YAML (`CURRENT_STAGE`/`NEXT_STAGE`) and appended this entry; `docs/QA_REPORT.md` F9b PR-A QA appended.
- **Gates run:**
  - `npm run verify:quiet`: `PASS typecheck (1.1s)` · `PASS lint (1.8s)` · `PASS test (27.6s) — Test Files 60 passed (60) | Tests 536 passed (536)` · `PASS build (5.0s)` · `PASS check:pii (423ms)` · `PASS check:pii:test (4.4s)` · `PASS security:check (4.4s)` · `PASS fixtures:check (1.3s)` · `ALL PASS (46.1s)`.
  - `e2e:smoke`: PASS (`dark + light, 5 tabs, 390x844, 0 errors, 0 overflow`).
  - `e2e/run_qa.py` (temp copy, preview port 4174): **14/14** scenarios passed, `0` console/page errors; Scenario 14 passed at 390/375; preview stopped and port released.
  - Post-fix clipping metrics: 390px closed `btnRight=371` within 390, 375px closed `btnRight=356` within 375, both labels `whiteSpace=normal`, no horizontal scroll (`scrollWidth==clientWidth`), `overflow=0`; Dark/Light 375/390 screenshots inspected clean.
  - Light screenshots inspected: Home dashboard values/charts crisp (stealth off), Activity feed, Accounts & CPF SG Planning & FIRE card, Budgets, Goals & Debt, Vault, BankImport guide at 390/375; no clipping/overflow/NaN geometry.
- **Not run / notes:** No merges/deploy/main push. Stacked PR-B (`feat/f9b-swipe-actions`) to follow; remote CI reported on PR-A.

---

## Track F9b PR-B — Touch Swipe Actions on Activity Feed Rows (`feat/f9b-swipe-actions`, stacked on PR-A `#43`)
- **Timestamp:** 2027-01-01T10:15:00Z
- **Status:** IN REVIEW (stacked PR-B on `feat/f9b-light-audit-clipping` head `41a59cb`; base `main`; not merged)
- **Scope decision:** Activity feed rows (`HomeTab.tsx` `.feed-txn-row`) already own the tap-selected `Edit / Split / Delete` action bar, so they are the swipe target. Home dashboard Recent Activity rows live in `OverviewTab.tsx` as a separate navigate-only component with no row actions, so no swipe was added there and no new destructive behavior was introduced. Zero store/schema changes.
- **Implemented:**
  - `src/utils/swipeGesture.ts`: pure gesture helper — `SWIPE_DISTANCE_THRESHOLD_PX = 48`, `SWIPE_DIRECTION_LOCK_PX = 10`, `createSwipeGesture` / `updateSwipeGesture` / `resolveSwipeOutcome`; direction locks once per gesture (horizontal vs vertical), vertical-dominant or short swipes resolve to `null`, left swipe reveals, right swipe collapses only when the row is already selected.
  - `src/components/HomeTab.tsx`: Activity row touch handlers (`onTouchStart` / `onTouchMove` / `onTouchEnd` / `onTouchCancel`) feed the pure helper and update existing `selectedTxnId`; tap still toggles the same action bar; post-swipe synthetic click suppression uses a 400ms timestamp window so a later real tap is never swallowed if the browser fires no click after a drag; mouse/desktop events untouched.
  - `src/styles/revamp.css`: `.feed-txn-row { touch-action: pan-y; }` so vertical scrolling cancels and horizontal swipes are delivered to the row.
  - Tests (Red→Green): `src/utils/__tests__/swipeGesture.test.ts` (`5` tests: threshold/reveal, below-threshold/no-lock, vertical lock cancel, right-swipe selected-only collapse, custom threshold) and `src/components/__tests__/ActivitySwipeActions.test.tsx` (`5` DOM tests: touch reveal + existing Edit handler opens edit Quick-Add, short/vertical gestures ignored, mouse/desktop unaffected + tap fallback, right-swipe collapse, post-suppression tap not swallowed). Red first: missing module / missing `.feed-txn-actions`; Green after implementation.
  - `e2e/run_qa.py`: added `dispatch_touch_swipe` helper + **Scenario 15** after Scenario 14 (Light + Dark 390×844): vertical-dominant gesture ignored, short `<48px` swipe ignored, left swipe reveals Edit/Split/Delete, 0 horizontal overflow while expanded, tap fallback toggles after suppression window, Edit opens Quick-Add edit modal (then closes), Dark reveal screenshot, right swipe collapses selected row; captures `SCRATCH_DIR/f9b-swipe-actions-light.png` and `f9b-swipe-actions-dark.png`. Suite now `15/15`.
  - Docs: `docs/ROADMAP.md` F9b parent + F9b-B ticked with evidence (F9b-C still unchecked/BLOCKED on fixtures); `README.md` one-line Activity swipe mention; `docs/EXECUTION_LOG.md` header YAML updated to PRs-in-review + this entry; `docs/QA_REPORT.md` appended PR-B QA.
- **Gates run:**
  - `npm run verify:quiet`: `PASS typecheck (1.1s)` · `PASS lint (1.3s)` · `PASS test (26.6s) — Test Files 62 passed (62) | Tests 546 passed (546)` · `PASS build (3.8s)` · `PASS check:pii (423ms)` · `PASS check:pii:test (4.3s)` · `PASS security:check (3.6s)` · `PASS fixtures:check (1.5s)` · `ALL PASS (42.8s)`.
  - `e2e:smoke`: PASS (`dark + light, 5 tabs, 390x844, 0 errors, 0 overflow`).
  - `e2e/run_qa.py` (temp copy, preview port `4174`): **15/15** passed, `0` console/page errors; preview stopped and port released.
  - Bundle audit on `dist/`: `NO_TEST_HOOK_LEAK` (`__setPbkdf2IterationsForTest` `0` hits), `6e5` retained (`2` hits), `600000` literal `0` hits.
  - Screenshots inspected: Light `f9b-swipe-actions-light.png` and Dark `f9b-swipe-actions-dark.png` (390×844) show revealed Edit/Split/Delete actions cleanly within viewport, no clipping/overflow; final tree re-run after docs: `verify:quiet` ALL PASS (`62` files / `546` tests, `40.6s`, `PII_CLEAN`), `check:pii` scanned `238` text files.
- **Not run / notes:** No merges, no direct main pushes, no deploy. Stacked on PR-A `#43`; verify:quiet + E2E passed after final code/E2E edits, docs appended before final commit and PII recheck.

---

## Track F9b Post-Merge Audit & Hardening (`2027-01-01`, base `0139f71`)
Audited MausBot's Track F9b PRs (`#43` `eb3950c`, `#44` `0139f71`). Fixed 3 confirmed issues:
1. **Scenario 14 SVG audit scope (`e2e/run_qa.py`):** Replaced the 5 bottom-nav button selectors (`#nav-home`, `#nav-overview`, `#nav-accounts`, `#nav-budgets`, `#nav-vault`) in `assert_no_nan_svg` with `main.app-main` (`require_visible_svg=True` on Home and Accounts) so Light mode audits actual page/chart SVGs instead of nav icons.
2. **Multi-touch safety, identifier tracking & `aria-expanded` (`HomeTab.tsx`, `ActivitySwipeActions.test.tsx`):** Cleared stale entries on `touchStart`, cancelled swipe gestures on multi-touch (`e.touches.length !== 1` / remaining fingers on `touchEnd`), matched `touch.identifier` across move/end, and added `aria-expanded={isSelected}` on `.feed-txn-row` buttons with regression tests.
3. **Stale roadmap & testing docs (`docs/ROADMAP.md`, `docs/TESTING_GUIDELINES.md`):** Updated Track F9 badge to `[COMPLETE — F9b-C BLOCKED ON FIXTURES]`, refreshed `Ready-to-Paste Continuation Prompts` (removing already-complete S6/F11/F9b-A/B tasks), and updated `TESTING_GUIDELINES.md` T4 count from `13` to `15` scenarios.
- **Verification:** `npm run verify:quiet` ALL PASS (`47.9s`, `62/62` files, `555/555` tests, `typecheck` `2.5s`, `lint` `1.1s`, `build` `8.7s`, `PII_CLEAN`, `check:pii:test`, `security:check --strict`, `FIXTURES_CLEAN`); `e2e:smoke` PASS; `e2e/run_qa.py` `15/15` PASS (`0` console/page errors, `main.app-main` Light SVG checks passing); `f9b-light-bank-import-guide-375.png`, `f9b-swipe-actions-light.png`, `f9b-swipe-actions-dark.png` inspected clean.
