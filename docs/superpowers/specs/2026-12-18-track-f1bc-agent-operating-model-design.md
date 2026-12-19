# Meridian PWA — Track F1b/F1c Implementation Design

**Date:** 2026-12-18
**Status:** Implemented (PR #1, reviewed & hardened)
**Scope:** Pure client-side `Track F1b` (Cashflow Sankey) and `Track F1c` (30/60/90-Day Bill Calendar + `.ics` export) shipped ahead of `Track F0`.

---

## 1. Intent and the Why

Meridian is a client-side Singapore personal-finance PWA that runs at **`$0/month`**: no backend, no subscription, with the user's own Google Sheet as the datastore and a PBKDF2-600k + AES-256-GCM vault in the browser. The repo is at v1-complete plus Track F1a; `docs/ROADMAP.md` defines the v2 `$0/mo` queue as Tracks F0–F6.

Shipping `Track F1b` (Cashflow Sankey) and `Track F1c` (30/60/90-Day Bill Calendar + `.ics` export) as a single pure client-side slice keeps verification deterministic via `vitest` before exercising the full Playwright checkpoint, while leaving `Track F0` (bound Apps Script `repairWorkbook` auto-bootstrap for blank `sheets.new` workbooks) for a dedicated live-Sheets pass.

---

## 2. Goals

- Ship **F1b + F1c as one verified slice**: `buildCashflowSankeyData`, `buildCashflowForecast`, `exportRecurringToIcs` in `src/services/cashflowInsights.ts`, plus `<CashflowSankeyCard />` and `<RecurringCalendarCard />`.
- Keep Meridian's **runtime cost at `$0/month`**. No paid service, no new backend, no schema change to the user's Sheet.
- Keep verification tiered: fast unit/typecheck/lint checks per edit, security/build checks per milestone, Playwright E2E + `390×844` Dark/Light visual checks per checkpoint.

## 3. Non-Goals

- **`Track F0` (Multi-User Bridge Auto-Bootstrap) is out of scope for this slice.** Its real risk is `repairWorkbook` auto-bootstrapping a brand-new blank `sheets.new` workbook through the bound Apps Script Web App (`SpreadsheetApp.getActiveSpreadsheet()`), so it is implemented separately.
- No new Google Sheets tabs or columns. F1b/F1c compute entirely from existing `Transactions`, `Budgets`, `Recurring`, `Accounts` (`EXECUTION_PLAN.md` §"Locked Track F1 Product Specs").
- No refactor of the existing `e2e/run_qa.py` beyond appending scenarios.
- No migration of `.agents/skills/` to harness-specific directories in this slice.

## 4. Anti-Goals

What would make this a failure **even if the features work**:

- Playwright E2E used as a per-edit loop instead of a checkpoint gate.
- Sankey/calendar rendering declared "done" from `vitest` passing alone, when the repo's own gate requires `390×844` visual verification for UI work.
- Documentation drifting out of sync with `docs/EXECUTION_LOG.md`, `docs/ROADMAP.md`, and `docs/QA_REPORT.md`.
- Private productivity notes, workspace links, or personal tooling details committed to this public repository (`AGENTS.md` §2).

## 5. Constraints

**Hard (from the repo):**
- Verification gate per milestone (`AGENTS.md` §3): `tsc -b --noEmit` 0 errors · `oxlint` 0 warnings/0 errors · `vitest run` 0 failures · `vite build` clean · `security:check --strict` exit 0 · PII audit.
- **SHA-256 Git repository.** Requires modern Git (`>= 2.40`) or explicit `git init --object-format=sha256` bootstrap.
- `npm run typecheck` is `tsc -b --noEmit` (project references); plain `tsc --noEmit` does not catch build blockers.
- Zero PII / zero real Sheet IDs in code, fixtures, docs, screenshots.
- Google OAuth tokens and API keys stay in memory only — never `localStorage`, `sessionStorage`, `IndexedDB`, SW caches, or git.
- `sanitizeForSheetCell` (OWASP formula-injection) applies to every **Sheet-bound** output. The `.ics` download is **not** Sheet-bound and must **not** pass through it (see §7.1).

**Escaping paths:** `sanitizeForSheetCell` (`src/security/sanitize.ts:37`) prepends a literal `'` to values starting with a formula trigger, and strips control characters. Applied to ICS text values it would corrupt them; it also does nothing for RFC-5545's real requirements (75-octet line folding, `\` `;` `,` escaping, literal `\n`). Mirrors `src/services/csvExport.ts`'s separate `sanitizeCsvField` precedent with a dedicated RFC-5545 escaper (plus `unsanitizeDisplay` to strip any Sheet-side leading apostrophe before escaping).

## 6. Approach Selected

**Pure engine first (F1b/F1c engine + UI), F0 delivered separately.**
`cashflowInsights.ts` is a pure module: Sankey geometry, forecast arithmetic, and `.ics` escaping are deterministically testable via `vitest` with no browser, no network, and no Google account. `Track F0` (blank `sheets.new` auto-bootstrap via bound-script `repairWorkbook`) follows separately.

## 7. The Design

### 7.1 Feature scope — one slice, three pure exports, two cards

**Pure engine (`src/services/cashflowInsights.ts`), strict Red-Green TDD:**

- `buildCashflowSankeyData(...)` — 3-column flow: `Income` → `Total Cash` → `Needs 50%` / `Wants 30%` / `Savings 20%` / `Remaining`. Returns bands carrying **actual** bucket spend (`BucketSummary.actualSgd`), keeping `targetPct` as the label guide. `Remaining` may be negative (reported as `Overspent`, rendered in Coral, never clamped). Zero-income months return `hasIncome: false` with an explicit empty state.
- `buildCashflowForecast(...)` — day-by-day liquid-cash projection over `30`/`60`/`90` days from `referenceDate` using `computeNetWorth(accounts, portfolioValueSgd).cashAndSavingsSgd` as opening balance; emits daily balances, per-day scheduled `events`, `minBalanceSgd` / `minBalanceDate` from actual daily balances, and `firstBreachDate` (strict `< threshold`, default `0`). Shares `expandOccurrences` (anchor-preserving month-end expansion, trimmed strict ISO date validation, 400-iteration cap) with `computeSafeToSpend`.
- `exportRecurringToIcs(...)` — RFC-5545 `.ics` generation with `unsanitizeDisplay`, control/line-separator stripping, `\` `;` `,` and newline escaping, UID token sanitization, compact UTC `DTSTAMP`, 75-octet UTF-8 folding, and CRLF terminators.

**UI:**
- `<CashflowSankeyCard />` (`#card-overview-sankey`, `#sankey-focus-readout`) — honours `activeMonth`, proportional ribbon heights (`2px` hairline for zero-spend buckets), interactive click/keyboard row focus readout, Coral overspend node & ribbon, and Stealth Mode blur on all amounts. Pinned last in default `overview` layout order so the mobile `<=480px` sticky Quick-Add bar cannot overlap `#overview-safe-to-spend`.
- `<RecurringCalendarCard />` (`#card-recurring-calendar`, `30d`/`60d`/`90d` toggle, raw-string `#input-forecast-threshold`, `#forecast-balance-svg` with dashed coral threshold line, daily bill timeline showing bill names + empty-schedule copy, `#btn-export-recurring-ics`).
- Both registered in `src/services/layoutConfig.ts`; styled in `src/styles/wealth.css` with explicit design tokens.

### 7.2 Tiered verification & docs layering

| Tier | When | Commands |
| --- | --- | --- |
| **Per-edit** | every change | `npm run typecheck`, `npm run lint`, `npm test` |
| **Per-milestone** | each slice | + `npm run build`, `npm run security:check -- --strict`, PII grep |
| **Per-checkpoint** | before push/merge | + Playwright `e2e/run_qa.py` on port `4173`, `390×844` Dark/Light screenshots, CI watch |

Verification evidence is recorded in `docs/EXECUTION_LOG.md` and `docs/QA_REPORT.md`; backlog state lives in `docs/ROADMAP.md` and `docs/EXECUTION_PLAN.md`. Personal notes and memory tools remain strictly outside this public repository.

## 8. Risks

| Risk | Mitigation |
| --- | --- |
| UI verified by unit tests alone | `390×844` Dark/Light visual screenshot inspection at checkpoint |
| Chart renders valid SVG without encoding magnitude | Explicit ribbon-height and actual-spend unit tests + visual check |
| Empty recurring list leaves blank timeline | Helpful empty-state message in `RecurringCalendarCard` |
| Malformed/crafted `.ics` inputs | UID token sanitizer, control/CR/LF stripping, strict UTC `DTSTAMP`, regression test |
| Private workflow details leaked to public repo | Keep all personal workspace details strictly outside the repository |
