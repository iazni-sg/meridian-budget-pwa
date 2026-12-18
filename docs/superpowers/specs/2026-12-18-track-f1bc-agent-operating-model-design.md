# Meridian PWA — Track F1b/F1c Implementation & Agent Operating Model

**Date:** 2026-12-18
**Status:** Proposed — awaiting approval
**Supersedes (in scope):** the `Track F0 + F1b + F1c` bundling in `docs/EXECUTION_PLAN.md` M1–M6

---

## 1. Intent and the Why

Meridian is a client-side Singapore personal-finance PWA that runs at **`$0/month`**: no backend, no subscription, with the user's own Google Sheet as the datastore and a PBKDF2-600k + AES-256-GCM vault in the browser. The repo is at v1-complete plus Track F1a; `docs/ROADMAP.md` defines the v2 `$0/mo` queue as Tracks F0–F6.

Two things are being decided together, because they constrain each other:

1. **Which feature slice to build next** — `Track F1b` (Cashflow Sankey) and `Track F1c` (30/60/90-Day Bill Calendar + `.ics` export).
2. **How the work is run** — the agent operating model: skill selection, subagent fan-out, verification checkpoints, documentation surfaces, and a hard weekly spend cap.

The coupling is the point. The verification gates in `AGENTS.md` §3 are the expensive part of this project, and the features chosen must be ones whose correctness can be established by **cheap local checks** rather than by the full pipeline.

**Why now:** the operator's agent budget is **USD 15 per week, resetting Monday 08:30**. An unbudgeted session can spend that on environment debugging instead of features. A written operating model is what makes the cap survivable.

---

## 2. Goals

- Ship **F1b + F1c as one verified slice**: `buildCashflowSankeyData`, `buildCashflowForecast`, `exportRecurringToIcs` in `src/services/cashflowInsights.ts`, plus `<CashflowSankeyCard />` and `<RecurringCalendarCard />`.
- Keep Meridian's **runtime cost at `$0/month`**. No paid service, no new backend, no schema change to the user's Sheet.
- Establish a **documentation and memory layering** (repo log → Notion → supermemory) with one entity per layer and no duplicated truth.
- Establish a **spend-discipline model**: what is verified per edit, per milestone, and per checkpoint.

## 3. Non-Goals

- **`Track F0` (Multi-User Bridge Auto-Bootstrap) is explicitly out of scope.** Rationale: the operator's Google Sheets for this project are connected through a separate **Google Antigravity** agent, which is the harness positioned to exercise the live Apps Script Bridge (`spreadsheets.create`). F0's real risk is only testable against a live bridge, so it belongs there. Deferred, not rejected.
- No new Google Sheets tabs or columns. F1b/F1c compute entirely from existing `Transactions`, `Budgets`, `Recurring`, `Accounts` (`EXECUTION_PLAN.md` §"Locked Track F1 Product Specs").
- No refactor of the existing 1108-line `e2e/run_qa.py` beyond appending scenarios.
- No migration of `.agents/skills/` to `.claude/skills/` (see §10, open item — deferred as a separate decision).

## 4. Anti-Goals

What would make this a failure **even if the features work**:

- The weekly agent cap is exhausted before F1b/F1c are verified and committed.
- Playwright E2E becomes the per-edit loop, consuming the budget on environment churn.
- Sankey/calendar rendering is declared "done" from `vitest` passing alone, when the repo's own gate requires `390×844` visual verification for UI work.
- Documentation truth is duplicated across `EXECUTION_LOG.md`, Notion, and supermemory such that they disagree.
- A personal-workflow document is committed to the **public** repo, violating `AGENTS.md` §2 ("Keep any personal productivity/memory connectors, private notes, or private workspace links strictly outside this public repository").

## 5. Constraints

**Hard (from the repo):**
- Verification gate per milestone (`AGENTS.md` §3): `tsc -b --noEmit` 0 errors · `oxlint` 0 warnings/0 errors · `vitest run` 0 failures · `vite build` clean · `security:check --strict` exit 0 · PII audit.
- **SHA-256 Git repository.** Plain `git clone` fails on Git < 2.42. Bootstrap is: `git init --object-format=sha256` → `git remote add` → `git fetch --depth=1 origin main` → `git checkout --detach FETCH_HEAD`. *(Verified working on this machine, Git 2.39.5.)*
- `npm run typecheck` is `tsc -b --noEmit` (project references); plain `tsc --noEmit` does not catch build blockers.
- Zero PII / zero real Sheet IDs in code, fixtures, docs, screenshots.
- Google OAuth tokens and API keys stay in memory only — never `localStorage`, `sessionStorage`, `IndexedDB`, SW caches, or git.
- `sanitizeForSheetCell` (OWASP formula-injection) on every **Sheet-bound** output. The `.ics` download is **not** Sheet-bound and must **not** pass through it (see §7.1).

**Escaping paths (settled — the builder check caught an error here).** `sanitizeForSheetCell` (`src/security/sanitize.ts:37`) prepends a literal `'` to values starting with a formula trigger, and strips control characters. Applied to ICS text values it would corrupt them; it also does nothing for RFC-5545's real requirements (75-octet line folding, `\` `;` `,` escaping, literal `\n`). The precedent already exists in-repo: `src/services/csvExport.ts:1` imports a **separate** `sanitizeCsvField`, not `sanitizeForSheetCell`. The `.ics` path follows that precedent with its own RFC-5545 escaper, and a `vitest` case asserts the Sheet sanitizer is **not** applied.

**Soft (from the operator):**
- Agent spend ≤ **USD 15/week**, resetting Monday 08:30. This is the *agent's* ledger, distinct from the app's `$0` runtime ledger.
- Toolchain present: Node v24.22.1, npm 11.19.1, Python 3.14.6, git 2.39.5. **Playwright is not installed** (no Python module, no browser cache) — a one-time setup cost.

**Stack verified current (probed, not assumed):** `vite` 8.4.4, `vite-plugin-pwa` 2.0.0 (peer `vite ^3–^8`, `workbox-* ^7.4.1`, engines `node >=20.19.0`), `react` 19.3.x, `typescript` 7.0.x, `oxlint` 1.94.x, `vitest` 5.1.x. No version conflict blocks the work.

## 6. Approaches Considered

**A — Queue order as written (F0 → F1b → F1c → F2).** Follow `EXECUTION_PLAN.md` exactly.
*Rejected:* F0's real risk (`spreadsheets.create` bootstrap) is only exercisable against a live bridge, which is Antigravity's surface, not this harness's. Building it here would spend budget on the one milestone that cannot be fully verified here.

**B — `$0`-defending order (F0 first, F1b+F1c bundled).** Same as A, F0 justified as the `$0` path, F1b/F1c bundled into one gate cycle.
*Rejected on F0's placement* — the bundling insight survived and is adopted. F0 belongs with the harness that can test it.

**C — Pure engine first (F1b/F1c engine + UI), F0 deferred. — SELECTED.**
Rationale: `cashflowInsights.ts` is a pure module. Sankey geometry, forecast arithmetic, and `.ics` escaping are all **deterministically testable at zero cost** with `vitest` — no browser, no network, no Google account. This is the highest ratio of verified-behaviour-per-dollar in the whole F0–F6 queue, which is exactly the right optimization under a weekly cap. F0 is deferred to Antigravity, which holds the live Sheet connection.

**Decisions carried into the design from the conversation:**
- Documentation split **(c)**: public feature spec in-repo; private operating model external.
- A **dedicated Notion `Meridian` database**, not rows inside `Claude Code Config` (different entity type; blending would corrupt that DB's purpose).
- Milestone Notion checkpoints are **proposed for approval**, never auto-written (repo's own M6 gate).

## 7. The Design

### 7.1 Feature scope — one slice, three pure exports, two cards

**Pure engine (`src/services/cashflowInsights.ts`), strict Red-Green TDD:**

- `buildCashflowSankeyData(...)` — 3-column flow: `Income` → `Total Cash` → `Needs 50%` / `Wants 30%` / `Savings 20%` / `Remaining`. Returns nodes + links with computed widths. Theme hexes per spec: Emerald `#00C896` dark / `#047857` light; Coral `#F43F5E` / `#BE123C`; Sky `#38BDF8`.
  - **Source of truth: ACTUAL, not budgeted.** `BucketSummary` (`src/types/finance.ts:279`) carries both `budgetedSgd` and `actualSgd`. The bands render `actualSgd`; the `targetPct` drives the *target* guide line. Rationale: a Sankey's purpose is where money **went**. A budgeted band diagram would be a picture of intent, which the existing "50/30/20 Allocation" card already shows. Signature takes `MonthlySummary` (which holds both) so the target guide needs no extra plumbing.
  - **`Remaining` = `totalIncomeSgd − Σ actualSgd`.** This may be negative; a negative remainder renders as an inbound flow, not a clamped zero. Rationale: clamping would hide overspend, which is the one thing this chart must not do.
  - **Zero-income guard (required, not optional).** `EXECUTION_PLAN.md` Stage 0 finding 2 records that `deriveInitialActiveMonth` historically landed on a month with zero salary rows. Every band width is a fraction of `totalIncomeSgd`, so an unguarded division yields `NaN`/`Infinity` SVG path data. When `totalIncomeSgd <= 0` the function returns an explicit empty-diagram state carrying a reason; the card renders "No income recorded for this month". A `vitest` case covers it.
- `buildCashflowForecast(...)` — projects upcoming `Recurring` inflows/outflows over `30`/`60`/`90` days from the current liquid-cash balance; emits daily timeline points, running balance, and threshold-breach days.
  - **Opening balance = `computeNetWorth(accounts, portfolioValueSgd)`'s `cashAndSavingsSgd`** (`src/utils/calculations.ts:512`), which sums `kind: 'Cash' | 'Savings'` and excludes `Debt`/`CreditCard`. Rationale: "liquid cash" should include savings but must not include investments (not liquid at a day's notice) nor credit-card balances (those appear as recurring outflows in the forecast, so including them would double-count). The function receives the pre-computed number, keeping it pure.
  - **`referenceDate` follows `computeSafeToSpend`'s existing contract** (optional ISO date, defaulting to today). The F1a suite pins `referenceDate: '2026-12-18'` precisely because unpinned runs are date-dependent (`src/services/__tests__/cashflowInsights.test.ts`). The forecast's horizon starts from `referenceDate`, **not** from `activeMonth` — `RecurringTab` has no month selector, and a 30/60/90-day horizon does not map to a calendar month.
  - **Threshold-breach semantics: first crossing only.** The forecast emits the first day the running balance drops below the threshold, plus the minimum balance and its date. Rationale: "when do I run short" is the actionable question; enumerating every day below the line is noise. Threshold is in SGD, **default 0**, surfaced in `#input-forecast-threshold`. A fixed default is required for the screenshot audit to be reproducible.
  - **Occurrence expansion is shared, not duplicated.** `computeSafeToSpend` already expands `nextDueDate` into windowed occurrences and matches them against logged transactions by `recurringId`, with an unlinked name/amount fallback (`cashflowInsights.ts` ~L120–194). The forecast and `.ics` export consume the **same** occurrences. Paid-vs-unpaid matters for the forecast's balance projection but not for the `.ics` export, which emits scheduled occurrences regardless. Extract the expansion as a module-private helper; `computeSafeToSpend`'s existing 5 tests must stay green throughout.
- `exportRecurringToIcs(...)` — RFC-5545 `.ics` generation with 75-octet line folding, `\` `;` `,` and newline escaping, and stable `UID`/`DTSTAMP`. Escaping is RFC-5545-only; **`sanitizeForSheetCell` is not applied** (see §5).

**UI:**
- `<CashflowSankeyCard />` — `#card-overview-sankey`, `#sankey-focus-readout`, honours Stealth Mode blur.
  - **Honours `activeMonth`.** It sits on the same tab as "Monthly Cashflow", which is driven by `activeMonth`. A second income/expense card on that tab that ignored the month picker would contradict the card beside it. E2E therefore clicks the month picker and re-asserts the diagram.
- `<RecurringCalendarCard />` — `#card-recurring-calendar`, `30d`/`60d`/`90d` toggle, `#input-forecast-threshold`, `#forecast-balance-svg`, daily bill timeline, `#btn-export-recurring-ics`.
- Register `'overview-sankey'` and `'recurring-calendar'` in `src/services/layoutConfig.ts`; wire into `OverviewTab.tsx` and `RecurringTab.tsx`; styles in `src/styles/wealth.css`.
- **Layout migration is in scope.** `TAB_CARD_DEFINITIONS` is an exhaustive `Record<NavTab, ReadonlyArray<CardDefinition>>`, and `sanitizeLayoutConfig` validates IDs against it. Adding two IDs means persisted user layouts must still resolve. `sanitizeLayoutConfig` already appends unknown-but-valid IDs, so no migration is expected — but a `vitest` case must pin it, including the `hiddenCards` interaction and the "never hide all cards" invariant.

These IDs are already specified in `EXECUTION_PLAN.md` M3 and are treated as **fixed contracts** — the E2E scenarios select on them.

### 7.2 Skill selection (assessed, not assumed)

The requested skills were checked against the installed set and this project's actual shape.

| Skill | Verdict | Why |
|---|---|---|
| `superpowers:brainstorming` | **In use** | The requested full flow; this document is its output. |
| `superpowers:writing-plans` | **Use next** | Required successor to this design; produces the implementation plan. |
| `mattpocock-skills:tdd` | **Use** | Direct fit: §7.1's three pure exports are red-green-refactor material. |
| `mattpocock-skills:implement` | **Use** | Correct executor for the plan's ticket-shaped units. Note `disable-model-invocation: true` — must be invoked explicitly, not auto-selected. |
| `mattpocock-skills:triage` | **Not applicable now** | Triage moves *incoming issues and external PRs* through roles. This repo has **0 open issues and 0 open PRs** (verified via API). Nothing to triage; using it would mean inventing tickets first, which is `/to-tickets`' job. |
| `mattpocock-skills:to-tickets` | **Optional** | Useful only if the plan is published to a tracker. `gh` CLI is **not installed** here, so a GitHub tracker is not currently reachable; local one-file-per-ticket is possible. |
| `.agents/skills/meridian-qa-verify` | **Use (by path)** | The repo's own gate runbook. Not auto-discovered by Claude Code — see §10. |
| `.agents/skills/meridian-parser-tdd` | **Not applicable** | Scoped to SG bank/IBKR statement parsers; F1b/F1c touch no parser. |
| `.agents/skills/security-sentinel` | **Use at checkpoint** | Wraps `security:check --strict`; run at milestone gates, not per edit. |
| `.agents/skills/meridian-release-handoff` | **Use at checkpoint** | SHA-256-aware commit + doc-sync + handoff prompts. Exactly the release step. |
| `context7` | **Use before code** | Per global rule: Vite 8 / Workbox 7 / React 19 / Vitest 5 APIs must be fetched, not recalled. |
| `supermemory:index` | **Use at checkpoint** | Populates the memory layer (§7.5). |

**Recommended sequence:** `brainstorming` (done) → `writing-plans` → `tdd` on the three exports → `implement` for UI wiring → `meridian-qa-verify` + `security-sentinel` → `meridian-release-handoff`.

### 7.3 Subagent fan-out model

Fan-out is the primary spend lever, so it is bounded by three rules:

1. **One subagent per independent file cluster.** Never two subagents writing the same file. The two UI cards are separate clusters; the engine is a third.
2. **Fan out only where verification is local and deterministic.** The three pure exports and the two card components qualify. `financeStore.tsx` does **not** — its behaviour depends on live Sheet/bridge state that cannot be exercised here, so it stays single-threaded and hand-verified.
3. **Reviewer subagents are dispatched fresh, without the implementer's conclusion.** Following this skill's builder-check discipline: the reviewer gets the document or diff, not the author's summary.

**The subagent ledger is a first-class artifact.** `AGENT_LOGS.md` already carries a "Subagent Dispatch Ledger" with conversation IDs, scope, and status — that structure is reused, not reinvented, and becomes the input to the Notion layer (§7.5).

### 7.4 Checkpoint and budget model

Three tiers, deliberately asymmetric — this is the core of surviving the cap:

| Tier | When | Commands | Cost |
|---|---|---|---|
| **Per-edit** | every change | `npm run typecheck`, `npm run lint`, `npm test` | seconds, effectively free |
| **Per-milestone** | each M-slice | + `npm run build`, `npm run security:check -- --strict`, PII grep | minutes |
| **Per-checkpoint** | before push | + Playwright `e2e/run_qa.py` on port 4173, `390×844` Dark/Light screenshots, CI watch | **the expensive tier** |

**Playwright is checkpoint-only, never per-edit.** It is 1108 lines coupled to a `vite preview` server on port `4173` and requires a one-time Python `playwright` install plus browser download. Treating it as a per-edit gate is the single most likely way to burn the weekly cap.

**One-time setup cost, paid once:** install Python `playwright` + Chromium, then confirm 13/13 green on the untouched baseline *before* any feature work. A green baseline makes every later failure attributable.

**Explicitly not automatable at zero cost:** F0's `spreadsheets.create` bootstrap (deferred to Antigravity, which holds the live connection). Any future live-bridge verification will be recorded in the log as hand-verified, never implied by CI.

**Screenshots are an inspected artifact, not a pass/fail assertion.** At checkpoint the agent captures `390×844` Dark and Light, then **visually inspects** them and records the inspection in `docs/EXECUTION_LOG.md`. This satisfies the anti-goal against "declared done from vitest alone" without pulling Track F5's *automated* Light-mode audit into this slice. Track F5 keeps that item.

**CI watch is runnable here, but not via `gh`.** `gh` is not installed; the public Actions API is reachable with `curl` (already demonstrated against this repo's issues endpoint). So the checkpoint tier's "CI watch" is a real step using `curl` on `actions/runs`, not a skipped one. For the `.ics` download, the pass condition is a Playwright `expect_download` whose suggested filename ends `.ics` and whose body starts `BEGIN:VCALENDAR` and contains a well-formed `VEVENT` — a hard assertion, not a screenshot check.

### 7.5 Documentation and memory layering

Four layers, **one entity each**, no duplicated truth. The rule: a layer links *down* to its source rather than restating it.

| Layer | Address | Holds | Written by |
|---|---|---|---|
| Repo log | `docs/EXECUTION_LOG.md` | Per-milestone verification records, exact command output | `meridian-release-handoff` |
| Repo agent ledger | `AGENT_LOGS.md` | Subagent dispatch ledger, QA triage table | the agent, per checkpoint |
| Notion | **new dedicated `Meridian` database** | Milestone checkpoints, decisions, next-action — human-facing | proposed for approval, then written |
| supermemory | container `repo_meridian_budget_pwa__feffce7addf087fd` | Cross-session recall, non-obvious decisions & their why | `supermemory:index` / `add_memory` |

`Claude Code Config` remains untouched — it records installed extensions and MCPs, a different entity type.

### 7.6 What is left to the builder

- Exact SVG geometry, scales, and path construction for the Sankey and runway chart.
- Number and granularity of `vitest` cases for the three exports.
- Whether the Sankey readout is hover- or click-driven.
- Local vs. tracker publication of tickets (blocked on `gh` availability).

## 8. Verification Plan

Per `AGENTS.md` §3, with the tiering from §7.4. A milestone is not "done" until its tier's commands have been run **in this workspace** and their real output recorded in `docs/EXECUTION_LOG.md`. No gate may be marked passed from memory or from an earlier run — this is the repo's own explicit rule and the operator's stated discipline.

## 9. Risks

| Risk | Mitigation |
|---|---|
| Weekly cap exhausted mid-slice | Playwright demoted to checkpoint-only; fan-out bounded; baseline measured first |
| Playwright environment churn eats the budget | One-time setup before feature work; if setup fails, features still verify via `vitest` + screenshots and the gap is logged honestly |
| UI verified by unit tests alone | `390×844` Dark/Light screenshot audit is a checkpoint requirement, per repo gate |
| Documentation layers drift | One entity per layer; links down, never restates |
| Personal workflow text leaked to public repo | Operating model lives externally; only the feature spec is committed here |

## 10. Open Items (for the operator)

1. **`.agents/skills/` is not Claude Code's convention.** These four skills load in Antigravity but are **not auto-discovered** in a Claude Code session (which reads `.claude/skills/`). Options: leave as-is and read by path; add thin `.claude/skills/` pointers; or symlink. Deferred — no decision needed for F1b/F1c, which use `superpowers` + `mattpocock-skills` instead.
2. **`gh` CLI is not installed**, so GitHub issue/PR automation and CI-log inspection from this harness are unavailable. Feature work does not need it; release verification via Actions does.
3. **F0 handoff:** the deferred F0 work should be recorded in the Notion `Meridian` DB as an explicit Antigravity-owned item so it is not silently lost.
4. **How you want the operating model (the agent/harness side of this document) delivered.** §7.2–§7.5 are personal-workflow content, and `AGENTS.md` §2 forbids committing that to this public repo. The feature spec (§1–§6, §7.1, §8, §9) is public-safe and will be committed here. Your choice for the rest:
   - **(i) Local-only copy** in the external methodology kit (e.g. `~/aiap/meridian-agent-kit/`). Simplest, zero leakage risk, travels with nothing.
   - **(ii) Notion `Meridian` page** — discoverable from any device, which suits a workflow that spans Antigravity and Claude Code. Fits the "documentation and Notion skills" part of the original request.
   - **(iii) Both** — file as source of truth, Notion page as the readable view.

   I have no strong recommendation here. (ii) is the better fit for a two-harness workflow; (i) is the safer default. If you want a lean public artifact instead, the operating model can be reduced to a short `docs/AGENT_OPERATING_MODEL.md` holding only the checkpoint/budget tiering and the skill table — both are already generic enough to be public — with no personal-tooling details.
