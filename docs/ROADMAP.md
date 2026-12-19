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

### Track F0 — Multi-User Tester Readiness & Public Quickstarts `[PLANNED — Next Up]`
Make Meridian immediately testable by **anyone with any Gmail account** at `$0/month` without Google Cloud Console OAuth barriers (free Google Cloud OAuth apps in *Testing* mode cap at 100 manually added Gmail test users, whereas the personal Apps Script Bridge works with any Gmail account out-of-the-box):
- [ ] **Milestone M1a — Blank `sheets.new` Auto-Bootstrap (`appsScriptBridge.ts`, `financeStore.tsx`):** Update `syncWorkbookViaBridge` to ensure `ALL_WORKBOOK_TABS`; add `initializeWorkbookViaBridge(cfg, cleanData, settings)` to seed all 8 tabs + live `Budgets`/`Holdings` formulas + `Settings`/`NetWorth_Log`/`Price_History` when connecting a brand-new blank `sheets.new` workbook (no `REQUIRED_TABS` found); support Bridge-connected **Start Fresh Sheet (Starter / Blank)** resets without requiring OAuth.
- [ ] **Milestone M1b — Dynamic Origin & Public Quickstarts (`SheetsVaultTab.tsx`, `README.md`, `SETUP.md`):** Replace hardcoded origin examples with dynamic `window.location.origin` in `SheetsVaultTab.tsx`; rewrite `README.md` and `SETUP.md` with **"Try Meridian in 3 Ways"** (`1` Instant 1-Tap Demo Mode -> `2` 2-Min Any-Gmail Apps Script Bridge -> `3` Optional Self-Hosted BYO OAuth).
- **Checkpoint Gate:** Playwright Scenario 13 verifies blank `"Sheet1"` Bridge auto-bootstrap; full `meridian-qa-verify` + CI green.

### Track F1 — Safe-to-Spend, Cashflow Sankey & 30/60/90-Day Bill Calendar `[COMPLETE]`
**Zero Google Sheets schema changes** — pure client-side intelligence built on existing `Transactions`, `Budgets`, `Recurring`, and `Accounts`:
- [x] **Track F1a — Monthly Safe-to-Spend & Overview FAB Clearance (`COMPLETE`):** Built `computeSafeToSpend` (`src/services/cashflowInsights.ts`, conservative actual-income formula deducting unpaid Expense & Savings recurring occurrences including overdue-in-month bills + Weekly/Biweekly projections + `S$/day` allowance), embedded `#overview-safe-to-spend` with expandable unpaid bills list in `OverviewTab.tsx`, and docked `#fab-quick-add` as a sticky `+ Add` pill at `<=480px` (resolving legacy **Track E1**) with unit tests + `13/13` Playwright E2E + `390×844` Dark/Light screenshot audit.
- [x] **Track F1b & F1c — Cashflow Sankey & 30/60/90-Day Bill Calendar (`COMPLETE`):** Added `buildCashflowSankeyData`, `buildCashflowForecast`, and RFC-5545 `exportRecurringToIcs` (satisfies legacy **Track D2**) in `cashflowInsights.ts`; registered `'overview-sankey'` and `'recurring-calendar'` in `layoutConfig.ts`; built `<CashflowSankeyCard />` (proportional ribbons, Coral overspend style, interactive click/keyboard focus readout) and `<RecurringCalendarCard />` (`30d`/`60d`/`90d` toggle, low-balance threshold + dashed Coral line, bill names, empty state, runway SVG, `.ics` export).
- **Checkpoint Gate:** Unit tests (`cashflowInsights.test.ts`), Playwright E2E assertions across desktop/tablet/mobile, retaken `390×844` dark screenshots confirming clean Sankey links and crisp calendar chart strokes.

### Track F2 — Savings Goals, Sinking Funds & Debt Payoff Planner `[PLANNED]`
- [ ] Optional schema-compatible `Goals` workbook tab (target amount, target date, monthly contribution pace, linked account/sinking fund).
- [ ] YNAB-style monthly pacing badges (`On Track`, `Add S$X more this month`) + Monarch-style **"Spend from a Goal"** drawdown logging without skewing monthly operating budgets.
- [ ] **Emergency Fund Runway** (months of core Needs expenses covered by liquid cash accounts) + **Debt Snowball vs. Avalanche** payoff simulator.

### Track F3 — Flex Budgeting, Rollover Envelopes & Age of Money `[PLANNED]`
- [ ] Optional **Flex Mode** view (`Fixed Bills` / `Non-Monthly Sinking` / `Flexible Safe-to-Spend`) toggleable alongside classic **50 / 30 / 20**.
- [ ] Category **Rollover Unspent Balance** flag (`on/off` per category) carrying surplus/overspend across months cleanly.
- [ ] FIFO **Age of Money** metric + cumulative monthly **Spending Pace Sparkline** vs. linear daily budget ceiling.

### Track F4 — Singapore Wealth & Household Insights `[PLANNED]` *(Includes Tracks C1–C4, D1)*
- [ ] **CPF OA / SA / MA / RA & SRS Support (Track C1):** Dedicated CPF/SRS account kinds, monthly contribution split estimation, and Singapore tax-relief tracker kept distinct from liquid cashflow.
- [ ] **Custom Benchmarks & Dividend Calendar (Tracks C2–C3):** User-defined `EXCHANGE:TICKER` benchmarks in `Price_History` + monthly/annual dividend heatmap & yield-on-cost from `Investment_Txns`.
- [ ] **Native Multi-Currency Cash & Shared Household Filter (Tracks C4 & D1):** USD/GBP/EUR cash balances converted via live `CURRENCY:*SGD` rates + optional `Owner` / `Member` tag filter for shared family sheets + offline merge conflict resolution banner (**Track D3**).

### Track F5 — Smart Local Automation & Power UX `[PLANNED]` *(Includes Tracks E2–E4)*
- [ ] **Split Transactions & Merchant Refund Linking** (automatically nets reimbursements/refunds back against original spending categories).
- [ ] **Subscription Price-Hike & Anomaly Alerts** when recurring charges drift upward across consecutive bank statements.
- [ ] **Power UX & iOS Polish (Tracks E2–E4):** Automated `390×844` Light Mode full visual screenshot audit, iOS Shortcuts `?quickAdd=1` URL pre-fill scheme, and optional touch swipe actions on Activity rows.

### Track F6 — Expanded SG Bank/Broker Parsers & Anonymized AI Export `[PLANNED]` *(Includes Track A)*
- [ ] **DBS / POSB & OCBC Native PDF Extractors** + **Citibank SG & HSBC SG** PDF/CSV support via `meridian-parser-tdd`.
- [ ] **Moomoo SG, Syfe & Endowus Importers** with exchange mapping (`NYSE:`, `NASDAQ:`, `SGX:`, `LON:`, `HKG:`) and `Import_Log` deduplication.
- [ ] **Anonymized AI Snapshot Export:** One-tap client-side redaction & export of category ratios, cashflow trends, and allocation metrics into Markdown/JSON (zero merchant names, account IDs, or exact balances unless opted in).

---

## Completed Release History

- **Stages 0–6 (v1 Core Upgrade):** Header clearance fix, 6-digit auto-unlock PIN + auto-Face ID Passkey, Auto/Dark/Light theme, Compact density, raised centre Overview nav, customizable synced layout, `NetWorthCard` & Monthly Cashflow deltas, `Accounts` guide, `TemplateCleanupModal`, SG subcategories, Check-MCC/UOB PDF importer + Mass CSV export + Recurring Income, IBKR Smart Merge + `Price_History` benchmarks (`LON:CSPX`, `LON:CNDX`, `LON:VWRA`, `LON:VALU`).
- **Track B (`COMPLETE`):** Google Drive Statement Folder Linking & Foreground Scan (`driveStatements.ts`, incremental `drive.readonly` scope, MD5/mtime dedup, 4-Bucket confirmation preload).
- **Zero-Tap Seamless Bridge, Recurring Overlap Sync & Emerald Invest Charts (`COMPLETE`):** AES-256-GCM encrypted Apps Script Bridge sync & Drive proxy, 1-to-1 recurring overlap merge without double-advance, Emerald/Coral SVG chart fixes.
- **Workflow & Planning Milestone (`COMPLETE`):** Workspace skills (`.agents/skills/meridian-qa-verify`, `meridian-release-handoff`, `meridian-parser-tdd`), Pragmatic Superpowers calibration in `AGENTS.md`, and this unified v2 roadmap.
- **Track F1a (`COMPLETE`):** Monthly Safe-to-Spend (`cashflowInsights.ts`, `#overview-safe-to-spend` with expandable unpaid recurring bills) + `<=480px` Overview sticky `+ Add` clearance fix (Track E1).
- **Track F1b/F1c (`COMPLETE`):** Cashflow Sankey (`CashflowSankeyCard.tsx`, proportional ribbons, Coral overspend style, interactive click/keyboard focus readout), 30/60/90-Day Bill Calendar (`RecurringCalendarCard.tsx`, bill names, dashed Coral threshold line, empty state, runway SVG), and RFC-5545 `.ics` export (Track D2).

---

## Ready-to-Paste Continuation Prompts

### 1. Start Fresh Session with Superpowers & Notion (Finish Track F0 + F1b Sankey + F1c Bill Calendar)
> Run your session startup skills (`notion-context-sync` + `superpowers` + `meridian-qa-verify` + `meridian-release-handoff`), and also check `context7`, `modern-web-guidance-plugin`, and `chrome-devtools-plugin` when helpful. Read `AGENTS.md`, `docs/EXECUTION_LOG.md`, `docs/EXECUTION_PLAN.md`, and `docs/ROADMAP.md`. **Track F1a (Safe-to-Spend + Track E1 FAB clearance) is already shipped.** Complete the remaining **v2 Execution Plan: Track F0 (Multi-User Bridge Auto-Bootstrap + dynamic origin + README/SETUP quickstarts) + Track F1b (Cashflow Sankey) + Track F1c (30/60/90-Day Bill Calendar + `.ics` export)** using Pragmatic Superpowers (strict Red-Green TDD for `appsScriptBridge` & `cashflowInsights.ts`, unit tests + Playwright E2E + `390×844` Dark/Light screenshot audit). Stay strictly read-only toward any personal Google Sheet, pass zero-warning lint, zero-PII audit, `security:check --strict`, push verified milestone commits to `main`, verify CI green, update repo docs, and propose a checkpoint update to my canonical Meridian row in Notion Memories for approval before editing Notion.

### 2. Continue Next Track (Track F2 — Savings Goals, Sinking Funds & Debt Planner)
> Run `notion-context-sync`, `superpowers`, `meridian-qa-verify`, and `meridian-release-handoff`. Read `AGENTS.md`, `docs/EXECUTION_LOG.md`, and `docs/ROADMAP.md`. Implement **Track F2 — Savings Goals, Sinking Funds & Debt Payoff Planner** (optional backward-compatible `Goals` tab, target-date monthly auto-pacing, "Spend from a Goal", emergency fund runway, and Snowball vs. Avalanche simulator). Follow Red-Green TDD for schema/calculations, run the full QA + Playwright + `390×844` visual verification gate, push to `main` (or PR if shell-less), verify CI green, and propose the Notion Memories checkpoint update for approval.

### 3. For a Chat-Only Harness Using GitHub MCP (No Local Shell)
> Read `AGENTS.md`, `docs/EXECUTION_LOG.md`, and `docs/ROADMAP.md` in `iazni-sg/meridian-budget-pwa`. Remember this repo uses SHA-256 Git objects and `npm run typecheck` runs `tsc -b --noEmit`. Implement **[specific scoped task from Track F2–F6]** on a **new feature branch** and open a **Pull Request** against `main` (never push directly to `main` without a local shell). Keep OAuth/bridge secrets safe, pass `sanitizeForSheetCell` on all Sheet outputs, wait for `CI` and `Security Sentinel` workflows on the PR to pass green, and fix any CI errors before merging.

