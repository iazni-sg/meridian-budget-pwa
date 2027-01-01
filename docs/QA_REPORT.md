# Meridian Automated QA & Verification Report

**Project:** `meridian-budget-pwa`  
**Release Status:** **PASS — 0 Unresolved Critical or High Defects**  
**Viewports Tested:** Mobile `390×844` (iPhone 15 Pro, `deviceScaleFactor: 3`) & Desktop `1280×800` / `1280×712`

---

## 1. Verification Matrix

| Check / Command | Status | Details & Metrics |
| --- | --- | --- |
| `npm run typecheck` (`tsc --noEmit`) | **PASS** | `0` errors across all TypeScript files |
| `npx tsc -b` | **PASS** | `0` project-reference build errors (`tsconfig.app.json` + `tsconfig.node.json`) |
| `npm run lint` (`oxlint`) | **PASS** | `0` warnings, `0` errors across **39 files** (`116` rules) |
| `npm test` (`vitest run`) | **PASS** | **3 test files, 60/60 tests passed** (`security.test.ts`: 25, `sheets.test.ts`: 21, `calculations.test.ts`: 14) |
| `npm audit --omit=dev` | **PASS** | **0 runtime vulnerabilities** across `7` production dependencies |
| `npm audit --audit-level=high` | **PASS** | **0 high / 0 critical** vulnerabilities (`503` total packages; `4` moderate build-time-only transitive `glob` / `minimatch` advisories inside `vite-plugin-pwa` / `workbox-build`, never bundled into `dist/`) |
| `npm run build` (`vite build` + `vite-plugin-pwa`) | **PASS** | Produced `dist/manifest.webmanifest`, `dist/sw.js`, and **14 precache entries** |
| `python3 e2e/run_qa.py` (Playwright Chrome) | **PASS** | **10/10 E2E scenarios passed**, `0` console errors, `0` uncaught page errors, `0` horizontal overflow |
| Browser Subagent Visual Mobile Audit (`390×844` & `1280×712`) | **PASS** | Initial visual audit surfaced 4 mobile layout polish items + 1 cosmetic Card 5 header item; re-verified after fixes with clean layout |

---

## 2. Playwright E2E Test Suite Coverage (`e2e/run_qa.py`)

Executed end-to-end against the built preview bundle at `http://127.0.0.1:4173`:

1. **Initial Load & Singapore Starter Layout (`390×844`):** Verified *Budget Overview*, starter categories (*HDB / Rent*, *Motorcycle Servicing & Repair*, *Holiday Trips*), zero horizontal overflow, and zero truncation in `.cashflow-cell-value`.
2. **Stealth Mode Privacy Blur:** Verified `#btn-stealth-toggle` toggles `.app-shell.stealth-active` and applies CSS `blur(...)` filter to `.stealth-value` elements.
3. **Custom Category Creation:** Created `Gym Membership` (`Wants`, `S$120`) and verified persistence in the Overview category cap list.
4. **Quick-Add, Search Padding, Filters, Duplicate, Split & Month Picker:** Logged `S$45.50` `Groceries` expense, verified `#input-activity-search` `paddingLeft >= 38px`, filtered by `Savings` / `All`, duplicated a row, logged a `S$100` `60/40` split transaction, and navigated between November and December 2026.
5. **Recurring Bills & 1-Tap Log & Advance:** Added `QA Fiber Plan` (`S$39.90`, Monthly, `2026-12-12`) and verified **Log & Advance** advanced `NextDueDate` cleanly to `2027-01-12`.
6. **Yahoo Finance Investments & Ticker Detail Modal:** Verified `>= 4` SVG sparklines, tapped `NASDAQ:NVDA` to inspect `52-Week Range`, `P/E Ratio`, and `Market Cap`, and logged a `NASDAQ:AAPL` `BUY` trade (`3` shares @ `$225`).
7. **Net Worth Accounts CRUD:** Added `QA UOB Stash` (`Savings`, `S$5,000`) and verified hero Net Worth increased by exact `S$5,000.00`.
8. **Sheets Vault, URL Guard, Sheet Doctor Clone, Snapshots & Exports:** Verified rejection of `javascript:alert(1)`, linking of a valid `https://docs.google.com/spreadsheets/d/...` URL, manual snapshot save (`QA Golden State`), **Simulate Corruption Test** + **Clone Clean Data** (`100/100` score), blank template reset + snapshot restore, JSON file download, and CSV bundle export.
9. **AES-256-GCM PIN Lock & Zero Plaintext Leak:** Enabled PIN `2468`, verified `localStorage['meridian_vault_data_v1']` contains `"alg":"AES-GCM"` with zero plaintext leak (`HDB / Rent`, `NVDA`, `UOB` absent), locked the vault, verified wrong PIN `0000` rejection, and unlocked with `2468`.
10. **PWA Manifest & Desktop Layout (`1280×800`):** Verified HTTP `200` on `/manifest.webmanifest` (`display: "standalone"`, `theme_color: "#0B0E11"`) and all manifest icons, plus zero horizontal overflow on desktop.

---

## 3. Defect Triage & Resolution Log

| ID | Severity | Component | Description | Fix Applied | Status |
| --- | --- | --- | --- | --- | --- |
| `QA-001` | **HIGH** *(Security-UX)* | `src/store/financeStore.tsx` (`setupPin`, `removePin`) | `setupPin` updated React `pinMeta` state before `enqueueVaultPersist` and `saveSnapshots` finished AES-GCM encryption, creating a brief race window where the UI displayed `AES-256-GCM Vault Active` before `localStorage` encryption completed. | Awaited `enqueueVaultPersist(...)` and `saveSnapshots(...)` completion before calling `setPinMeta(...)` in both `setupPin` and `removePin`. | **FIXED** |
| `QA-002` | **MEDIUM** *(Mobile UI)* | `src/styles/budget.css` (Overview Cashflow strip) | On `390×844`, the 3-column Cashflow figures inside `.cashflow-cell-value` truncated with ellipses. | Applied fluid sizing (`clamp(0.75rem, 3.2vw, 0.9375rem)`), tightened `.cashflow-grid` gap (`6px`) and `.cashflow-cell` horizontal padding (`7px`), and verified via automated scrollWidth assertions. | **FIXED** |
| `QA-003` | **MEDIUM** *(Mobile UI)* | `src/styles/budget.css` (Activity Search input) | The magnifying glass icon overlapped the search placeholder text inside `#input-activity-search`. | Added explicit left padding rule `.search-input-wrap .field-input.search-input-field { padding-left: 40px; }` and verified `paddingLeft >= 38px` in E2E. | **FIXED** |
| `QA-004` | **MEDIUM** *(Mobile UI)* | `src/styles/global.css`, `src/styles/wealth.css` (Recurring & Sheets Vault) | Recurring action buttons and Sheets Vault status pills wrapped awkwardly on narrow screens; the `Singapore Template` `<select>` truncated; and the JSON file input used the browser's unstyled light-gray button. | Enforced `white-space: nowrap` on `.btn` / `.pill`, stacked `.vault-card .form-row-2` to 1 column below `420px`, and styled `.file-input-control::file-selector-button` for dark mode. | **FIXED** |
| `QA-005` | **LOW** *(Build / TS)* | `src/test/setup.ts`, `tsconfig.app.json` | `npx tsc -b` failed with `TS2591` because importing `node:crypto` was incompatible with browser-pure `tsconfig.app.json`. | Removed the `node:crypto` import and relied on Node 22's built-in Web Crypto API (`globalThis.crypto`) in Vitest `jsdom`. | **FIXED** |
| `QA-006` | **LOW** *(UX / PWA)* | `src/components/TickerDetailModal.tsx`, `src/components/SheetsVaultTab.tsx`, `vite.config.ts` | Offline ticker badge read ambiguously, Card 5 status pill (`PIN Lock Off`) wrapped on narrow mobile headers, and PWA SW needed immediate activation on update. | Clarified badge label to `Demo / Local Quote`, shortened Card 5 header pill to `PIN Lock Off` with wrapping header flex rules, and enabled `clientsClaim: true` + `skipWaiting: true` in `vite.config.ts`. | **FIXED** |

---

## 4. Final Sign-Off

- **Unresolved Critical Defects:** `0`
- **Unresolved High Defects:** `0`
- **Deployment Readiness:** All static typechecks, lint checks, unit tests, security audits, production PWA builds, Playwright E2E scenarios, and mobile visual checks pass cleanly.

## Final QA (Stage 6)
- `npm run typecheck` (`tsc -b --noEmit`): `0` errors · `npm run lint` (`oxlint`): `0` warnings / `0` errors (62 files, 116 rules).
- `npm test` (`vitest run`): `7` test files, `96/96` passed (includes `RecurringMonthlySummary.netMonthlyRecurringSgd` fix + auto-Face ID `autoPrompt`/`NotAllowedError`/AbortSignal tests).
- `npm run build` (`tsc -b && vite build`): PASS (`dist/` + 15 Workbox precache entries) · `npm run security:check -- --strict`: PASS (exit 0, 501 packages, 0 KEV matches).
- Playwright `e2e/run_qa.py`: `12/12` scenarios passed across `390×844`, `820×1180`, and `1440×900` (0 console errors, 0 uncaught page errors, 0 horizontal overflow), including cold-launch auto-Face ID `NotAllowedError` calm fallback & PIN recovery, performance chart, and VALU inception gating.
- Screenshots in `docs/screenshots/` (`1-login.png` – `6-sheets.png`) retaken at `390×844` (2x DPR, dark, Demo Mode) and visually inspected (`4-recurring.png` shows `+S$3,643.02` Net Recurring Delta). Known cosmetic item tracked in [`docs/ROADMAP.md`](./ROADMAP.md) Track E: the floating `+` button overlaps the Overview cashflow footer pill at scroll position 0.

## Track B QA (Google Drive Statement Folder Linking)
- `npm run typecheck` (`tsc -b --noEmit`): `0` errors · `npm run lint` (`oxlint`): `0` warnings / `0` errors (`64` files, `116` rules).
- `npm test` (`vitest run`): `8` test files, `105/105` passed (includes `extractDriveFolderId` allowlist validation, `authorizeGoogleDriveReadOnly` / `hasDriveReadScope` incremental OAuth tests, and `driveStatements.test.ts` covering folder verification, 2-level BFS subfolder listing, statement classification, `md5Checksum` / `modifiedTime` status, `seenFiles` 200-cap + cross-device merge, and 25 MB memory-only file downloads).
- `npm run build` (`tsc -b && vite build`): PASS (`dist/` + `15` Workbox precache entries, `NetworkOnly` runtime rule for `https://www.googleapis.com`) · `npm run security:check -- --strict`: PASS (exit `0`, `501` packages audited, `0` unmitigated CISA KEV matches).
- Playwright `e2e/run_qa.py`: `12/12` scenarios passed across `390×844`, `820×1180`, and `1440×900` (`0` console errors, `0` uncaught page errors, `0` horizontal overflow), including Scenario 8 coverage of invalid URL rejection (`javascript:alert(1)`), linking a valid Google Drive folder URL, `390px` layout check, Demo Folder Scan (`2` sample statements), Overview `#banner-drive-new-statements` jump back to `#card-vault-drive`, preloaded **Bank** **4-Bucket Diff** confirmation marking `DBS_Multiplier_2026-12_Demo.csv` as `IMPORTED`, marking `IBKR_YTD_2026_Demo.csv` `IGNORED`, and unlinking cleanly.

## Final QA — Seamless Bridge, Recurring Overlap Sync & Invest Chart Fix
- `npm run typecheck` (`tsc -b --noEmit`): `0` errors · `npm run lint` (`oxlint`): `0` warnings / `0` errors (`68` files, `116` rules).
- `npm test` (`vitest run`): `9` test files, `115/115` passed (including `appsScriptBridge.test.ts` CORS/redaction/Drive/Sync mocks, `security.test.ts` bridge validator + AES-256-GCM vault secrets + wipe tests, `sheets.test.ts` RAM-only OAuth cache hydration test, and `recurringDetector.test.ts` deduplicated combined detection + 1-to-1 overlap + non-double-advance + drift reconciliation tests).
- `npm run build` (`tsc -b && vite build`): PASS (`dist/` + `15` Workbox precache entries, `NetworkOnly` runtime rules for `script.google.com` and `script.googleusercontent.com`) · `npm run security:check -- --strict`: PASS (exit `0`, `501` packages audited, `0` unmitigated KEV matches).
- Playwright `e2e/run_qa.py`: `13/13` scenarios passed across `390×844`, `820×1180`, and `1440×900` (`0` console errors, `0` uncaught page errors, `0` horizontal overflow), verifying:
  - Invest `#perf-primary-line-portfolio` renders resolved `#00C896` / `#F43F5E` SVG stroke colors (never black `rgb(0, 0, 0)` or unresolved `--accent-teal`),
  - Scenario 12 manual *"Log & Advance"* (`QA Fiber Plan`) overlap upgrades in-place into strictly `1` transaction with `Merges Manual Overlap` badge, preserves `2027-01-12` without double-advancing, and adds opted-in `#chk-bank-new-rec-0` (`Anytime Fitness Sg`) atomically on **Confirm Import**,
  - Scenario 13 **Seamless Apps Script Bridge** encrypts credentials in `meridian_bridge_vault_v1` (`alg: AES-GCM`), survives full page reload + 6-digit PIN unlock, executes zero-tap automatic `fetchWorkbook` sync cleanly, and suppresses `#banner-google-reconnect`.
- Retook and visually inspected all 6 `390×844` (`2x` DPR, Dark Demo Mode) mobile screenshots in `docs/screenshots/1-login.png` – `6-sheets.png`: verified Emerald green `#00C896` 1Y performance line (`5-invest.png`), Seamless Bridge setup card (`6-sheets.png`), and clean mobile framing across all tabs.

## Track F1a QA — Monthly Safe-to-Spend & Overview Mobile FAB Clearance
- `npm run typecheck` (`tsc -b --noEmit`): `0` errors · `npm run lint` (`oxlint`): `0` warnings / `0` errors (`70` files, `116` rules).
- `npm test` (`vitest run`): `10` test files, `120/120` passed (adds `src/services/__tests__/cashflowInsights.test.ts` with `5` strict Red-Green TDD suites covering `computeSafeToSpend` demo figures, unpaid Recurring `Savings`, `recurringId` + unlinked payment matching, multi-occurrence Weekly projections with prior-cycle safety, and `tight`/`overspent`/`closed`/future states).
- `npm run build` (`tsc -b && vite build`): PASS (`dist/` + `15` Workbox precache entries) · `npm run security:check -- --strict`: PASS (exit `0`, `501` packages audited, `0` critical/high/medium, `0` unmitigated CISA KEV matches).
- Playwright `e2e/run_qa.py`: `13/13` scenarios passed across `390×844`, `820×1180`, and `1440×900` (`0` console errors, `0` uncaught page errors, `0` horizontal overflow), verifying zero 2D overlap between `#fab-quick-add` (`>=44px` tap target) and `.bottom-nav`, raised hero `Overview` circle, `.sticky-date-pill`, `.cashflow-footer`, and `#overview-safe-to-spend`, plus `#btn-toggle-safe-bills` unpaid bill breakdown and Stealth Mode blur on `#safe-to-spend-amount`.
- Retook and visually inspected `docs/screenshots/2-overview.png` (`390×844`, `2x` DPR, Dark Demo Mode) alongside Dark expanded Safe-to-Spend and Light Mode `390×844` captures: confirmed zero overlap over `Unallocated Cashflow`, clean `+ Add` pill beside `< December 2026 >`, and crisp Dark/Light contrast.

## Track F1b/F1c QA — Cashflow Sankey, 30/60/90-Day Bill Calendar & `.ics` Export
- `npm run typecheck` (`tsc -b --noEmit`): `0` errors · `npm run lint` (`oxlint`): `0` warnings / `0` errors (`75` files, `116` rules; replaced control-char regex in `escapeIcsText` with `stripIcsControlChars`).
- `npm test` (`vitest run`): `13` test files, `163/163` passed (includes proportional Sankey bands, `is-over` overspend styling, `2px` zero-spend hairline, click/`Enter` focus readout toggle, Calendar bill names, dashed Coral threshold line, inactive-recurring empty state, `unsanitizeDisplay` in `.ics`, and `isValidIsoDate` validation in `computeSafeToSpend`).
- `npm run build` (`tsc -b && vite build`): PASS (`dist/` + `15` Workbox precache entries) · `npm run security:check -- --strict`: PASS (exit `0`, `501` packages audited, `0` critical/high/medium, `0` unmitigated CISA KEV matches; refined `isNpmEcosystem` matcher so Mitel MiCollab's `"NuPoint Unified Messaging (NPM)"` acronym in `CVE-2026-155117` no longer falsely collides while `CVE-2026-140097` Vite stays tracked as mitigated).
- Playwright `e2e/run_qa.py`: `16/16` passed across `390×844`, `820×1180`, and `1440×900` (`0` console errors, `0` uncaught page errors, `0` horizontal overflow), asserting populated `.ics` export in Scenario 5 (`>= 1` `VEVENT` with `UID`, `DTSTART;VALUE=DATE:`, `SUMMARY`), interactive click-to-focus toggle in Scenario 14, horizon toggle/threshold/SVG runway in Scenario 15, and empty-calendar `VCALENDAR` validity in Scenario 16.
- Retook and visually inspected `docs/screenshots/2-overview.png` and `docs/screenshots/4-recurring.png` (`390×844`, `2x` DPR, Dark Demo Mode) plus toast-free Dark/Light captures of `#card-overview-sankey` and `#card-recurring-calendar` (including threshold `33000` dashed Coral breach line & alert banner): clean label spacing, proportional ribbons, readable bill names, crisp Dark/Light contrast.

## Track F0 QA — Multi-User Bridge Auto-Bootstrap, Dynamic Origin & Public Quickstarts
- `npm run typecheck` (`tsc -b --noEmit`): `0` errors · `npm run lint` (`oxlint`): `0` warnings / `0` errors (`75` files, `116` rules).
- `npm test` (`vitest run`): `13` test files, `164/164` passed (Red-Green TDD in `appsScriptBridge.test.ts` verifying all 8 `ALL_WORKBOOK_TABS` in `syncWorkbookViaBridge` and `initializeWorkbookViaBridge` posting `repairWorkbook` with headers, serialized rows, `Budgets!E:F` formulas, `40` `Holdings` formula rows, and optional `Settings` / `NetWorth_Log` / hidden `Price_History`).
- `npm run build` (`tsc -b && vite build`): PASS (`dist/` + `15` Workbox precache entries) · `npm run security:check -- --strict`: PASS (exit `0`, `501` packages audited, `0` critical/high/medium, `0` unmitigated CISA KEV matches).
- Playwright `e2e/run_qa.py`: `16/16` passed across `390×844`, `820×1180`, and `1440×900` (`0` console errors, `0` uncaught page errors, `0` horizontal overflow), verifying blank `"Sheet1"` `repairWorkbook` auto-bootstrap before `fetchWorkbook` with all 8 core tabs & formulas, `"Reset Connected Sheet via Bridge"` without OAuth in Scenario 13, populated 3-band Sankey click-to-focus toggle in Scenario 14, and populated `.ics` export (`6 VEVENT(s)`) in Scenario 16.
- Retook and visually inspected `docs/screenshots/6-sheets.png` (`390×844`, `2x` DPR, Dark Demo Mode, toast-free): clean Seamless Bridge card, crisp inputs/buttons, zero clipping or overlap.

## Milestone 1 QA — 3-Path PIN Recovery, Quick UI Switcher, Vault Sub-Tabs & No-API Mode (`c417e2a`)
- `npm run typecheck` (`tsc -b --noEmit`): `0` errors · `npm run lint` (`oxlint`): `0` warnings / `0` errors (`77` files, `116` rules).
- `npm test` (`vitest run`): `13` test files, `165/165` passed (includes 24-char recovery key generation, unwrap, rotation, and wipe tests in `security.test.ts`).
- `npm run build` (`tsc -b && vite build`): PASS (`dist/` + `15` Workbox precache entries) · `npm run security:check -- --strict`: PASS (exit `0`, `501` packages audited, `0` critical/high/medium, `0` unmitigated CISA KEV matches).
- Playwright `e2e/run_qa.py`: `16/16` passed across `390×844`, `820×1180`, and `1440×900` (`0` console errors, `0` page errors, `0` horizontal overflow), including 4-sub-tab Vault navigation (`Sync | Backup | Security | Display`), Quick UI Switcher preset/theme/density toggles, 3-path PIN reset/recovery flow, and 1-tap `Local Vault` mode.
- Visually audited `390×844` Dark/Light screenshots and resolved 4 mobile clipping/wrapping defects (Quick UI Switcher button text, `Display` tab & search placeholder, `#recovery-key-box` header wrap, Lock Screen recovery placeholder).

## Milestone 2 QA — Track F2 (Goals/Debt/Runway) & Track F3 (Flex Mode/Rollovers/Age of Money/Spending Pace) (`50a4e91`)
- `npm run typecheck` (`tsc -b --noEmit`): `0` errors · `npm run lint` (`oxlint`): `0` warnings / `0` errors (`85` files, `116` rules).
- `npm test` (`vitest run`): `17` test files, `180/180` passed (includes Red-Green TDD suites `goalsAndDebt.test.ts` 5/5, `budgetModes.test.ts` 5/5, `GoalsDebtPanel.test.tsx` 2/2, `SpendingPaceCard.test.tsx` 2/2, and Schema v3 `Goals` + `Budgets!G:H` tests in `sheets.test.ts`).
- `npm run build` (`tsc -b && vite build`): PASS (`dist/` + `15` Workbox precache entries, `2927.22 KiB`) · `npm run security:check -- --strict`: PASS (exit `0`, `501` packages audited, `0` critical/high/medium, `0` unmitigated CISA KEV matches).
- Playwright `e2e/run_qa.py`: `18/18` passed across `390×844`, `820×1180`, and `1440×900` (`0` console errors, `0` page errors, `0` horizontal overflow), adding Scenario 17 (Goals & Debt sub-view, Excluded drawdown logging, Snowball vs. Avalanche) and Scenario 18 (Flex Mode toggle, rollover pills, finite `#spending-pace-svg`, Age of Money, Simple preset hiding Sankey & Pace).
- Visually audited `390×844` Dark/Light captures for Flex Mode, Spending Pace SVG, Emergency Runway, Goals, and Debt Simulator (minor non-blocking wrap observed on `"2 categories"` inside `.allocation-title-wrap`).

## Milestone 3 QA — Synthetic 12-Tab Starter Workbook, Browser-Pure Fixture Test & Docs Refresh
- `npm run fixtures:starter`: PASS (`12 tabs`, `xlsx=21297 bytes`, `meridian-starter-test-workbook.json`, 12 OWASP-sanitized `.csv`s, `README.md` under `fixtures/starter-workbook/`).
- `npm run typecheck` (`tsc -b --noEmit`): `0` errors (kept `tsconfig.app.json` browser-pure by refactoring `starterFixture.test.ts` to Vite `?raw`/`?inline` imports + Web `DecompressionStream('deflate-raw')` with zero Node built-ins, matching `QA-005`).
- `npm run lint` (`oxlint`): `0` warnings / `0` errors (`87` files, `116` rules).
- `npm test` (`vitest run`): `18` test files, `183/183` passed (`starterFixture.test.ts`: `3/3` verifying JSON v3 validation parity via `snapshots.ts`, all 12 CSVs scoring `100/100` `healthy` in Sheet Doctor, and valid OOXML `.xlsx` containing live `<f>` `SUMIFS` / `GOOGLEFINANCE` formulas and hidden `Price_History`).
- `npm run build` (`tsc -b && vite build`): PASS (`dist/` + `15` Workbox precache entries, `2928.67 KiB`).
- `npm run security:check -- --strict`: PASS (exit `0`, `501` packages audited, `0` critical/high/medium, `0` unmitigated CISA KEV matches; `CVE-2026-140097` Vite `8.4.2` patched/tracked).
- Playwright `e2e/run_qa.py`: `18/18` passed (`0` console errors, `0` page errors, `0` horizontal overflow), including Scenario 18 uploading `fixtures/starter-workbook/meridian-starter-test-workbook.json` via `#input-import-json` and verifying `"Imported"` toast + `"Japan Autumn Trip"`.
- Retook and visually inspected toast-free `390×844` (`2x` DPR, `780×1688`, Dark Demo Mode) repo screenshots: `docs/screenshots/1-login.png` (`Forgot PIN?`), `docs/screenshots/2-overview.png` (TopBar Quick UI Switcher Palette icon + `Cashflow | Goals & Debt`), and `docs/screenshots/6-sheets.png` (`Sync | Backup | Security | Display` sub-tabs) — all crisp, zero clipping/overlap.

## Track F4a QA — CPF/SRS Wealth, Multi-Currency Cash, Custom Benchmarks & Dividend Calendar (`4fb0f93`)
- `npm run typecheck` (`tsc -b --noEmit`): `0` errors · `npm run lint` (`oxlint`): `0` warnings / `0` errors (`95` files, `116` rules).
- `npm test` (`vitest run`): `22` test files, `198/198` passed (adds Red-Green TDD `singaporeWealth.test.ts` `7/7`, `dividendInsights.test.ts` `2/2`, `SingaporeWealthCard.test.tsx` `2/2`, `DividendCalendarCard.test.tsx` `1/1`; updated `sheets.test.ts` `31/31`, `portfolioPerformance.test.ts` `8/8`, `calculations.test.ts` `20/20`).
- `npm run build` (`tsc -b && vite build`): PASS (`15` Workbox precache entries, `2962.51 KiB`).
- `npm run security:check -- --strict`: PASS (exit `0`, `501` packages audited, `0` critical/high/medium, `0` unmitigated CISA KEV matches; `CVE-2026-140097` Vite `8.4.2` patched).
- GitHub Actions on `4fb0f93`: CI `50456764676` (`success`), Security Sentinel `50456764698` (`success`), Deploy PWA to GitHub Pages `50456764705` (`success`).

## Track F4b QA — Household Owner Filter, Offline Sync Conflict Banner, Starter Fixture & E2E (`20/20`)
- `npm run fixtures:starter`: PASS (`12 tabs`, `xlsx=21940 bytes`, now includes CPF/SRS accounts, Wise USD `nativeBalance`, and household `owner` tags).
- `npm run typecheck` (`tsc -b --noEmit`): `0` errors · `npm run lint` (`oxlint`): `0` warnings / `0` errors (`99` files, `116` rules).
- `npm test` (`vitest run`): `24` test files, `203/203` passed (adds Red-Green TDD `syncConflict.test.ts` `4/4`, `SyncConflictBanner.test.tsx` `1/1`, and F4 fixture assertions in `starterFixture.test.ts` `3/3`).
- `npm run build` (`tsc -b && vite build`): PASS (`15` Workbox precache entries, `2974.93 KiB` after visual polish).
- `npm run security:check -- --strict`: PASS (exit `0`, `501` packages audited, `0` critical/high/medium, `0` unmitigated CISA KEV matches).
- Playwright `e2e/run_qa.py`: `20/20` passed across `390×844`, `820×1180`, and `1440×900` (`0` console errors, `0` page errors, `0` horizontal overflow), adding Scenario 19 (CPF/SRS wealth card, GBP Cash FX preview, Dividend Calendar, custom benchmark `SGX:ES3` finite SVG & removal) and Scenario 20 (Overview ↔ Activity synced `Partner` owner filter, `#btn-simulate-conflict`, `#banner-sync-conflict`, Smart Merge, `Pre-Conflict Merge` snapshot, merged remote row).
- Visually audited `390×844` (`2x` DPR) Dark & Light captures (`Overview` with `#household-owner-filter` + violet CPF/SRS Net Worth bar, `SingaporeWealthCard`, `DividendCalendarCard`, `SyncConflictBanner`); shortened CPF age-bracket/residency labels, added `align-items: end` on `.sg-wealth-card .form-row-2`, and darkened Light Mode `.dividend-cell.lvl-4` to `#047857` for crisp white-text contrast (re-verified). Refreshed `docs/screenshots/2-overview.png` and `docs/screenshots/5-invest.png` (`390×844` @2x Dark, toast-free). Minor non-blocking note: `SC/PR (S$15.3k)` clips the trailing `k)` by ~2px on `390px` 2-col select.
- Port `4173` preview daemon killed and verified released (`PORT_4173_RELEASED`).

## Track U1 QA — Spendee + Yahoo Finance UI Revamp & Import UX (`d309019`, `a01d5dd`, `dc169aa`)
- `tsc -b` `0` errors · `oxlint` `0/0` · `vitest` `27` files, `222/222` passed (adds `visualRegistry.test.ts` `8/8`, `calculatorEval.test.ts` `4/4`, `portfolioInsights.test.ts` `4/4`, and `layoutConfig.test.ts` migration tests `7/7`) · `vite build` PASS (`15` precache, `3011.36 KiB`) · `security:check -- --strict` exit `0` (`501` pkgs, `0` KEV) · `PII_CLEAN`.
- Playwright `e2e/run_qa.py` (refactored for 5-tab UI): `10/10` passed across `390×844` (OLED `#000000` + Light parity), `820×1180`, and `1440×900` (`0` console/page errors, `0` horizontal overflow, FAB/dock clearance verified, Bank Import compact row expand + non-overflowing sticky footer verified, Quick-Add `12+8→20`, mandatory `.ics` download).
- Visual screenshot audit caught & fixed nested `RecurringTab` / `InvestmentsTab` card-order lookup inside `BudgetsGoalsTab` / `AccountsInvestTab`, darkened floating pill dock frost opacity (`0.96`), and refreshed `docs/screenshots/2-overview.png`, `3-activity.png`, `4-recurring.png`, `5-invest.png`, `6-sheets.png`. Port `4173` released cleanly.


## Fix A QA — Single Passkey Auto-Prompt per Lock Episode (`fix/passkey-single-autoprompt`)
- `npm run typecheck` exit `0` · `npm run lint` exit `0` · `npm test`: `48` files, `421/421` tests passed (adds `PinLockScreen.test.tsx` `4/4`).
- `npm run build`: PASS (`18` precache entries, `3078.75 KiB`) · `security:check -- --strict`: PASS (`0` unmitigated, `503` pkgs, `0` KEV) · `PII_CLEAN` (`211` files) · `check:pii:test` `12/12` · `FIXTURES_CLEAN`.
- Playwright `e2e/run_qa.py` on built preview (`:4173`): `12/12` passed (`0` console/page errors); browser instrumentation confirmed `credentials.get` auto-call count `1 → 1` across hidden→visible and `2` after a deliberate manual tap; Dark/Light `390×844` lock-screen screenshots inspected clean.

## Track F9a QA — Pure Retirement Decumulation Engines (`feat/f9a-retirement-decumulation`, base `8dfa1f6`)
- `npm run typecheck` (`tsc -b --noEmit`): exit `0` (`0` errors).
- `npm run lint` (`oxlint --deny-warnings`): exit `0` (`0` warnings, `0` errors).
- `npm test` (`vitest run`): `51/51` test files, `461/461` tests passed (adds `44` Red-Green TDD tests: `cpfLifePayout.test.ts` `11`, `propertyEquity.test.ts` `6`, `srsDecumulation.test.ts` `13`, `retirementDecumulation.test.ts` `14`).
- `npm run build` (`tsc -b && vite build`): PASS (`dist/` + Workbox SW, `18` precache entries, `3078.73 KiB`).
- `npm run security:check -- --strict`: PASS (exit `0`, `503` packages audited via OSV.dev, `0` unmitigated findings, `0` active CISA KEV matches; CI workflow Node major `v24`).
- `npm run check:pii`: `PII_CLEAN (220 text files scanned)` · `npm run check:pii:test`: `12/12` cases passed · `npm run fixtures:check`: `FIXTURES_CLEAN`.
- PII grep audit (`U[0-9]{7}`, 16-digit card pattern, spreadsheet URLs): only pre-existing synthetic fixtures (`U0000000`, `0000-0000-0000-1234`, placeholder Sheet URLs); zero matches in new F9a files.
- **Not run (not applicable):** Playwright `e2e/run_qa.py` and `390×844` Dark/Light screenshots — pure `src/services/` slice with zero UI, routing, store, PWA config, or security-screen changes.
## Fix B QA — Home Current-Month Default & Incoming Roll-up (`fix/home-current-month-incoming`)
- `npm run typecheck` exit `0` · `npm run lint` exit `0` · `npm test`: `48` files, `424/424` tests passed (`HomeTab.test.tsx` `5/5`, updated calculations tests `3/3`).
- `npm run build`: PASS (`18` precache entries, `3080.42 KiB`) · `security:check -- --strict`: PASS (`0` unmitigated, `503` pkgs, `0` KEV) · `PII_CLEAN` (`211` files) · `check:pii:test` `12/12` · `FIXTURES_CLEAN`.
- Playwright `e2e/run_qa.py` on built preview (`:4173`): `12/12` passed (`0` console/page errors); browser instrumentation verified Today returns `January 2027 → December 2026`, Incoming starts collapsed (`aria-expanded=false`) and expands (`true`, `1 entry · -S$50.00`), zero horizontal overflow Dark/Light.

## Public README, Version 1.0.0 & Screenshots QA (`docs/readme-public-refresh`, stacked on PR `#28`)
- `npm run verify` exit `0`: `tsc -b --noEmit` `0` errors · `oxlint --deny-warnings` `0/0` · Vitest `48` files / `424/424` passed · Vite + Workbox build PASS (`18` precache, `3080.53 KiB`) · `PII_CLEAN` (`211` files) · `check:pii:test` `12/12` · `security:check -- --strict` PASS (`503` pkgs OSV.dev, `0` unmitigated, `0` KEV) · `fixtures:check` `FIXTURES_CLEAN`.
- Playwright `e2e/run_qa.py` on built preview (`:4173`): `12/12` passed (`0` console/page errors, port released).
- Relative links/screenshots: `62` relative links checked, `0` missing; all `8` screenshots present (`780×1688`, 390×844 @2x Demo Mode); Dark + Light screenshots visually inspected with zero overflow/console/page errors.
- Fresh no-context reader test passed 8 public-visitor questions; found gaps (encryption-before-PIN, stale routes/way numbering, PQC/token wording, Recovery Key, Fonts disclosure, ROADMAP stale F6 labels, dev footnotes) were fixed and re-verified.

## Track F10 QA — SG Planning & FIRE Card (`feat/f10-sg-planning-fire`, base `2c77211`)
- `verify:quiet` ALL PASS: typecheck/lint 0 errors; `54` files / `475` tests; build PASS; PII clean; `check:pii:test` 12/12; security PASS; fixtures clean; bundle audit `NO_TEST_HOOK_LEAK` + `6e5` retained.
- `e2e:smoke` PASS; `e2e/run_qa.py` `12/12` (`0` console/page errors).
- `SgPlanningFireCard.test.tsx` 5/5 Red-Green tests; FIRE/CPF/ILP/Later `390×844` Dark + Later Light screenshots inspected, zero overflow/clipping; card follows InsuranceProtectionCard in Accounts & CPF.

## Track F11c QA — Import Conflict Resolver UI & Post-Import Duplicate Cleanup (`feat/f11c-conflict-resolver-ui`, stacked on F11b)
- `npm run verify:quiet` ALL PASS: `typecheck` `0` errors; `lint` `0` warnings/errors; `60` files / `532` tests passed; build PASS (Workbox precache intact); `check:pii` `PII_CLEAN`; `check:pii:test` `12/12`; `security:check -- --strict` exit `0`; `fixtures:check` `FIXTURES_CLEAN`.
- New Red-Green DOM suite `ConflictResolution.test.tsx`: `7/7` passed (store `resolveLedgerConflict` Not a Dup settings persistence + mandatory `Pre-Conflict Cleanup` snapshot before Merge/Delete + `useBankPostDate`; ConflictCleanupModal stealth SGD + rollback badge + actions; Overview Smart Insights & Home Activity mounts; BankImportModal `Conflicts` chip separate from `Exact Dup`, bulk high-confidence merge, expandable comparison, post-date toggle, hybrid merge).
- Bundle audit: `NO_TEST_HOOK_LEAK` (`__setPbkdf2IterationsForTest` `0` hits in `dist/`), `6e5` retained (`2` hits), `600000` literal `0` hits.
- `npm run e2e:smoke`: PASS (`dark + light, 5 tabs, 390x844, 0 errors, 0 overflow`).
- `python3 -u e2e/run_qa.py` on built preview (`:4173`): `13/13` scenarios passed (`0` console/page errors, port released), including Scenario 13 import-time bulk merge, Keep Both ledger conflict, Activity + Smart Insights ConflictCleanupModal, rollback badge/stealth figures/0 overflow, and rollback-safe Merge to empty state.
- `390×844` Dark/Light screenshot audit of Conflict Cleanup modal and expanded Bank Import conflict comparison panel: `page_overflow=0`, `modal/card_overflow=0`, `bank_panel_overflow=0`, `0` page errors; visually inspected clean.

## Track F11c Rework QA — PR Reviewer findings (`feat/f11c-conflict-resolver-ui`, rebased on F11b `0fc3068`)
- Red→Green: `ConflictResolution.test.tsx` `4 failed | 5 passed` → `9/9` (count label, 200-cap copy, concurrent-edit latest-state cleanup, snapshot-failure abort/toast); `quickAddUrl.test.ts` `1 failed` → `14/14` (http(s) base URL validation); targeted node `43/43`.
- `npm run verify:quiet` ALL PASS: `60` files / `536` tests; `typecheck`/`lint` 0; build PASS; `PII_CLEAN`; `check:pii:test` `12/12`; `security:check --strict` exit 0; `FIXTURES_CLEAN`.
- `e2e:smoke` PASS; `e2e/run_qa.py` `13/13` PASS on port `4174` (port `4173` held by PR Reviewer preview); `390×844` Dark/Light screenshot audit refreshed after copy/label changes, `0` overflow/clipping.

## Track F11 Post-Merge Audit & Hardening QA (`main` post-`bcbb12c`, `2027-01-01`)
- `npm run verify:quiet`: `ALL PASS (41.3s)` — `typecheck (1.6s)`, `lint (931ms)` (`0/0`), `test (23.0s)` (`60/60` files, `544/544` tests; `+8` regression tests), `build (6.3s)`, `check:pii` `PII_CLEAN`, `check:pii:test` `12/12`, `security:check --strict` PASS, `fixtures:check` `FIXTURES_CLEAN`.
- `npm run e2e:smoke`: PASS (`dark + light, 5 tabs, 390x844, 0 errors, 0 overflow`).
- `python3 -u e2e/run_qa.py`: `13/13` scenarios passed (`0` console/page errors, port `4173` released).
- `390×844` Dark/Light screenshot audit (`f11-audit-vault-guide-dark.png`, `f11-audit-cleanup-dark.png`, `f11-audit-cleanup-light.png`): `0px` horizontal overflow, `0` console/page errors, crisp Dark/Light contrast, `Merchant match` pill & explicit `Delete Bank` / `Not a Dup` controls verified.

## Track F9b PR-A QA — Light Visual Audit, Bank-Guide Clipping & Layout Status (`feat/f9b-light-audit-clipping`)
- Red-first clipping proof: pre-fix 390px `#btn-toggle-bank-guide` `right=405.7px` vs `390px` viewport, `white-space: nowrap`; Scenario 14 gate failed before fix, passed after.
- Post-fix clipping: 390px closed `btnRight=371`, 375px closed `btnRight=356`, `whiteSpace=normal`, `scrollWidth==clientWidth`, page `overflow=0`; Dark + Light screenshots inspected, label fully visible/wrapped in both compact widths.
- `npm run verify:quiet` ALL PASS: `60` files / `536` tests; `typecheck`/`lint` 0; build PASS; `PII_CLEAN`; `check:pii:test` `12/12`; `security:check --strict` exit 0; `FIXTURES_CLEAN`.
- `npm run e2e:smoke` PASS; `e2e/run_qa.py` **14/14** PASS on temp preview port `4174` (`0` console/page errors, port released), including new Scenario 14 Light audit screenshots to `SCRATCH_DIR`: Home dashboard, Activity, Accounts & CPF incl. SG Planning & FIRE, Budgets, Goals & Debt, Vault, BankImport guide at 390/375; 0 overflow, no NaN/undefined SVG geometry, non-empty surfaces.
- `docs/BANK_IMPORT_GUIDE.md` per-bank × format table audited from inline synthetic fixtures/tests: Verified UOB bank/card PDF, Check-MCC CSV, DBS/POSB & OCBC native CSV; Beta DBS/POSB PDF, OCBC PDF, Citibank SG CSV/PDF, HSBC SG CSV/PDF; verified native DBS/POSB/OCBC/Citibank/HSBC layouts explicitly blocked on fixtures in ROADMAP.

## Track F9b PR-B QA — Touch Swipe Actions on Activity Rows (`feat/f9b-swipe-actions`, stacked on PR-A `#43`)
- Scope: Activity feed rows only (`HomeTab.tsx`); Home dashboard Recent Activity rows (`OverviewTab.tsx`) are a separate navigate-only component with no row actions, so swipe did not apply there. Zero store/schema changes.
- Red→Green: `src/utils/__tests__/swipeGesture.test.ts` initially failed (missing module) → `5/5` pass; `src/components/__tests__/ActivitySwipeActions.test.tsx` initially failed (no swipe-revealed `.feed-txn-actions`) → `5/5` pass.
- Behavior locked by tests: `48px` horizontal threshold; `10px` direction lock; vertical-dominant gesture cancels; short swipe ignored; left swipe reveals existing Edit/Split/Delete actions; right swipe collapses only selected row; tap remains accessible fallback; post-swipe click suppression expires (400ms) so next real tap works; mouse/desktop unaffected; Edit action opens Quick-Add edit modal.
- `npm run verify:quiet` ALL PASS: `62` files / `546` tests; `typecheck`/`lint` `0`; build PASS; `PII_CLEAN`; `check:pii:test` `12/12`; `security:check --strict` exit `0`; `FIXTURES_CLEAN`.
- Bundle audit on `dist/`: `NO_TEST_HOOK_LEAK` (`__setPbkdf2IterationsForTest` `0` hits), `6e5` retained (`2` hits), `600000` literal `0` hits.
- `npm run e2e:smoke` PASS (`dark + light, 5 tabs, 390x844, 0 errors, 0 overflow`).
- `e2e/run_qa.py` (temp copy, preview port `4174`): **15/15** PASS (`0` console/page errors, port released). Scenario 15 exercises vertical cancel, short-swipe ignore, left-swipe reveal, tap fallback, Edit action opening Quick-Add, Light + Dark capture, right-swipe collapse, and `0` horizontal overflow while actions are expanded.
- Screenshot inspection (`390×844`): `f9b-swipe-actions-light.png` and `f9b-swipe-actions-dark.png` show revealed Edit/Split/Delete action buttons inside the card with no clipping/overflow; existing Scenario 14 Light audit still passes.

## Track F9b Post-Merge Audit & Hardening QA (`main` post-`0139f71`, `2027-01-01`)
- `npm run verify:quiet`: `ALL PASS (47.9s)` — `typecheck (2.5s)`, `lint (1.1s)` (`0/0`), `test (26.4s)` (`62/62` files, `555/555` tests; `+1` multi-touch + `aria-expanded` test), `build (8.7s)`, `check:pii` `PII_CLEAN`, `check:pii:test` `12/12`, `security:check --strict` PASS, `fixtures:check` `FIXTURES_CLEAN`.
- `npm run e2e:smoke`: PASS (`dark + light, 5 tabs, 390x844, 0 errors, 0 overflow`).
- `python3 -u e2e/run_qa.py`: `15/15` scenarios passed (`0` console/page errors, port `4173` released) with Scenario 14 auditing `main.app-main` SVGs across all 5 tabs in Light mode.
- Screenshots inspected: `f9b-light-bank-import-guide-375.png` (unclipped wrapped label at `375px`), `f9b-swipe-actions-light.png`, and `f9b-swipe-actions-dark.png` (`Edit`/`Split`/`Delete` cleanly inside card, crisp Light/Dark parity, `0` overflow).
