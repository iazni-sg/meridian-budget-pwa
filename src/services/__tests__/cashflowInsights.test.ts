import { describe, expect, it } from 'vitest';
import { computeMonthlySummary } from '../../utils/calculations';
import type {
  BudgetCategory,
  MonthlySummary,
  RecurringItem,
  Transaction,
} from '../../types/finance';
import { createStarterSingaporeData } from '../demoData';
import {
  buildCashflowForecast,
  buildCashflowSankeyData,
  computeSafeToSpend,
  exportRecurringToIcs,
} from '../cashflowInsights';

describe('cashflowInsights.computeSafeToSpend', () => {
  it('computes active-month Safe-to-Spend for demo data including overdue-in-month bills and daily allowance', () => {
    const demo = createStarterSingaporeData();
    const monthlySummary = computeMonthlySummary(demo.transactions, demo.budgets, '2026-12');

    const result = computeSafeToSpend({
      yearMonth: '2026-12',
      monthlySummary,
      transactions: demo.transactions,
      recurring: demo.recurring,
      referenceDate: '2026-12-18',
    });

    expect(result.yearMonth).toBe('2026-12');
    expect(result.monthPeriod).toBe('current');
    expect(result.unallocatedCashflowSgd).toBeCloseTo(2311.7, 2);
    expect(result.unpaidBillsSgd).toBeCloseTo(441.98, 2);
    expect(result.safeToSpendSgd).toBeCloseTo(1869.72, 2);
    expect(result.daysRemaining).toBe(14);
    expect(result.dailyAllowanceSgd).toBeCloseTo(133.55, 2);
    expect(result.status).toBe('comfortable');

    expect(result.unpaidBills).toEqual([
      {
        recurringId: 'rec-circles',
        name: 'Circles.Life Mobile',
        category: 'Utilities & Telco',
        type: 'Expense',
        amountSgd: 18,
        dueDate: '2026-12-15',
        overdue: true,
      },
      {
        recurringId: 'rec-icloud',
        name: 'iCloud+ 200GB',
        category: 'Subscriptions',
        type: 'Expense',
        amountSgd: 3.98,
        dueDate: '2026-12-20',
        overdue: false,
      },
      {
        recurringId: 'rec-moto-ins',
        name: 'Motorcycle Insurance',
        category: 'Motorcycle Servicing & Repair',
        type: 'Expense',
        amountSgd: 420,
        dueDate: '2026-12-28',
        overdue: false,
      },
    ]);
  });

  it('deducts unpaid Recurring Savings commitments due in the active month', () => {
    const budgets: BudgetCategory[] = [
      { id: 'b-etf', category: 'ETF Investing', bucket: 'Savings', monthlyLimitSgd: 1000 },
    ];
    const txns: Transaction[] = [
      { id: 't-inc', date: '2026-12-01', type: 'Income', category: 'Salary', amountSgd: 4000, note: 'Pay' },
      { id: 't-exp', date: '2026-12-05', type: 'Expense', category: 'Food', amountSgd: 500, note: 'Meals' },
    ];
    const recurring: RecurringItem[] = [
      {
        id: 'rec-dca',
        name: 'Monthly VWRA DCA',
        category: 'ETF Investing',
        type: 'Savings',
        amountSgd: 1000,
        frequency: 'Monthly',
        nextDueDate: '2026-12-25',
        active: true,
      },
    ];
    const summary = computeMonthlySummary(txns, budgets, '2026-12');
    const result = computeSafeToSpend({
      yearMonth: '2026-12',
      monthlySummary: summary,
      transactions: txns,
      recurring,
      referenceDate: '2026-12-18',
    });

    expect(result.unpaidBillsSgd).toBe(1000);
    expect(result.safeToSpendSgd).toBe(2500);
    expect(result.unpaidBills).toHaveLength(1);
    expect(result.unpaidBills[0]?.type).toBe('Savings');
  });

  it('excludes already-paid recurring items matched by recurringId or unlinked fallback without double-counting', () => {
    const budgets: BudgetCategory[] = [];
    const txns: Transaction[] = [
      { id: 't-inc', date: '2026-12-01', type: 'Income', category: 'Salary', amountSgd: 5000, note: 'Salary' },
      {
        id: 't-rent',
        date: '2026-12-01',
        type: 'Expense',
        category: 'HDB / Rent',
        amountSgd: 1800,
        note: 'Rent',
        recurringId: 'rec-rent',
      },
      {
        id: 't-fiber',
        date: '2026-12-10',
        type: 'Expense',
        category: 'Utilities & Telco',
        amountSgd: 39.9,
        note: 'GIRO Fiber Broadband Dec',
      },
      // Transfer/Excluded should NOT count as paid
      {
        id: 't-excl',
        date: '2026-12-12',
        type: 'Expense',
        category: 'Subscriptions',
        amountSgd: 15,
        note: 'Gym Pass',
        entryStatus: 'Excluded',
      },
    ];
    const recurring: RecurringItem[] = [
      {
        id: 'rec-rent',
        name: 'HDB / Rent',
        category: 'HDB / Rent',
        type: 'Expense',
        amountSgd: 1800,
        frequency: 'Monthly',
        nextDueDate: '2026-12-01', // Not yet advanced
        active: true,
      },
      {
        id: 'rec-fiber',
        name: 'Fiber Broadband',
        category: 'Utilities & Telco',
        type: 'Expense',
        amountSgd: 39.9,
        frequency: 'Monthly',
        nextDueDate: '2026-12-10', // Unlinked fallback match in note
        active: true,
      },
      {
        id: 'rec-gym',
        name: 'Gym Pass',
        category: 'Subscriptions',
        type: 'Expense',
        amountSgd: 15,
        frequency: 'Monthly',
        nextDueDate: '2026-12-22',
        active: true,
      },
    ];
    const summary = computeMonthlySummary(txns, budgets, '2026-12');
    const result = computeSafeToSpend({
      yearMonth: '2026-12',
      monthlySummary: summary,
      transactions: txns,
      recurring,
      referenceDate: '2026-12-18',
    });

    expect(result.unpaidBills.map((b) => b.recurringId)).toEqual(['rec-gym']);
    expect(result.unpaidBillsSgd).toBe(15);
    expect(result.safeToSpendSgd).toBeCloseTo(5000 - 1800 - 39.9 - 15, 2);
  });

  it('projects multi-occurrence Weekly recurring bills and handles paid vs prior-cycle transactions', () => {
    const budgets: BudgetCategory[] = [];
    const txns: Transaction[] = [
      { id: 't-inc', date: '2026-12-01', type: 'Income', category: 'Salary', amountSgd: 4000, note: 'Pay' },
      {
        id: 't-w1',
        date: '2026-12-17',
        type: 'Expense',
        category: 'Groceries',
        amountSgd: 100,
        note: 'Weekly Box',
        recurringId: 'rec-weekly',
      },
    ];
    const recurring: RecurringItem[] = [
      {
        id: 'rec-weekly',
        name: 'Weekly Box',
        category: 'Groceries',
        type: 'Expense',
        amountSgd: 100,
        frequency: 'Weekly',
        nextDueDate: '2026-12-17',
        active: true,
      },
    ];
    const summary = computeMonthlySummary(txns, budgets, '2026-12');
    const result = computeSafeToSpend({
      yearMonth: '2026-12',
      monthlySummary: summary,
      transactions: txns,
      recurring,
      referenceDate: '2026-12-18',
    });

    // 2026-12-17 (paid), 2026-12-24, 2026-12-31 => 2 remaining
    expect(result.unpaidBills.map((b) => b.dueDate)).toEqual(['2026-12-24', '2026-12-31']);
    expect(result.unpaidBillsSgd).toBe(200);

    // If the logged txn was from an earlier advanced week (2026-12-10), all 3 remain unpaid
    const txnsPrevWeek: Transaction[] = [
      { id: 't-inc', date: '2026-12-01', type: 'Income', category: 'Salary', amountSgd: 4000, note: 'Pay' },
      {
        id: 't-w0',
        date: '2026-12-10',
        type: 'Expense',
        category: 'Groceries',
        amountSgd: 100,
        note: 'Weekly Box',
        recurringId: 'rec-weekly',
      },
    ];
    const summaryPrevWeek = computeMonthlySummary(txnsPrevWeek, budgets, '2026-12');
    const resPrevWeek = computeSafeToSpend({
      yearMonth: '2026-12',
      monthlySummary: summaryPrevWeek,
      transactions: txnsPrevWeek,
      recurring,
      referenceDate: '2026-12-18',
    });
    expect(resPrevWeek.unpaidBills.map((b) => b.dueDate)).toEqual([
      '2026-12-17',
      '2026-12-24',
      '2026-12-31',
    ]);
    expect(resPrevWeek.unpaidBillsSgd).toBe(300);
  });

  it('computes tight, overspent, closed past month, future month, inactive skip, and last-day edge cases', () => {
    // 1. Tight status (<= 15% of income or < S$25/day)
    const tightTxns: Transaction[] = [
      { id: 't1', date: '2026-12-01', type: 'Income', category: 'Salary', amountSgd: 2000, note: 'Pay' },
      { id: 't2', date: '2026-12-05', type: 'Expense', category: 'Rent', amountSgd: 1750, note: 'Rent' },
    ];
    const tightRes = computeSafeToSpend({
      yearMonth: '2026-12',
      monthlySummary: computeMonthlySummary(tightTxns, [], '2026-12'),
      transactions: tightTxns,
      recurring: [
        {
          id: 'r-inactive',
          name: 'Paused Sub',
          category: 'Subscriptions',
          type: 'Expense',
          amountSgd: 999,
          frequency: 'Monthly',
          nextDueDate: '2026-12-25',
          active: false,
        },
      ],
      referenceDate: '2026-12-18',
    });
    expect(tightRes.status).toBe('tight');
    expect(tightRes.unpaidBillsSgd).toBe(0);
    expect(tightRes.safeToSpendSgd).toBe(250);
    expect(tightRes.dailyAllowanceSgd).toBeCloseTo(250 / 14, 2);

    // 2. Overspent status (safeToSpendSgd < 0 => dailyAllowanceSgd === 0)
    const overRes = computeSafeToSpend({
      yearMonth: '2026-12',
      monthlySummary: computeMonthlySummary(tightTxns, [], '2026-12'),
      transactions: tightTxns,
      recurring: [
        {
          id: 'r-big',
          name: 'Year-End Tax',
          category: 'Bills',
          type: 'Expense',
          amountSgd: 500,
          frequency: 'Yearly',
          nextDueDate: '2026-12-29',
          active: true,
        },
      ],
      referenceDate: '2026-12-31',
    });
    expect(overRes.daysRemaining).toBe(1);
    expect(overRes.safeToSpendSgd).toBe(-250);
    expect(overRes.dailyAllowanceSgd).toBe(0);
    expect(overRes.status).toBe('overspent');

    // 3. Past closed month
    const demo = createStarterSingaporeData();
    const pastRes = computeSafeToSpend({
      yearMonth: '2026-11',
      monthlySummary: computeMonthlySummary(demo.transactions, demo.budgets, '2026-11'),
      transactions: demo.transactions,
      recurring: demo.recurring,
      referenceDate: '2026-12-18',
    });
    expect(pastRes.monthPeriod).toBe('past');
    expect(pastRes.status).toBe('closed');
    expect(pastRes.daysRemaining).toBe(0);
    expect(pastRes.dailyAllowanceSgd).toBeNull();
    expect(pastRes.unpaidBills).toEqual([]);
    expect(pastRes.unpaidBillsSgd).toBe(0);
    expect(pastRes.safeToSpendSgd).toBeCloseTo(pastRes.unallocatedCashflowSgd, 2);

    // 4. Future month projection (2027-01)
    const futureRes = computeSafeToSpend({
      yearMonth: '2027-01',
      monthlySummary: computeMonthlySummary(demo.transactions, demo.budgets, '2027-01'),
      transactions: demo.transactions,
      recurring: demo.recurring,
      referenceDate: '2026-12-18',
    });
    expect(futureRes.monthPeriod).toBe('future');
    expect(futureRes.daysRemaining).toBe(31);
    expect(futureRes.unpaidBills.map((b) => b.recurringId)).toEqual([
      'rec-hdb',
      'rec-voo',
      'rec-circles',
      'rec-icloud',
    ]);
    expect(futureRes.unpaidBills.every((b) => !b.overdue)).toBe(true);
    expect(futureRes.unpaidBillsSgd).toBeCloseTo(2821.98, 2);
  });
});

describe('cashflowInsights.buildCashflowSankeyData', () => {
  it('uses ACTUAL bucket spend, not budgeted, and derives remaining', () => {
    const summary = {
      totalIncomeSgd: 6500,
      buckets: [
        { bucket: 'Needs', targetPct: 50, actualPctOfIncome: 41, budgetedSgd: 3250, actualSgd: 2665, remainingSgd: 585, status: 'ok' },
        { bucket: 'Wants', targetPct: 30, actualPctOfIncome: 22, budgetedSgd: 1950, actualSgd: 1430, remainingSgd: 520, status: 'ok' },
        { bucket: 'Savings', targetPct: 20, actualPctOfIncome: 15, budgetedSgd: 1300, actualSgd: 975, remainingSgd: 325, status: 'ok' },
      ],
    } as unknown as MonthlySummary;

    const result = buildCashflowSankeyData(summary);

    expect(result.bands.map((b) => b.actualSgd)).toEqual([2665, 1430, 975]);
    expect(result.remainingSgd).toBe(1430);
    expect(result.remainingIsOverspend).toBe(false);
    expect(result.hasIncome).toBe(true);
  });

  it('returns an explicit empty state for a zero-income month instead of NaN', () => {
    const result = buildCashflowSankeyData({
      totalIncomeSgd: 0,
      buckets: [],
    } as unknown as MonthlySummary);

    expect(result.hasIncome).toBe(false);
    expect(result.bands).toEqual([]);
    expect(Number.isNaN(result.remainingSgd)).toBe(false);
  });

  it('reports negative remaining as overspend rather than clamping it', () => {
    const result = buildCashflowSankeyData({
      totalIncomeSgd: 1000,
      buckets: [
        { bucket: 'Needs', targetPct: 50, actualPctOfIncome: 120, budgetedSgd: 500, actualSgd: 1200, remainingSgd: -700, status: 'over' },
      ],
    } as unknown as MonthlySummary);

    expect(result.remainingSgd).toBe(-200);
    expect(result.remainingIsOverspend).toBe(true);
  });
});

describe('cashflowInsights.buildCashflowForecast', () => {
  const rec = (over: Partial<RecurringItem>): RecurringItem => ({
    id: 'r1',
    name: 'Rent',
    category: 'Housing',
    amountSgd: 2000,
    frequency: 'Monthly',
    nextDueDate: '2026-12-25',
    active: true,
    type: 'Expense',
    ...over,
  });

  it('projects a monthly bill and reports the first threshold breach only', () => {
    const result = buildCashflowForecast({
      openingBalanceSgd: 3000,
      recurring: [rec({})],
      referenceDate: '2026-12-18',
      horizonDays: 30,
      thresholdSgd: 1500,
    });

    expect(result.firstBreachDate).toBe('2026-12-25');
    expect(result.minBalanceSgd).toBe(1000);
    expect(result.days).toHaveLength(30);
  });

  it('does not flag a breach when the balance lands exactly on the threshold', () => {
    const result = buildCashflowForecast({
      openingBalanceSgd: 3000,
      recurring: [rec({})],
      referenceDate: '2026-12-18',
      horizonDays: 30,
      thresholdSgd: 1000,
    });

    expect(result.minBalanceSgd).toBe(1000);
    expect(result.firstBreachDate).toBeNull();
  });

  it('skips recurring rows with zero, negative, or NaN amounts', () => {
    const result = buildCashflowForecast({
      openingBalanceSgd: 1000,
      recurring: [
        rec({ id: 'a', amountSgd: 0 }),
        rec({ id: 'b', amountSgd: -50 }),
        rec({ id: 'c', amountSgd: NaN }),
      ],
      referenceDate: '2026-12-18',
      horizonDays: 30,
    });

    expect(result.days.every((d) => Number.isFinite(d.balanceSgd))).toBe(true);
    expect(result.minBalanceSgd).toBe(1000);
  });

  it('expands Weekly bills across a 90-day window without drift or double-count', () => {
    const result = buildCashflowForecast({
      openingBalanceSgd: 1000,
      recurring: [
        rec({ amountSgd: 10, frequency: 'Weekly', nextDueDate: '2026-12-21' }),
      ],
      referenceDate: '2026-12-18',
      horizonDays: 90,
    });

    const outflows = result.days.filter((d) => d.outflowSgd > 0).length;
    expect(outflows).toBeGreaterThanOrEqual(12);
    expect(outflows).toBeLessThanOrEqual(14);
    expect(result.minBalanceSgd).toBe(1000 - outflows * 10);
  });

  it('includes Income recurring items as inflows', () => {
    const result = buildCashflowForecast({
      openingBalanceSgd: 0,
      recurring: [
        rec({ amountSgd: 500, type: 'Income', nextDueDate: '2026-12-20' }),
      ],
      referenceDate: '2026-12-18',
      horizonDays: 30,
    });

    expect(result.days.find((d) => d.date === '2026-12-20')?.inflowSgd).toBe(500);
  });

  it('trims due dates and clamps extreme horizons from direct callers', () => {
    const result = buildCashflowForecast({
      openingBalanceSgd: 1000,
      recurring: [rec({ amountSgd: 10, nextDueDate: ' 2026-12-20 ' })],
      referenceDate: '2026-12-18',
      horizonDays: 1_000_000 as unknown as 30,
    });

    expect(result.horizonDays).toBe(366);
    expect(result.days).toHaveLength(366);
    expect(result.days.find((d) => d.date === '2026-12-20')?.outflowSgd).toBe(10);
  });

  it('preserves month-end anchors across shorter months instead of drifting', () => {
    const result = buildCashflowForecast({
      openingBalanceSgd: 10000,
      recurring: [
        rec({ amountSgd: 100, frequency: 'Monthly', nextDueDate: '2027-01-31' }),
      ],
      referenceDate: '2027-01-01',
      horizonDays: 90,
    });

    expect(
      result.days.filter((d) => d.outflowSgd > 0).map((d) => d.date),
    ).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
  });

  it('reports the minimum from actual daily balances, not the pre-day-0 opening', () => {
    const result = buildCashflowForecast({
      openingBalanceSgd: 500,
      recurring: [
        rec({ id: 'salary', type: 'Income', amountSgd: 6500, nextDueDate: '2026-12-18' }),
        rec({ id: 'bill', amountSgd: 1800, nextDueDate: '2026-12-28' }),
      ],
      referenceDate: '2026-12-18',
      horizonDays: 30,
      thresholdSgd: 1000,
    });

    expect(result.days[0].balanceSgd).toBe(7000);
    expect(result.minBalanceSgd).toBe(5200);
    expect(result.minBalanceDate).toBe('2026-12-28');
    expect(result.firstBreachDate).toBeNull();
  });

  it('ignores impossible calendar dates instead of silently dropping or mis-matching them', () => {
    const result = buildCashflowForecast({
      openingBalanceSgd: 1000,
      recurring: [rec({ amountSgd: 50, nextDueDate: '2026-02-30' })],
      referenceDate: '2026-01-01',
      horizonDays: 90,
    });

    expect(result.days.every((d) => d.outflowSgd === 0)).toBe(true);
  });
});

describe('cashflowInsights.exportRecurringToIcs', () => {
  const bill = (over: Partial<RecurringItem> = {}): RecurringItem => ({
    id: 'r1',
    name: 'Rent',
    category: 'Housing',
    amountSgd: 2000,
    frequency: 'Monthly',
    nextDueDate: '2026-12-25',
    active: true,
    type: 'Expense',
    ...over,
  });

  it('emits a well-formed VCALENDAR with one VEVENT per occurrence', () => {
    const ics = exportRecurringToIcs({
      recurring: [bill()],
      referenceDate: '2026-12-18',
      horizonDays: 90,
      dtStampUtc: '2026-12-18T00:00:00Z',
    });

    expect(ics.startsWith('BEGIN:VCALENDAR')).toBe(true);
    expect(ics).toContain('END:VCALENDAR');
    expect(ics).toContain('DTSTAMP:20261218T000000Z');
    expect((ics.match(/BEGIN:VEVENT/g) ?? []).length).toBe(3);
  });

  it('escapes ICS-reserved characters and does NOT apply the Sheet formula guard', () => {
    const ics = exportRecurringToIcs({
      recurring: [bill({ name: 'A; B, C\\D' })],
      referenceDate: '2026-12-18',
      horizonDays: 30,
      dtStampUtc: '2026-12-18T00:00:00Z',
    });

    expect(ics).toContain('SUMMARY:A\\; B\\, C\\\\D');
    expect(ics).not.toContain("SUMMARY:'");
  });

  it('folds lines at 75 octets', () => {
    const ics = exportRecurringToIcs({
      recurring: [bill({ name: 'X'.repeat(200) })],
      referenceDate: '2026-12-18',
      horizonDays: 30,
      dtStampUtc: '2026-12-18T00:00:00Z',
    });

    const lines = ics.split('\r\n');
    const summaryLine = lines.filter((l) => l.startsWith('SUMMARY:'))[0];
    expect(summaryLine.length).toBeLessThanOrEqual(75);
    expect(lines.some((l) => l.startsWith(' '))).toBe(true);
  });

  it('cannot be injected through recurring ids, names, or dtStampUtc', () => {
    const ics = exportRecurringToIcs({
      recurring: [
        bill({
          id: 'r1\r\nURL:https://evil.example\r\nATTENDEE:mailto:x@y',
          name: 'Rent\u0000\u2028Due',
        }),
      ],
      referenceDate: '2026-12-18',
      horizonDays: 30,
      dtStampUtc: '2026-12-18T00:00:00Z\r\nURL:https://evil.example',
    });

    expect(ics).toMatch(/DTSTAMP:\d{8}T\d{6}Z/);
    expect(ics).not.toContain('DTSTAMP:2026-12-18T00:00:00Z');
    expect(ics).not.toContain('URL:https://evil.example');
    expect(ics).not.toContain('ATTENDEE:');
    expect(ics).not.toContain('\u0000');
    expect(ics).not.toContain('\u2028');
    expect((ics.match(/BEGIN:VEVENT/g) ?? []).length).toBe(1);
    expect(
      ics.split('\r\n').every((line) => !line.includes('\r') && !line.includes('\n')),
    ).toBe(true);
  });

  it('keeps uid tokens RFC-safe and normalizes dtStampUtc to compact UTC', () => {
    const ics = exportRecurringToIcs({
      recurring: [bill({ id: 'r1\r\nURL:https://evil.example' })],
      referenceDate: '2026-12-18',
      horizonDays: 30,
      dtStampUtc: '2026-12-18T00:00:00Z',
    });

    expect(ics).toContain('DTSTAMP:20261218T000000Z');
    expect(ics).not.toContain('\r\nURL:');
    expect(ics).toMatch(/UID:[A-Za-z0-9._@-]+@meridian/);
  });

  it('emits a compact UTC DTSTAMP by default and trims due-date whitespace', () => {
    const ics = exportRecurringToIcs({
      recurring: [bill({ nextDueDate: ' 2026-12-25 ' })],
      referenceDate: '2026-12-18',
      horizonDays: 30,
    });

    expect(ics).toMatch(/^DTSTAMP:\d{8}T\d{6}Z$/m);
    expect(ics).toContain('DTSTART;VALUE=DATE:20261225');
  });

  it('keeps month-end anchor when exporting consecutive months', () => {
    const ics = exportRecurringToIcs({
      recurring: [bill({ nextDueDate: '2027-01-31' })],
      referenceDate: '2027-01-01',
      horizonDays: 90,
      dtStampUtc: '2026-12-18T00:00:00Z',
    });

    expect(ics).toContain('DTSTART;VALUE=DATE:20270131');
    expect(ics).toContain('DTSTART;VALUE=DATE:20270228');
    expect(ics).toContain('DTSTART;VALUE=DATE:20270331');
    expect(ics).not.toContain('DTSTART;VALUE=DATE:20270328');
  });

  it('emits no VEVENT for an impossible calendar date', () => {
    const ics = exportRecurringToIcs({
      recurring: [bill({ nextDueDate: '2026-02-30' })],
      referenceDate: '2026-01-01',
      horizonDays: 90,
      dtStampUtc: '2026-12-18T00:00:00Z',
    });

    expect(ics).not.toContain('BEGIN:VEVENT');
    expect(ics).not.toContain('DTSTART');
  });

  it('strips Sheet formula-guard leading apostrophes before RFC-5545 escaping', () => {
    const ics = exportRecurringToIcs({
      recurring: [bill({ name: "'=PayNow Rent", category: "'+Housing" })],
      referenceDate: '2026-12-18',
      horizonDays: 30,
      dtStampUtc: '2026-12-18T00:00:00Z',
    });

    expect(ics).toContain('SUMMARY:=PayNow Rent');
    expect(ics).toContain('DESCRIPTION:+Housing · -S$2000.00');
  });
});

describe('cashflowInsights regression fixes', () => {
  it('computeSafeToSpend accepts trimmed valid ISO dates and ignores impossible calendar dates', () => {
    const txns: Transaction[] = [
      { id: 't1', date: '2026-12-01', type: 'Income', category: 'Salary', amountSgd: 3000, note: 'Pay' },
    ];
    const recurring: RecurringItem[] = [
      {
        id: 'r-trim',
        name: 'Trimmed Bill',
        category: 'Bills',
        type: 'Expense',
        amountSgd: 100,
        frequency: 'Monthly',
        nextDueDate: ' 2026-12-22 ',
        active: true,
      },
      {
        id: 'r-bad',
        name: 'Impossible Bill',
        category: 'Bills',
        type: 'Expense',
        amountSgd: 999,
        frequency: 'Monthly',
        nextDueDate: '2026-02-30',
        active: true,
      },
    ];
    const result = computeSafeToSpend({
      yearMonth: '2026-12',
      monthlySummary: computeMonthlySummary(txns, [], '2026-12'),
      transactions: txns,
      recurring,
      referenceDate: '2026-12-18',
    });

    expect(result.unpaidBills.map((b) => b.recurringId)).toEqual(['r-trim']);
    expect(result.unpaidBillsSgd).toBe(100);
  });

  it('buildCashflowForecast attaches recurring item events to each scheduled day', () => {
    const result = buildCashflowForecast({
      openingBalanceSgd: 2000,
      recurring: [
        {
          id: 'r-a',
          name: 'Fiber Plan',
          category: 'Utilities',
          type: 'Expense',
          amountSgd: 40,
          frequency: 'Monthly',
          nextDueDate: '2026-12-20',
          active: true,
        },
        {
          id: 'r-b',
          name: 'Mobile',
          category: 'Utilities',
          type: 'Expense',
          amountSgd: 18,
          frequency: 'Monthly',
          nextDueDate: '2026-12-20',
          active: true,
        },
      ],
      referenceDate: '2026-12-18',
      horizonDays: 30,
    });

    const day20 = result.days.find((d) => d.date === '2026-12-20');
    expect(day20?.outflowSgd).toBe(58);
    expect(day20?.events).toEqual([
      { recurringId: 'r-a', name: 'Fiber Plan', type: 'Expense', amountSgd: 40 },
      { recurringId: 'r-b', name: 'Mobile', type: 'Expense', amountSgd: 18 },
    ]);
  });
});
