# Meridian Budget PWA — Testing & Agent Efficiency Guidelines

This guide defines the **tiered testing pyramid** used across Meridian PWA so both humans and AI agents get fast, flake-free, high-signal verification without burning context tokens on verbose test logs or redundant full-suite runs.

## 1. The Testing Pyramid (T0–T4)

| Tier | Scope | Command | Environment | Target Time | When to Run |
| --- | --- | --- | --- | --- | --- |
| **T0** | Pure types & lint | `npm run typecheck && npm run lint` | Static (`tsc -b`, `oxlint --deny-warnings`) | `~2s` | Every edit batch |
| **T1** | Pure unit & parser tests | `npm run test:fast` (or `npm run test:unit`) | Vitest `unit` project (`node`, no jsdom) | `~2–4s` | Every TDD Red→Green cycle on `src/services/` or `src/utils/` |
| **T2** | Component & security DOM tests | `npm run test:dom` | Vitest `dom` project (`jsdom` + Testing Library) | `~4–6s` | Changes to `src/components/`, `src/security/`, or `sheets.test.ts` |
| **T3** | Fast E2E smoke | `npm run e2e:smoke` | Playwright (`390×844`, Dark + Light, 5 stable tabs) | `< 10s` | Shell/navigation/theme changes & CI `e2e-smoke` job |
| **T4** | Full E2E & visual audit | `python3 -u e2e/run_qa.py` | Playwright (`390×844`, `820×1180`, `1440×900`, 18 scenarios) | `~35–60s` | UI revamps, tab/card changes, import flows, security screen, release checkpoints |

Full pre-PR verification for agents:

```bash
npm run verify:quiet
```

`verify:quiet` (`scripts/verify-quiet.mjs`) runs `typecheck`, `lint`, `vitest run --reporter=dot`, `build`, `check:pii`, `check:pii:test`, `security:check -- --strict`, and `fixtures:check`. It emits **one line per passing step** (typically `< 200` tokens on green) and prints full stderr/stdout **only** when a step fails.

## 2. `node` vs `jsdom` Test Placement Rules

Configured in `vitest.config.ts` using Vitest `test.projects`:

- **`unit` (`environment: 'node'`):** All pure logic in `src/services/**/*.test.ts` and `src/utils/**/*.test.ts`, **except** `src/services/__tests__/sheets.test.ts`. Do not introduce `window`, `document`, or `localStorage` dependencies in `unit` tests.
- **`dom` (`environment: 'jsdom'`):** `src/components/**/*.test.{ts,tsx}`, `src/security/**/*.test.ts`, and `src/services/__tests__/sheets.test.ts`.

Never switch to `pool: 'vmThreads'` for `dom` tests — it breaks Web Crypto `crypto.subtle` inside `jsdom`.

## 3. PBKDF2 Test Cost & Security Invariant

- Production builds **always** derive keys with **`PBKDF2_ITERATIONS = 600_000`** (`src/security/crypto.ts`).
- `describe('crypto')` in `src/security/__tests__/security.test.ts` runs against real `600_000` (and legacy `210_000`) iterations with an explicit `15_000ms` timeout so the cryptographic invariant is continuously proven.
- Behavioral suites (`describe('pinLock')`, `describe('vaultSecrets & bridge validation')`) call `__setPbkdf2IterationsForTest(1000)` in `beforeEach` and `__setPbkdf2IterationsForTest(null)` in `afterEach`. This helper throws if called when `import.meta.env.MODE !== 'test'` and is dead-code eliminated from `dist/`.
- If you add a new storage/PIN-lock behavioral test that calls `encryptJson`/`enablePinLock` multiple times, reuse the same `beforeEach`/`afterEach` reset pattern to avoid 5s parallel-worker flakes.

## 4. Path-Gated E2E Matrix

| Changed Area | Minimum Required E2E |
| --- | --- |
| Docs / Markdown only | None (`npm run check:pii && npm run check:pii:test && npm run fixtures:check`) |
| Pure engines (`src/services/`, `src/utils/`, no UI wiring) | None locally (`T1` unit tests + `verify:quiet`; CI still runs `e2e-smoke`) |
| Security / PIN / Passkey / Crypto | `verify:quiet` + `e2e:smoke` (+ `run_qa.py` if Lock Screen UI changed) |
| Navigation, theme, layout, import modals, charts | `verify:quiet` + `e2e:smoke` + `python3 -u e2e/run_qa.py` + `390×844` Dark/Light screenshot inspection |

When running E2E locally, start `npx vite preview --host 127.0.0.1 --port 4173 --strictPort`, run the suite, then stop the preview server and confirm port `4173` is released.

## 5. Multi-Agent PR Hygiene (Token & Conflict Safety)

- **One bounded track per feature branch PR.** Never bundle unrelated doc updates (`README.md`, `ROADMAP.md`, `EXECUTION_LOG.md`) into multiple concurrent feature PRs — keep code PRs code-only when another agent is active, and update roadmap/log docs in one dedicated sync PR after merges settle.
- **Avoid echoing verbose passing output.** Prefer `npm run verify:quiet` and `npm run test:fast` during agent loops. Use full `npm test` only when debugging a failure.
- **Zero real PII & synthetic fixtures only.** Always pass `check:pii` and `check:pii:test`.
