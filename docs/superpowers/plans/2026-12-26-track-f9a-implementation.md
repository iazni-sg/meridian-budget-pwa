# Track F9a Pure Retirement Decumulation Engines Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (Native) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Do not use subagent-driven-development simultaneously.

**Goal:** Add four pure, synthetic-tested retirement decumulation engines to `src/services/`: CPF LIFE payouts, retirement drawdown stress bands, SRS decumulation tax, and an optional non-liquid property equity bucket.

**Architecture:** Four small pure TypeScript modules with no React, DOM, network, or Node imports. `retirementDecumulation.ts` composes `propertyEquity.ts` for the optional toggle. All tax math reuses `computeResidentTaxPayableSgd` / `getMarginalRatePct` from `sgReferenceTables.ts`; no new Sheet schema, dependency, or store change.

**Tech Stack:** TypeScript 7 (strict `tsconfig.app.json`, `erasableSyntaxOnly`, `verbatimModuleSyntax`), Vitest 5 (`describe`/`it`/`expect`), oxlint `--deny-warnings`. Existing library APIs only; no new framework API is introduced.

**Spec:** `docs/superpowers/specs/2026-12-26-track-f9a-retirement-decumulation-design.md`

## Global Constraints

- `$0/month` invariant: no backend, no paid service, no new dependency, no new Google Sheet tab/column.
- Zero real PII/secrets/local home paths in code, tests, or docs; synthetic values only.
- Browser-pure `src/` modules: no `node:` imports.
- Round money with a local `round2` helper (`Number(value.toFixed(2))`, normalising `-0` to `0`), consistent with `firePlanner.ts`/`cpfProjector.ts`.
- Never mutate caller input objects/arrays.
- Every result carries `beta: true`, `educationalOnly: true` (except CPF LIFE result uses `beta: true`, `disclaimer`, `sources`), and honest `status: 'ok' | 'invalid_inputs'`.
- Per-edit gate: `npm run typecheck`, `npm run lint`, `npm test`. No Playwright/screenshot run in this slice (no UI change).
- Commit per task on feature branch `feat/f9a-retirement-decumulation`; never commit to `main`.

## Review Focus (Top Failure Modes)

1. **RA outside the published table (below S$50k, above ERS, or below S$60k auto-inclusion)** — must return a finite payout plus explicit warning, never NaN/silent clamp.
2. **Basic/Escalating labelled official** — every projection must carry a confidence value (`official_table`, `official_rule_estimate`, `illustrative_model`) and warning; Standard anchors pinned exact.
3. **Zero portfolio / 0% return / immediate depletion** — simulation must stay finite, set `depletedAtAge`, accumulate shortfall, and set `survivesHorizon=false`; empty or zero inputs never divide by zero.
4. **Property supplied while explicit toggle is off** — property equity must be excluded from starting drawdown portfolio and trigger a warning.
5. **SRS early withdrawal and 10-year window** — early = 100% taxable + 5% penalty; normal = 50% taxable; remaining balance after the 10-year penalty-free window is deemed withdrawn (50% taxable); S$40k/yr for 10 years with no other income = S$0 tax.
6. **Sequence-of-returns ordering** — early bear and late bear with the same shock magnitudes must produce different balances; stress bands are sorted min/median/max per year.
7. **Invalid inputs** — negative/NaN/out-of-range ages return `invalid_inputs` with empty rows and no throw.

---

## File Map

| File | Responsibility | Status |
| --- | --- | --- |
| `src/services/cpfLifePayout.ts` | Official Standard CPF LIFE table + plan rule estimates | Create |
| `src/services/__tests__/cpfLifePayout.test.ts` | Unit tests for CPF LIFE model | Create |
| `src/services/propertyEquity.ts` | Optional non-liquid property equity bucket | Create |
| `src/services/__tests__/propertyEquity.test.ts` | Unit tests for property bucket | Create |
| `src/services/retirementDecumulation.ts` | Drawdown scenarios, income floor, stress bands | Create |
| `src/services/__tests__/retirementDecumulation.test.ts` | Unit tests for drawdown simulator | Create |
| `src/services/srsDecumulation.ts` | SRS withdrawal tax + 10-year window schedule | Create |
| `src/services/__tests__/srsDecumulation.test.ts` | Unit tests for SRS tax view | Create |
| `docs/EXECUTION_LOG.md` | Checkpoint evidence + gate results | Modify |
| `docs/ROADMAP.md` | Sync verified F7/F8 status and add F9a delivery + deferred items | Modify |
| `docs/QA_REPORT.md` | Add verification subsection for new unit suite | Modify |

---

### Task 1: `cpfLifePayout.ts`

**Interfaces (Produces):**
```ts
export type CpfLifePlan = 'standard' | 'escalating' | 'basic';
export type CpfLifeConfidence = 'official_table' | 'official_rule_estimate' | 'illustrative_model';
export interface CpfLifeStandardPayoutRow {
  raAt55Sgd: number; raAt65Sgd: number;
  monthlyPayoutFrom65Sgd: number; monthlyPayoutFrom70Sgd: number;
}
export interface CpfLifePayoutAssumptions {
  escalatingInitialPayoutPctOfStandard: number; // 80
  escalatingAnnualGrowthPct: number; // 2
  basicInitialPayoutPctOfStandard: number; // 90 (illustrative)
  basicPost90PayoutPctOfInitial: number; // 95 (illustrative)
  basicDropAge: number; // 90
  projectionEndAge: number; // 100
}
export interface CpfLifePayoutInput {
  raAt55Sgd: number; payoutStartAge?: number; plan?: CpfLifePlan;
  assumptions?: Partial<CpfLifePayoutAssumptions>;
}
export interface CpfLifeYearlyPayout {
  age: number; monthlyPayoutSgd: number; annualPayoutSgd: number;
}
export interface CpfLifePlanProjection {
  plan: CpfLifePlan; label: string; confidence: CpfLifeConfidence;
  monthlyPayoutAtStartSgd: number; annualPayoutAtStartSgd: number;
  payoutStartAge: number; yearly: CpfLifeYearlyPayout[]; notes: string[];
}
export interface CpfLifePayoutResult {
  beta: true; status: 'ok' | 'invalid_inputs'; raAt55Sgd: number;
  payoutStartAge: number; selectedPlan: CpfLifePlan;
  assumptions: CpfLifePayoutAssumptions; sources: ReadonlyArray<SgReferenceMeta>;
  disclaimer: string; standardMonthlyPayoutAtStartSgd: number | null;
  projections: Record<CpfLifePlan, CpfLifePlanProjection>;
  warnings: string[];
}
export function lookupCpfLifeStandardPayout(raAt55Sgd: number, payoutStartAge: number): { ... } | null;
export function computeCpfLifePayouts(input: CpfLifePayoutInput): CpfLifePayoutResult;
```

- [ ] **Step 1:** Write failing tests in `src/services/__tests__/cpfLifePayout.test.ts` pinning: official six rows at 65/70; exact lookup for BRS/FRS/ERS; interpolation between S$150k and S$220.4k; below-S$50k, above-ERS, below-S$60k warnings; 65/70/67.5 deferral; Escalating 80% start and 2% growth; Basic 90% start and 95% post-90; confidence labels; invalid inputs; frozen input no mutation.
- [ ] **Step 2:** Run `npx vitest run src/services/__tests__/cpfLifePayout.test.ts`; expect FAIL (module/function missing).
- [ ] **Step 3:** Implement `cpfLifePayout.ts` with verified metadata:
  - Standard table source: CPF Board "How much CPF payouts can I get every month?" `https://www.cpf.gov.sg/service/article/how-much-cpf-payouts-can-i-get-every-month`, `verifiedOn: '2026-12-26'`, note male Standard 2026 turn-55 cohort.
  - Plan rules source: CPF Board CPF LIFE page `https://www.cpf.gov.sg/member/retirement-income/monthly-payouts/cpf-life` and "CPF LIFE premiums: how does it work?" (`https://www.cpf.gov.sg/member/infohub/educational-resources/cpf-life-premiums-how-does-it-work`), `verifiedOn: '2026-12-26'`.
  - Implement piecewise linear RA interpolation and deferral interpolation; validate; build yearly schedules to `projectionEndAge`.
- [ ] **Step 4:** Re-run targeted test (expect PASS) + per-edit gates; commit `feat(f9a): add CPF LIFE payout model with verified Standard table`.

### Task 2: `propertyEquity.ts`

**Interfaces (Produces):**
```ts
export type PropertyType = 'HDB' | 'Private' | 'Other';
export interface PropertyEquityInput {
  estimatedPropertyValueSgd: number; outstandingMortgageSgd?: number;
  propertyType?: PropertyType; leaseStartYear?: number; leaseTermYears?: number;
  currentYear?: number; cpfMoniesUsedSgd?: number; includeInRetirementPlan?: boolean;
}
export interface PropertyEquityResult {
  beta: true; educationalOnly: true; status: 'ok' | 'invalid_inputs';
  disclaimer: string; includedInRetirementPlan: boolean; isLiquid: false;
  estimatedPropertyValueSgd: number; outstandingMortgageSgd: number;
  netEquitySgd: number; equityRatioPct: number; propertyType: PropertyType | null;
  leaseRemainingYears: number | null; cpfMoniesUsedSgd: number;
  notes: string[]; warnings: string[];
}
export function computePropertyEquityBucket(input: PropertyEquityInput): PropertyEquityResult;
```

- [ ] **Step 1:** Write failing tests: basic value−mortgage; default excluded; explicit toggle sets included; underwater mortgage warning and 0 equity; lease remaining computation (HDB 99-year notes) and ≤30 years warning; expired lease; negative/NaN invalid; cpfMonies informational only; frozen input.
- [ ] **Step 2:** Run targeted test; expect FAIL.
- [ ] **Step 3:** Implement with `round2`, validation, notes.
- [ ] **Step 4:** Targeted test PASS + per-edit gates; commit `feat(f9a): add optional non-liquid property equity bucket`.

### Task 3: `srsDecumulation.ts`

**Interfaces (Produces):**
```ts
export interface SrsWithdrawalTaxInput { withdrawalSgd: number; isEarly: boolean; otherChargeableIncomeSgd?: number; }
export interface SrsWithdrawalTaxResult {
  taxablePct: number; taxableAmountSgd: number; penaltyPct: number; penaltySgd: number;
  estimatedIncrementalTaxSgd: number; marginalRatePct: number; netWithdrawalSgd: number;
}
export interface SrsDecumulationInput {
  srsBalanceSgd: number; withdrawalStartAge: number; prescribedRetirementAge?: number;
  annualWithdrawalSgd?: number; withdrawalWindowYears?: number;
  otherChargeableIncomeSgd?: number; annualGrowthPct?: number;
}
export interface SrsDecumulationRow { ... }
export interface SrsDecumulationResult { beta: true; educationalOnly: true; status: 'ok'|'invalid_inputs'; ... }
export function computeSrsWithdrawalTax(input: SrsWithdrawalTaxInput): SrsWithdrawalTaxResult | null;
export function projectSrsDecumulation(input: SrsDecumulationInput): SrsDecumulationResult;
```
- [ ] **Step 1:** Write failing tests: normal 50% taxable no penalty; S$40k/yr for 10 years at 0 other income → S$0 tax (IRAS Example 2); other income raises incremental tax (difference of resident tax on chargeable income); early withdrawal 100% taxable + 5% penalty (S$40k → tax S$550 + penalty S$2,000); IRAS Example 8-like early row then normal rows; 10-year window deemed withdrawal when annual amount too small; level default over 10 years depletes balance; growth support; invalid inputs; frozen input.
- [ ] **Step 2:** Run targeted test; expect FAIL.
- [ ] **Step 3:** Implement using `computeResidentTaxPayableSgd` and `getMarginalTaxRatePct`; metadata from IRAS "Tax on SRS withdrawals" `https://www.iras.gov.sg/taxes/individual-income-tax/basics-of-individual-income-tax/special-tax-schemes/tax-on-srs-withdrawals`, `verifiedOn: '2026-12-26'`. Default prescribed age 64 with warning about first-contribution age.
- [ ] **Step 4:** Targeted test PASS + per-edit gates; commit `feat(f9a): add SRS decumulation tax projection with IRAS rules`.

### Task 4: `retirementDecumulation.ts`

**Interfaces (Produces):**
```ts
export interface DrawdownAssumptions { expectedNominalReturnPct: number; inflationRatePct: number;
  inflationAdjustedSpending: boolean; incomeFloorInflationAdjusted: boolean;
  incomeFloorGrowthPct: number; retirementStartAge: number; horizonYears: number; }
export interface DrawdownStressScenario { id: string; label: string; description: string; returnsPct: ReadonlyArray<number>; }
export interface DrawdownYearPoint { ... }
export interface DrawdownScenarioResult { ... }
export interface DrawdownStressBandPoint { yearOffset: number; age: number; minEndingBalanceSgd: number; medianEndingBalanceSgd: number; maxEndingBalanceSgd: number; }
export interface RetirementDrawdownInput { liquidPortfolioSgd: number; annualSpendingSgd: number;
  incomeFloorSgd?: number; retirementStartAge?: number; horizonYears?: number;
  includePropertyEquity?: boolean; propertyEquity?: PropertyEquityInput;
  assumptions?: Partial<DrawdownAssumptions>; stressScenarios?: ReadonlyArray<DrawdownStressScenario>; }
export interface RetirementDrawdownResult { beta: true; educationalOnly: true; status: 'ok'|'invalid_inputs';
  disclaimer: string; assumptions: DrawdownAssumptions; liquidPortfolioSgd: number;
  propertyEquitySgd: number; propertyEquityIncluded: boolean;
  startingDrawdownPortfolioSgd: number; annualSpendingSgd: number; incomeFloorSgd: number;
  scenarios: DrawdownScenarioResult[]; stressBands: DrawdownStressBandPoint[]; warnings: string[]; }
export const DEFAULT_RETIREMENT_DECUMULATION_ASSUMPTIONS: DrawdownAssumptions;
export function buildDefaultDrawdownScenarios(expectedNominalReturnPct: number): DrawdownStressScenario[];
export function computeRetirementDrawdown(input: RetirementDrawdownInput): RetirementDrawdownResult;
```
- [ ] **Step 1:** Write failing tests: constant-return hand-computed balance; spending inflation and floor; floor reduces withdrawal; zero portfolio immediate shortfall/depletion; zero return linear drawdown; early bear worse than late bear with same shock set; baseline/sustained-low ordering; stress bands min/median/max; custom scenario last-value repeat; property toggle off excludes & warns; toggle on includes net equity & warns; invalid inputs; frozen input.
- [ ] **Step 2:** Run targeted test; expect FAIL.
- [ ] **Step 3:** Implement pure simulation + bands + property integration; default scenarios generated from expected return; Beta/educational flags/disclaimer.
- [ ] **Step 4:** Targeted test PASS + per-edit gates; commit `feat(f9a): add retirement drawdown stress bands and income floor`.

### Task 5: Checkpoint, evidence, docs, PR

- [ ] **Step 5.1:** Run full checkpoint commands and capture exact outputs: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run security:check -- --strict`, `npm run check:pii`, `npm run check:pii:test`, `npm run fixtures:check`; plus PII grep audit.
- [ ] **Step 5.2:** Update `docs/EXECUTION_LOG.md` with ISO timestamp, files, behavior summary, exact gate outputs, PII note, and "Playwright/screenshots not run — pure services slice, no UI changed".
- [ ] **Step 5.3:** Update `docs/ROADMAP.md` **only for F9a**: add the delivered F9a entry under Track F9 and explicitly list deferred F9 items — (a) optional UI cards wiring F8b/F8c/F8d calculators, (b) automated `390×844` Light screenshot audit + Bank Import `#btn-toggle-bank-guide` clipping fix, (c) UI wiring for F9a engines, (d) optional touch swipe actions, (e) verified native DBS/POSB, OCBC, Citibank SG & HSBC SG layouts (needs verified fixtures). Do **not** redo the F7/F8 checkbox/header sync — upstream PR `#25` (`8dfa1f6`) already completed it; adjust the continuation prompt only to note F9a engines are on this branch pending merge. Keep the `EXECUTION_LOG.md` edit in a non-conflicting appended section.
- [ ] **Step 5.4:** Update `docs/QA_REPORT.md` with new unit-test counts and checkpoint result.
- [ ] **Step 5.5:** Commit docs (`docs(f9a): ...`), push feature branch, open PR against `main` (draft or ready per repo precedent), report PR URL/number and CI/security status without waiting indefinitely; never merge.
