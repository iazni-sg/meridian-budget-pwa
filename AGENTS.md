# Meridian PWA — Cross-Harness Agent & Contributor Guide

This guide tells future AI coding harnesses (Antigravity, Claude Code, Codex, Cursor, GitHub Copilot, or GitHub MCP-only assistants) how **Meridian** works, how to verify changes safely, and how to ship updates without breaking CI or leaking user data.

- **Repository:** `iazni-sg/meridian-budget-pwa`
- **Live PWA:** `https://iazni-sg.github.io/meridian-budget-pwa/`
- **Execution History & Latest Checkpoint:** [`docs/EXECUTION_LOG.md`](./docs/EXECUTION_LOG.md)
- **Prioritized Future Backlog & Ready Prompts:** [`docs/ROADMAP.md`](./docs/ROADMAP.md)

---

## 1. Repository & Toolchain Quirks (Read First)

1. **SHA-256 Git Object Format:**
   - This repository uses Git `object-format=sha256` (`git init --object-format=sha256`).
   - Any CI/clone environment must run a modern Git (`>= 2.40`). In GitHub Actions workflows (`.github/workflows/ci.yml`, `security.yml`), keep `git init --object-format=sha256` rather than standard `actions/checkout` if SHA-256 issues appear.
2. **TypeScript Project References (`tsc -b`):**
   - Root `tsconfig.json` specifies `"files": []` and project references (`tsconfig.app.json`, `tsconfig.node.json`).
   - Always run `npm run typecheck` (`tsc -b --noEmit`) — plain `tsc --noEmit` exits cleanly without checking `src/`.
3. **Strict `oxlint` + React Compiler / Refresh Rules:**
   - Do **not** call `setState` synchronously inside `useEffect` (defer with `setTimeout` or derive state / compute in handlers).
   - Do **not** export non-component types, constants, or helpers alongside React components in `.tsx` files — place shared types/constants in `src/types/` or `src/services/`.
   - Keep `npm run lint` at **0 warnings and 0 errors**.

---

## 2. Mandatory Verification Gates

Every code change must pass these checks before merging or pushing:

```bash
npm run typecheck                  # tsc -b --noEmit (0 errors)
npm run lint                       # oxlint (0 warnings, 0 errors)
npm test                           # vitest run (all unit & parser tests)
npm run build                      # tsc -b && vite build (dist/ + Workbox SW)
npm run security:check -- --strict # OSV.dev + npm audit + CISA KEV + PQC + CSP/secrets
```

For UI, routing, layout, or security-screen changes, also run the Playwright E2E suite against the built production preview (`390×844`, `820×1180`, `1440×900`):

```bash
# Terminal 1
npx vite preview --host 127.0.0.1 --port 4173 --strictPort

# Terminal 2
sleep 2 && python3 e2e/run_qa.py
```

Stop any background preview daemon cleanly once Playwright completes.

---

## 3. Continuing on Another Harness (GitHub MCP vs. Terminal / IDE)

Choose your shipping workflow based on the tools available in your harness:

### A. Chat Harness with GitHub MCP Only (No Shell / No Local Build)
- **Can you edit and deploy via GitHub MCP alone?** **Yes** — for targeted fixes, config/docs updates, or single-file logic edits. GitHub Actions (`CI`, `Security Sentinel`, `Deploy PWA to GitHub Pages`) runs `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, and `security:check --strict` remotely on GitHub runners.
- **Required Workflow:** **Always create a feature branch and open a Pull Request against `main`** — never push unverified edits directly to `main` from a shell-less harness.
- **Limitation:** GitHub MCP cannot execute Playwright (`e2e/run_qa.py`), inspect mobile screenshots, or run interactive TypeScript checks before pushing. If CI fails on your PR, inspect workflow logs via GitHub MCP and push fixes to the PR branch before merging.

### B. Harness with Local / Cloud Terminal or IDE (Full Shell)
- **Required Workflow:** Run the full verification gate + `python3 e2e/run_qa.py` locally before committing.
- Staged direct pushes to `main` (in milestone commits so progress survives session interruptions) **or** feature-branch PRs are both allowed once all gates pass.
- Update [`docs/EXECUTION_LOG.md`](./docs/EXECUTION_LOG.md) (and [`docs/ROADMAP.md`](./docs/ROADMAP.md) if completing a future track) after every pushed milestone.

---

## 4. Non-Negotiable Architecture & Security Invariants

1. **Zero Real PII in the Repository:** Never commit real bank/brokerage account numbers (`U...`), statement excerpts, personal email addresses, phone numbers, or real private Google Sheet IDs in code, fixtures, screenshots, or documentation. Always run a PII grep check before committing.
2. **Read-Only Reference Sheets:** Never modify, test-write, or clear any personal/production Google Sheet URL mentioned during planning. Use synthetic test data, Playwright Demo Mode, or a dedicated scratch sheet for live tests.
3. **Google Finance & Cloud APIs:** All portfolio holdings, FX pairs (`CURRENCY:USDSGD`, `CURRENCY:GBPSGD`), and benchmarks (`LON:CSPX`, `LON:CNDX`, `LON:VWRA`, `LON:VALU`) evaluate inside the Google Sheet via `=GOOGLEFINANCE(...)` formulas read through **Google Sheets API v4** (`https://www.googleapis.com/auth/spreadsheets`). Google Cloud requires **no** separate Google Finance API.
4. **Memory-Only Credentials:** Google OAuth access tokens (`googleAuth.ts`) and optional Twelve Data / EODHD backfill API keys (`PerformanceChart.tsx`) must stay strictly in JS memory — never persist them to `localStorage`, `sessionStorage`, `IndexedDB`, Service Worker caches, or git.
5. **Vault Cryptography:** Keep **PBKDF2-HMAC-SHA256 (600,000 iterations) + AES-256-GCM** encryption across `localStorage` vault & snapshots (`crypto.ts`, `pinLock.ts`). Fixed 6-digit PIN auto-unlocks on the 6th digit; optional WebAuthn PRF Passkey / Face ID wraps the PIN without weakening encryption.
6. **Formula-Injection Defense:** Every string written to Google Sheets tabs or exported to CSV (`sheetsSchema.ts`, `sheetsApi.ts`, `csvExport.ts`, `bankStatementParser.ts`) must pass `sanitizeForSheetCell` / `sanitizeCsvField`.
7. **Schema Backward Compatibility:** New Sheet columns/tabs (`Transactions!M`, `Recurring!I`, optional `Settings`, `NetWorth_Log`, hidden `Price_History`) must remain optional and non-breaking for existing v1/v2 6-tab and 8-tab user workbooks.

---

## 5. Key Files Map

| Area | Key Modules |
| --- | --- |
| Vault Security & Face ID | `src/security/crypto.ts`, `src/security/pinLock.ts`, `src/security/passkey.ts`, `src/components/PinLockScreen.tsx` |
| Store & Auto-Sync | `src/store/financeStore.tsx`, `src/services/googleAuth.ts` |
| Google Sheets Schema & Repair | `src/services/sheetsSchema.ts`, `src/services/sheetsApi.ts`, `src/services/sheetDoctor.ts` |
| Bank & IBKR Importers | `src/services/bankStatementParser.ts`, `src/services/ibkrParser.ts`, `src/services/recurringDetector.ts` |
| Portfolio Performance & Benchmarks | `src/services/priceHistory.ts`, `src/services/portfolioPerformance.ts`, `src/components/PerformanceChart.tsx` |
| E2E & Security Scanner | `e2e/run_qa.py`, `scripts/security-check.mjs`, `.github/workflows/` |
| Documentation & Backlog | [`README.md`](./README.md), [`SETUP.md`](./SETUP.md), [`SECURITY.md`](./SECURITY.md), [`docs/SHEETS_SCHEMA.md`](./docs/SHEETS_SCHEMA.md), [`docs/ROADMAP.md`](./docs/ROADMAP.md) |
