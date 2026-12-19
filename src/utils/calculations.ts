import type {
  AccountItem,
  BudgetBucket,
  BudgetCategory,
  CategoryBudgetProgress,
  CurrencyCode,
  Holding,
  InvestmentAction,
  InvestmentTxn,
  MonthlySummary,
  NetWorthSummary,
  PortfolioSummary,
  PriceHistoryMap,
  RecurringFrequency,
  RecurringItem,
  Transaction,
  BucketSummary,
} from '../types/finance';
import {
  FX_FALLBACK_TO_SGD,
  isLiquidCashAccountKind,
  isRetirementAccountKind,
  resolveAccountBalanceSgd,
  resolveLiveFxRates,
} from '../services/singaporeWealth';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const BUCKET_TARGETS: ReadonlyArray<{ bucket: BudgetBucket; targetPct: number }> = [
  { bucket: 'Needs', targetPct: 50 },
  { bucket: 'Wants', targetPct: 30 },
  { bucket: 'Savings', targetPct: 20 },
];

const BUCKET_ORDER: Record<BudgetBucket, number> = {
  Needs: 0,
  Wants: 1,
  Savings: 2,
};

const ACTION_ORDER: Record<InvestmentAction, number> = {
  BUY: 0,
  SELL: 1,
  DIVIDEND: 2,
};

export const DEFAULT_FX_TO_SGD: Record<CurrencyCode, number> = FX_FALLBACK_TO_SGD;
const CURRENCY_PREFIX: Record<CurrencyCode, string> = {
  SGD: 'S$',
  USD: '$',
  GBP: '£',
  HKD: 'HK$',
  EUR: '€',
  CNH: 'CN¥',
};
const SHARE_EPSILON = 1e-8;

function normalizeCategoryKey(category: string): string {
  return category.trim().toLowerCase();
}

function normalizeTicker(ticker: string): string {
  return ticker.trim().toUpperCase();
}

function deriveNameFromTicker(exchangeTicker: string): string {
  const parts = exchangeTicker.split(':');
  return parts.length > 1 && parts[1] ? parts[1] : exchangeTicker;
}

function buildFallbackSparkline(price: number, tickerKey: string): number[] {
  const points = 30;
  if (!Number.isFinite(price) || price <= 0) {
    return Array.from({ length: points }, () => 0);
  }
  let seed = 0;
  for (let i = 0; i < tickerKey.length; i += 1) {
    seed = (seed * 31 + tickerKey.charCodeAt(i)) % 997;
  }
  const series: number[] = [];
  for (let i = 0; i < points; i += 1) {
    if (i === points - 1) {
      series.push(Number(price.toFixed(4)));
    } else {
      const progress = i / (points - 1);
      const drift = -0.012 * (1 - progress);
      const wave = Math.sin((i + (seed % 7)) * 0.65) * 0.006 * (1 - progress * 0.5);
      series.push(Number((price * (1 + drift + wave)).toFixed(4)));
    }
  }
  return series;
}

export function getCurrentYearMonth(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function shiftYearMonth(yearMonth: string, delta: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth.trim());
  if (!match) {
    return getCurrentYearMonth();
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const totalMonths = year * 12 + monthIndex + Math.trunc(delta);
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonthIndex = ((totalMonths % 12) + 12) % 12;
  return `${String(nextYear).padStart(4, '0')}-${String(nextMonthIndex + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(yearMonth: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth.trim());
  if (!match) {
    return yearMonth;
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const monthName = MONTH_NAMES[monthIndex];
  if (!monthName) {
    return yearMonth;
  }
  return `${monthName} ${year}`;
}

export function getMonthTransactions(txns: Transaction[], yearMonth: string): Transaction[] {
  const target = yearMonth.trim();
  return txns
    .filter((txn) => typeof txn.date === 'string' && txn.date.slice(0, 7) === target)
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function deriveInitialActiveMonth(txns: Transaction[]): string {
  const validMonths = new Set<string>();
  const realMonths = new Set<string>();
  const richRealMonths = new Map<string, { hasIncome: boolean; hasSpend: boolean }>();

  for (const txn of txns) {
    if (typeof txn.date !== 'string' || !/^\d{4}-\d{2}/.test(txn.date)) continue;
    const ym = txn.date.slice(0, 7);
    validMonths.add(ym);

    if (txn.entryStatus === 'Transfer' || txn.entryStatus === 'Excluded') {
      continue;
    }

    const isStarterDemo = /^txn-(?:dec|nov)-\d+/i.test(txn.id);
    if (!isStarterDemo) {
      realMonths.add(ym);
      const flags = richRealMonths.get(ym) ?? { hasIncome: false, hasSpend: false };
      if (txn.type === 'Income') flags.hasIncome = true;
      if (txn.type === 'Expense' || txn.type === 'Savings') flags.hasSpend = true;
      richRealMonths.set(ym, flags);
    }
  }

  const richSorted = Array.from(richRealMonths.entries())
    .filter(([, f]) => f.hasIncome && f.hasSpend)
    .map(([ym]) => ym)
    .sort();
  if (richSorted.length > 0) {
    return richSorted[richSorted.length - 1];
  }

  const realSorted = Array.from(realMonths).sort();
  if (realSorted.length > 0) {
    return realSorted[realSorted.length - 1];
  }

  if (validMonths.size > 0) {
    const allSorted = Array.from(validMonths).sort();
    return allSorted[allSorted.length - 1];
  }

  return getCurrentYearMonth();
}

export function computeMonthlySummary(
  txns: Transaction[],
  budgets: BudgetCategory[],
  yearMonth: string,
): MonthlySummary {
  const monthTxns = getMonthTransactions(txns, yearMonth);

  let totalIncomeSgd = 0;
  let totalExpensesSgd = 0;
  let totalSavingsSgd = 0;
  let unbudgetedSpentSgd = 0;

  const budgetByCategoryKey = new Map<string, BudgetCategory>();
  for (const b of budgets) {
    const key = normalizeCategoryKey(b.category);
    if (!budgetByCategoryKey.has(key)) {
      budgetByCategoryKey.set(key, b);
    }
  }

  const spentByCategoryId = new Map<string, number>();
  const bucketActual: Record<BudgetBucket, number> = {
    Needs: 0,
    Wants: 0,
    Savings: 0,
  };

  for (const txn of monthTxns) {
    if (txn.entryStatus === 'Transfer' || txn.entryStatus === 'Excluded') {
      continue;
    }
    const amount = Number.isFinite(txn.amountSgd) ? txn.amountSgd : 0;
    if (txn.type === 'Income') {
      totalIncomeSgd += amount;
      continue;
    }

    if (txn.type === 'Expense') {
      totalExpensesSgd += amount;
    } else if (txn.type === 'Savings') {
      totalSavingsSgd += amount;
    }

    const matchedBudget = budgetByCategoryKey.get(normalizeCategoryKey(txn.category));
    if (matchedBudget) {
      spentByCategoryId.set(
        matchedBudget.id,
        (spentByCategoryId.get(matchedBudget.id) ?? 0) + amount,
      );
      bucketActual[matchedBudget.bucket] += amount;
    } else if (txn.type === 'Savings') {
      bucketActual.Savings += amount;
    } else if (txn.type === 'Expense') {
      bucketActual.Wants += amount;
      unbudgetedSpentSgd += amount;
    }
  }

  const netCashflowSgd = totalIncomeSgd - totalExpensesSgd - totalSavingsSgd;
  const savingsRatePct = totalIncomeSgd > 0 ? (totalSavingsSgd / totalIncomeSgd) * 100 : 0;

  const buckets: BucketSummary[] = BUCKET_TARGETS.map(({ bucket, targetPct }) => {
    const budgetedSgd = budgets
      .filter((b) => b.bucket === bucket)
      .reduce((sum, b) => sum + (Number.isFinite(b.monthlyLimitSgd) ? b.monthlyLimitSgd : 0), 0);
    const actualSgd = bucketActual[bucket];
    const remainingSgd = budgetedSgd - actualSgd;
    const actualPctOfIncome = totalIncomeSgd > 0 ? (actualSgd / totalIncomeSgd) * 100 : 0;
    const pctUsed = budgetedSgd > 0 ? (actualSgd / budgetedSgd) * 100 : 0;

    let status: BucketSummary['status'] = 'ok';
    if (
      (budgetedSgd > 0 && actualSgd > budgetedSgd) ||
      (bucket !== 'Savings' && totalIncomeSgd > 0 && actualPctOfIncome > targetPct + 3)
    ) {
      status = 'over';
    } else if (pctUsed >= 85) {
      status = 'warn';
    }

    return {
      bucket,
      targetPct,
      actualPctOfIncome,
      budgetedSgd,
      actualSgd,
      remainingSgd,
      status,
    };
  });

  const categories: CategoryBudgetProgress[] = budgets
    .map((b): CategoryBudgetProgress => {
      const limit = Number.isFinite(b.monthlyLimitSgd) ? b.monthlyLimitSgd : 0;
      const spentSgd = spentByCategoryId.get(b.id) ?? 0;
      const remainingSgd = limit - spentSgd;
      const pctUsed = limit > 0 ? (spentSgd / limit) * 100 : spentSgd > 0 ? 100 : 0;

      let status: CategoryBudgetProgress['status'] = 'ok';
      if ((limit > 0 && spentSgd > limit) || (limit === 0 && spentSgd > 0)) {
        status = 'over';
      } else if (pctUsed >= 85) {
        status = 'warn';
      }

      return {
        id: b.id,
        category: b.category,
        bucket: b.bucket,
        monthlyLimitSgd: limit,
        spentSgd,
        remainingSgd,
        pctUsed,
        status,
      };
    })
    .sort((a, b) => BUCKET_ORDER[a.bucket] - BUCKET_ORDER[b.bucket]);

  return {
    yearMonth,
    totalIncomeSgd,
    totalExpensesSgd,
    totalSavingsSgd,
    unbudgetedSpentSgd,
    netCashflowSgd,
    savingsRatePct,
    buckets,
    categories,
  };
}

export function computeHoldingsFromLedger(
  invTxns: InvestmentTxn[],
  holdingsMeta: Holding[],
): PortfolioSummary {
  const grouped = new Map<string, InvestmentTxn[]>();
  for (const txn of invTxns) {
    const ticker = normalizeTicker(txn.exchangeTicker);
    if (!ticker) continue;
    const list = grouped.get(ticker);
    if (list) {
      list.push(txn);
    } else {
      grouped.set(ticker, [txn]);
    }
  }

  const metaByTicker = new Map<string, Holding>();
  for (const meta of holdingsMeta) {
    const ticker = normalizeTicker(meta.exchangeTicker);
    if (ticker) {
      metaByTicker.set(ticker, meta);
    }
  }

  const holdings: Holding[] = [];
  let totalDividendsSgd = 0;

  for (const [tickerKey, txns] of grouped.entries()) {
    const sorted = txns.slice().sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      return ACTION_ORDER[a.action] - ACTION_ORDER[b.action];
    });

    let netShares = 0;
    let totalCostNative = 0;
    let dividendsNative = 0;
    let dividendsSgd = 0;
    let lastTradePrice = 0;
    let lastTradeCurrency: CurrencyCode | null = null;
    let fallbackCurrency: CurrencyCode = 'SGD';

    for (const txn of sorted) {
      fallbackCurrency = txn.currency;
      const shares = Number.isFinite(txn.shares) ? txn.shares : 0;
      const price = Number.isFinite(txn.pricePerShare) ? txn.pricePerShare : 0;
      const fee = Number.isFinite(txn.fee) ? txn.fee : 0;

      if (txn.action === 'BUY') {
        lastTradeCurrency = txn.currency;
        if (price > 0) lastTradePrice = price;
        if (shares > 0) {
          netShares += shares;
          totalCostNative += shares * price + fee;
        }
      } else if (txn.action === 'SELL') {
        lastTradeCurrency = txn.currency;
        if (price > 0) lastTradePrice = price;
        if (netShares > 0 && shares > 0) {
          const avgCostBeforeSell = totalCostNative / netShares;
          netShares = Math.max(0, netShares - shares);
          if (netShares < SHARE_EPSILON) {
            netShares = 0;
            totalCostNative = 0;
          } else {
            totalCostNative = netShares * avgCostBeforeSell;
          }
        }
      } else if (txn.action === 'DIVIDEND') {
        const gross = shares > 0 ? shares * price : price;
        const netDiv = Math.max(0, gross - fee);
        dividendsNative += netDiv;
        const divMeta = metaByTicker.get(tickerKey);
        const divFx =
          divMeta &&
          divMeta.currency === txn.currency &&
          Number.isFinite(divMeta.fxToSgd) &&
          divMeta.fxToSgd > 0
            ? divMeta.fxToSgd
            : DEFAULT_FX_TO_SGD[txn.currency] ?? 1.34;
        dividendsSgd += netDiv * divFx;
      }
    }

    const meta = metaByTicker.get(tickerKey);
    const currency: CurrencyCode = meta?.currency ?? lastTradeCurrency ?? fallbackCurrency;
    const fxToSgd =
      meta && Number.isFinite(meta.fxToSgd) && meta.fxToSgd > 0
        ? meta.fxToSgd
        : DEFAULT_FX_TO_SGD[currency] ?? 1.34;

    totalDividendsSgd += dividendsSgd;

    const cleanShares = netShares < SHARE_EPSILON ? 0 : netShares;
    if (cleanShares <= 0) {
      continue;
    }

    const avgCostNative = totalCostNative / cleanShares;
    const livePriceNative =
      meta && Number.isFinite(meta.livePriceNative) && meta.livePriceNative > 0
        ? meta.livePriceNative
        : lastTradePrice > 0
          ? lastTradePrice
          : avgCostNative;

    const dayChangeNative =
      meta && Number.isFinite(meta.dayChangeNative) ? meta.dayChangeNative : 0;
    const prevCloseNative = livePriceNative - dayChangeNative;
    const dayChangePct =
      meta && Number.isFinite(meta.dayChangePct)
        ? meta.dayChangePct
        : prevCloseNative > 0
          ? (dayChangeNative / prevCloseNative) * 100
          : 0;

    const high52Native =
      meta && Number.isFinite(meta.high52Native) && meta.high52Native > 0
        ? meta.high52Native
        : livePriceNative;
    const low52Native =
      meta && Number.isFinite(meta.low52Native) && meta.low52Native > 0
        ? meta.low52Native
        : livePriceNative;

    const marketValueSgd = cleanShares * livePriceNative * fxToSgd;
    const costBasisSgd = totalCostNative * fxToSgd;
    const totalGainSgd = marketValueSgd - costBasisSgd;
    const totalGainPct = costBasisSgd > 0 ? (totalGainSgd / costBasisSgd) * 100 : 0;
    const dayChangeSgd = cleanShares * dayChangeNative * fxToSgd;

    const sparkline30d =
      meta?.sparkline30d && meta.sparkline30d.length >= 2
        ? meta.sparkline30d.slice()
        : buildFallbackSparkline(livePriceNative, tickerKey);

    holdings.push({
      exchangeTicker: meta?.exchangeTicker ? normalizeTicker(meta.exchangeTicker) : tickerKey,
      name: meta?.name?.trim() ? meta.name : deriveNameFromTicker(tickerKey),
      currency,
      shares: cleanShares,
      avgCostNative,
      livePriceNative,
      dayChangeNative,
      dayChangePct,
      high52Native,
      low52Native,
      peRatio: meta ? meta.peRatio : null,
      marketCapDisplay: meta?.marketCapDisplay || '—',
      fxToSgd,
      marketValueSgd,
      costBasisSgd,
      totalGainSgd,
      totalGainPct,
      dayChangeSgd,
      dividendsNative,
      dividendsSgd,
      sparkline30d,
      fromLiveFormula: meta?.fromLiveFormula ?? false,
    });
  }

  holdings.sort((a, b) => {
    const valueCmp = b.marketValueSgd - a.marketValueSgd;
    if (Math.abs(valueCmp) > 1e-6) return valueCmp;
    return a.exchangeTicker.localeCompare(b.exchangeTicker);
  });

  const totalValueSgd = holdings.reduce((sum, h) => sum + h.marketValueSgd, 0);
  const totalCostSgd = holdings.reduce((sum, h) => sum + h.costBasisSgd, 0);
  const totalGainSgd = totalValueSgd - totalCostSgd;
  const totalGainPct = totalCostSgd > 0 ? (totalGainSgd / totalCostSgd) * 100 : 0;
  const dayChangeSgd = holdings.reduce((sum, h) => sum + h.dayChangeSgd, 0);
  const prevTotalValueSgd = totalValueSgd - dayChangeSgd;
  const dayChangePct = prevTotalValueSgd > 0 ? (dayChangeSgd / prevTotalValueSgd) * 100 : 0;

  return {
    totalValueSgd,
    totalCostSgd,
    totalGainSgd,
    totalGainPct,
    dayChangeSgd,
    dayChangePct,
    totalDividendsSgd,
    holdings,
  };
}

export function computeNetWorth(
  accounts: AccountItem[],
  portfolioValueSgd: number,
  priceHistory?: PriceHistoryMap,
  holdings?: ReadonlyArray<Holding>,
): NetWorthSummary {
  const fx = resolveLiveFxRates(priceHistory, holdings);
  let cashAndSavingsSgd = 0;
  let liabilitiesSgd = 0;
  let retirementSgd = 0;

  for (const acct of accounts) {
    const balance = resolveAccountBalanceSgd(acct, fx.rates);
    if (isLiquidCashAccountKind(acct.kind)) {
      cashAndSavingsSgd += balance;
    } else if (isRetirementAccountKind(acct.kind)) {
      retirementSgd += Math.max(0, balance);
    } else if (acct.kind === 'Debt' || acct.kind === 'CreditCard') {
      liabilitiesSgd += Math.abs(balance);
    }
  }

  const investmentsSgd = Number.isFinite(portfolioValueSgd) ? portfolioValueSgd : 0;
  const liquidNetWorthSgd = cashAndSavingsSgd + investmentsSgd - liabilitiesSgd;
  const netWorthSgd = liquidNetWorthSgd + retirementSgd;

  return {
    cashAndSavingsSgd: Number(cashAndSavingsSgd.toFixed(2)),
    investmentsSgd: Number(investmentsSgd.toFixed(2)),
    liabilitiesSgd: Number(liabilitiesSgd.toFixed(2)),
    retirementSgd: Number(retirementSgd.toFixed(2)),
    liquidNetWorthSgd: Number(liquidNetWorthSgd.toFixed(2)),
    netWorthSgd: Number(netWorthSgd.toFixed(2)),
  };
}

function daysInUtcMonth(year: number, monthIndex0: number): number {
  return new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
}

function addMonthsClampedUtc(
  year: number,
  monthIndex0: number,
  day: number,
  monthsToAdd: number,
): string {
  const totalMonths = year * 12 + monthIndex0 + monthsToAdd;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth0 = ((totalMonths % 12) + 12) % 12;
  const maxDay = daysInUtcMonth(nextYear, nextMonth0);
  const clampedDay = Math.min(day, maxDay);
  return `${String(nextYear).padStart(4, '0')}-${String(nextMonth0 + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function advanceRecurringDate(
  isoDate: string,
  frequency: RecurringFrequency,
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) {
    return isoDate;
  }
  const year = Number(match[1]);
  const monthIndex0 = Number(match[2]) - 1;
  const day = Number(match[3]);

  switch (frequency) {
    case 'Weekly': {
      const dt = new Date(Date.UTC(year, monthIndex0, day + 7));
      return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
    }
    case 'Biweekly': {
      const dt = new Date(Date.UTC(year, monthIndex0, day + 14));
      return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
    }
    case 'Monthly':
      return addMonthsClampedUtc(year, monthIndex0, day, 1);
    case 'Quarterly':
      return addMonthsClampedUtc(year, monthIndex0, day, 3);
    case 'Yearly':
      return addMonthsClampedUtc(year, monthIndex0, day, 12);
  }
}

export interface RecurringMonthlySummary {
  billsMonthlySgd: number;
  incomeMonthlySgd: number;
  savingsMonthlySgd: number;
  netMonthlyRecurringSgd: number;
}

function toMonthlyEquivalent(item: RecurringItem): number {
  const amount = Number.isFinite(item.amountSgd) ? item.amountSgd : 0;
  switch (item.frequency) {
    case 'Weekly':
      return amount * (52 / 12);
    case 'Biweekly':
      return amount * (26 / 12);
    case 'Monthly':
      return amount;
    case 'Quarterly':
      return amount / 3;
    case 'Yearly':
      return amount / 12;
  }
}

export function computeMonthlyRecurringSummary(
  recurring: RecurringItem[],
): RecurringMonthlySummary {
  let billsMonthlySgd = 0;
  let incomeMonthlySgd = 0;
  let savingsMonthlySgd = 0;

  for (const item of recurring) {
    if (!item.active) continue;
    const eq = toMonthlyEquivalent(item);
    const t = item.type ?? 'Expense';
    if (t === 'Income') {
      incomeMonthlySgd += eq;
    } else if (t === 'Savings') {
      savingsMonthlySgd += eq;
      billsMonthlySgd += eq;
    } else {
      billsMonthlySgd += eq;
    }
  }

  const netMonthlyRecurringSgd = incomeMonthlySgd - billsMonthlySgd;
  return {
    billsMonthlySgd,
    incomeMonthlySgd,
    savingsMonthlySgd,
    netMonthlyRecurringSgd,
  };
}

export function computeMonthlyRecurringTotal(recurring: RecurringItem[]): number {
  return computeMonthlyRecurringSummary(recurring).billsMonthlySgd;
}

export function formatCurrency(
  amount: number,
  currency: CurrencyCode = 'SGD',
  options?: { signed?: boolean; compact?: boolean; decimals?: number },
): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const normalized = Math.abs(safeAmount) < 1e-9 ? 0 : safeAmount;
  const sign =
    normalized < 0 ? '-' : options?.signed && normalized > 0 ? '+' : '';
  const prefix = CURRENCY_PREFIX[currency] ?? 'S$';
  const absVal = Math.abs(normalized);

  if (options?.compact) {
    if (absVal >= 1_000_000_000) {
      const decimals = options.decimals ?? 2;
      return `${sign}${prefix}${(absVal / 1_000_000_000).toFixed(decimals)}B`;
    }
    if (absVal >= 1_000_000) {
      const decimals = options.decimals ?? 2;
      return `${sign}${prefix}${(absVal / 1_000_000).toFixed(decimals)}M`;
    }
    if (absVal >= 1_000) {
      const decimals = options.decimals ?? 1;
      return `${sign}${prefix}${(absVal / 1_000).toFixed(decimals)}K`;
    }
    const decimals = options.decimals ?? 0;
    const formattedSmall = absVal.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    return `${sign}${prefix}${formattedSmall}`;
  }

  const decimals = options?.decimals ?? 2;
  const formatted = absVal.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${sign}${prefix}${formatted}`;
}
