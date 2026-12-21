# Meridian PWA — Prioritized Future Roadmap & Prompt Backlog

All v1 core upgrade stages (`Stages 0–6`), **Track B** (Google Drive Statement Folder Linking), and the **Seamless Apps Script Bridge / SG Bank Recurring Overlap Merge / Emerald Invest Chart** release are **COMPLETE** on `main` (`https://iazni-sg.github.io/meridian-budget-pwa/`).

Use this backlog whenever picking up Meridian on a new session or coding harness. Read [`AGENTS.md`](../AGENTS.md) and `.agents/skills/` (`meridian-qa-verify`, `meridian-release-handoff`, `meridian-parser-tdd`, `security-sentinel`) first for verification gates, Pragmatic Superpowers calibration, and privacy invariants.

---

## 2026 App Store Finance Competitor Benchmark (`$0/mo` Adaptation)

Audited leading iOS & open-source personal finance tools to select high-impact workflows that run **100% client-side at `$0/month`** using only the user's own Google Sheet & browser Vault:

| Competitor / App | Standout UX / Feature Strength | How Meridian Adapts It (`$0/mo`, Zero Backend) | Target Track |
| --- | --- | --- | --- |
| **PocketGuard** | "In My Pocket" disposable daily/monthly allowance after upcoming bills | Monthly **Safe-to-Spend** (`Income - Spent - Saved - Unpaid Due Bills` + `S$/day`) on Overview | **Track F1** |
| **Monarch Money** | Cashflow **Sankey diagram**, Flex Budgeting, Spend from a Goal, Calendar | Interactive SVG **Cashflow Sankey**, Flex toggle + Rollover envelopes, Goal drawdowns | **Track F1–F3** |
| **Rocket Money** | Interactive upcoming bills timeline & subscription price-hike radar | **30/60/90-Day Bill Calendar** + runway SVG + `.ics` calendar export; hike alerts | **Track F1 / F5** |
| **YNAB** | Savings Targets (monthly auto-pacing), Loan Payoff Simulator, **Age of Money** | Target-date savings pacing, Snowball vs. Avalanche debt calculator, FIFO cash age | **Track F2–F3** |
| **Copilot Money** | Live cashflow pacing / velocity sparklines & effortless transaction review | Cumulative daily spending velocity sparkline + recurring mismatch detection | **Track F3 / F5** |
| **NerdWallet / DBS / Dobin / Spendee** | Instant 50/30/20 breakdown, SG multi-bank coverage & low-friction onboarding | Already ships 50/30/20 + UOB/DBS/OCBC/IBKR; adding 2-min any-Gmail Bridge & CPF/SRS | **Track F0 / F4 / F6** |
| **Actual Budget** | Privacy-first local data sovereignty with clean budget rollovers | PBKDF2-600k + AES-256-GCM local vault + Google Sheets user ownership | **Shipped + F3** |

---

## v2 `$0/month` Feature Roadmap (Tracks F0–F6)

> Legacy backlog tracks (`Track A`–`Track E`) are integrated directly into the prioritized v2 roadmap below so milestones stay unified and cleanly numbered.

### Track F0 — Multi-User Tester Readiness & Public Quickstarts `[COMPLETE]`
Make Meridian immediately testable by **anyone with any Gmail account** at `$0/month` without Google Cloud Console OAuth barriers (free Google Cloud OAuth apps in *Testing* mode cap at 100 manually added Gmail test users, whereas the personal Apps Script Bridge works with any Gmail account out-of-the-box):
- [x] **Milestone M1a — Blank `sheets.new` Auto-Bootstrap (`appsScriptBridge.ts`, `financeStore.tsx`):** Updated `syncWorkbookViaBridge` to ensure `ALL_WORKBOOK_TABS`; added `initializeWorkbookViaBridge(cfg, cleanData, settings)` to seed all 8 tabs + live `Budgets`/`Holdings` formulas + `Settings`/`NetWorth_Log`/`Price_History` when connecting a brand-new blank `sheets.new` workbook (no `REQUIRED_TABS` found); added Bridge-connected **Reset Connected Sheet via Bridge** support without requiring OAuth.
- [x] **Milestone M1b — Dynamic Origin & Public Quickstarts (`SheetsVaultTab.tsx`, `README.md`, `SETUP.md`):** Replaced hardcoded origin example with dynamic `window.location.origin` in `SheetsVaultTab.tsx`; rewrote `README.md` and `SETUP.md` with **"Try Meridian in 3 Ways"** (`1` Instant 1-Tap Demo Mode -> `2` 2-Min Any-Gmail Apps Script Bridge -> `3` Optional Self-Hosted BYO OAuth).
- **Checkpoint Gate:** Playwright Scenario 13 verifies blank `"Sheet1"` Bridge auto-bootstrap & reset; full `meridian-qa-verify` + CI green.

### Track F1 — Safe-to-Spend, Cashflow Sankey & 30/60/90-Day Bill Calendar `[COMPLETE]`
**Zero Google Sheets schema changes** — pure client-side intelligence built on existing `Transactions`, `Budgets`, `Recurring`, and `Accounts`:
- [x] **Track F1a — Monthly Safe-to-Spend & Overview FAB Clearance (`COMPLETE`):** Built `computeSafeToSpend` (`src/services/cashflowInsights.ts`, conservative actual-income formula deducting unpaid Expense & Savings recurring occurrences including overdue-in-month bills + Weekly/Biweekly projections + `S$/day` allowance), embedded `#overview-safe-to-spend` with expandable unpaid bills list in `OverviewTab.tsx`, and docked `#fab-quick-add` as a sticky `+ Add` pill at `<=480px` (resolving legacy **Track E1**) with unit tests + `13/13` Playwright E2E + `390×844` Dark/Light screenshot audit.
- [x] **Track F1b & F1c — Cashflow Sankey & 30/60/90-Day Bill Calendar (`COMPLETE`):** Added `buildCashflowSankeyData`, `buildCashflowForecast`, and RFC-5545 `exportRecurringToIcs` (satisfies legacy **Track D2**) in `cashflowInsights.ts`; registered `'overview-sankey'` and `'recurring-calendar'` in `layoutConfig.ts`; built `<CashflowSankeyCard />` (proportional ribbons, Coral overspend style, interactive click/keyboard focus readout) and `<RecurringCalendarCard />` (`30d`/`60d`/`90d` toggle, low-balance threshold + dashed Coral line, bill names, empty state, runway SVG, `.ics` export).
- **Checkpoint Gate:** Unit tests (`cashflowInsights.test.ts`), Playwright E2E assertions across desktop/tablet/mobile, retaken `390×844` dark screenshots confirming clean Sankey links and crisp calendar chart strokes.

### Track F2 — Savings Goals, Sinking Funds & Debt Payoff Planner `[COMPLETE]`
- [x] Optional schema-compatible `Goals` workbook tab (`A1:K`: target amount, target date, monthly contribution pace, linked account/sinking fund, APR/min payment for debt items) with legacy compatibility preserved.
- [x] YNAB-style monthly pacing badges (`On Track`, `Add S$X more this month`) + Monarch-style **"Spend from a Goal"** drawdown logging (`Excluded` `Expense` with `externalRef: 'goal-drawdown:<id>'`) without skewing monthly operating budgets.
- [x] **Emergency Fund Runway** (months of core Needs expenses covered by liquid cash accounts) + **Debt Snowball vs. Avalanche** payoff simulator inside Overview's `Cashflow | Goals & Debt` sub-view (`GoalsDebtPanel.tsx`, `goalsAndDebt.ts`).

### Track F3 — Flex Budgeting, Rollover Envelopes & Age of Money `[COMPLETE]`
- [x] Optional **Flex Mode** view (`Fixed Bills` / `Non-Monthly Sinking` / `Flexible Safe-to-Spend`) toggleable alongside classic **50 / 30 / 20** (persisted via optional `Settings` key `budget_mode` and inline Overview toggle).
- [x] Category **Rollover Unspent Balance** flag (`on/off` per category in `CategoryModal.tsx` + optional `Budgets!G:H` `Rollover` / `FlexGroup`, while legacy 6-col `Budgets` keeps `100/100` Sheet Doctor health) carrying surplus/overspend across months from the earliest transaction month.
- [x] FIFO **Age of Money** metric + cumulative monthly **Spending Pace Sparkline** vs. linear daily budget ceiling (`budgetModes.ts`, `SpendingPaceCard.tsx`, `overview-pace`).

### Track F4 — Singapore Wealth & Household Insights `[COMPLETE]` *(Includes Tracks C1–C4, D1, D3)*
- [x] **CPF OA / SA / MA / RA & SRS Support (Track C1, `4fb0f93`):** Dedicated CPF/SRS account kinds kept strictly distinct from liquid cashflow & Emergency Fund Runway, violet Net Worth segment, 2026 CPF contribution split estimator (`S$8,000`/mo OW ceiling), and Singapore tax-relief progress tracker (`singaporeWealth.ts`, `SingaporeWealthCard.tsx`).
- [x] **Custom Benchmarks & Dividend Calendar (Tracks C2–C3, `4fb0f93`):** User-defined `EXCHANGE:TICKER` benchmarks (up to 6, synced via `Settings` key `custom_benchmarks`) + 12-month dividend heatmap & Yield-on-Cost from `Investment_Txns` (`dividendInsights.ts`, `DividendCalendarCard.tsx`).
- [x] **Native Multi-Currency Cash, Shared Household Filter & Offline Conflict Resolution (Tracks C4, D1 & D3):** USD/GBP/EUR/HKD/CNH `Cash`/`Savings` balances converted via live `CURRENCY:*SGD` rates (incl. `CURRENCY:EURSGD`), optional `Owner` / `Member` tag filter synced across Overview/Activity/QuickAdd/Accounts (`Transactions!N`, `Accounts!H:J`), and deterministic offline merge conflict banner (`syncConflict.ts`, `SyncConflictBanner.tsx`, `Pre-Conflict` rollback snapshots, `#btn-simulate-conflict`).

### Track U1 — Spendee + Yahoo Finance UI Revamp & Import UX `[COMPLETE]`
- [x] **OLED Theme, Offline Icons & Import UX (`d309019`):** Pitch-black OLED dark tokens (`#000000` / `#161618`) + crisp Light mode parity (`#f4f5f7` / `#ffffff`), offline Lucide category icon/color registry (`visualRegistry.ts`, `Settings.category_styles` override — 0 new columns) + SG bank/brand monogram badges, and compact Bank/IBKR Import modals (collapsible banners, scrollable filter chips + bulk actions, 2-line tap-to-expand review rows, non-overflowing sticky footer).
- [x] **5-Tab Spendee Shell, Home & Calculator Quick-Add (`a01d5dd`):** `Home | Accounts | Overview | Budgets | Vault` with backward-compatible `layoutConfig` migration, floating frosted pill dock + emerald `+` FAB, Spendee `HomeTab` (month pills, 6-month paired cashflow bars, scheduled bills strip, grouped feed), and amount-first `QuickAddModal` with safe zero-eval calculator (`calculatorEval.ts`).
- [x] **Yahoo Finance Portfolio, Detail Sheets & Budgets/Goals (`dc169aa`):** `AccountsInvestTab` (`Portfolio | Accounts & CPF | Trades` — 2×2 KPI hero, `portfolioInsights.ts` drivers + Asset/Currency stacked bars, Dividend Payouts, wallet cards + `SingaporeWealthCard`), compact tap-to-open `>` `OverviewTab` cards + `DetailSheetModal` (Sankey, Safe-to-Spend/Pace, Expenses, Income), and `BudgetsGoalsTab` (`Budgets | Goals & Debt | Recurring`).

### Track F5 — Smart Local Automation & Power UX `[IN PROGRESS]` *(Includes Tracks E2–E4)*
- [x] **Pure Engines Merged (PR #2, `e2a0550`):** `anomalyDetector.ts` (price hikes, duplicates, spikes), `refundLinker.ts` (refund-to-expense netting), `quickAddUrl.ts` (`?quickAdd=1` URL parser & sanitizer), and `aiSnapshotExport.ts` (anonymized Markdown/JSON ratio exporter) — unit-tested on `main`.
- [x] **Slice 4 — F5 UI Wiring (`5a28d73` + Slice 4b):** Wired `#ov-card-insights` + `Smart Insights` `DetailSheetModal` (Price Hikes, Duplicates & Spikes, Linked Refunds & Net Spend), `#card-ai-snapshot` inside Vault Backup (`#chk-ai-include-amounts` unchecked by default; Markdown ratios-only, JSON opt-in), and iOS Shortcuts `?quickAdd=1` URL prefill in `App.tsx` + `QuickAddModal.tsx` (URL cleaned on consume/close) — verified with `Slice4Wiring.test.tsx` (`266/266` tests) and Playwright E2E Scenario 11 (`11/11`).
- [ ] **Power UX & iOS Polish (Tracks E2–E4):** Automated `390×844` Light Mode full visual screenshot audit and optional touch swipe actions on Activity/Home rows.

### Track F6 — Expanded SG Bank/Broker Parsers & Anonymized AI Export `[IN PROGRESS]` *(Includes Track A)*
- [x] **Beta Citibank SG & HSBC SG CSV/PDF Routing (PR #5, `9621d96`):** Synthetic-first beta routing reusing the generic SG bank parser with explicit beta user warnings (no verified public layouts yet).
- [x] **Beta Moomoo SG, Syfe & Endowus CSV Parsers (PR #4, `e58f906`):** Exchange mapping (`NYSE:`, `NASDAQ:`, `SGX:`, `LON:`, `HKG:`) and deterministic dedup fingerprints (synthetic fixtures only; UI wiring pending).
- [x] **Anonymized AI Snapshot Export Engine & Vault UI (PR #2 `e2a0550`, Slice 4a `5a28d73`):** Client-side Markdown/JSON exporter stripping merchant notes, account IDs, and exact balances by default (`#chk-ai-include-amounts` opt-in for JSON only).
- [x] **OpenBot Pure Engines & Research (PR #6 `ad237fe`, PR #7 `74102cc`, PR #8 `f874219`, PR #9 `0e3265a`):** Merged `spendeeImporter.ts` (Spendee CSV migration w/ FX flags, category overrides & dedup), beta synthetic-first `stashawayParser.ts` (fractional shares, ETF mapping & dedup), `insurancePolicies.ts` (AIA+/SG protection & ILP metadata in `Settings.insurance_policies`, long/prefixed digit redaction, Paid-Up sum assured, CSV non-liquid separation & renewal reminders), and [`docs/SGFIREPLANNER-RESEARCH.md`](./SGFIREPLANNER-RESEARCH.md) (UI wiring pending).
- [ ] **Verified Native DBS/POSB, OCBC, Citi & HSBC Layouts:** Upgrade beta parsers once verified anonymized layouts are available.

### Track S5 — Repo Automation, Hygiene & Bundle Splitting `[COMPLETE]`
- [x] **Slice 5 (`3e6b5fa`):** `oxlint --deny-warnings`, `scripts/check-pii.mjs` (`npm run check:pii`), `scripts/run-e2e.mjs` (`npm run e2e`), `scripts/check-fixtures.mjs` (`npm run fixtures:check`), `.githooks/` (`pre-commit`, `pre-push`, `npm run hooks:install`), `npm run verify`, CI steps for `check:pii` & `fixtures:check`, OLED `#000000` PWA manifest colors, deleted dead `ActivityTab.tsx`, regenerated stale U1 `fixtures/starter-workbook/`, and lazy-loaded `BankImportModal`, `IbkrImportModal`, and `SheetDoctorModal` (`pdfjs-dist` split out of main chunk).

---

## Completed Release History

- **Stages 0–6 (v1 Core Upgrade):** Header clearance fix, 6-digit auto-unlock PIN + auto-Face ID Passkey, Auto/Dark/Light theme, Compact density, raised centre Overview nav, customizable synced layout, `NetWorthCard` & Monthly Cashflow deltas, `Accounts` guide, `TemplateCleanupModal`, SG subcategories, Check-MCC/UOB PDF importer + Mass CSV export + Recurring Income, IBKR Smart Merge + `Price_History` benchmarks (`LON:CSPX`, `LON:CNDX`, `LON:VWRA`, `LON:VALU`).
- **Track B (`COMPLETE`):** Google Drive Statement Folder Linking & Foreground Scan (`driveStatements.ts`, incremental `drive.readonly` scope, MD5/mtime dedup, 4-Bucket confirmation preload).
- **Zero-Tap Seamless Bridge, Recurring Overlap Sync & Emerald Invest Charts (`COMPLETE`):** AES-256-GCM encrypted Apps Script Bridge sync & Drive proxy, 1-to-1 recurring overlap merge without double-advance, Emerald/Coral SVG chart fixes.
- **Workflow & Planning Milestone (`COMPLETE`):** Workspace skills (`.agents/skills/meridian-qa-verify`, `meridian-release-handoff`, `meridian-parser-tdd`), Pragmatic Superpowers calibration in `AGENTS.md`, and this unified v2 roadmap.
- **Track F1a (`COMPLETE`):** Monthly Safe-to-Spend (`cashflowInsights.ts`, `#overview-safe-to-spend` with expandable unpaid recurring bills) + `<=480px` Overview sticky `+ Add` clearance fix (Track E1).
- **Track F1b/F1c (`COMPLETE`):** Cashflow Sankey (`CashflowSankeyCard.tsx`, proportional ribbons, Coral overspend style, interactive click/keyboard focus readout), 30/60/90-Day Bill Calendar (`RecurringCalendarCard.tsx`, bill names, dashed Coral threshold line, empty state, runway SVG), and RFC-5545 `.ics` export (Track D2).
- **Track F0 (`COMPLETE`):** Multi-user `sheets.new` Apps Script Bridge auto-bootstrap (`initializeWorkbookViaBridge` via `repairWorkbook`, `ALL_WORKBOOK_TABS` ensured on sync, Bridge-connected sheet reset without OAuth), dynamic `window.location.origin` in `SheetsVaultTab.tsx`, and rewritten public quickstarts (`README.md`, `SETUP.md`).
- **Vault Security, Quick UI Switcher & No-API Mode (`COMPLETE`, `c417e2a`):** 3-path PIN reset & recovery (in-app Change PIN, one-time 24-char Recovery Key, Lock Screen `"Forgot PIN?"` reset/wipe/re-sync), TopBar `QuickUiSwitcher.tsx`, 4 `SheetsVaultTab.tsx` sub-tabs (`Sync | Backup | Security | Display`) with cross-tab search, and `NoApiGuideModal.tsx` + 1-tap `Local Vault` mode.
- **Track F2 & Track F3 (`COMPLETE`, `50a4e91`):** Schema v3 optional `Goals` tab (`A1:K`) & `Budgets!G:H` (`Rollover`, `FlexGroup`), `goalsAndDebt.ts` + `GoalsDebtPanel.tsx` (YNAB pacing, Spend from a Goal, Emergency Fund Runway, Debt Snowball vs. Avalanche), `budgetModes.ts` + `SpendingPaceCard.tsx` (`50/30/20 | Flex`, rollover balances, FIFO Age of Money, linear pace SVG), and Overview `Cashflow | Goals & Debt` sub-view switcher.
- **Synthetic 12-Tab Starter Test Workbook & Docs Refresh (`COMPLETE`, `69b9612`):** Zero-dependency `scripts/generate-starter-sheet.mjs` (`npm run fixtures:starter`) emitting `fixtures/starter-workbook/` (`.xlsx` with live `SUMIFS` + `GOOGLEFINANCE` formulas and hidden `Price_History`, `.json`, 12 OWASP-sanitized `.csv`s, `README.md`), `snapshots.ts` v3 validation parity, browser-pure `starterFixture.test.ts`, refreshed READMEs/guides, and updated `390×844` mobile screenshots.
- **Track F4 — Singapore Wealth & Household Insights (`COMPLETE`, `4fb0f93` + F4b):** CPF OA/SA/MA/RA & SRS accounts kept distinct from liquid cashflow, 2026 CPF estimator & SG tax-relief headroom tracker, multi-currency `Cash`/`Savings` FX (`CURRENCY:EURSGD` added), custom `EXCHANGE:TICKER` benchmarks & 12-month Dividend Calendar/YoC heatmap, synced household `Owner` filter (`Transactions!N`, `Accounts!H:J`), deterministic offline merge conflict resolution banner (`syncConflict.ts`, `SyncConflictBanner.tsx`, `Pre-Conflict` snapshots), regenerated 12-tab starter fixture (`21940` bytes), `203/203` unit tests, and `20/20` Playwright E2E.
- **Track U1 — Spendee + Yahoo Finance UI Revamp & Import UX (`COMPLETE`, `d309019`, `a01d5dd`, `dc169aa`):** OLED `#000000`/`#161618` dark theme + Light parity, offline category icon/color registry (`Settings.category_styles`) + SG bank/brand monograms, compact Bank/IBKR import modals with sticky non-overflowing footer, 5-tab floating pill dock (`Home | Accounts | Overview | Budgets | Vault`) + emerald `+` FAB, calculator Quick-Add, Yahoo Finance Portfolio hero/drivers/allocation, Overview tap-to-open `>` Detail Sheets, `222/222` unit tests, and `10/10` updated Playwright E2E.
- **Standard 15-Category Taxonomy, Cascade Remapper & OLED/PWA Fix (`COMPLETE`, `ebfeb93`):** Canonical 15-Expense / 3-Savings / 5-Income taxonomy (`categoryTaxonomy.ts`), budget-first auto-matching (`merchantRules.ts`, `spendeeImporter.ts`, `categoryCatalog.ts`), cascade rename in `updateCategory`, zero-schema `CategoryRemapModal` with `Pre-Category Remap` rollback snapshots, regenerated `fixtures/starter-workbook/` (`12` tabs, `21885` bytes), `#000000` `theme-color` & chart dot halo parity, and SW `controllerchange` auto-reload (`292/292` tests).
- **Annualized XIRR Engine & Invest/Ticker Wiring (`COMPLETE`):** Pure browser-safe `xirr.ts` (Newton-Raphson + bisection fallback, `>=90d` gate, ACT/365, historical FX), wired into `portfolioPerformance.ts`, `PerformanceChart.tsx` (`1Y`/`2Y`/`5Y`/`All`), `AccountsInvestTab.tsx` (`#kpi-portfolio-xirr`), and `TickerDetailModal.tsx` (`#ticker-detail-xirr`), plus `CategoriesAndXirr.test.tsx` (`306/306` unit tests, `12/12` E2E).

---

## Ready-to-Paste Continuation Prompts

### 1. Continue Next Track (Track F5 — Smart Local Automation & Power UX)
> Run your session startup skills (`notion-context-sync` + `superpowers` + `meridian-qa-verify` + `meridian-release-handoff`), and also check `context7`, `modern-web-guidance-plugin`, and `chrome-devtools-plugin` when helpful. Read `AGENTS.md`, `docs/EXECUTION_LOG.md`, and `docs/ROADMAP.md`. **Tracks F0–F4, 3-path PIN recovery, Quick UI Switcher, No-API Local Vault mode, and the synthetic 12-tab starter workbook (`fixtures/starter-workbook/`) are COMPLETE and deployed.** Implement **Track F5 — Smart Local Automation & Power UX** (split transactions & merchant refund linking, subscription price-hike & anomaly alerts across consecutive statements, automated `390×844` Light Mode full visual screenshot audit, iOS Shortcuts `?quickAdd=1` URL pre-fill scheme, and optional touch swipe actions on Activity rows). Use Pragmatic Superpowers (strict Red-Green TDD for pure logic, unit tests + Playwright E2E + `390×844` Dark/Light screenshot audit). Stay strictly read-only toward any personal Google Sheet, pass zero-warning lint, zero-PII audit, `security:check --strict`, push verified commits to `main` (or PR if shell-less), verify CI green, update repo docs, and propose a checkpoint update to my canonical Meridian row in Notion Memories for approval before editing Notion.

### 2. For a Chat-Only Harness Using GitHub MCP (No Local Shell)
> Read `AGENTS.md`, `docs/EXECUTION_LOG.md`, and `docs/ROADMAP.md` in `iazni-sg/meridian-budget-pwa`. Remember this repo uses SHA-256 Git objects and `npm run typecheck` runs `tsc -b --noEmit`. Implement **[specific scoped task from Track F5–F6]** on a **new feature branch** and open a **Pull Request** against `main` (never push directly to `main` without a local shell). Keep OAuth/bridge secrets safe, pass `sanitizeForSheetCell` on all Sheet outputs, wait for `CI` and `Security Sentinel` workflows on the PR to pass green, and fix any CI errors before merging.

