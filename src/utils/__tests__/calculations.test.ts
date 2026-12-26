import { describe, expect, it } from 'vitest';
import type {
  AccountItem,
  BudgetCategory,
  Holding,
  InvestmentTxn,
  RecurringItem,
  Transaction,
} from '../../types/finance';
import {
  advanceRecurringDate,
  computeHoldingsFromLedger,
  computeMonthlyRecurringSummary,
  computeMonthlyRecurringTotal,
  computeMonthlySummary,
  computeNetWorth,
  deriveInitialActiveMonth,
  formatCurrency,
  formatMonthLabel,
  getCurrentYearMonth,
  getMonthTransactions,
  shiftYearMonth,
} from '../calculations';
import {
  computeNetWorthDeltas,
  computeNetWorthSegments,
  upsertDailyNetWorthSnapshot,
} from '../../services/netWorthHistory';

describe('date and month helpers', () => {
  it('returns current year-month in YYYY-MM format', () => {
    expect(getCurrentYearMonth()).toMatch(/^\d{4}-\d{2}$/);
  });

  it('shifts year-month cleanly across year boundaries', () => {
    expect(shiftYearMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftYearMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftYearMonth('2026-03', -14)).toBe('2025-01');
    expect(shiftYearMonth('2026-06', 0)).toBe('2026-06');
  });

  it('formats YYYY-MM into readable Month Year label', () => {
    expect(formatMonthLabel('2026-12')).toBe('December 2026');
    expect(formatMonthLabel('2024-02')).toBe('February 2024');
  });

  it('filters transactions by month and sorts newest date first', () => {
    const txns: Transaction[] = [
      { id: '1', date: '2026-11-28', type: 'Expense', category: 'Food', amountSgd: 18, note: 'Nov' },
      { id: '2', date: '2026-12-03', type: 'Expense', category: 'Food', amountSgd: 12, note: 'Early' },
      { id: '3', date: '2026-12-20', type: 'Income', category: 'Salary', amountSgd: 7500, note: 'Pay' },
      { id: '4', date: '2026-12-11', type: 'Expense', category: 'Transport', amountSgd: 25, note: 'MRT' },
    ];

    const decTxns = getMonthTransactions(txns, '2026-12');
    expect(decTxns.map((t) => t.id)).toEqual(['3', '4', '2']);
  });
});

describe('computeMonthlySummary — 50/30/20 bucket math and split transactions', () => {
  const budgets: BudgetCategory[] = [
    { id: 'b-housing', category: 'Housing', bucket: 'Needs', monthlyLimitSgd: 2200 },
    { id: 'b-groceries', category: 'Groceries', bucket: 'Needs', monthlyLimitSgd: 800 },
    { id: 'b-dining', category: 'Dining Out', bucket: 'Wants', monthlyLimitSgd: 900 },
    { id: 'b-travel', category: 'Travel', bucket: 'Wants', monthlyLimitSgd: 600 },
    { id: 'b-etf', category: 'ETF Savings', bucket: 'Savings', monthlyLimitSgd: 1200 },
  ];

  it('calculates income, expenses, savings, net cashflow, and 50/30/20 buckets accurately', () => {
    const txns: Transaction[] = [
      { id: 't1', date: '2026-12-01', type: 'Income', category: 'Salary', amountSgd: 6000, note: 'Monthly pay' },
      { id: 't2', date: '2026-12-02', type: 'Expense', category: 'Housing', amountSgd: 2000, note: 'Rent' },
      { id: 't3', date: '2026-12-05', type: 'Expense', category: 'Groceries', amountSgd: 700, note: 'NTUC' },
      { id: 't4', date: '2026-12-08', type: 'Expense', category: 'Dining Out', amountSgd: 850, note: 'Dinners' },
      { id: 't5', date: '2026-12-10', type: 'Savings', category: 'ETF Savings', amountSgd: 1000, note: 'DCA' },
      { id: 't6', date: '2026-12-11', type: 'Savings', category: 'Emergency Fund', amountSgd: 200, note: 'Uncategorized savings' },
      { id: 't7', date: '2026-11-29', type: 'Expense', category: 'Housing', amountSgd: 2000, note: 'Prev month' },
    ];

    const summary = computeMonthlySummary(txns, budgets, '2026-12');

    expect(summary.totalIncomeSgd).toBe(6000);
    expect(summary.totalExpensesSgd).toBe(3550);
    expect(summary.totalSavingsSgd).toBe(1200);
    expect(summary.netCashflowSgd).toBe(1250);
    expect(summary.savingsRatePct).toBeCloseTo(20, 5);

    const needs = summary.buckets.find((b) => b.bucket === 'Needs')!;
    expect(needs.targetPct).toBe(50);
    expect(needs.budgetedSgd).toBe(3000);
    expect(needs.actualSgd).toBe(2700);
    expect(needs.remainingSgd).toBe(300);
    expect(needs.actualPctOfIncome).toBeCloseTo(45, 5);
    expect(needs.status).toBe('warn'); // 2700 / 3000 = 90% >= 85%

    const wants = summary.buckets.find((b) => b.bucket === 'Wants')!;
    expect(wants.targetPct).toBe(30);
    expect(wants.budgetedSgd).toBe(1500);
    expect(wants.actualSgd).toBe(850);
    expect(wants.status).toBe('ok');

    const savings = summary.buckets.find((b) => b.bucket === 'Savings')!;
    expect(savings.targetPct).toBe(20);
    expect(savings.budgetedSgd).toBe(1200);
    expect(savings.status).toBe('warn'); // 1200 / 1200 = 100% >= 85%
  });

  it('marks Savings bucket as warn at 100% of budgeted limit and ok when under 85%', () => {
    const txns: Transaction[] = [
      { id: 't1', date: '2026-12-01', type: 'Income', category: 'Salary', amountSgd: 6000, note: 'Pay' },
      { id: 't2', date: '2026-12-10', type: 'Savings', category: 'ETF Savings', amountSgd: 1200, note: 'DCA' },
    ];
    const summary = computeMonthlySummary(txns, budgets, '2026-12');
    const savings = summary.buckets.find((b) => b.bucket === 'Savings')!;
    expect(savings.actualSgd).toBe(1200);
    expect(savings.status).toBe('warn');

    const txnsLow: Transaction[] = [
      { id: 't1', date: '2026-12-01', type: 'Income', category: 'Salary', amountSgd: 6000, note: 'Pay' },
      { id: 't2', date: '2026-12-10', type: 'Savings', category: 'ETF Savings', amountSgd: 900, note: 'DCA' },
    ];
    const summaryLow = computeMonthlySummary(txnsLow, budgets, '2026-12');
    expect(summaryLow.buckets.find((b) => b.bucket === 'Savings')!.status).toBe('ok');
  });

  it('marks Needs/Wants over when actualPctOfIncome exceeds targetPct + 3 even if under dollar budget', () => {
    const bigBudgets: BudgetCategory[] = [
      { id: 'b-dining', category: 'Dining Out', bucket: 'Wants', monthlyLimitSgd: 5000 },
    ];
    const txns: Transaction[] = [
      { id: 't1', date: '2026-12-01', type: 'Income', category: 'Salary', amountSgd: 1000, note: 'Small income' },
      { id: 't2', date: '2026-12-02', type: 'Expense', category: 'Dining Out', amountSgd: 340, note: '34% of income > 30+3%' },
    ];
    const summary = computeMonthlySummary(txns, bigBudgets, '2026-12');
    const wants = summary.buckets.find((b) => b.bucket === 'Wants')!;
    expect(wants.actualPctOfIncome).toBeCloseTo(34, 5);
    expect(wants.status).toBe('over');
  });

  it('sums split transactions cleanly across multiple categories and sorts categories by bucket', () => {
    const txns: Transaction[] = [
      { id: 's1', date: '2026-12-12', type: 'Expense', category: 'Groceries', amountSgd: 82.4, note: 'FairPrice (1/2)', splitGroupId: 'grp-1' },
      { id: 's2', date: '2026-12-12', type: 'Expense', category: 'Dining Out', amountSgd: 47.6, note: 'FairPrice (2/2)', splitGroupId: 'grp-1' },
      { id: 's3', date: '2026-12-15', type: 'Expense', category: 'Dining Out', amountSgd: 900, note: 'Party' },
    ];
    const summary = computeMonthlySummary(txns, budgets, '2026-12');
    expect(summary.totalExpensesSgd).toBeCloseTo(1030, 5);

    const groceries = summary.categories.find((c) => c.category === 'Groceries')!;
    expect(groceries.spentSgd).toBeCloseTo(82.4, 5);
    expect(groceries.status).toBe('ok');

    const dining = summary.categories.find((c) => c.category === 'Dining Out')!;
    expect(dining.spentSgd).toBeCloseTo(947.6, 5);
    expect(dining.status).toBe('over');

    // Sorted by bucket: Needs, Wants, Savings
    expect(summary.categories.map((c) => c.bucket)).toEqual([
      'Needs',
      'Needs',
      'Wants',
      'Wants',
      'Savings',
    ]);
  });

  it('handles zero income without NaN and marks bucket over when dollar budget is exceeded', () => {
    const txns: Transaction[] = [
      { id: 'z1', date: '2026-12-02', type: 'Expense', category: 'Housing', amountSgd: 2500, note: 'Over rent' },
    ];
    const summary = computeMonthlySummary(txns, budgets, '2026-12');
    expect(summary.totalIncomeSgd).toBe(0);
    expect(summary.savingsRatePct).toBe(0);
    expect(summary.netCashflowSgd).toBe(-2500);
    const needs = summary.buckets.find((b) => b.bucket === 'Needs')!;
    expect(needs.actualPctOfIncome).toBe(0);
    expect(needs.status).toBe('ok'); // 2500 <= 3000 bucket sum (2200+800)

    const housing = summary.categories.find((c) => c.category === 'Housing')!;
    expect(housing.status).toBe('over'); // 2500 > 2200
  });

  it('excludes Transfer and Excluded transactions from 50/30/20 totals and buckets', () => {
    const txns: Transaction[] = [
      { id: 't1', date: '2026-12-01', type: 'Income', category: 'Salary', amountSgd: 5000, note: 'Pay' },
      { id: 't2', date: '2026-12-03', type: 'Expense', category: 'Groceries', amountSgd: 300, note: 'FairPrice' },
      {
        id: 't-xfer',
        date: '2026-12-05',
        type: 'Expense',
        category: 'Credit Card Payment',
        amountSgd: 1400,
        note: 'UOB One paying UOB Card',
        entryStatus: 'Transfer',
      },
      {
        id: 't-excl',
        date: '2026-12-06',
        type: 'Income',
        category: 'Own Account',
        amountSgd: 2000,
        note: 'Internal transfer ignored',
        entryStatus: 'Excluded',
      },
    ];
    const summary = computeMonthlySummary(txns, budgets, '2026-12');
    expect(summary.totalIncomeSgd).toBe(5000);
    expect(summary.totalExpensesSgd).toBe(300);
    expect(summary.netCashflowSgd).toBe(4700);
  });
});

describe('recurring date advancement and monthly normalization', () => {
  it('handles end-of-month clamping cleanly in UTC without off-by-one bugs', () => {
    expect(advanceRecurringDate('2026-01-31', 'Monthly')).toBe('2026-02-28');
    expect(advanceRecurringDate('2024-01-31', 'Monthly')).toBe('2024-02-29'); // leap year
    expect(advanceRecurringDate('2026-03-31', 'Monthly')).toBe('2026-04-30');
    expect(advanceRecurringDate('2025-11-30', 'Quarterly')).toBe('2026-02-28');
    expect(advanceRecurringDate('2024-02-29', 'Yearly')).toBe('2025-02-28');
    expect(advanceRecurringDate('2026-12-28', 'Weekly')).toBe('2027-01-04');
    expect(advanceRecurringDate('2026-12-20', 'Biweekly')).toBe('2027-01-03');
  });

  it('normalizes active recurring items to monthly SGD total', () => {
    const items: RecurringItem[] = [
      { id: 'r1', name: 'Rent', category: 'Housing', amountSgd: 2400, frequency: 'Monthly', nextDueDate: '2026-12-01', active: true },
      { id: 'r2', name: 'Gym', category: 'Health', amountSgd: 30, frequency: 'Weekly', nextDueDate: '2026-12-07', active: true },
      { id: 'r3', name: 'Allowance', category: 'Family', amountSgd: 200, frequency: 'Biweekly', nextDueDate: '2026-12-14', active: true },
      { id: 'r4', name: 'Insurance', category: 'Insurance', amountSgd: 900, frequency: 'Quarterly', nextDueDate: '2027-01-01', active: true },
      { id: 'r5', name: 'Prime', category: 'Subscriptions', amountSgd: 120, frequency: 'Yearly', nextDueDate: '2027-03-01', active: true },
      { id: 'r6', name: 'Paused', category: 'Subscriptions', amountSgd: 999, frequency: 'Monthly', nextDueDate: '2027-01-01', active: false },
    ];

    const expected = 2400 + (30 * 52) / 12 + (200 * 26) / 12 + 900 / 3 + 120 / 12;
    expect(computeMonthlyRecurringTotal(items)).toBeCloseTo(expected, 5);
  });

  it('computes monthly income, bills, savings, and netMonthlyRecurringSgd', () => {
    const items: RecurringItem[] = [
      { id: 'inc1', name: 'Salary', category: 'Salary', amountSgd: 6500, frequency: 'Monthly', nextDueDate: '2026-12-25', active: true, type: 'Income' },
      { id: 'exp1', name: 'Rent', category: 'Housing', amountSgd: 2000, frequency: 'Monthly', nextDueDate: '2026-12-01', active: true, type: 'Expense' },
      { id: 'sav1', name: 'ETF DCA', category: 'Investing', amountSgd: 800, frequency: 'Monthly', nextDueDate: '2026-12-10', active: true, type: 'Savings' },
      { id: 'inc-off', name: 'Paused Bonus', category: 'Bonus', amountSgd: 1000, frequency: 'Monthly', nextDueDate: '2026-12-31', active: false, type: 'Income' },
    ];

    const summary = computeMonthlyRecurringSummary(items);
    expect(summary.incomeMonthlySgd).toBeCloseTo(6500, 5);
    expect(summary.savingsMonthlySgd).toBeCloseTo(800, 5);
    expect(summary.billsMonthlySgd).toBeCloseTo(2800, 5);
    expect(summary.netMonthlyRecurringSgd).toBeCloseTo(6500 - 2800, 5);
  });
});

describe('computeHoldingsFromLedger — multi-currency & manual ticker fallback', () => {
  it('computes weighted average cost, FX conversion, dividends, closed positions, and fallback metadata', () => {
    const invTxns: InvestmentTxn[] = [
      // SGD stock: DBS
      { id: 'i1', date: '2026-01-10', action: 'BUY', exchangeTicker: 'SGX:D05', shares: 100, pricePerShare: 34, fee: 10, currency: 'SGD', note: 'Lot 1' },
      { id: 'i2', date: '2026-06-15', action: 'BUY', exchangeTicker: 'sgx:d05', shares: 100, pricePerShare: 36, fee: 10, currency: 'SGD', note: 'Lot 2' },
      { id: 'i3', date: '2026-08-20', action: 'SELL', exchangeTicker: 'SGX:D05', shares: 50, pricePerShare: 40, fee: 5, currency: 'SGD', note: 'Trim' },
      { id: 'i4', date: '2026-09-01', action: 'DIVIDEND', exchangeTicker: 'SGX:D05', shares: 150, pricePerShare: 0.54, fee: 0, currency: 'SGD', note: 'Q3 div' },
      // USD stock with live meta: NVDA
      { id: 'i5', date: '2026-03-01', action: 'BUY', exchangeTicker: 'NASDAQ:NVDA', shares: 10, pricePerShare: 100, fee: 0, currency: 'USD', note: 'Starter' },
      // Manual new USD stock WITHOUT holdingsMeta: AAPL
      { id: 'i6', date: '2026-12-05', action: 'BUY', exchangeTicker: 'NASDAQ:AAPL', shares: 5, pricePerShare: 220, fee: 0, currency: 'USD', note: 'Manual entry' },
      // Closed position with dividend
      { id: 'i7', date: '2026-02-01', action: 'BUY', exchangeTicker: 'SGX:Z74', shares: 200, pricePerShare: 2.5, fee: 0, currency: 'SGD', note: 'Singtel' },
      { id: 'i8', date: '2026-04-01', action: 'DIVIDEND', exchangeTicker: 'SGX:Z74', shares: 200, pricePerShare: 0.1, fee: 0, currency: 'SGD', note: 'Div' },
      { id: 'i9', date: '2026-05-01', action: 'SELL', exchangeTicker: 'SGX:Z74', shares: 200, pricePerShare: 2.8, fee: 0, currency: 'SGD', note: 'Exit' },
    ];

    const holdingsMeta: Holding[] = [
      {
        exchangeTicker: 'SGX:D05',
        name: 'DBS Group Holdings',
        currency: 'SGD',
        shares: 0,
        avgCostNative: 0,
        livePriceNative: 42,
        dayChangeNative: 0.5,
        dayChangePct: 1.2,
        high52Native: 44,
        low52Native: 32,
        peRatio: 11.4,
        marketCapDisplay: 'S$118B',
        fxToSgd: 1,
        marketValueSgd: 0,
        costBasisSgd: 0,
        totalGainSgd: 0,
        totalGainPct: 0,
        dayChangeSgd: 0,
        dividendsNative: 0,
        dividendsSgd: 0,
        sparkline30d: [40, 41, 42],
        fromLiveFormula: true,
      },
      {
        exchangeTicker: 'NASDAQ:NVDA',
        name: 'NVIDIA Corp',
        currency: 'USD',
        shares: 0,
        avgCostNative: 0,
        livePriceNative: 140,
        dayChangeNative: 2,
        dayChangePct: 1.45,
        high52Native: 152,
        low52Native: 75,
        peRatio: 48.2,
        marketCapDisplay: '$3.4T',
        fxToSgd: 1.35,
        marketValueSgd: 0,
        costBasisSgd: 0,
        totalGainSgd: 0,
        totalGainPct: 0,
        dayChangeSgd: 0,
        dividendsNative: 0,
        dividendsSgd: 0,
        sparkline30d: [132, 136, 140],
        fromLiveFormula: true,
      },
    ];

    const portfolio = computeHoldingsFromLedger(invTxns, holdingsMeta);

    // Closed SGX:Z74 excluded from active rows
    expect(portfolio.holdings.map((h) => h.exchangeTicker)).toEqual([
      'SGX:D05',
      'NASDAQ:NVDA',
      'NASDAQ:AAPL',
    ]);

    const dbs = portfolio.holdings.find((h) => h.exchangeTicker === 'SGX:D05')!;
    // Total cost before sell: 100*34+10 + 100*36+10 = 7020 for 200 shares => 35.10 avg cost
    // After selling 50 shares: 150 shares remaining, cost basis = 150 * 35.10 = 5265
    expect(dbs.shares).toBe(150);
    expect(dbs.avgCostNative).toBeCloseTo(35.1, 5);
    expect(dbs.costBasisSgd).toBeCloseTo(5265, 5);
    expect(dbs.marketValueSgd).toBeCloseTo(150 * 42, 5);
    expect(dbs.dividendsSgd).toBeCloseTo(81, 5);
    expect(dbs.fromLiveFormula).toBe(true);

    const nvda = portfolio.holdings.find((h) => h.exchangeTicker === 'NASDAQ:NVDA')!;
    expect(nvda.shares).toBe(10);
    expect(nvda.costBasisSgd).toBeCloseTo(10 * 100 * 1.35, 5);
    expect(nvda.marketValueSgd).toBeCloseTo(10 * 140 * 1.35, 5);
    expect(nvda.dayChangeSgd).toBeCloseTo(10 * 2 * 1.35, 5);

    const aapl = portfolio.holdings.find((h) => h.exchangeTicker === 'NASDAQ:AAPL')!;
    expect(aapl.shares).toBe(5);
    expect(aapl.currency).toBe('USD');
    expect(aapl.fxToSgd).toBe(1.34);
    expect(aapl.livePriceNative).toBe(220);
    expect(aapl.marketValueSgd).toBeCloseTo(5 * 220 * 1.34, 5);
    expect(aapl.costBasisSgd).toBeCloseTo(5 * 220 * 1.34, 5);
    expect(aapl.totalGainSgd).toBeCloseTo(0, 5);
    expect(aapl.fromLiveFormula).toBe(false);
    expect(aapl.sparkline30d.length).toBe(30);
    expect(aapl.sparkline30d[29]).toBe(220);

    // Total dividends includes closed SGX:Z74 (20 SGD) + DBS (81 SGD)
    expect(portfolio.totalDividendsSgd).toBeCloseTo(101, 5);
    expect(portfolio.totalValueSgd).toBeCloseTo(
      dbs.marketValueSgd + nvda.marketValueSgd + aapl.marketValueSgd,
      5,
    );
    expect(portfolio.totalCostSgd).toBeCloseTo(
      dbs.costBasisSgd + nvda.costBasisSgd + aapl.costBasisSgd,
      5,
    );
    expect(portfolio.totalGainSgd).toBeCloseTo(
      portfolio.totalValueSgd - portfolio.totalCostSgd,
      5,
    );
  });
});

describe('computeNetWorth and formatCurrency', () => {
  it('computes net worth from cash, savings, portfolio investments, debt, and credit cards', () => {
    const accounts: AccountItem[] = [
      { id: 'a1', name: 'DBS Multiplier', kind: 'Cash', balanceSgd: 18500, institution: 'DBS', updatedAt: '2026-12-10' },
      { id: 'a2', name: 'UOB One', kind: 'Savings', balanceSgd: 42000, institution: 'UOB', updatedAt: '2026-12-10' },
      { id: 'a3', name: 'Car Loan', kind: 'Debt', balanceSgd: 14000, institution: 'OCBC', updatedAt: '2026-12-10' },
      { id: 'a4', name: 'Citi Cash Back', kind: 'CreditCard', balanceSgd: 1250, institution: 'Citi', updatedAt: '2026-12-10' },
    ];

    const nw = computeNetWorth(accounts, 55000);
    expect(nw.cashAndSavingsSgd).toBe(60500);
    expect(nw.investmentsSgd).toBe(55000);
    expect(nw.liabilitiesSgd).toBe(15250);
    expect(nw.netWorthSgd).toBe(100250);
  });

  it('formats SGD and USD currencies with optional signed and compact flags', () => {
    expect(formatCurrency(1234.5)).toBe('S$1,234.50');
    expect(formatCurrency(-45, 'SGD')).toBe('-S$45.00');
    expect(formatCurrency(120, 'SGD', { signed: true })).toBe('+S$120.00');
    expect(formatCurrency(-0, 'SGD', { signed: true })).toBe('S$0.00');
    expect(formatCurrency(99.5, 'USD')).toBe('$99.50');
    expect(formatCurrency(-12.34, 'USD', { signed: true })).toBe('-$12.34');
    expect(formatCurrency(15400, 'SGD', { compact: true })).toBe('S$15.4K');
    expect(formatCurrency(1250000, 'USD', { compact: true })).toBe('$1.25M');
  });
});

describe('Stage 3 integrity fixes, Net Worth deltas & initial month detection', () => {
  it('rolls unbudgeted cleared expenses into Wants bucket and reconciles 50/30/20', () => {
    const budgets: BudgetCategory[] = [
      { id: 'b-hdb', category: 'HDB / Rent', bucket: 'Needs', monthlyLimitSgd: 1800 },
      { id: 'b-food', category: 'Hawker & Dining', bucket: 'Wants', monthlyLimitSgd: 400 },
    ];
    const txns: Transaction[] = [
      { id: 't1', date: '2026-11-01', type: 'Income', category: 'Salary', amountSgd: 5000, note: 'Pay' },
      { id: 't2', date: '2026-11-02', type: 'Expense', category: 'HDB / Rent', amountSgd: 1800, note: 'Rent' },
      { id: 't3', date: '2026-11-10', type: 'Expense', category: 'Gift Shop', amountSgd: 150, note: 'Unbudgeted spend' },
    ];
    const summary = computeMonthlySummary(txns, budgets, '2026-11');
    expect(summary.totalExpensesSgd).toBe(1950);
    expect(summary.unbudgetedSpentSgd).toBe(150);
    const wants = summary.buckets.find((b) => b.bucket === 'Wants')!;
    expect(wants.actualSgd).toBe(150);
  });

  it('uses the current local calendar month even when the latest input is in a future or past month', () => {
    const mixed: Transaction[] = [
      { id: 'txn-dec-01', date: '2026-12-01', type: 'Income', category: 'Salary', amountSgd: 6500, note: 'Demo' },
      { id: 'real-1', date: '2026-11-04', type: 'Income', category: 'Salary', amountSgd: 5200, note: 'Real salary' },
      { id: 'future-1', date: '2027-04-12', type: 'Income', category: 'Salary', amountSgd: 7000, note: 'Future month' },
      { id: 'future-2', date: '2027-04-15', type: 'Expense', category: 'Groceries', amountSgd: 210, note: 'Future spend' },
    ];
    expect(deriveInitialActiveMonth(mixed, new Date(2026, 11, 26, 9, 0, 0))).toBe('2026-12');
  });

  it('returns the current month with an empty transaction list', () => {
    expect(deriveInitialActiveMonth([], new Date(2026, 11, 26, 9, 0, 0))).toBe('2026-12');
    expect(getCurrentYearMonth(new Date(2027, 3, 2, 8, 0, 0))).toBe('2027-04');
  });

  it('formats current year-month with local date getters across a UTC/SGT month boundary', () => {
    // Local Dec 31 2026 23:30 and local Jan 1 2027 00:30 must follow the local calendar month.
    expect(getCurrentYearMonth(new Date(2026, 11, 31, 23, 30, 0))).toBe('2026-12');
    expect(getCurrentYearMonth(new Date(2027, 0, 1, 0, 30, 0))).toBe('2027-01');
  });

  it('computes Net Worth MoM/YTD deltas, allocation segments, and deduplicates daily checkpoints', () => {
    const log = [
      { date: '2025-12-31', netWorthSgd: 50000, cashAndSavingsSgd: 30000, investmentsSgd: 21000, liabilitiesSgd: 1000, source: 'backfill' as const },
      { date: '2026-11-30', netWorthSgd: 61500, cashAndSavingsSgd: 35000, investmentsSgd: 27000, liabilitiesSgd: 500, source: 'backfill' as const },
    ];
    const deltas = computeNetWorthDeltas(62350, log, '2026-12-12');
    expect(deltas.lastMonthDeltaSgd).toBe(850);
    expect(deltas.ytdDeltaSgd).toBe(12350);

    const summary = computeNetWorth(
      [
        { id: 'a1', name: 'Bank', kind: 'Cash', balanceSgd: 40000, institution: 'DBS', updatedAt: '2026-12-12' },
        { id: 'a2', name: 'Card', kind: 'CreditCard', balanceSgd: 10000, institution: 'Citi', updatedAt: '2026-12-12' },
      ],
      50000,
    );
    const segs = computeNetWorthSegments(summary);
    expect(segs.cashPct).toBeCloseTo(40, 5);
    expect(segs.investmentsPct).toBeCloseTo(50, 5);
    expect(segs.liabilitiesPct).toBeCloseTo(10, 5);

    const updatedLog = upsertDailyNetWorthSnapshot(log, summary, '2026-12-12', 'auto');
    const updatedSameDay = upsertDailyNetWorthSnapshot(updatedLog, { ...summary, netWorthSgd: 81000 }, '2026-12-12', 'auto');
    expect(updatedSameDay.filter((e) => e.date === '2026-12-12')).toHaveLength(1);
    expect(updatedSameDay.find((e) => e.date === '2026-12-12')?.netWorthSgd).toBe(81000);
  });

  it('keeps CPF/SRS separate from liquid cash and converts multi-currency Cash via live FX', () => {
    const accounts: AccountItem[] = [
      { id: 'c1', name: 'DBS', kind: 'Cash', balanceSgd: 5000, institution: 'DBS', updatedAt: '2026-12-12' },
      { id: 'c2', name: 'Wise USD', kind: 'Cash', currency: 'USD', nativeBalance: 1000, balanceSgd: 1300, institution: 'Wise', updatedAt: '2026-12-12' },
      { id: 'r1', name: 'CPF OA', kind: 'CPF_OA', balanceSgd: 40000, institution: 'CPF', updatedAt: '2026-12-12' },
      { id: 'r2', name: 'SRS', kind: 'SRS', balanceSgd: 10000, institution: 'DBS', updatedAt: '2026-12-12' },
      { id: 'd1', name: 'Card', kind: 'CreditCard', balanceSgd: 500, institution: 'Citi', updatedAt: '2026-12-12' },
    ];
    const nw = computeNetWorth(accounts, 20000, {
      'CURRENCY:USDSGD': {
        exchangeTicker: 'CURRENCY:USDSGD',
        currency: 'SGD',
        points: [{ date: '2026-12-12', close: 1.35 }],
      },
    });
    expect(nw.cashAndSavingsSgd).toBeCloseTo(6350, 2);
    expect(nw.retirementSgd).toBe(50000);
    expect(nw.liquidNetWorthSgd).toBeCloseTo(25850, 2);
    expect(nw.netWorthSgd).toBeCloseTo(75850, 2);

    const segs = computeNetWorthSegments(nw);
    expect(segs.retirementPct).toBeCloseTo((50000 / 76850) * 100, 3);
  });
});

