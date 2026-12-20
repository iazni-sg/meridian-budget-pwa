# sgfireplanner.com — research notes & Meridian improvement candidates

- **Researched:** 2026-12-20 (Research Desk, public pages only; no accounts, no calculator submissions)
- **Status:** exploration list only — nothing here is implemented, and no hidden
  calculator formulas were verified. Treat every specific below as a lead to
  re-check against primary sources (CPF Board, IRAS, MAS) before building.
- **Site's own framing:** browser-local calculation, educational, not advice.

## What the site offers (verified from public pages, accessed 2026-12-20)

| Page | What it advertises |
| --- | --- |
| Home quick estimate | Take-home pay, expenses, net worth, age; individual / couple / household paths |
| `/retirement-planner/` | CPF, CPF LIFE, SRS, property equity, taxes, 12 drawdown strategies, downside scenarios |
| `/retirement-calculator/` | FIRE number, retirement age, CPF/SRS, returns |
| `/cpf-planner/` | BRS/FRS/ERS retirement sums, OA/SA/MA, CPF LIFE Basic/Standard/Escalating payouts, 25-year gap analysis |
| `/reference/` | Claims 2026 CPF contribution rates, retirement sums, allocations, payout tables, tax brackets, SRS, withdrawal formulas |
| `/ilp-fees/` + `/ilp-review/` | Guided standard fee story, current-policy form, comparison views. Inputs incl. monthly premiums, months paid, policy year, fees/charges, fund OCF, bonuses, policy events. Outputs: fee drag, exit charge, surrender value by exit year, discount/inflation/alternative-return scenarios, benchmark comparison. Visible gross-return assumptions include 4.5% / 6.5% / 8.5% low/mid/high defaults |
| `/ilp-fees/check/` | DIY-vs-ILP framing |

Unverified: calculator internals (JS), exact SG rules/figures behind the
reference page, and the full sitemap. The site states email notifications are
stored separately — Meridian must not copy that part (see invariants below).

## Improvement candidates for Meridian

Effort: S = pure function on existing data, M = new small engine + screen,
L = new subsystem. All candidates assume Meridian invariants: zero real PII in
repo, offline-first, Sheets schema v3 optional/backward-compatible, no real
account or policy numbers, synthetic fixtures only.

### 1. CPF retirement-sum gap projector (M)
- **Idea:** From existing CPF OA/SA/MA account balances (`singaporeWealth.ts`
  already separates CPF from liquid cashflow), project each balance to age 55
  using stated contribution + interest assumptions and show progress against
  BRS/FRS/ERS with a gap-by-year view.
- **Data:** balances and age already in the app; rates as versioned constants
  (see #9) with source + date. No new Sheet columns needed.
- **Risk:** presenting official-looking projections from guessed rates. Label
  beta, show assumptions inline, link CPF Board as source of truth.

### 2. CPF LIFE payout estimator (M)
- **Idea:** Estimate monthly payouts under Basic/Standard/Escalating plans
  from projected retirement account balance at 65/70.
- **Data:** derived from #1; payout tables must come from CPF Board, not
  copied from sgfireplanner. **Conflict risk:** payout tables change; stale
  constants would mislead. Mitigate with `asOf` date + source URL in UI copy.

### 3. FIRE number & retirement-age solver (S)
- **Idea:** Pure engine over existing data: net worth + recent savings rate
  (MonthlySummary) -> FIRE number at a stated withdrawal rate, years-to-FI at
  current pace, and a retirement-age solver (change savings or return to move
  the date). Individual/couple toggle mirrors the site's quick-estimate paths.
- **Data:** none new. **Risk:** low; keep assumptions visible and editable.

### 4. Retirement drawdown & downside scenarios (M)
- **Idea:** Post-retirement drawdown simulator (their "12 strategies" +
  downside scenarios): sequence-of-returns stress, spending guardrails,
  CPF LIFE/SRS income floor first, portfolio fills the gap.
- **Data:** synthetic return sequences only in tests. **Risk:** false
  precision — present ranges/bands, never a single "safe" number.

### 5. ILP fee-drag analyser — pairs with PR #8 policy engine (M)
- **Idea:** Using `insurancePolicies.ts` metadata (premium, frequency, policy
  year derived from start date the user enters) plus user-entered account
  value/fees: project surrender value by exit year under low/mid/high gross
  returns, show cumulative fee drag vs a DIY benchmark, and exit-charge
  windows. DIY-vs-ILP comparison view, educational framing.
- **Data:** user-entered aggregates only — never policy numbers (PR #8
  redaction already enforces this).
- **Risk:** advice-adjacent. Copy must stay educational ("illustration, not
  advice"), assumptions (returns, fees, inflation/discount) on screen.
  Verify fee mechanics against MAS/product summaries before shipping.

### 6. Insurance needs-gap check (S)
- **Idea:** From PR #8 totals (sum assured by type vs annual income),
  show simple coverage multiples and flag obvious gaps (e.g. hospitalisation
  present/absent, CI cover vs income). No recommendation engine — just
  arithmetic the user can sanity-check.
- **Data:** existing accounts/income + policy metadata.

### 7. Property equity in long-term net-worth view (M)
- **Idea:** Optional property value + outstanding loan as a *separate*
  long-term bucket (like CPF/CSV separation), included in FIRE projections
  only behind an explicit toggle, with lease-decay/HDB notes.
- **Data:** user-entered optional fields; do not add mandatory Sheet tabs.
  **Conflict risk:** blurring liquid vs illiquid wealth is exactly what
  Meridian avoids elsewhere — keep buckets visually and numerically distinct.

### 8. Quick-estimate onboarding (S)
- **Idea:** Before connecting a Sheet, a 4-question estimate (age, take-home,
  expenses, net worth) yielding a rough savings-rate/FI-% teaser in Demo
  Mode, mirroring the site's home flow. Pure client-side, stores nothing.
- **Risk:** low. **Conflict:** no email capture, no analytics — must stay
  fully local to match Meridian's privacy stance.

### 9. Versioned SG reference constants module (S, do first)
- **Idea:** One `src/services/sgReferenceTables.ts` holding CPF contribution
  rates, retirement sums, SRS caps, and income-tax brackets as dated
  constants with source URLs, unit-tested at boundaries (e.g. age 55/65
  thresholds). `singaporeWealth.ts` already hardcodes some 2026 CPF figures —
  consolidate there instead of scattering.
- **Risk:** stale figures. Add `asOf` + source per table; a test that fails
  loud when a table is older than N months is tempting but would break CI on
  a schedule — prefer a visible "last verified" label.

### 10. SRS decumulation view (M)
- **Idea:** SRS balance projection (contributions, tax relief at contribution,
  50% taxable withdrawal after statutory age) feeding retirement income
  sequencing in #4.
- **Data:** SRS account exists in Meridian models. Verify withdrawal formula
  with IRAS before building; formulas behind sgfireplanner are unverified.

## Suggested order

1. **#9 reference constants** — unblocks #1/#2/#10 with trustworthy inputs.
2. **#3 FIRE solver** — pure win on existing data, demos well.
3. **#1 CPF gap projector** — Meridian's SG-specific edge; data already there.
4. **#5 ILP fee-drag + #6 needs-gap** — rides on PR #8 once merged.
5. **#4 drawdown scenarios, #2 CPF LIFE payouts, #10 SRS decumulation** —
   later, needs primary-source verification pass.
6. **#7 property bucket, #8 quick estimate** — UX-sensitive; decide after the
   numbers engines exist.

## Explicitly not copying

- Email capture / notifications stored off-device.
- Any hidden calculator internals or unverified SG figures.
- "Not advice" disclaimers are not a substitute for correct rules: every
  shipped figure needs a primary-source check (CPF Board / IRAS / MAS) and a
  dated source note in code or UI.
