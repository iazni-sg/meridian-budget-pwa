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

## 2. Skills, Recommended Plugins & Pragmatic Superpowers Workflow

### Workspace Skills (`.agents/skills/`)

Load these project-local `SKILL.md` runbooks whenever relevant across Antigravity, Claude Code, Codex, or Cursor:

| Skill | Path | Purpose |
| --- | --- | --- |
| `security-sentinel` | [`.agents/skills/security-sentinel/SKILL.md`](./.agents/skills/security-sentinel/SKILL.md) | Automated CVE / CISA KEV / PQC CBOM / CI supply-chain audit (`security:check --strict`) |
| `meridian-qa-verify` | [`.agents/skills/meridian-qa-verify/SKILL.md`](./.agents/skills/meridian-qa-verify/SKILL.md) | Full gate (`tsc -b`, `oxlint`, `vitest`, `build`, PII grep, Playwright E2E on port `4173`, `390×844` visual audit, CI watch) |
| `meridian-release-handoff` | [`.agents/skills/meridian-release-handoff/SKILL.md`](./.agents/skills/meridian-release-handoff/SKILL.md) | Quota-safe milestone commits (SHA-256 Git aware), `EXECUTION_LOG`/`ROADMAP`/`QA_REPORT` sync, handoff prompts |
| `meridian-parser-tdd` | [`.agents/skills/meridian-parser-tdd/SKILL.md`](./.agents/skills/meridian-parser-tdd/SKILL.md) | Red-Green TDD workflow for SG bank/IBKR parsers using synthetic fixtures & OWASP sanitization |

### Recommended `$0` Harness Plugins

When using Antigravity (or equivalent plugin-capable harnesses), these free plugins pair best with this repository:
- **`superpowers`** (`obra/superpowers`) — Planning, TDD, systematic debugging, review, and completion verification discipline
- **`context7`** — Version-exact docs lookup for React 19, Vite, Workbox, Vitest, `pdfjs-dist`, and Playwright
- **`modern-web-guidance-plugin`** — Google Chrome PWA, modern CSS, HTML, and accessibility patterns
- **`chrome-devtools-plugin`** — LCP/performance telemetry, ARIA debugging, and DOM/layout inspection
- **`github`** — Native GitHub PR, Actions log inspection, and release operations

*(Keep any personal productivity/memory connectors, private notes, or private workspace links strictly outside this public repository.)*

### Pragmatic Superpowers Calibration

Use the `superpowers` methodology calibrated for Meridian's PWA architecture and cloud VM constraints:
- **Multi-file features & architecture changes:** Follow `brainstorming` → `writing-plans` → strict Red-Green TDD (`test-driven-development`) for pure domain modules (`src/services/`, `src/security/`, `src/utils/`, and statement parsers), paired with Playwright E2E + `390×844` mobile screenshot verification via `meridian-qa-verify` and `verification-before-completion`.
- **Bugs & regressions:** Run `systematic-debugging` to confirm root cause before editing code, then lock in a failing-then-passing regression test.
- **Remote cloud VM workspace rule:** Skip `using-git-worktrees` in environments supporting inherited workspaces only; deliver work in verified milestone commits on `main` (shell harnesses) or feature branches + PRs (mandatory in shell-less GitHub MCP harnesses).
- **Fast-track rule:** Tiny 1–2 file copy, styling, or doc fixes may skip `brainstorming` / `writing-plans` while still passing the full `meridian-qa-verify` gate.

---

## 3. Mandatory Verification Gates

Every code change must pass these checks before merging or pushing (see `meridian-qa-verify` and [`docs/TESTING_GUIDELINES.md`](./docs/TESTING_GUIDELINES.md)):

```bash
npm run verify:quiet               # quiet 1-line-per-step full gate (preferred for agents)
npm run test:fast                  # node-only pure unit tests (dot reporter, ~2-4s)
npm run test:dom                   # jsdom component & security tests
npm run e2e:smoke                  # fast 390x844 Dark/Light smoke check against :4173
```

Individual steps (when debugging a failure):

```bash
npm run typecheck                  # tsc -b --noEmit (0 errors)
npm run lint                       # oxlint (0 warnings, 0 errors)
npm test                           # vitest run (unit + dom projects)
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

Stop any background preview daemon cleanly once Playwright completes and verify port `4173` is released.

**E2E notes (learned during Track F1b/F1c):**
- **The suite is cumulative and stateful.** All scenarios share one browser session. Earlier scenarios log transactions and edit recurring rows; Scenario 13 simulates a blank `"Sheet1"` Bridge auto-bootstrap and resets onto the Starter template via Bridge before disconnecting, so Scenario 14 sees populated Sankey bands and Scenario 16 exports a populated calendar. New scenarios should still assert **contracts and invariants** (valid empty state, finite SVG geometry, toggle behaviour) rather than a particular month's demo content.
- **It runs on macOS as well as Linux.** `e2e/run_qa.py` uses `/usr/bin/google-chrome` when present and otherwise falls back to Playwright's bundled Chromium. On a machine without the Python `playwright` package, install Chromium once with `uvx --from playwright playwright install chromium`, then run the suite with `uv run --with playwright python3 -u e2e/run_qa.py`.
- **Populated `.ics` exports are asserted in CI (and empty calendars in unit tests).** Scenario 5 exports while demo + QA recurring rows are active (`>= 1` `VEVENT` with `UID`, `DTSTART;VALUE=DATE:`, `SUMMARY`), and Scenario 16 validates the `VCALENDAR` after Scenario 13 resets onto Starter data (`6 VEVENT(s)`). Empty-calendar `VCALENDAR` generation is covered by `cashflowInsights.test.ts` and `RecurringCalendarCard.test.tsx`.
- **Inspect charts for magnitude encoding, not just presence.** A chart can render with zero `NaN` geometry while every ribbon has the same height. Check the Dark and Light screenshots before declaring UI work done.

---

## 4. Continuing on Another Harness (GitHub MCP vs. Terminal / IDE)

Choose your shipping workflow based on the tools available in your harness:

### A. Chat Harness with GitHub MCP Only (No Shell / No Local Build)
- **Can you edit and deploy via GitHub MCP alone?** **Yes** — for targeted fixes, config/docs updates, or single-file logic edits. GitHub Actions (`CI`, `Security Sentinel`, `Deploy PWA to GitHub Pages`) runs `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, and `security:check --strict` remotely on GitHub runners.
- **Required Workflow:** **Always create a feature branch and open a Pull Request against `main`** — never push unverified edits directly to `main` from a shell-less harness.
- **Limitation:** GitHub MCP cannot execute Playwright (`e2e/run_qa.py`), inspect mobile screenshots, or run interactive TypeScript checks before pushing. If CI fails on your PR, inspect workflow logs via GitHub MCP and push fixes to the PR branch before merging.

### B. Harness with Local / Cloud Terminal or IDE (Full Shell)
- **Required Workflow:** Run the full `meridian-qa-verify` gate + `python3 e2e/run_qa.py` locally before committing.
- Staged direct pushes to `main` (in milestone commits so progress survives session interruptions) **or** feature-branch PRs are both allowed once all gates pass.
- Update [`docs/EXECUTION_LOG.md`](./docs/EXECUTION_LOG.md) (and [`docs/ROADMAP.md`](./docs/ROADMAP.md) / [`docs/EXECUTION_PLAN.md`](./docs/EXECUTION_PLAN.md) if completing a future track) after every pushed milestone via `meridian-release-handoff`.

---

## 5. Non-Negotiable Architecture & Security Invariants

1. **Zero Real PII in the Repository:** Never commit real bank/brokerage account numbers, statement excerpts, personal email addresses, phone numbers, private workspace links, or real private Google Sheet IDs in code, fixtures, skills, screenshots, or documentation. Always run a PII grep check before committing.
2. **Read-Only Reference Sheets:** Never modify, test-write, or clear any personal/production Google Sheet URL mentioned during planning. Use synthetic test data, Playwright Demo Mode, or a dedicated scratch sheet for live tests.
3. **Google Finance & Cloud APIs:** All portfolio holdings, FX pairs (`CURRENCY:USDSGD`, `CURRENCY:GBPSGD`), and benchmarks (`LON:CSPX`, `LON:CNDX`, `LON:VWRA`, `LON:VALU`) evaluate inside the Google Sheet via `=GOOGLEFINANCE(...)` formulas read through **Google Sheets API v4** (`https://www.googleapis.com/auth/spreadsheets`). Google Cloud requires **no** separate Google Finance API.
4. **Memory-Only Credentials:** Google OAuth access tokens (`googleAuth.ts`) and optional Twelve Data / EODHD backfill API keys (`PerformanceChart.tsx`) must stay strictly in JS memory — never persist them to `localStorage`, `sessionStorage`, `IndexedDB`, Service Worker caches, or git.
5. **Vault Cryptography:** Keep **PBKDF2-HMAC-SHA256 (600,000 iterations) + AES-256-GCM** encryption across `localStorage` vault & snapshots (`crypto.ts`, `pinLock.ts`). Fixed 6-digit PIN auto-unlocks on the 6th digit; optional WebAuthn PRF Passkey / Face ID wraps the PIN without weakening encryption.
6. **Formula-Injection Defense:** Every string written to Google Sheets tabs or exported to CSV (`sheetsSchema.ts`, `sheetsApi.ts`, `csvExport.ts`, `bankStatementParser.ts`) must pass `sanitizeForSheetCell` / `sanitizeCsvField`.
7. **Schema Backward Compatibility:** New Sheet columns/tabs (`Transactions!M`, `Recurring!I`, optional `Settings`, `NetWorth_Log`, hidden `Price_History`) must remain optional and non-breaking for existing v1/v2 6-tab and 8-tab user workbooks.

---

## 6. Key Files Map

| Area | Key Modules |
| --- | --- |
| Workflow Skills | `.agents/skills/` (`security-sentinel`, `meridian-qa-verify`, `meridian-release-handoff`, `meridian-parser-tdd`) |
| Vault Security & Face ID | `src/security/crypto.ts`, `src/security/pinLock.ts`, `src/security/passkey.ts`, `src/components/PinLockScreen.tsx` |
| Store, Bridge & Auto-Sync | `src/store/financeStore.tsx`, `src/services/appsScriptBridge.ts`, `src/services/googleAuth.ts` |
| Google Sheets Schema & Repair | `src/services/sheetsSchema.ts`, `src/services/sheetsApi.ts`, `src/services/sheetDoctor.ts` |
| Bank & IBKR Importers | `src/services/bankStatementParser.ts`, `src/services/ibkrParser.ts`, `src/services/recurringDetector.ts` |
| Portfolio Performance & Benchmarks | `src/services/priceHistory.ts`, `src/services/portfolioPerformance.ts`, `src/components/PerformanceChart.tsx` |
| E2E & Security Scanner | `e2e/run_qa.py`, `scripts/security-check.mjs`, `.github/workflows/` |
| Documentation & Backlog | [`README.md`](./README.md), [`SETUP.md`](./SETUP.md), [`SECURITY.md`](./SECURITY.md), [`docs/SHEETS_SCHEMA.md`](./docs/SHEETS_SCHEMA.md), [`docs/EXECUTION_PLAN.md`](./docs/EXECUTION_PLAN.md), [`docs/ROADMAP.md`](./docs/ROADMAP.md) |
