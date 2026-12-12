# Meridian PWA — Prioritized Future Roadmap & Prompt Backlog

All core upgrade stages (Stages 0–6, including the CI `tsc -b` build fixes, auto-Face ID launch unlock, interactive benchmarks via `GOOGLEFINANCE`, IBKR Smart Merge, SG bank PDF/CSV importers, and mobile QA) are **complete** on `main` (`https://iazni-sg.github.io/meridian-budget-pwa/`).

Use this backlog whenever picking up Meridian on a new session or coding harness. Read [`AGENTS.md`](../AGENTS.md) first for required checks, GitHub MCP vs. terminal workflows, and privacy invariants.

---

## Prioritized Future Tracks

### Track A — Additional Singapore Bank & Broker Parsers (Priority: High)
Expand on-device parsing beyond UOB PDF, Check-MCC CSV, and DBS/OCBC CSV without sending files to any server:
1. **DBS / POSB & OCBC Native eStatement PDF Workers:** Harden column-coordinate extraction in `src/services/bankStatementParser.ts` (multi-page credit card & Multiplier/360 savings PDFs with password prompt support).
2. **Citibank SG & HSBC SG Statements:** Support CSV and eStatement PDF formats (cashback/miles card billing cycles + repayment `Transfer` auto-tagging).
3. **Moomoo SG, Syfe & Endowus Importers:** Parse trade/contribution/dividend CSVs into `InvestmentTxn` + `4-Bucket Human Confirmation Diff` with exchange mapping (`NYSE:`, `NASDAQ:`, `SGX:`, `LON:`, `HKG:`) and `Import_Log` deduplication.

### Track B — Google Drive Statement Folder Linking & Semi-Automated Watch (COMPLETE)
Implemented on `main` across `src/services/driveStatements.ts`, `src/services/googleAuth.ts`, `src/security/validation.ts`, `src/store/financeStore.tsx`, `src/components/SheetsVaultTab.tsx`, `src/components/OverviewTab.tsx`, `BankImportModal.tsx`, and `IbkrImportModal.tsx`:
1. **Immutable Folder ID Linking:** Links any Google Drive folder by its immutable Folder ID (`extractDriveFolderId` allowlist) synced via the Sheets `Settings` tab (`drive_statement_folder`), automatically refreshing renamed/moved folder names on scan.
2. **Opt-In Incremental Read-Only Scope (`drive.readonly`):** Uses incremental opt-in `https://www.googleapis.com/auth/drive.readonly` only when the user authorizes Drive folder scanning (because `drive.file` cannot list PDFs/CSVs uploaded manually via the iPhone/Web Google Drive app), while preserving default `spreadsheets`-only Sheets sign-in, zero Drive write/delete permissions, memory-only OAuth tokens, and Workbox `NetworkOnly`.
3. **Foreground New-File Scan & Human Review:** Automatically scans on unlock/foreground resume (15-min throttle) or on tap (**Scan Folder Now** / **Scan Demo Folder**), surfaces an **Overview** new-statements banner, deduplicates via `md5Checksum`/`modifiedTime` (`seenFiles` capped at 200), and pre-loads Bank PDF/CSV and IBKR statements into their **4-Bucket Human Confirmation Diff** modals before editing Sheets (iOS standalone PWAs suspend background execution, so true background polling is intentionally not promised without a server).

### Track C — Portfolio & Wealth Upgrades (Priority: Medium)
1. **CPF OA / SA / MA / RA Account Support:** Dedicated CPF account kinds / contribution projections and Singapore tax/relief notes integrated into Net Worth without distorting liquid cashflow.
2. **Custom User Benchmarks:** Allow users to enter any custom `EXCHANGE:TICKER` benchmark in `Price_History` alongside `LON:CSPX`, `LON:CNDX`, `LON:VWRA`, and `LON:VALU` (via `GOOGLEFINANCE` — zero extra Google Cloud APIs required).
3. **Dividend Calendar & Yield View:** Monthly/annual dividend heatmap derived from `Investment_Txns` (`action === 'DIVIDEND'`) plus projected yield-on-cost.
4. **Native Multi-Currency Cash Accounts:** Hold USD/GBP/EUR cash balances in `Accounts` converted via live `CURRENCY:*SGD` rates alongside IBKR brokerage cash sweep balances.

### Track D — Family & Multi-Device Polish (Priority: Medium)
1. **Shared Household Sheet View:** Optional `Owner` / `Member` tag filter across Overview & Activity so two family members sharing one Master Sheet can filter personal vs. joint spend while keeping per-user card layouts in `Settings`.
2. **Bill Reminders (Calendar ICS / Local Notifications):** One-tap `.ics` calendar export for upcoming Recurring bills (`RecurringTab.tsx`) plus optional local notification reminders when supported.
3. **Offline Conflict Resolution Banner:** Surface a clean diff modal if offline local edits diverge from remote Sheet rows on reconnect, backed by an automatic pre-merge local Snapshot.

### Track E — iOS PWA UX Polish (Priority: Low / Ongoing)
1. **Overview Hero FAB Clearance:** Adjust padding/layout in `OverviewTab.tsx` / `wealth.css` so the floating `+` Quick Add button never overlaps the bottom-right `Unallocated Cashflow` pill at initial scroll position on `390×844` iPhones (noted in `docs/QA_REPORT.md`).
2. **Light Mode Full Visual Audit:** Run automated `390×844` light-scheme screenshot inspection across all 5 tabs and modals.
3. **iOS Shortcuts Quick-Add URL Scheme:** Parse `?quickAdd=1&amount=...&note=...` query parameters on launch so Apple Shortcuts "Back Tap" opens Quick Add pre-filled before unlocking/saving.
4. **Activity Swipe Gestures & Keyboard Shortcuts:** Optional swipe-to-duplicate / delete on touchscreens with undo toast.

---

## Ready-to-Paste Continuation Prompts

### 1. For a Terminal / Cloud Sandbox Harness (CLI Agent / Antigravity / IDE)
> Read `AGENTS.md`, `docs/EXECUTION_LOG.md`, and `docs/ROADMAP.md`. Pick up **[Track X: e.g., Track A DBS/OCBC PDF parsers]** from `docs/ROADMAP.md`. Stay strictly read-only toward any personal user Google Sheet and never commit real PII. Work in small verified stages, passing `npm run typecheck && npm run lint && npm test && npm run build && npm run security:check -- --strict` and `python3 e2e/run_qa.py` before pushing each milestone commit to `main`, and update `docs/EXECUTION_LOG.md` and `docs/ROADMAP.md`.

### 2. For a Chat-Only Harness Using GitHub MCP (No Local Shell)
> Read `AGENTS.md` and `docs/ROADMAP.md` in `iazni-sg/meridian-budget-pwa`. Remember this repo uses SHA-256 Git objects and `npm run typecheck` runs `tsc -b --noEmit`. Implement **[specific scoped task from Track X]** on a **new feature branch** and open a **Pull Request** against `main` (do not push directly to `main` without a local shell). Keep OAuth tokens memory-only, pass `sanitizeForSheetCell` on all Sheet outputs, wait for the `CI` and `Security Sentinel` GitHub Actions workflows on the PR to pass green, and fix any CI errors before merging.
