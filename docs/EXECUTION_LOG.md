# Meridian PWA — Execution & Observability Log

```yaml
PROJECT: meridian-budget-pwa
SCHEMA_TARGET: Schema v3 (backward-compatible with v1/v2)
CURRENT_STAGE: Stage 3 Complete
LAST_COMPLETED_STAGE: Stage 3
NEXT_STAGE: Stage 4
RESUME_FROM: Stage 4 (see docs/EXECUTION_PLAN.md#stage-4)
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
