# Track F9a — Pure Retirement Decumulation Engines Design

**Date:** 2026-12-26
**Status:** Approved for implementation (task brief authorises build + PR)
**Scope:** First independently testable slice of Track F9 — pure client-side retirement decumulation engines in `src/services/`, built on `firePlanner.ts`, `cpfProjector.ts`, and `sgReferenceTables.ts`.

---

## 1. Intent and the Why

Meridian is a `$0/month`, client-side Singapore personal-finance PWA. Track F8 shipped pure FIRE, CPF projection, and ILP engines. Track F9 covers the deferred retirement scenarios that sit after those engines: CPF LIFE payouts, drawdown stress bands, SRS decumulation tax, and an optional non-liquid property equity bucket.

This slice delivers those four pure engines with synthetic-only unit tests and no UI or Google Sheet schema change. UI wiring, Playwright visual work, and parser upgrades stay as separate, independently testable slices.

## 2. Goals

- **CPF LIFE payout model (`cpfLifePayout.ts`)** for Standard, Escalating, and Basic plans from RA savings at age 55 and payout start age 65–70. Official Standard table rows are pinned verbatim with source metadata; Escalating and Basic use CPF's published plan rules and are clearly labelled estimates.
- **Drawdown stress simulator (`retirementDecumulation.ts`)** projecting an inflation-adjusted retirement spending plan against liquid retirement assets, an optional income floor (CPF LIFE / SRS / other), and deterministic return-path stress scenarios, producing per-year balances and min/median/max stress bands.
- **SRS decumulation tax view (`srsDecumulation.ts`)** applying IRAS withdrawal rules: 50% taxable after the prescribed retirement age with no 5% penalty over a 10-year window, 100% taxable plus 5% penalty on early withdrawals, and the 10-year end deemed withdrawal of any remainder.
- **Optional property equity bucket (`propertyEquity.ts`)** that computes net equity (value minus outstanding mortgage), exposes lease-remaining notes, is excluded from drawdown unless an explicit toggle is on, and warns about illiquidity and CPF monies not being modelled.
- All four modules are pure browser-safe TypeScript, educational-only, deterministic, and covered by Red-Green TDD using synthetic inputs.

## 3. Non-Goals

- No React/UI wiring, no new top-level tab, no layout/card registration, no Playwright or screenshot work. UI wiring is a follow-up slice.
- No Google Sheet schema change, no new tabs or columns, no new dependencies.
- No verified DBS/POSB, OCBC, Citibank SG, or HSBC SG statement layouts. Existing beta warnings remain; that Track F9 item is deferred because no verified primary layouts were provided.
- No touch swipe actions or automated Light-mode screenshot audit (UX slice).
- No financial advice, product recommendation, or claim of CPF Board / IRAS endorsement.

## 4. Anti-Goals

- Presenting an interpolated or derived CPF LIFE Basic/Escalating number as an official CPF payout.
- Continuing to model CPF LIFE Basic as a flat payout equal to Standard; CPF states Basic falls when combined balances drop below S$60,000.
- Silently including property equity in liquid retirement assets.
- Silently treating SRS early withdrawals as 50% taxable or omitting the 5% penalty.
- Using a single deterministic path as a precision guarantee instead of showing stress bands.
- Returning `NaN` / `Infinity` geometry for zero/negative inputs.

## 5. Constraints

**Hard (repo):**
- `$0/month` permanently; no backend, no paid services.
- Zero real PII, secrets, account/policy numbers, or local home paths in code, tests, docs, commits, or PR text. Synthetic fixtures only.
- No new Google Sheet schema.
- Verification tiers: per-edit = `npm run typecheck`, `npm run lint`, `npm test`; checkpoint = `meridian-qa-verify` static/unit/build/security/PII gates. Playwright and `390×844` Dark/Light screenshots are checkpoint-only **if UI changed** — this slice has no UI change, so they are recorded as not applicable / not run.
- Feature branch + PR against `main`; never merge, deploy, or push `main` without explicit approval for that release.

**Domain:**
- Follow existing engine conventions: plain exported functions and interfaces, `beta: true` / `educationalOnly: true` flags, `disclaimer`, `sources` with `verifiedOn` and `provisional`, `warnings`, `status: 'ok' | 'invalid_inputs'`, round to 2 decimals for money, never mutate inputs.

## 6. Primary-Source Verification Pass

Verified on **2026-12-26** against public government pages only (no accounts, no personal data):

| Item | Verified fact | Source |
| --- | --- | --- |
| CPF LIFE Standard payouts (2026 cohort, male) | RA at 55 → monthly payout from 65 / from 70: S$50,000 → 490 / 670; S$110,200 (BRS) → 950 / 1,280; S$150,000 → 1,250 / 1,670; S$220,400 (FRS) → 1,780 / 2,380; S$300,000 → 2,380 / 3,170; S$440,800 (ERS) → 3,440 / 4,580 | CPF Board, "How much CPF payouts can I get every month?" (cpf.gov.sg / ask.gov.sg, updated 2026-06-17) |
| CPF LIFE deferral | Payout start age 65–70; payouts increase by up to 7% for each year deferred | CPF Board CPF LIFE page and payouts Q&A |
| CPF LIFE Escalating | Initial payout about 20% lower than Standard; grows 2% per year for life | CPF Board, CPF LIFE / "How to use CPF LIFE as the cornerstone of your retirement planning" (2024-07-05) |
| CPF LIFE Basic | About 10%–20% of RA goes to annuity premium; rest pays payouts from RA until age 90; payouts fall as combined CPF balances drop below S$60,000; CPF publishes no Basic payout table | CPF Board, "CPF LIFE premiums: how does it work?" (2024-08-23) and "How to use CPF LIFE as the cornerstone..." (2024-07-05) |
| CPF LIFE auto-inclusion | Born 1958 or after and at least S$60,000 in RA when payouts start | CPF Board CPF LIFE page |
| SRS post-retirement | On/after prescribed retirement age: 50% of withdrawal taxable, no 5% penalty; can spread over 10 years from first penalty-free withdrawal | IRAS, "Tax on SRS withdrawals" (updated 2026-09-03) |
| SRS early withdrawal | Before prescribed retirement age: 100% taxable and 5% penalty (exceptional grounds not modelled) | IRAS, "Tax on SRS withdrawals" |
| SRS 10-year window | Balance remaining after the 10-year period is deemed withdrawn; 50% taxable in following year | IRAS, "Tax on SRS withdrawals"; Income Tax Act s 10G(5)–(6) |
| Prescribed retirement age | 64 effective 1 Jul 2026 for first contributions from that date; age prevailing at first contribution applies | IRAS, "Tax on SRS withdrawals" |
| Resident tax rates | YA2024+ resident brackets | Already pinned in `sgReferenceTables.ts` |

**Verification decision:** CPF publishes only the Standard payout table. Basic and Escalating numeric payouts are therefore never labelled official. Escalating uses CPF's own stated rules (start ≈ 80% of Standard, +2%/yr). Basic uses an explicitly editable illustrative model (default 90% of Standard initially, 95% of initial after age 90, warning that CPF publishes no Basic factor and actual payouts depend on when combined balances fall below S$60,000). Both carry `confidence: 'official_rule_estimate'` or `'illustrative_model'` and a warning. This avoids inventing a verified table.

## 7. Approaches Considered

### F9 candidate slices (one slice per PR)

The Track F9 roadmap and 2026-12-26 scope expansion name three independent slices, plus parser verification:

| Candidate | What it would ship | Trade-off / decision |
| --- | --- | --- |
| **(a) Optional F8 UI cards** | Compact cards wiring `firePlanner.ts`, `cpfProjector.ts` (beta), and `ilpAnalyser.ts` (educational) into Overview / Accounts & CPF | High visible value, but introduces React/CSS/E2E and protected-path review; also rests on engine outputs that have not yet had an independent review round. Deferred. |
| **(b) Light-mode audit + Bank Import clipping fix** | Automated `390×844` Light screenshots in `e2e/run_qa.py` plus `#btn-toggle-bank-guide` narrow-width label fix | Useful polish, but depends on the F9a engines for meaningful new card screens and is a UI/CSS PR that needs final visual E2E by the UI reviewer. Deferred. |
| **(c) Retirement decumulation engines (chosen)** | CPF LIFE payouts, drawdown stress bands, SRS tax view, optional property bucket | Highest-leverage, lowest-risk first slice: pure `src/services/` logic, synthetic-only TDD, zero schema/UI change, and primary-source verification completed against CPF Board and IRAS on 2026-12-26. Chosen. |
| **(d) Verified native bank layouts** | DBS/POSB, OCBC, Citibank SG, HSBC SG statement fixtures | Blocked on verified primary layouts/fixtures; none were provided. Existing beta warnings stay; deferred. |
| **(e) Touch swipe actions** | Optional Home/Activity swipe gestures | UI behaviour change needing E2E and mobile visual checks; independent of F9a. Deferred. |

### Approaches for the chosen slice

1. **A — Four focused pure engines with a shared stress-band view (chosen).**
   One file per domain (`cpfLifePayout.ts`, `retirementDecumulation.ts`, `srsDecumulation.ts`, `propertyEquity.ts`) plus tests. Keeps each algorithm reviewable, lets future UI cards import only what they need, and matches the F8 module layout.
   *Trade-off:* four small modules instead of one large one; slight interface overlap for property equity, solved by `retirementDecumulation.ts` calling `propertyEquity.ts` as the single source of truth.

2. **B — One monolithic `retirementDecumulation.ts` exporting all four.**
   Fewer files, but mixes CPF payout interpolation, tax, drawdown paths, and property valuation. Harder to review and test independently.
   *Trade-off:* rejected for cohesion and reviewability; also risks a 1000+ line service file.

3. **C — Include UI cards now.**
   Would make the slice visible in the app, but violates the one-PR-per-testable-slice rule and forces Playwright/screenshot churn into an engine PR before the numbers are independently reviewed.
   *Trade-off:* deferred. The user asked for Track F9; pure engines are the highest-leverage first slice because the remaining F9 UI/parser items depend on them.

## 8. The Design

### 8.1 `cpfLifePayout.ts`

- Constants/metadata:
  - `CPF_LIFE_STANDARD_PAYOUT_TABLE_2026` — six official anchor rows (`raAt55Sgd`, `raAt65Sgd`, `monthlyPayoutFrom65Sgd`, `monthlyPayoutFrom70Sgd`).
  - `CPF_LIFE_STANDARD_PAYOUT_META` and `CPF_LIFE_PLAN_RULES_META` (`SgReferenceMeta`, `provisional: false` for facts, with notes on estimates).
  - `DEFAULT_CPF_LIFE_ASSUMPTIONS`:
    - `escalatingInitialPayoutPctOfStandard: 80`
    - `escalatingAnnualGrowthPct: 2`
    - `basicInitialPayoutPctOfStandard: 90` (illustrative, editable)
    - `basicPost90PayoutPctOfInitial: 95` (illustrative, editable)
    - `basicDropAge: 90`
    - `projectionEndAge: 100`
  - `CPF_LIFE_DISCLAIMER` (educational, not advice; verify with CPF Board).
- `lookupCpfLifeStandardPayout(raAt55Sgd, payoutStartAge): { monthlyPayoutFrom65Sgd, monthlyPayoutFrom70Sgd, monthlyPayoutSgd, interpolatedDeferral, clampedLow, clampedHigh }`:
  - Validate finite RA ≥ 0, start age 65–70.
  - Piecewise linear interpolation between published RA rows; linear from origin to the lowest row below S$50,000; clamp above the top row.
  - Deferral interpolation between each row's published 65 and 70 payouts.
- `computeCpfLifePayouts(input: { raAt55Sgd, payoutStartAge?, plan? ... }): CpfLifePayoutResult`:
  - Returns projections for **all three plans** (`standard`, `escalating`, `basic`) so a UI can compare side by side, and optionally marks the requested plan as `selectedPlan`.
  - `standard`: official table lookup, level for life.
  - `escalating`: `standardAtStart × escalatingInitialPayoutPctOfStandard/100`, then × `(1 + escalatingAnnualGrowthPct/100)^(age - payoutStartAge)`.
  - `basic`: `standardAtStart × basicInitialPayoutPctOfStandard/100` up to `basicDropAge - 1`; from `basicDropAge` onward × `basicPost90PayoutPctOfInitial/100`.
  - Yearly schedule from `payoutStartAge` to `projectionEndAge` with `age`, `monthlyPayoutSgd`, `annualPayoutSgd`.
  - Warnings: RA below S$60,000 auto-inclusion threshold; RA above top table row; RA below lowest row; non-integer/mid deferral age between 65–70; Basic/Escalating estimate labels; `raAt55Sgd` not the same as RA at 65 (table assumes CPF interest growth).
  - `invalid_inputs` for non-finite/negative RA or payout age outside 65–70 or projection end age < payout start age.

### 8.2 `retirementDecumulation.ts`

- Constants:
  - `DEFAULT_RETIREMENT_DECUMULATION_ASSUMPTIONS`: `expectedNominalReturnPct: 6.5`, `inflationRatePct: 2.5`, `inflationAdjustedSpending: true`, `incomeFloorInflationAdjusted: true`, `incomeFloorGrowthPct: 0`, `retirementStartAge: 65`, `horizonYears: 30`.
  - `DEFAULT_DRAWDOWN_STRESS_SCENARIOS` ids/labels: `baseline`, `early_bear`, `late_bear`, `sustained_low`.
- Inputs:
  ```ts
  interface RetirementDrawdownInput {
    liquidPortfolioSgd: number;
    annualSpendingSgd: number;
    incomeFloorSgd?: number;
    retirementStartAge?: number;
    horizonYears?: number;
    includePropertyEquity?: boolean;
    propertyEquity?: PropertyEquityInput; // evaluated only when toggle is true
    assumptions?: Partial<DrawdownAssumptions>;
    stressScenarios?: ReadonlyArray<DrawdownStressScenario>;
  }
  ```
- Simulation (annual, nominal dollars):
  - Opening balance = `liquidPortfolioSgd + (includePropertyEquity ? propertyEquity.netEquitySgd : 0)`.
  - For each year `t = 0..horizonYears-1`:
    - `spendingNeed = annualSpendingSgd × (1 + inflation)^t` if inflation-adjusted else flat.
    - `incomeFloor = incomeFloorSgd × (1+growth)^t × (inflation factor if floor inflation-adjusted)` (floor growth defaults 0 real).
    - `portfolioWithdrawal = min(startingBalance, max(0, spendingNeed - incomeFloor))`.
    - `shortfall = max(0, spendingNeed - incomeFloor - portfolioWithdrawal)`.
    - Investment return applies to remaining balance after withdrawal (beginning-of-year withdrawal convention); negative final balance floored at 0.
    - Track `endingBalanceSgd`, `depletedAtAge` (first age with ending balance 0 and shortfall > 0 or balance 0), `totalShortfallSgd`, `totalWithdrawalsSgd`, `survivesHorizon = totalShortfallSgd === 0`.
  - Scenario return paths:
    - `baseline`: constant expected nominal return each year.
    - `early_bear`: year 1 `-20%`, year 2 `-10%`, then expected return; if expected is customised, still apply those shocks then expected.
    - `late_bear`: expected return for all years except the final two years replaced by `-10%` then `-20%` (same two shock magnitudes as early bear in reverse order, so sequence risk is observable).
    - `sustained_low`: expected nominal return minus `2` percentage points every year (clamped ≥ -99.99).
    - Custom scenarios may be passed; each has `id`, `label`, `description`, `returnsPct` (repeats last value if shorter than horizon).
  - `stressBands`: per year across all scenario results: `minEndingBalanceSgd`, `medianEndingBalanceSgd`, `maxEndingBalanceSgd` (sorted numeric median; even count = average of middle two).
  - Property: if `includePropertyEquity` false (default), property is reported as `propertyEquityIncluded: false`, `propertyEquitySgd: 0` and included in warnings if a property input was supplied. If true, uses `computePropertyEquityBucket(...).netEquitySgd`, warns it is illiquid and assumed fully drawable.
  - Returns `beta: true`, `educationalOnly: true`, disclaimer, assumptions resolved, yearly details per scenario, warnings, `status`.

### 8.3 `srsDecumulation.ts`

- Metadata: `SG_SRS_WITHDRAWAL_RULES_META` (IRAS source, verifiedOn 2026-12-26), `SG_SRS_STATUTORY_RETIREMENT_AGE_FROM_JUL_2026 = 64`, `SG_SRS_LEVEL_TAXABLE_PCT = 50`, `SG_SRS_EARLY_TAXABLE_PCT = 100`, `SG_SRS_EARLY_PENALTY_PCT = 5`, `SG_SRS_PENALTY_FREE_WINDOW_YEARS = 10`.
- `computeSrsWithdrawalTax({ withdrawalSgd, isEarly, otherChargeableIncomeSgd }): { taxablePct, taxableAmountSgd, penaltySgd, estimatedIncrementalTaxSgd, netWithdrawalSgd, marginalRatePct }`:
  - Early: 100% taxable + 5% penalty. Otherwise 50% taxable, no penalty.
  - Tax = `computeResidentTaxPayableSgd(otherChargeableIncome + taxableAmount) - computeResidentTaxPayableSgd(otherChargeableIncome)`; marginal rate from `getMarginalTaxRatePct(otherChargeableIncome + taxableAmount)` (or 0 if no taxable). Use `round2`.
  - Edge: invalid inputs throw? Better return zeros with status at plan level; helper returns null for invalid? Keep helper finite: if invalid negative withdrawal, clamp 0? For pure helper, return `null` on invalid? Existing style returns null for invalid numeric in firePlanner. Let's define `computeSrsWithdrawalTax(...): SrsWithdrawalTax | null` for invalid (`withdrawalSgd` non-finite/negative, other income non-finite/negative).
- `projectSrsDecumulation(input: SrsDecumulationInput): SrsDecumulationResult`:
  - Input: `srsBalanceSgd`, `withdrawalStartAge`, `prescribedRetirementAge?` (default 64), `annualWithdrawalSgd?` (if omitted, level over `withdrawalWindowYears` or remaining to zero), `withdrawalWindowYears?` (default 10, clamped 1..10), `otherChargeableIncomeSgd?`, `annualGrowthPct?` (default 0).
  - Validation: finite balances/ages/amounts ≥ 0; start age 18..100; prescribed age 55..75; window 1..10; growth > -100.
  - Simulation year by year from `withdrawalStartAge`:
    - Opening balance grows at `annualGrowthPct` (if non-zero) before withdrawal; withdrawal = explicit annual amount or level = opening balance / remaining? For automatic level over 10 years, better compute at start `balanceAtStart / windowYears` ignoring growth when growth=0; with growth maybe use amortization formula. Simpler: if `annualWithdrawalSgd` omitted, compute fixed annual amount by annuitizing balance over window at growth: `PMT = P * r / (1 - (1+r)^-n)`, with r=0 => P/n. Use rounding 2; final year capped at balance. Rows limited to window once normal phase starts.
    - For each year: determine `isEarly = age < prescribedRetirementAge`. Apply tax helper; penalty and tax shown for the year. Track `endingBalanceSgd`.
    - 10-year penalty-free window starts on first year with `age >= prescribedRetirementAge` (`firstPenaltyFreeAge`, `penaltyFreeEndAge = firstPenaltyFreeAge + windowYears - 1`). On the year after the window ends (`age > penaltyFreeEndAge`), if remaining balance > 0 and not already zero: record a `deemed withdrawal` row (withdrawal = ending balance, 50% taxable, penalty 0) and set balance 0; stop.
    - If starting before prescribed age, early rows are allowed up to age reaching prescribed age; then window begins. Cap simulation at 30 years to avoid infinite loop; warn if balance remains.
    - `rows`: yearOffset, age, startingBalanceSgd, growthSgd, withdrawalSgd, withdrawalType (`early` | `penalty_free` | `deemed_window_end`), taxableAmountSgd, penaltySgd, estimatedIncrementalTaxSgd, netCashSgd, endingBalanceSgd.
    - Summary: `totalWithdrawalsSgd`, `totalTaxableSgd`, `totalPenaltySgd`, `totalEstimatedTaxSgd`, `netTotalSgd`, `firstPenaltyFreeAge`, `penaltyFreeWindowEndAge`, `deemedWithdrawalSgd`, `remainingBalanceSgd` (should 0 if deemed handled), warnings (early withdrawals flagged; exceptional grounds not modelled; tax in following YA; other reliefs/rebates not modelled; prescribed age depends on first contribution date).
  - Returns `beta: true`, `educationalOnly: true`, `status`, `sources`, `disclaimer`, `assumptions`, rows, summary, warnings.

### 8.4 `propertyEquity.ts`

- `PropertyEquityInput`: `estimatedPropertyValueSgd`, `outstandingMortgageSgd?`, `propertyType?` (`'HDB' | 'Private' | 'Other'`), `leaseStartYear?`, `leaseTermYears?`, `currentYear?`, `cpfMoniesUsedSgd?` (informational, not deducted unless stated), `includeInRetirementPlan` (explicit toggle, default false).
- `computePropertyEquityBucket(input): PropertyEquityResult`:
  - Validate finite values; negative value/mortgage/cpf used or mortgage > value produce warnings (negative values clamp to 0 for math? Better `status: 'invalid_inputs'` for negative inputs; `netEquitySgd = max(0, value - mortgage)` with warning if underwater).
  - `netEquitySgd`, `equityRatioPct` (net / value × 100, 0 if value 0), `isLiquid: false`, `includedInRetirementPlan` (boolean from explicit toggle).
  - Lease: if `leaseStartYear` + `leaseTermYears` and `currentYear` provided, `leaseRemainingYears = max(0, leaseStartYear + leaseTermYears - currentYear)`; warning if ≤ 30 years or expired. If lease not provided, note lease not supplied.
  - Warnings/notes: always note non-liquid and excluded from liquid net worth; if toggle true note it will only be included behind explicit opt-in; note CPF monies used for property (if provided) are reported informationally and CPF Board rules on property/retirement payouts are not modelled; note valuation is user-entered and not live.
  - Returns `beta: true`, `educationalOnly: true`, `status`, `disclaimer`, fields, `notes`, `warnings`.

## 9. Review Focus — Top Failure Modes

1. **RA below S$60,000 / above ERS** — clamping or interpolating silently. Expected: still returns a finite payout estimate with an explicit warning, never NaN.
2. **Basic/Escalating presented as official** — a reader could act on an unlabelled estimate. Expected: confidence label + warning + disclaimer on every result, and official Standard rows pinned by tests.
3. **Zero portfolio / immediate depletion / 0% return** — division or negative balances. Expected: finite balances, `depletedAtAge` set, shortfall accumulates, `survivesHorizon` false.
4. **Property toggle off but supplied** — silent inclusion would inflate investable assets. Expected: excluded from starting drawdown portfolio, warning emitted.
5. **SRS special cases** — early withdrawal at 100% taxable + 5% penalty; 10-year window deemed withdrawal; zero other income yields tax-free S$40k/yr for 10 years. Expected: each pinned by tests.
6. **Invalid inputs** (`NaN`, negative, ages outside bounds) — must return `invalid_inputs` with empty schedules, no throw.
7. **Sequence risk ordering** — early bear should not look identical to late bear; same shock magnitudes in different order must produce different final balances.

## 10. Risks and Blind Spots

- CPF LIFE figures change yearly (payout table tied to 2026 turn-55 cohort, male, Standard Plan). The table is dated and `verifiedOn` pinned; future updates must re-verify. Female payouts and cohort repricing are not modelled.
- Basic Plan is not published as a table; our illustrative factor is an explicit assumption, not an official figure. UI copy (future slice) must show "estimate" and link CPF's estimator.
- SRS statutory retirement age depends on first contribution date; default 64 is only the rate from 1 Jul 2026. Tax model uses resident rates and ignores rebates/reliefs other than the input `otherChargeableIncomeSgd`.
- Drawdown stress bands use deterministic scenarios, not Monte Carlo; they illustrate sequence risk, not probabilities. Property equity is assumed fully drawable when toggled on, which is optimistic and warned.
- No UI is shipped, so no visual verification applies to this slice.

## 11. Verification Plan

- Red-Green TDD for every exported function; watch each new test fail before implementing.
- Per-edit gates: `npm run typecheck`, `npm run lint`, `npm test`.
- Checkpoint gates: `npm run build`, `npm run security:check -- --strict`, `npm run check:pii`, `npm run check:pii:test`, `npm run fixtures:check`; PII grep audit.
- Playwright E2E and `390×844` Dark/Light screenshots: **not run** — no UI, routing, store, PWA config, or security screen changed.
- GitHub Actions CI + Security Sentinel results on the PR reported; never awaited indefinitely in-session.
