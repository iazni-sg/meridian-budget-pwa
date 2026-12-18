# Meridian Track F1b/F1c Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add three pure exports to `src/services/cashflowInsights.ts` (Sankey data, 30/60/90-day balance forecast, RFC-5545 `.ics` export) and two Overview/Recurring cards that render them.

**Architecture:** All money logic lands in one pure module with no React and no I/O, so it is unit-testable without a browser. Cards are thin: they call the pure functions and render SVG. No Google Sheets schema change — everything derives from existing `MonthlySummary`, `Transaction[]`, and `RecurringItem[]`.

**Tech Stack:** React 19 + Vite 8 + TypeScript 7, Vitest 5, oxlint, Playwright (checkpoint only), Workbox via `vite-plugin-pwa` 2.0.

**Spec:** `docs/superpowers/specs/2026-12-18-track-f1bc-agent-operating-model-design.md`

## Global Constraints

- `npm run typecheck` is `tsc -b --noEmit` — plain `tsc --noEmit` does not catch build blockers.
- Per-edit gate: `npm run typecheck` + `npm run lint` + `npm test`. Do **not** run Playwright or screenshots per edit; those are checkpoint-only (see the spec's §7.4).
- TypeScript must stay strict-clean under `tsconfig.app.json` (browser-pure). No `node:` imports in `src/`. Prior art: `QA-005` fixed exactly this.
- Zero PII in code, fixtures, docs: no real IBKR IDs (`U` + 7 digits), no 16-digit card numbers, no real `docs.google.com/spreadsheets/d/...` IDs.
- `sanitizeForSheetCell` applies to **Sheet-bound** output only. The `.ics` download is not Sheet-bound and must **not** pass through it.
- All money rounded via the module's existing `round2` helper; never introduce a second rounding convention.
- DOM IDs are fixed contracts (the E2E scenarios select on them): `#card-overview-sankey`, `#sankey-focus-readout`, `#card-recurring-calendar`, `#input-forecast-threshold`, `#forecast-balance-svg`, `#btn-export-recurring-ics`.
- Existing `computeSafeToSpend` behaviour must not change: its 5 tests in `src/services/__tests__/cashflowInsights.test.ts` must stay green at every task boundary.
- Commit after every task. Work happens on a feature branch; `main` is never pushed directly.

## Review Focus

Input classes the spec implies but no single task's happy-path test covers. Each gets its own test in the owning task.

1. **A month with zero income** — every Sankey band width divides by `totalIncomeSgd`. A reasonable person expects an empty-state message, not `NaN` in SVG paths or a blank card. This is not hypothetical: `EXECUTION_PLAN.md` Stage 0 finding 2 records `deriveInitialActiveMonth` landing on a salary-free month.
2. **Spending above income** — `Remaining` is negative. A reasonable person expects the overspend to be *visible* (an inbound flow), not silently clamped to zero, which would make the chart lie.
3. **A recurring item whose `amountSgd` is zero, negative, or `NaN`** — the forecast sums it into a running balance. A reasonable person expects the bad row to be skipped, not to poison the whole curve with `NaN`.
4. **Bill names containing ICS-reserved characters** (`\`, `;`, `,`, newlines) and lines over 75 octets — a reasonable person expects a calendar app to import it cleanly. This is what `sanitizeForSheetCell` would have broken.
5. **A 90-day forecast starting mid-month with `Weekly` bills** — occurrence expansion must not drift or double-count across month boundaries. `computeSafeToSpend` already solves this for a month window; the forecast must reuse, not re-derive, that logic.

---

## File Structure

| File | Responsibility | Status |
| --- | --- | --- |
| `src/services/cashflowInsights.ts` | All three pure engines + shared occurrence expansion | Modify |
| `src/services/__tests__/cashflowInsights.test.ts` | Unit tests for all engines | Modify |
| `src/components/CashflowSankeyCard.tsx` | Sankey SVG card | Create |
| `src/components/RecurringCalendarCard.tsx` | Forecast SVG card + `.ics` trigger | Create |
| `src/components/__tests__/CashflowSankeyCard.test.tsx` | Card render tests | Create |
| `src/components/__tests__/RecurringCalendarCard.test.tsx` | Card render tests | Create |
| `src/services/layoutConfig.ts` | Register two card IDs | Modify |
| `src/services/__tests__/layoutConfig.test.ts` | Layout migration + hide-all invariant | Create (or extend if present) |
| `src/components/OverviewTab.tsx` | Render `overview-sankey` | Modify |
| `src/components/RecurringTab.tsx` | Render `recurring-calendar` | Modify |
| `src/styles/wealth.css` | Sankey + calendar styles | Modify |
| `e2e/run_qa.py` | Append 3 scenarios | Modify (checkpoint only) |

`cashflowInsights.ts` grows by ~3 exports. If it exceeds ~600 lines after Task 3, split the forecast into `src/services/cashflowForecast.ts` and leave a re-export — the spec's §7.6 leaves this to the builder, and the module is already 200+ lines of shipped F1a logic.

---

## Task 1: Shared recurring-occurrence expansion (refactor, no behaviour change)

**Files:**
- Modify: `src/services/cashflowInsights.ts` (extract from `computeSafeToSpend`, ~L120–194)
- Test: `src/services/__tests__/cashflowInsights.test.ts`

**Interfaces:**
- Consumes: `advanceRecurringDate(isoDate: string, frequency: RecurringFrequency): string` from `../utils/calculations`; `RecurringItem`.
- Produces: `expandOccurrences(item: RecurringItem, windowStart: string, windowEnd: string): string[]` (module-private, not exported) — all due dates for `item` within `[windowStart, windowEnd]` inclusive, ascending, capped at 400 iterations.

This task exists because Tasks 2 and 3 both need occurrence expansion and duplicating it would let the two drift. It is a pure refactor: **no observable behaviour change**, proven by the existing 5 tests staying green untouched.

- [ ] **Step 1: Record the current test baseline**

Run: `npm test -- cashflowInsights`
Expected: `5` tests pass. Note the count; it must be identical at the end of this task.

- [ ] **Step 2: Extract the loop without changing it**

Move the `while (cursor <= monthEnd ...)` loop currently inline in `computeSafeToSpend` into a module-private function with the exact signature above. Call it from `computeSafeToSpend` with `windowStart = monthStart`, `windowEnd = monthEnd`. Keep the `guard < 400` cap and the `nextCursor <= cursor` break verbatim.

- [ ] **Step 3: Run tests to verify no behaviour change**

Run: `npm test -- cashflowInsights`
Expected: same count as Step 1, all passing.

- [ ] **Step 4: Run the per-edit gate**

Run: `npm run typecheck && npm run lint`
Expected: `0` errors, `0` warnings.

- [ ] **Step 5: Commit**

```bash
git add src/services/cashflowInsights.ts
git commit -m "refactor(cashflow): extract recurring occurrence expansion for reuse"
```

---

## Task 2: `buildCashflowSankeyData`

**Files:**
- Modify: `src/services/cashflowInsights.ts`
- Test: `src/services/__tests__/cashflowInsights.test.ts`

**Interfaces:**
- Consumes: `MonthlySummary` (`totalIncomeSgd: number`, `buckets: BucketSummary[]` where `BucketSummary = { bucket: BudgetBucket; targetPct: number; actualPctOfIncome: number; budgetedSgd: number; actualSgd: number; remainingSgd: number; status: 'ok' | 'warn' | 'over' }`).
- Produces:

```ts
export interface SankeyBand {
  bucket: BudgetBucket;   // 'Needs' | 'Wants' | 'Savings'
  label: string;          // 'Needs 50%', 'Wants 30%', 'Savings 20%'
  actualSgd: number;      // from BucketSummary.actualSgd — NOT budgetedSgd
  targetPct: number;      // from BucketSummary.targetPct
  shareOfIncome: number;  // actualSgd / totalIncomeSgd, clamp-free
}

export interface CashflowSankeyData {
  hasIncome: boolean;        // false when totalIncomeSgd <= 0
  totalIncomeSgd: number;
  bands: SankeyBand[];
  remainingSgd: number;      // totalIncomeSgd - Σ bands.actualSgd; MAY BE NEGATIVE
  remainingIsOverspend: boolean; // remainingSgd < 0
}

export function buildCashflowSankeyData(monthlySummary: MonthlySummary): CashflowSankeyData;
```

- [ ] **Step 1: Write the failing tests**

```ts
describe('cashflowInsights.buildCashflowSankeyData', () => {
  it('uses ACTUAL bucket spend, not budgeted, and derives remaining', () => {
    const summary = { totalIncomeSgd: 6500, buckets: [
      { bucket: 'Needs',   targetPct: 50, actualPctOfIncome: 41, budgetedSgd: 3250, actualSgd: 2665, remainingSgd: 585, status: 'ok' },
      { bucket: 'Wants',   targetPct: 30, actualPctOfIncome: 22, budgetedSgd: 1950, actualSgd: 1430, remainingSgd: 520, status: 'ok' },
      { bucket: 'Savings', targetPct: 20, actualPctOfIncome: 15, budgetedSgd: 1300, actualSgd:  975, remainingSgd: 325, status: 'ok' },
    ] } as MonthlySummary;
    const r = buildCashflowSankeyData(summary);
    expect(r.bands.map(b => b.actualSgd)).toEqual([2665, 1430, 975]);
    expect(r.remainingSgd).toBe(1430);
    expect(r.remainingIsOverspend).toBe(false);
    expect(r.hasIncome).toBe(true);
  });

  it('returns an explicit empty state for a zero-income month instead of NaN', () => {
    const r = buildCashflowSankeyData({ totalIncomeSgd: 0, buckets: [] } as unknown as MonthlySummary);
    expect(r.hasIncome).toBe(false);
    expect(r.bands).toEqual([]);
    expect(Number.isNaN(r.remainingSgd)).toBe(false);
  });

  it('reports negative remaining as overspend rather than clamping it', () => {
    const r = buildCashflowSankeyData({ totalIncomeSgd: 1000, buckets: [
      { bucket: 'Needs', targetPct: 50, actualPctOfIncome: 120, budgetedSgd: 500, actualSgd: 1200, remainingSgd: -700, status: 'over' },
    ] } as MonthlySummary);
    expect(r.remainingSgd).toBe(-200);
    expect(r.remainingIsOverspend).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- cashflowInsights -t "buildCashflowSankeyData"`
Expected: FAIL — `buildCashflowSankeyData is not a function`.

- [ ] **Step 3: Implement `buildCashflowSankeyData`**

Return `hasIncome: false` with empty `bands` and `remainingSgd: 0` when `totalIncomeSgd <= 0`. Otherwise map `buckets` to `SankeyBand` using `actualSgd` and `actualSgd / totalIncomeSgd`, then compute `remainingSgd = round2(totalIncomeSgd - Σ actualSgd)`. `label` is `` `${bucket} ${targetPct}%` ``.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- cashflowInsights`
Expected: all pass, including the original 5.

- [ ] **Step 5: Commit**

```bash
git add src/services/cashflowInsights.ts src/services/__tests__/cashflowInsights.test.ts
git commit -m "feat(cashflow): add buildCashflowSankeyData from actual bucket spend"
```

---

## Task 3: `buildCashflowForecast`

**Files:**
- Modify: `src/services/cashflowInsights.ts`
- Test: `src/services/__tests__/cashflowInsights.test.ts`

**Interfaces:**
- Consumes: `expandOccurrences` (Task 1), `advanceRecurringDate`, `addDaysIso`.
- Produces:

```ts
export type ForecastHorizonDays = 30 | 60 | 90;

export interface ForecastDay {
  date: string;          // YYYY-MM-DD
  balanceSgd: number;    // running balance AFTER that day's flows
  inflowSgd: number;
  outflowSgd: number;
}

export interface CashflowForecastResult {
  horizonDays: ForecastHorizonDays;
  openingBalanceSgd: number;
  days: ForecastDay[];
  minBalanceSgd: number;
  minBalanceDate: string | null;
  firstBreachDate: string | null; // FIRST day balance < threshold; null if never
  thresholdSgd: number;
}

export interface BuildCashflowForecastInput {
  openingBalanceSgd: number;  // caller passes computeNetWorth(...).cashAndSavingsSgd
  recurring: RecurringItem[];
  referenceDate?: string;     // defaults to today; mirrors computeSafeToSpend
  horizonDays?: ForecastHorizonDays;  // default 30
  thresholdSgd?: number;      // default 0
}

export function buildCashflowForecast(input: BuildCashflowForecastInput): CashflowForecastResult;
```

- [ ] **Step 1: Write the failing tests**

```ts
describe('cashflowInsights.buildCashflowForecast', () => {
  const rec = (over: Partial<RecurringItem>): RecurringItem => ({
    id: 'r1', name: 'Rent', category: 'Housing', amountSgd: 2000,
    frequency: 'Monthly', nextDueDate: '2026-12-25', active: true, type: 'Expense', ...over,
  });

  it('projects a monthly bill and reports the first threshold breach only', () => {
    const r = buildCashflowForecast({
      openingBalanceSgd: 3000, recurring: [rec({})],
      referenceDate: '2026-12-18', horizonDays: 30, thresholdSgd: 500,
    });
    expect(r.firstBreachDate).toBe('2026-12-25');
    expect(r.minBalanceSgd).toBe(1000);
    expect(r.days).toHaveLength(30);
  });

  it('skips recurring rows with zero, negative, or NaN amounts', () => {
    const r = buildCashflowForecast({
      openingBalanceSgd: 1000,
      recurring: [rec({ id: 'a', amountSgd: 0 }), rec({ id: 'b', amountSgd: -50 }), rec({ id: 'c', amountSgd: NaN })],
      referenceDate: '2026-12-18', horizonDays: 30,
    });
    expect(r.days.every(d => Number.isFinite(d.balanceSgd))).toBe(true);
    expect(r.minBalanceSgd).toBe(1000);
  });

  it('expands Weekly bills across a 90-day window without drift or double-count', () => {
    const r = buildCashflowForecast({
      openingBalanceSgd: 1000,
      recurring: [rec({ amountSgd: 10, frequency: 'Weekly', nextDueDate: '2026-12-21' })],
      referenceDate: '2026-12-18', horizonDays: 90,
    });
    const outflows = r.days.filter(d => d.outflowSgd > 0).length;
    expect(outflows).toBeGreaterThanOrEqual(12);
    expect(outflows).toBeLessThanOrEqual(14);
    expect(r.minBalanceSgd).toBe(1000 - outflows * 10);
  });

  it('includes Income recurring items as inflows', () => {
    const r = buildCashflowForecast({
      openingBalanceSgd: 0,
      recurring: [rec({ amountSgd: 500, type: 'Income', nextDueDate: '2026-12-20' })],
      referenceDate: '2026-12-18', horizonDays: 30,
    });
    expect(r.days.find(d => d.date === '2026-12-20')?.inflowSgd).toBe(500);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- cashflowInsights -t "buildCashflowForecast"`
Expected: FAIL — `buildCashflowForecast is not a function`.

- [ ] **Step 3: Implement `buildCashflowForecast`**

Resolve `referenceDate` with the same regex guard `computeSafeToSpend` uses. Build `horizonDays` consecutive dates from `referenceDate` (inclusive) via `addDaysIso`. For each active `RecurringItem` with a finite positive `amountSgd`, call `expandOccurrences(item, start, end)`; add each occurrence to that day's `inflowSgd` when `type === 'Income'`, else `outflowSgd`. Accumulate running balance with `round2`. `firstBreachDate` is the first day the running balance drops below `thresholdSgd` — set once, never overwritten. `minBalanceDate` is the day of `minBalanceSgd`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- cashflowInsights`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/services/cashflowInsights.ts src/services/__tests__/cashflowInsights.test.ts
git commit -m "feat(cashflow): add buildCashflowForecast with 30/60/90-day horizons"
```

---

## Task 4: `exportRecurringToIcs`

**Files:**
- Modify: `src/services/cashflowInsights.ts`
- Test: `src/services/__tests__/cashflowInsights.test.ts`

**Interfaces:**
- Consumes: `expandOccurrences` (Task 1), `addDaysIso`.
- Produces:

```ts
export interface ExportRecurringToIcsInput {
  recurring: RecurringItem[];
  referenceDate?: string;       // default today
  horizonDays?: ForecastHorizonDays; // default 90
  calendarName?: string;        // default 'Meridian Bills'
  dtStampUtc?: string;          // default new Date(); injected for deterministic tests
}

export function exportRecurringToIcs(input: ExportRecurringToIcsInput): string;
```

Private helpers: `escapeIcsText(v: string): string` (escapes `\` → `\\`, `;` → `\;`, `,` → `\,`, newline → `\n`) and `foldIcsLine(line: string): string` (insert `\r\n ` before each 75-octet boundary, never splitting a multi-byte character).

- [ ] **Step 1: Write the failing tests**

```ts
describe('cashflowInsights.exportRecurringToIcs', () => {
  it('emits a well-formed VCALENDAR with one VEVENT per occurrence', () => {
    const ics = exportRecurringToIcs({
      recurring: [{ id: 'r1', name: 'Rent', category: 'Housing', amountSgd: 2000,
        frequency: 'Monthly', nextDueDate: '2026-12-25', active: true, type: 'Expense' }],
      referenceDate: '2026-12-18', horizonDays: 90, dtStampUtc: '2026-12-18T00:00:00Z',
    });
    expect(ics.startsWith('BEGIN:VCALENDAR')).toBe(true);
    expect(ics).toContain('END:VCALENDAR');
    expect((ics.match(/BEGIN:VEVENT/g) ?? []).length).toBe(3);
  });

  it('escapes ICS-reserved characters and does NOT apply the Sheet formula guard', () => {
    const ics = exportRecurringToIcs({
      recurring: [{ id: 'r1', name: 'A; B, C\\D', category: 'X', amountSgd: 1,
        frequency: 'Monthly', nextDueDate: '2026-12-25', active: true, type: 'Expense' }],
      referenceDate: '2026-12-18', horizonDays: 30, dtStampUtc: '2026-12-18T00:00:00Z',
    });
    expect(ics).toContain('SUMMARY:A\\; B\\, C\\\\D');
    expect(ics).not.toContain("SUMMARY:'");
  });

  it('folds lines at 75 octets', () => {
    const long = 'X'.repeat(200);
    const ics = exportRecurringToIcs({
      recurring: [{ id: 'r1', name: long, category: 'X', amountSgd: 1,
        frequency: 'Monthly', nextDueDate: '2026-12-25', active: true, type: 'Expense' }],
      referenceDate: '2026-12-18', horizonDays: 30, dtStampUtc: '2026-12-18T00:00:00Z',
    });
    const lines = ics.split('\r\n');
    expect(lines.filter(l => l.startsWith('SUMMARY:'))[0].length).toBeLessThanOrEqual(75);
    expect(lines.some(l => l.startsWith(' '))).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- cashflowInsights -t "exportRecurringToIcs"`
Expected: FAIL — `exportRecurringToIcs is not a function`.

- [ ] **Step 3: Implement `exportRecurringToIcs`**

Emit `BEGIN:VCALENDAR` / `VERSION:2.0` / `PRODID:-//Meridian//Bills//EN` / `X-WR-CALNAME`, then one `VEVENT` per occurrence: `UID:` = `` `${item.id}-${date}@meridian` ``, `DTSTAMP:`, `DTSTART;VALUE=DATE:` as `YYYYMMDD`, escaped `SUMMARY:` and `DESCRIPTION:` (`${category} · S$${amountSgd}`). Join with `\r\n`, fold every content line, terminate with `\r\n`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- cashflowInsights`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/services/cashflowInsights.ts src/services/__tests__/cashflowInsights.test.ts
git commit -m "feat(cashflow): add RFC-5545 .ics export with folding and escaping"
```

---

## Task 5: Register both card IDs in layout config

**Files:**
- Modify: `src/services/layoutConfig.ts` (`TAB_CARD_DEFINITIONS`, ~L32–60)
- Test: `src/services/__tests__/layoutConfig.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: card IDs `'overview-sankey'` (in `overview`) and `'recurring-calendar'` (in `recurring`) valid across `createDefaultLayoutConfig` and `sanitizeLayoutConfig`.

- [ ] **Step 1: Write the failing tests**

```ts
it('includes the new cards in default layout', () => {
  const cfg = createDefaultLayoutConfig();
  expect(cfg.cardOrder.overview).toContain('overview-sankey');
  expect(cfg.cardOrder.recurring).toContain('recurring-calendar');
  expect(cfg.hiddenCards.overview).not.toContain('overview-sankey');
});

it('appends new cards to a persisted pre-existing layout without dropping order', () => {
  const legacy = { ...createDefaultLayoutConfig(), cardOrder: { ...createDefaultLayoutConfig().cardOrder,
    overview: ['overview-summary', 'overview-allocation', 'overview-categories'] } };
  const out = sanitizeLayoutConfig(JSON.parse(JSON.stringify(legacy)));
  expect(out.cardOrder.overview).toContain('overview-sankey');
  expect(out.cardOrder.overview.slice(0, 3)).toEqual(['overview-summary', 'overview-allocation', 'overview-categories']);
});

it('never allows hiding every card on a tab', () => {
  const cfg = createDefaultLayoutConfig();
  const allIds = TAB_CARD_DEFINITIONS.overview.map(c => c.id);
  const out = sanitizeLayoutConfig({ ...cfg, hiddenCards: { ...cfg.hiddenCards, overview: allIds } });
  expect(out.hiddenCards.overview.length).toBeLessThan(allIds.length);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- layoutConfig`
Expected: FAIL — `'overview-sankey'` not found in defaults.

- [ ] **Step 3: Add the two entries**

`{ id: 'overview-sankey', label: 'Cashflow Sankey' }` after `overview-allocation`; `{ id: 'recurring-calendar', label: '30/60/90-Day Bill Calendar' }` after `recurring-summary`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- layoutConfig && npm run typecheck`
Expected: PASS, `0` errors.

- [ ] **Step 5: Commit**

```bash
git add src/services/layoutConfig.ts src/services/__tests__/layoutConfig.test.ts
git commit -m "feat(layout): register sankey and bill-calendar cards"
```

---

## Task 6: `<CashflowSankeyCard />`

**Files:**
- Create: `src/components/CashflowSankeyCard.tsx`
- Create: `src/components/__tests__/CashflowSankeyCard.test.tsx`
- Modify: `src/components/OverviewTab.tsx` (~L431 dispatch chain)
- Modify: `src/styles/wealth.css`

**Interfaces:**
- Consumes: `buildCashflowSankeyData`, `MonthlySummary`, `useFinance()` for `activeMonth`/Stealth Mode.
- Produces: `export function CashflowSankeyCard({ monthlySummary }: { monthlySummary: MonthlySummary }): JSX.Element`, rendering a `<section id="card-overview-sankey">` containing `#sankey-focus-readout`.

- [ ] **Step 1: Write the failing render tests**

```tsx
it('renders an empty-state message for a zero-income month', () => {
  render(<CashflowSankeyCard monthlySummary={{ totalIncomeSgd: 0, buckets: [] } as unknown as MonthlySummary} />);
  expect(screen.getByText(/No income recorded for this month/i)).toBeInTheDocument();
  expect(document.querySelector('#card-overview-sankey')).toBeInTheDocument();
});

it('renders one band path per bucket and shows remaining', () => {
  render(<CashflowSankeyCard monthlySummary={summaryWithThreeBuckets} />);
  expect(document.querySelectorAll('[data-sankey-band]')).toHaveLength(3);
  expect(document.querySelector('#sankey-focus-readout')?.textContent).toContain('S$1,430.00');
});

it('marks overspend remaining distinctly', () => {
  render(<CashflowSankeyCard monthlySummary={overspentSummary} />);
  expect(document.querySelector('[data-sankey-overspend="true"]')).toBeInTheDocument();
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- CashflowSankeyCard`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the card**

Fixed `viewBox` (e.g. `0 0 640 260`), three stacked band `<path>`s scaled by `shareOfIncome`, each marked `data-sankey-band={bucket}`. Emerald `#00C896` (dark) / `#047857` (light) for positive, Coral `#F43F5E` / `#BE123C` for overspend remaining, Sky `#38BDF8` for the income node. Wrap amounts in the existing stealth-blur class. Early-return the empty state when `hasIncome` is false.

- [ ] **Step 4: Wire into `OverviewTab.tsx`**

Add a branch in the `orderedCards.map` chain: `if (cardId === 'overview-sankey') return <CashflowSankeyCard key={cardId} monthlySummary={monthlySummary} />;`

- [ ] **Step 5: Run tests and gate**

Run: `npm test && npm run typecheck && npm run lint`
Expected: all pass, `0` warnings.

- [ ] **Step 6: Commit**

```bash
git add src/components/CashflowSankeyCard.tsx src/components/__tests__/CashflowSankeyCard.test.tsx src/components/OverviewTab.tsx src/styles/wealth.css
git commit -m "feat(overview): add cashflow sankey card"
```

---

## Task 7: `<RecurringCalendarCard />`

**Files:**
- Create: `src/components/RecurringCalendarCard.tsx`
- Create: `src/components/__tests__/RecurringCalendarCard.test.tsx`
- Modify: `src/components/RecurringTab.tsx`
- Modify: `src/styles/wealth.css`

**Interfaces:**
- Consumes: `buildCashflowForecast`, `exportRecurringToIcs`, `computeNetWorth(accounts, portfolioValueSgd).cashAndSavingsSgd`, `useFinance()` for `data.accounts` and `data.recurring`.
- Produces: `export function RecurringCalendarCard(props: { openingBalanceSgd: number }): JSX.Element` rendering `<section id="card-recurring-calendar">` with the `30d`/`60d`/`90d` toggle, `#input-forecast-threshold` (default `0`), `#forecast-balance-svg`, and `#btn-export-recurring-ics`.

- [ ] **Step 1: Write the failing render tests**

```tsx
it('renders the forecast svg and defaults the threshold to 0', () => {
  render(<RecurringCalendarCard openingBalanceSgd={3000} />);
  expect(document.querySelector('#forecast-balance-svg')).toBeInTheDocument();
  expect((document.querySelector('#input-forecast-threshold') as HTMLInputElement).value).toBe('0');
});

it('switches horizon between 30d, 60d, 90d', async () => {
  render(<RecurringCalendarCard openingBalanceSgd={3000} />);
  await user.click(screen.getByRole('button', { name: '90d' }));
  expect(screen.getByRole('button', { name: '90d' })).toHaveAttribute('aria-pressed', 'true');
});

it('offers an .ics download whose body is a VCALENDAR', async () => {
  const createObjectURL = vi.fn(() => 'blob:mock');
  vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL: vi.fn() });
  render(<RecurringCalendarCard openingBalanceSgd={3000} />);
  await user.click(document.querySelector('#btn-export-recurring-ics') as HTMLElement);
  const blob = createObjectURL.mock.calls[0][0] as Blob;
  expect(await blob.text()).toMatch(/^BEGIN:VCALENDAR/);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- RecurringCalendarCard`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the card**

`useState<ForecastHorizonDays>(30)` and `useState(0)` for threshold. `useMemo` over `buildCashflowForecast({ openingBalanceSgd, recurring: data.recurring, horizonDays, thresholdSgd: threshold })`. Render a polyline of `days[].balanceSgd` in `#forecast-balance-svg`, a daily list of days with `outflowSgd > 0`, and a breach banner when `firstBreachDate` is non-null. The export button builds the ICS string, wraps it in `new Blob([ics], { type: 'text/calendar' })`, and triggers an `<a download={`meridian-bills-${referenceDate}.ics`}>`.

- [ ] **Step 4: Wire into `RecurringTab.tsx`**

Compute `openingBalanceSgd` once via `useMemo(() => computeNetWorth(data.accounts, portfolioValueSgd).cashAndSavingsSgd, [...])`. If `portfolioValueSgd` is not readily available in `RecurringTab`, pass `0` — investments are excluded from liquid cash by design (spec §7.1) — and note it in the commit.

- [ ] **Step 5: Run tests and gate**

Run: `npm test && npm run typecheck && npm run lint`
Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add src/components/RecurringCalendarCard.tsx src/components/__tests__/RecurringCalendarCard.test.tsx src/components/RecurringTab.tsx src/styles/wealth.css
git commit -m "feat(recurring): add 30/60/90-day bill calendar with .ics export"
```

---

## Task 8: Checkpoint — full gate, E2E, screenshots, docs

**Files:**
- Modify: `e2e/run_qa.py` (append scenarios)
- Modify: `docs/EXECUTION_LOG.md`
- Modify: `docs/ROADMAP.md`

This is the **only** task that runs Playwright. Follow `.agents/skills/meridian-qa-verify/SKILL.md`.

- [ ] **Step 1: Run the full milestone gate**

Run: `npm run typecheck && npm run lint && npm test && npm run build && npm run security:check -- --strict`
Expected: `0` errors, `0` warnings, all tests pass, clean `dist/`, security exit `0`.

- [ ] **Step 2: PII audit**

Run the three `rg` greps from `meridian-qa-verify` §2.
Expected: `IBKR_ID_CLEAN`, `CARD_CLEAN`, no real Sheet IDs.

- [ ] **Step 3: Append the three E2E scenarios**

`#card-overview-sankey` renders with 3 `[data-sankey-band]` and survives a month-picker change; `#card-recurring-calendar` toggles `30d`/`60d`/`90d` and re-renders `#forecast-balance-svg`; `#btn-export-recurring-ics` produces a download whose suggested filename ends `.ics` and whose content starts `BEGIN:VCALENDAR` and contains `BEGIN:VEVENT`.

- [ ] **Step 4: Run Playwright**

```bash
npx vite preview --host 127.0.0.1 --port 4173 --strictPort &
python3 -u e2e/run_qa.py
```
Expected: all scenarios pass across `390×844`, `820×1180`, `1440×900`, `0` console errors, `0` horizontal overflow. Stop the preview server and confirm port 4173 is released.

- [ ] **Step 5: Capture and inspect screenshots**

Retake `390×844` Dark and Light for Overview (`2-overview.png`) and Recurring (`4-recurring.png`). **Inspect them by eye** — the agent views each image and records what it saw in the log. This is an inspected artifact, not an automated assertion (spec §7.4).

- [ ] **Step 6: Update logs and commit**

Append a `Track F1b/F1c` section to `docs/EXECUTION_LOG.md` with exact command output; flip the F1b/F1c checkboxes in `docs/ROADMAP.md` and `docs/EXECUTION_PLAN.md`.

```bash
git add e2e/run_qa.py docs/ docs/screenshots/
git commit -m "test(F1b/F1c): e2e scenarios, screenshots and execution log"
```

- [ ] **Step 7: Push, watch CI, propose the Notion checkpoint**

Push the branch, watch `curl -s https://api.github.com/repos/iazni-sg/meridian-budget-pwa/actions/runs?branch=<branch>` until all three workflows are green, then **propose** (do not write) a checkpoint update to the canonical `Memories` Meridian row.

---

## Self-Review

**Spec coverage:** §7.1's three exports → Tasks 2, 3, 4. Two cards → Tasks 6, 7. Layout registration + migration test → Task 5. Occurrence reuse (spec's "extract the expansion as a module-private helper") → Task 1. Verification tiering → per-edit gates in every task, Playwright isolated to Task 8. Screenshot-inspection policy → Task 8 Step 5. Docs layering → Task 8 Steps 6–7. F0 deferral needs no task (out of scope by design).

**Step scan:** every step names a command with an expected result or a test with exact assertions. No step says "handle edge cases" or "add validation".

**Type consistency:** `SankeyBand`, `CashflowSankeyData`, `ForecastDay`, `CashflowForecastResult`, `BuildCashflowForecastInput`, `ExportRecurringToIcsInput` are each defined once in the Interfaces block that produces them and referenced by name thereafter. `expandOccurrences` is defined in Task 1 and consumed by Tasks 3 and 4 with the same signature.

**Review Focus:** all five items are pinned — #1 and #2 in Task 2 tests, #3 in Task 3, #4 in Task 4, #5 in Task 3.

**Proportion:** the plan is ~1.5× the spec it implements, with code confined to test bodies and interface declarations. Function bodies are described, not written, except where the signature and tests leave a choice (`buildCashflowSankeyData`'s empty-state return, `exportRecurringToIcs`'s line assembly).
