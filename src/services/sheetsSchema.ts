import { sanitizeForSheetCell, unsanitizeDisplay } from '../security/sanitize';
import { validateExchangeTicker, validateISODate } from '../security/validation';
import type {
  AccountItem,
  AccountKind,
  AppDataState,
  BudgetBucket,
  BudgetCategory,
  CurrencyCode,
  FlexGroup,
  GoalItem,
  GoalKind,
  Holding,
  ImportLogEntry,
  InvestmentAction,
  InvestmentTxn,
  MerchantRule,
  PriceHistoryMap,
  PriceHistorySeries,
  RecurringFrequency,
  RecurringItem,
  Transaction,
  TransactionEntryStatus,
  TransactionType,
} from '../types/finance';
import { createDefaultSingaporeMerchantRules } from './merchantRules';
import {
  inferSeriesCurrency,
  mergePricePoints,
  parseCompactPriceSeries,
  parseManualPriceLogJson,
} from './priceHistory';

export const REQUIRED_TABS = [
  'Transactions',
  'Budgets',
  'Recurring',
  'Investment_Txns',
  'Holdings',
  'Accounts',
] as const;

export type RequiredTabName = (typeof REQUIRED_TABS)[number];

export const OPTIONAL_V2_TABS = ['Merchant_Rules', 'Import_Log'] as const;
export type OptionalV2TabName = (typeof OPTIONAL_V2_TABS)[number];

export const ALL_WORKBOOK_TABS = [...REQUIRED_TABS, ...OPTIONAL_V2_TABS] as const;
export type WorkbookTabName = (typeof ALL_WORKBOOK_TABS)[number];

export const OPTIONAL_V3_TABS = ['Settings', 'NetWorth_Log', 'Price_History', 'Goals'] as const;
export type OptionalV3TabName = (typeof OPTIONAL_V3_TABS)[number];

export const ALL_WORKBOOK_V3_TABS = [
  ...ALL_WORKBOOK_TABS,
  ...OPTIONAL_V3_TABS,
] as const;
export type AnyWorkbookTabName = (typeof ALL_WORKBOOK_V3_TABS)[number];

export const V3_TAB_HEADERS: Record<OptionalV3TabName, string[]> = {
  Settings: ['Key', 'Value', 'UpdatedAt'],
  NetWorth_Log: [
    'Date',
    'NetWorth_SGD',
    'CashSavings_SGD',
    'Investments_SGD',
    'Liabilities_SGD',
    'Source',
  ],
  Price_History: [
    'ExchangeTicker',
    'Currency',
    'History90D',
    'History1Y_Weekly',
    'History5Y_Weekly',
    'ManualLog_JSON',
    'LastUpdated',
  ],
  Goals: [
    'ID',
    'Name',
    'Kind',
    'Target_SGD',
    'Current_SGD',
    'MonthlyContribution_SGD',
    'TargetDate',
    'APR_Pct',
    'MinPayment_SGD',
    'LinkedCategory',
    'Note',
  ],
};

export const V3_TAB_FULL_RANGES: Record<OptionalV3TabName, string> = {
  Settings: 'A1:C',
  NetWorth_Log: 'A1:F',
  Price_History: 'A1:G',
  Goals: 'A1:K',
};

export const V3_INPUT_COLUMN_RANGES: Record<OptionalV3TabName, string> = {
  Settings: 'A2:C',
  NetWorth_Log: 'A2:F',
  Price_History: 'A2:G',
  Goals: 'A2:K',
};

export const EDITABLE_TABS = [
  'Transactions',
  'Budgets',
  'Recurring',
  'Investment_Txns',
  'Accounts',
] as const;

export type EditableTabName = (typeof EDITABLE_TABS)[number];

export const EDITABLE_V2_TABS = [...EDITABLE_TABS, ...OPTIONAL_V2_TABS] as const;
export type EditableV2TabName = (typeof EDITABLE_V2_TABS)[number];

export const V1_TRANSACTION_HEADERS = [
  'ID',
  'Date',
  'Type',
  'Category',
  'Amount_SGD',
  'Note',
  'RecurringID',
  'SplitGroupID',
] as const;

export const TAB_HEADERS: Record<WorkbookTabName, string[]> = {
  Transactions: [
    ...V1_TRANSACTION_HEADERS,
    'Account',
    'ImportSource',
    'ExternalRef',
    'EntryStatus',
    'Subcategory',
    'Owner',
  ],
  Budgets: [
    'ID',
    'Category',
    'Bucket',
    'MonthlyLimit_SGD',
    'SpentThisMonth_SGD',
    'Remaining_SGD',
    'Rollover',
    'FlexGroup',
  ],
  Recurring: [
    'ID',
    'Name',
    'Category',
    'Amount_SGD',
    'Frequency',
    'NextDueDate',
    'Active',
    'Note',
    'Type',
  ],
  Investment_Txns: [
    'ID',
    'Date',
    'Action',
    'ExchangeTicker',
    'Shares',
    'PricePerShare',
    'Fee',
    'Currency',
    'Note',
  ],
  Holdings: [
    'ExchangeTicker',
    'Name',
    'Currency',
    'Shares',
    'AvgCost',
    'LivePrice',
    'DayChange',
    'DayChangePct',
    'High52',
    'Low52',
    'PE',
    'MarketCap',
    'FX_to_SGD',
    'MarketValue_SGD',
    'TotalGain_SGD',
    'Dividends_Native',
    'Sparkline30D',
  ],
  Accounts: [
    'ID',
    'Name',
    'Kind',
    'Balance_SGD',
    'Institution',
    'UpdatedAt',
    'Note',
    'Currency',
    'NativeBalance',
    'Owner',
  ],
  Merchant_Rules: [
    'ID',
    'Pattern',
    'Category',
    'Type',
    'EntryStatus',
    'Active',
  ],
  Import_Log: [
    'ID',
    'Timestamp',
    'SourceType',
    'Institution',
    'StatementPeriod',
    'Added',
    'Edited',
    'Removed',
    'SnapshotID',
  ],
};

export const INPUT_COLUMN_RANGES: Record<EditableTabName, string> = {
  Transactions: 'A2:N',
  Budgets: 'A2:D',
  Recurring: 'A2:I',
  Investment_Txns: 'A2:I',
  Accounts: 'A2:J',
};

export const V2_INPUT_COLUMN_RANGES: Record<EditableV2TabName, string> = {
  ...INPUT_COLUMN_RANGES,
  Merchant_Rules: 'A2:F',
  Import_Log: 'A2:I',
};

export const TAB_FULL_RANGES: Record<WorkbookTabName, string> = {
  Transactions: 'A1:N',
  Budgets: 'A1:H',
  Recurring: 'A1:I',
  Investment_Txns: 'A1:I',
  Holdings: 'A1:Q',
  Accounts: 'A1:J',
  Merchant_Rules: 'A1:F',
  Import_Log: 'A1:I',
};

const FORMULA_ERROR_TOKENS = [
  '#N/A',
  '#LOADING...',
  '#REF!',
  '#ERROR!',
  '#NAME?',
  '#VALUE!',
  '#DIV/0!',
  '#NUM!',
  '#NULL!',
  '#CALC!',
  '#SPILL!',
  '#GETTING_DATA',
] as const;

export function isFormulaErrorCell(value: unknown): boolean {
  const upper = String(value ?? '').trim().toUpperCase();
  if (!upper.startsWith('#')) return false;
  return FORMULA_ERROR_TOKENS.some(
    (token) => upper === token || upper.startsWith(`${token} `),
  );
}

export function buildBudgetFormulaRow(
  rowNum: number,
  b: BudgetCategory,
): (string | number)[] {
  return [
    b.id,
    sanitizeForSheetCell(b.category),
    b.bucket,
    b.monthlyLimitSgd,
    `=IF(B${rowNum}="","",SUMIFS(Transactions!$E$2:$E, Transactions!$D$2:$D, B${rowNum}, Transactions!$C$2:$C, "<>Income", Transactions!$L$2:$L, "<>Transfer", Transactions!$L$2:$L, "<>Excluded", Transactions!$B$2:$B, ">="&TEXT(EOMONTH(TODAY(),-1)+1,"yyyy-mm-dd"), Transactions!$B$2:$B, "<="&TEXT(EOMONTH(TODAY(),0),"yyyy-mm-dd")))`,
    `=IF(B${rowNum}="","",D${rowNum}-E${rowNum})`,
  ];
}

export function buildHoldingsFormulaRows(maxRows = 40): (string | number)[][] {
  const rows: (string | number)[][] = [];
  for (let i = 0; i < maxRows; i++) {
    const r = i + 2;
    rows.push([
      i === 0
        ? '=IFERROR(LET(t, UNIQUE(FILTER(Investment_Txns!D2:D, Investment_Txns!D2:D<>"")), FILTER(t, BYROW(t, LAMBDA(x, SUMIFS(Investment_Txns!$E$2:$E,Investment_Txns!$D$2:$D,x,Investment_Txns!$C$2:$C,"BUY")-SUMIFS(Investment_Txns!$E$2:$E,Investment_Txns!$D$2:$D,x,Investment_Txns!$C$2:$C,"SELL")>0.0001)))), "")'
        : '',
      `=IF(A${r}="","",IFERROR(GOOGLEFINANCE(A${r},"name"),A${r}))`,
      `=IF(A${r}="","",IFERROR(INDEX(FILTER(Investment_Txns!$H$2:$H, Investment_Txns!$D$2:$D=A${r}, Investment_Txns!$C$2:$C<>"DIVIDEND"),1),IFERROR(INDEX(FILTER(Investment_Txns!$H$2:$H, Investment_Txns!$D$2:$D=A${r}),1),"USD")))`,
      `=IF(A${r}="","",SUMIFS(Investment_Txns!$E$2:$E,Investment_Txns!$D$2:$D,A${r},Investment_Txns!$C$2:$C,"BUY")-SUMIFS(Investment_Txns!$E$2:$E,Investment_Txns!$D$2:$D,A${r},Investment_Txns!$C$2:$C,"SELL"))`,
      `=IF(A${r}="","",IFERROR((SUMPRODUCT((Investment_Txns!$D$2:$D=A${r})*(Investment_Txns!$C$2:$C="BUY"),Investment_Txns!$E$2:$E,Investment_Txns!$F$2:$F)+SUMIFS(Investment_Txns!$G$2:$G,Investment_Txns!$D$2:$D,A${r},Investment_Txns!$C$2:$C,"BUY"))/SUMIFS(Investment_Txns!$E$2:$E,Investment_Txns!$D$2:$D,A${r},Investment_Txns!$C$2:$C,"BUY"),0))`,
      `=IF(A${r}="","",IFERROR(GOOGLEFINANCE(A${r},"price"),0))`,
      `=IF(A${r}="","",IFERROR(GOOGLEFINANCE(A${r},"change"),0))`,
      `=IF(A${r}="","",IFERROR(GOOGLEFINANCE(A${r},"changepct"),0))`,
      `=IF(A${r}="","",IFERROR(GOOGLEFINANCE(A${r},"high52"),0))`,
      `=IF(A${r}="","",IFERROR(GOOGLEFINANCE(A${r},"low52"),0))`,
      `=IF(A${r}="","",IFERROR(GOOGLEFINANCE(A${r},"pe"),""))`,
      `=IF(A${r}="","",IFERROR(GOOGLEFINANCE(A${r},"marketcap"),""))`,
      `=IF(A${r}="","",IF(C${r}="SGD",1,IFERROR(GOOGLEFINANCE("CURRENCY:"&IF(C${r}="CNH","CNY",C${r})&"SGD"),"")))`,
      `=IF(A${r}="","",IFERROR(D${r}*F${r}*M${r},0))`,
      `=IF(A${r}="","",IFERROR((F${r}-E${r})*D${r}*M${r},0))`,
      `=IF(A${r}="","",SUMIFS(Investment_Txns!$F$2:$F,Investment_Txns!$D$2:$D,A${r},Investment_Txns!$C$2:$C,"DIVIDEND"))`,
      `=IF(A${r}="","",IFERROR(JOIN(",",QUERY(GOOGLEFINANCE(A${r},"price",TODAY()-30,TODAY()),"select Col2 offset 1",0)),""))`,
    ]);
  }
  return rows;
}

function getCell(row: string[], index: number): string {
  return String(row[index] ?? '').trim();
}

function isBlankRow(row: string[]): boolean {
  return row.every((cell) => String(cell ?? '').trim() === '');
}

export function parseNumberCell(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : Number.NaN;
  }
  const raw = String(value ?? '').trim();
  if (!raw || isFormulaErrorCell(raw)) return Number.NaN;
  const cleaned = raw
    .replace(/^(S\$|US\$|HK\$|CN¥|£|€|\$|(?:SGD|USD|GBP|HKD|EUR|CNH|CNY)\s*)/i, '')
    .replace(/,/g, '')
    .trim();
  if (!cleaned) return Number.NaN;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function safeHoldingNumber(value: unknown, fallback = 0): number {
  const num = parseNumberCell(value);
  return Number.isFinite(num) ? num : fallback;
}

export function normalizeTransactionType(value: string): TransactionType | null {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'expense') return 'Expense';
  if (normalized === 'income') return 'Income';
  if (normalized === 'savings') return 'Savings';
  return null;
}

export function normalizeTransactionEntryStatus(
  value: string,
): TransactionEntryStatus {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'transfer') return 'Transfer';
  if (normalized === 'excluded') return 'Excluded';
  return 'Cleared';
}

export function normalizeBudgetBucket(value: string): BudgetBucket | null {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'needs') return 'Needs';
  if (normalized === 'wants') return 'Wants';
  if (normalized === 'savings') return 'Savings';
  return null;
}

export function normalizeRecurringFrequency(value: string): RecurringFrequency | null {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'weekly') return 'Weekly';
  if (normalized === 'biweekly') return 'Biweekly';
  if (normalized === 'monthly') return 'Monthly';
  if (normalized === 'quarterly') return 'Quarterly';
  if (normalized === 'yearly') return 'Yearly';
  return null;
}

export function normalizeInvestmentAction(value: string): InvestmentAction | null {
  const normalized = value.trim().toUpperCase();
  if (normalized === 'BUY') return 'BUY';
  if (normalized === 'SELL') return 'SELL';
  if (normalized === 'DIVIDEND') return 'DIVIDEND';
  return null;
}

export function normalizeCurrencyCode(value: string): CurrencyCode | null {
  const normalized = value.trim().toUpperCase();
  if (normalized === 'SGD') return 'SGD';
  if (normalized === 'USD') return 'USD';
  if (normalized === 'GBP') return 'GBP';
  if (normalized === 'HKD') return 'HKD';
  if (normalized === 'EUR') return 'EUR';
  if (normalized === 'CNH' || normalized === 'CNY') return 'CNH';
  return null;
}

export function normalizeAccountKind(value: string): AccountKind | null {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'cash') return 'Cash';
  if (normalized === 'savings') return 'Savings';
  if (normalized === 'debt') return 'Debt';
  if (normalized === 'creditcard' || normalized === 'credit card' || normalized === 'credit_card') {
    return 'CreditCard';
  }
  if (normalized === 'cpf_oa' || normalized === 'cpf oa' || normalized === 'oa') {
    return 'CPF_OA';
  }
  if (normalized === 'cpf_sa' || normalized === 'cpf sa' || normalized === 'sa') {
    return 'CPF_SA';
  }
  if (
    normalized === 'cpf_ma' ||
    normalized === 'cpf ma' ||
    normalized === 'ma' ||
    normalized === 'medisave'
  ) {
    return 'CPF_MA';
  }
  if (normalized === 'cpf_ra' || normalized === 'cpf ra' || normalized === 'ra') {
    return 'CPF_RA';
  }
  if (normalized === 'srs') return 'SRS';
  return null;
}

function parseBooleanCell(value: string, defaultValue = true): boolean {
  const normalized = value.trim().toUpperCase();
  if (!normalized) return defaultValue;
  if (normalized === 'FALSE' || normalized === '0' || normalized === 'NO') return false;
  if (normalized === 'TRUE' || normalized === '1' || normalized === 'YES') return true;
  return defaultValue;
}

export function parseWorkbookRawTabs(
  rawTabs: Record<string, string[][]>,
): AppDataState {
  const transactions: Transaction[] = [];
  const budgets: BudgetCategory[] = [];
  const recurring: RecurringItem[] = [];
  const investmentTxns: InvestmentTxn[] = [];
  const holdingsMeta: Holding[] = [];
  const accounts: AccountItem[] = [];
  const merchantRules: MerchantRule[] = [];
  const importLogs: ImportLogEntry[] = [];

  // 1. Transactions
  const txnRows = rawTabs.Transactions ?? [];
  for (let i = 1; i < txnRows.length; i++) {
    const row = txnRows[i];
    if (!row || isBlankRow(row)) continue;
    const id = getCell(row, 0);
    const date = getCell(row, 1);
    const type = normalizeTransactionType(getCell(row, 2));
    const category = unsanitizeDisplay(getCell(row, 3));
    const amountSgd = parseNumberCell(getCell(row, 4));
    const note = unsanitizeDisplay(getCell(row, 5));
    const recurringId = getCell(row, 6);
    const splitGroupId = getCell(row, 7);
    const account = unsanitizeDisplay(getCell(row, 8));
    const importSource = unsanitizeDisplay(getCell(row, 9));
    const externalRef = unsanitizeDisplay(getCell(row, 10));
    const rawEntryStatus = getCell(row, 11);
    const subcategory = unsanitizeDisplay(getCell(row, 12));
    const owner = unsanitizeDisplay(getCell(row, 13));

    if (
      !id ||
      isFormulaErrorCell(id) ||
      !validateISODate(date) ||
      !type ||
      !category ||
      isFormulaErrorCell(category) ||
      !Number.isFinite(amountSgd) ||
      amountSgd < 0
    ) {
      continue;
    }

    const txn: Transaction = {
      id,
      date,
      type,
      category,
      amountSgd,
      note: isFormulaErrorCell(note) ? '' : note,
    };
    if (subcategory && !isFormulaErrorCell(subcategory)) {
      txn.subcategory = subcategory;
    }
    if (owner && !isFormulaErrorCell(owner)) {
      txn.owner = owner;
    }
    if (recurringId && !isFormulaErrorCell(recurringId)) {
      txn.recurringId = recurringId;
    }
    if (splitGroupId && !isFormulaErrorCell(splitGroupId)) {
      txn.splitGroupId = splitGroupId;
    }
    if (account && !isFormulaErrorCell(account)) {
      txn.account = account;
    }
    if (importSource && !isFormulaErrorCell(importSource)) {
      txn.importSource = importSource;
    }
    if (externalRef && !isFormulaErrorCell(externalRef)) {
      txn.externalRef = externalRef;
    }
    if (rawEntryStatus && !isFormulaErrorCell(rawEntryStatus)) {
      txn.entryStatus = normalizeTransactionEntryStatus(rawEntryStatus);
    }
    transactions.push(txn);
  }

  // 2. Budgets
  const budgetRows = rawTabs.Budgets ?? [];
  for (let i = 1; i < budgetRows.length; i++) {
    const row = budgetRows[i];
    if (!row || isBlankRow(row)) continue;
    const id = getCell(row, 0);
    const category = unsanitizeDisplay(getCell(row, 1));
    const bucket = normalizeBudgetBucket(getCell(row, 2));
    const monthlyLimitSgd = parseNumberCell(getCell(row, 3));

    if (
      !id ||
      isFormulaErrorCell(id) ||
      !category ||
      isFormulaErrorCell(category) ||
      !bucket ||
      !Number.isFinite(monthlyLimitSgd) ||
      monthlyLimitSgd < 0
    ) {
      continue;
    }

    const rolloverCell = getCell(row, 6);
    const flexCell = getCell(row, 7).toLowerCase();
    const flexGroup: FlexGroup | undefined =
      flexCell === 'fixed' || flexCell === 'non_monthly' || flexCell === 'flexible'
        ? flexCell
        : undefined;
    const budget: BudgetCategory = {
      id,
      category,
      bucket,
      monthlyLimitSgd,
    };
    if (rolloverCell && parseBooleanCell(rolloverCell, false)) {
      budget.rollover = true;
    }
    if (flexGroup) {
      budget.flexGroup = flexGroup;
    }
    budgets.push(budget);
  }

  // 3. Recurring
  const recurringRows = rawTabs.Recurring ?? [];
  for (let i = 1; i < recurringRows.length; i++) {
    const row = recurringRows[i];
    if (!row || isBlankRow(row)) continue;
    const id = getCell(row, 0);
    const name = unsanitizeDisplay(getCell(row, 1));
    const category = unsanitizeDisplay(getCell(row, 2));
    const amountSgd = parseNumberCell(getCell(row, 3));
    const frequency = normalizeRecurringFrequency(getCell(row, 4));
    const nextDueDate = getCell(row, 5);
    const active = parseBooleanCell(getCell(row, 6), true);
    const note = unsanitizeDisplay(getCell(row, 7));
    const parsedType = normalizeTransactionType(getCell(row, 8));

    if (
      !id ||
      isFormulaErrorCell(id) ||
      !name ||
      isFormulaErrorCell(name) ||
      !category ||
      isFormulaErrorCell(category) ||
      !Number.isFinite(amountSgd) ||
      amountSgd < 0 ||
      !frequency ||
      !validateISODate(nextDueDate)
    ) {
      continue;
    }

    const item: RecurringItem = {
      id,
      name,
      category,
      type: parsedType ?? 'Expense',
      amountSgd,
      frequency,
      nextDueDate,
      active,
    };
    if (note && !isFormulaErrorCell(note)) {
      item.note = note;
    }
    recurring.push(item);
  }

  // 4. Investment_Txns
  const invRows = rawTabs.Investment_Txns ?? [];
  for (let i = 1; i < invRows.length; i++) {
    const row = invRows[i];
    if (!row || isBlankRow(row)) continue;
    const id = getCell(row, 0);
    const date = getCell(row, 1);
    const action = normalizeInvestmentAction(getCell(row, 2));
    const tickerValidation = validateExchangeTicker(getCell(row, 3));
    const shares = parseNumberCell(getCell(row, 4));
    const pricePerShare = parseNumberCell(getCell(row, 5));
    const feeRaw = getCell(row, 6);
    const fee = feeRaw === '' ? 0 : parseNumberCell(feeRaw);
    const currency = normalizeCurrencyCode(getCell(row, 7)) ?? 'USD';
    const note = unsanitizeDisplay(getCell(row, 8));

    const validShares =
      action === 'DIVIDEND'
        ? Number.isFinite(shares) && shares >= 0
        : Number.isFinite(shares) && shares > 0;

    if (
      !id ||
      isFormulaErrorCell(id) ||
      !validateISODate(date) ||
      !action ||
      !tickerValidation.valid ||
      !validShares ||
      !Number.isFinite(pricePerShare) ||
      pricePerShare < 0 ||
      !Number.isFinite(fee) ||
      fee < 0
    ) {
      continue;
    }

    investmentTxns.push({
      id,
      date,
      action,
      exchangeTicker: tickerValidation.normalized,
      shares,
      pricePerShare,
      fee,
      currency,
      note: isFormulaErrorCell(note) ? '' : note,
    });
  }

  // 5. Holdings (formula-driven; gracefully ignore blank rows and #N/A / #LOADING... / #REF!)
  const holdingRows = rawTabs.Holdings ?? [];
  for (let i = 1; i < holdingRows.length; i++) {
    const row = holdingRows[i];
    if (!row || isBlankRow(row)) continue;
    const rawTicker = getCell(row, 0);
    if (!rawTicker || isFormulaErrorCell(rawTicker)) continue;
    const tickerValidation = validateExchangeTicker(rawTicker);
    if (!tickerValidation.valid) continue;

    const rawName = unsanitizeDisplay(getCell(row, 1));
    const name = !rawName || isFormulaErrorCell(rawName) ? tickerValidation.normalized : rawName;
    const rawCurrency = getCell(row, 2);
    const currency: CurrencyCode =
      (!isFormulaErrorCell(rawCurrency) && normalizeCurrencyCode(rawCurrency)) || 'USD';

    const shares = safeHoldingNumber(row[3], 0);
    const avgCostNative = safeHoldingNumber(row[4], 0);
    const livePriceNative = safeHoldingNumber(row[5], 0);
    const dayChangeNative = safeHoldingNumber(row[6], 0);
    const dayChangePct = safeHoldingNumber(row[7], 0);
    const high52Native = safeHoldingNumber(row[8], 0);
    const low52Native = safeHoldingNumber(row[9], 0);
    const peParsed = parseNumberCell(row[10]);
    const peRatio = Number.isFinite(peParsed) ? peParsed : null;
    const rawMarketCap = getCell(row, 11);
    const marketCapDisplay =
      !rawMarketCap || isFormulaErrorCell(rawMarketCap) ? '—' : rawMarketCap;
    const fxParsed = parseNumberCell(row[12]);
    const fxToSgd = Number.isFinite(fxParsed) && fxParsed > 0
      ? fxParsed
      : currency === 'SGD'
        ? 1
        : 0;
    const rawMarketValue = parseNumberCell(row[13]);
    const marketValueSgd = Number.isFinite(rawMarketValue)
      ? rawMarketValue
      : shares * livePriceNative * fxToSgd;
    const costBasisSgd = shares * avgCostNative * fxToSgd;
    const rawTotalGain = parseNumberCell(row[14]);
    const totalGainSgd = Number.isFinite(rawTotalGain)
      ? rawTotalGain
      : marketValueSgd - costBasisSgd;
    const totalGainPct = costBasisSgd > 0 ? (totalGainSgd / costBasisSgd) * 100 : 0;
    const dayChangeSgd = shares * dayChangeNative * fxToSgd;
    const dividendsNative = safeHoldingNumber(row[15], 0);
    const dividendsSgd = dividendsNative * fxToSgd;

    const rawSpark = getCell(row, 16);
    const sparkline30d =
      !rawSpark || isFormulaErrorCell(rawSpark)
        ? []
        : rawSpark
            .split(',')
            .map((part) => Number(part.trim()))
            .filter((n) => Number.isFinite(n));

    holdingsMeta.push({
      exchangeTicker: tickerValidation.normalized,
      name,
      currency,
      shares,
      avgCostNative,
      livePriceNative,
      dayChangeNative,
      dayChangePct,
      high52Native,
      low52Native,
      peRatio,
      marketCapDisplay,
      fxToSgd,
      marketValueSgd,
      costBasisSgd,
      totalGainSgd,
      totalGainPct,
      dayChangeSgd,
      dividendsNative,
      dividendsSgd,
      sparkline30d,
      fromLiveFormula: true,
    });
  }

  // 6. Accounts
  const accountRows = rawTabs.Accounts ?? [];
  for (let i = 1; i < accountRows.length; i++) {
    const row = accountRows[i];
    if (!row || isBlankRow(row)) continue;
    const id = getCell(row, 0);
    const name = unsanitizeDisplay(getCell(row, 1));
    const kind = normalizeAccountKind(getCell(row, 2));
    const balanceSgd = parseNumberCell(getCell(row, 3));
    const institution = unsanitizeDisplay(getCell(row, 4));
    const updatedAt = getCell(row, 5);
    const note = unsanitizeDisplay(getCell(row, 6));
    const rawCurrency = getCell(row, 7);
    const rawNativeBalance = getCell(row, 8);
    const owner = unsanitizeDisplay(getCell(row, 9));

    if (
      !id ||
      isFormulaErrorCell(id) ||
      !name ||
      isFormulaErrorCell(name) ||
      !kind ||
      !Number.isFinite(balanceSgd) ||
      !institution ||
      isFormulaErrorCell(institution) ||
      !validateISODate(updatedAt)
    ) {
      continue;
    }

    const account: AccountItem = {
      id,
      name,
      kind,
      balanceSgd,
      institution,
      updatedAt,
    };
    if (note && !isFormulaErrorCell(note)) {
      account.note = note;
    }
    const parsedCurrency = rawCurrency && !isFormulaErrorCell(rawCurrency)
      ? normalizeCurrencyCode(rawCurrency)
      : null;
    if (parsedCurrency) {
      account.currency = parsedCurrency;
    }
    if (rawNativeBalance) {
      const parsedNative = parseNumberCell(rawNativeBalance);
      if (Number.isFinite(parsedNative) && parsedNative >= 0) {
        account.nativeBalance = parsedNative;
      }
    }
    if (owner && !isFormulaErrorCell(owner)) {
      account.owner = owner;
    }
    accounts.push(account);
  }

  // 7. Merchant_Rules (Schema v2 — falls back to SG defaults if tab absent)
  if (rawTabs.Merchant_Rules !== undefined) {
    const ruleRows = rawTabs.Merchant_Rules;
    for (let i = 1; i < ruleRows.length; i++) {
      const row = ruleRows[i];
      if (!row || isBlankRow(row)) continue;
      const id = getCell(row, 0);
      const pattern = unsanitizeDisplay(getCell(row, 1));
      const category = unsanitizeDisplay(getCell(row, 2));
      const type = normalizeTransactionType(getCell(row, 3));
      const entryStatus = normalizeTransactionEntryStatus(getCell(row, 4));
      const active = parseBooleanCell(getCell(row, 5), true);

      if (
        !id ||
        isFormulaErrorCell(id) ||
        !pattern ||
        !category ||
        !type
      ) {
        continue;
      }

      merchantRules.push({
        id,
        pattern,
        category,
        type,
        entryStatus,
        active,
      });
    }
  } else {
    merchantRules.push(...createDefaultSingaporeMerchantRules());
  }

  // 8. Import_Log (Schema v2)
  const logRows = rawTabs.Import_Log ?? [];
  for (let i = 1; i < logRows.length; i++) {
    const row = logRows[i];
    if (!row || isBlankRow(row)) continue;
    const id = getCell(row, 0);
    const timestamp = getCell(row, 1);
    const rawSourceType = getCell(row, 2);
    const institution = unsanitizeDisplay(getCell(row, 3));
    const statementPeriod = unsanitizeDisplay(getCell(row, 4));
    const addedCount = safeHoldingNumber(row[5], 0);
    const editedCount = safeHoldingNumber(row[6], 0);
    const removedCount = safeHoldingNumber(row[7], 0);
    const snapshotId = getCell(row, 8);

    if (!id || isFormulaErrorCell(id) || !timestamp || !institution) {
      continue;
    }

    importLogs.push({
      id,
      timestamp,
      sourceType: rawSourceType.toUpperCase() === 'IBKR' ? 'IBKR' : 'Bank',
      institution,
      statementPeriod,
      addedCount,
      editedCount,
      removedCount,
      snapshotId,
    });
  }

  // 9. Optional Schema v3 Settings tab (Key | Value | UpdatedAt)
  let settings: Record<string, string> | undefined;
  const settingsRows = rawTabs.Settings ?? [];
  if (settingsRows.length > 1) {
    const parsedSettings: Record<string, string> = {};
    for (let i = 1; i < settingsRows.length; i++) {
      const row = settingsRows[i];
      if (!row || isBlankRow(row)) continue;
      const key = unsanitizeDisplay(getCell(row, 0));
      const val = unsanitizeDisplay(String(row[1] ?? ''));
      if (!key || isFormulaErrorCell(key) || isFormulaErrorCell(val)) continue;
      parsedSettings[key] = val;
    }
    if (Object.keys(parsedSettings).length > 0) {
      settings = parsedSettings;
    }
  }

  // 10. Optional Schema v3 NetWorth_Log tab (Date | NetWorth_SGD | CashSavings_SGD | Investments_SGD | Liabilities_SGD | Source)
  let netWorthLog: AppDataState['netWorthLog'];
  const nwRows = rawTabs.NetWorth_Log ?? [];
  if (nwRows.length > 1) {
    const parsedLog: NonNullable<AppDataState['netWorthLog']> = [];
    for (let i = 1; i < nwRows.length; i++) {
      const row = nwRows[i];
      if (!row || isBlankRow(row)) continue;
      const date = getCell(row, 0);
      const netWorthSgd = parseNumberCell(row[1]);
      const cashAndSavingsSgd = parseNumberCell(row[2]);
      const investmentsSgd = parseNumberCell(row[3]);
      const liabilitiesSgd = parseNumberCell(row[4]);
      const rawSource = getCell(row, 5).toLowerCase();
      if (
        !validateISODate(date) ||
        !Number.isFinite(netWorthSgd) ||
        !Number.isFinite(cashAndSavingsSgd) ||
        !Number.isFinite(investmentsSgd) ||
        !Number.isFinite(liabilitiesSgd)
      ) {
        continue;
      }
      const source =
        rawSource === 'manual' || rawSource === 'backfill' ? rawSource : 'auto';
      parsedLog.push({
        date,
        netWorthSgd,
        cashAndSavingsSgd,
        investmentsSgd,
        liabilitiesSgd,
        source,
      });
    }
    if (parsedLog.length > 0) {
      netWorthLog = parsedLog;
    }
  }

  // 11. Optional Schema v3 Price_History tab (hidden; History90D + History1Y_Weekly + History5Y_Weekly + ManualLog_JSON)
  let priceHistory: PriceHistoryMap | undefined;
  const priceHistoryRows = rawTabs.Price_History ?? [];
  if (priceHistoryRows.length > 1) {
    const parsedMap: PriceHistoryMap = {};
    for (let i = 1; i < priceHistoryRows.length; i++) {
      const row = priceHistoryRows[i];
      if (!row || isBlankRow(row)) continue;
      const rawTicker = unsanitizeDisplay(getCell(row, 0)).toUpperCase();
      if (!rawTicker || isFormulaErrorCell(rawTicker)) continue;
      const rawCurrency = getCell(row, 1);
      const currency: CurrencyCode =
        (!isFormulaErrorCell(rawCurrency) && normalizeCurrencyCode(rawCurrency)) ||
        inferSeriesCurrency(rawTicker);
      const pts90 = parseCompactPriceSeries(String(row[2] ?? ''));
      const pts1y = parseCompactPriceSeries(String(row[3] ?? ''));
      const pts5y = parseCompactPriceSeries(String(row[4] ?? ''));
      const manualPts = parseManualPriceLogJson(
        unsanitizeDisplay(String(row[5] ?? '')),
      );
      const mergedPts = mergePricePoints(pts5y, pts1y, pts90, manualPts);
      const lastUpdated = getCell(row, 6);

      const entry: PriceHistorySeries = {
        exchangeTicker: rawTicker,
        currency,
        points: mergedPts,
        manualPoints: manualPts,
        ...(validateISODate(lastUpdated) ? { lastUpdated } : {}),
      };
      parsedMap[rawTicker] = entry;
    }
    if (Object.keys(parsedMap).length > 0) {
      priceHistory = parsedMap;
    }
  }

  // 12. Optional Schema v3 Goals tab
  const goals = parseGoalsTab(rawTabs.Goals ?? []);

  return {
    transactions,
    budgets,
    recurring,
    investmentTxns,
    holdingsMeta,
    accounts,
    merchantRules,
    importLogs,
    ...(settings ? { settings } : {}),
    ...(netWorthLog ? { netWorthLog } : {}),
    ...(priceHistory ? { priceHistory } : {}),
    ...(goals.length > 0 ? { goals } : {}),
  };
}

export function parseGoalsTab(rows: string[][]): GoalItem[] {
  const goals: GoalItem[] = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || isBlankRow(row)) continue;
    const id = getCell(row, 0);
    const name = unsanitizeDisplay(getCell(row, 1));
    const rawKind = getCell(row, 2).toLowerCase();
    const kind: GoalKind =
      rawKind === 'sinking' || rawKind === 'debt' ? rawKind : 'savings';
    const targetSgd = parseNumberCell(getCell(row, 3));
    const currentSgd = parseNumberCell(getCell(row, 4));
    const monthlyContributionSgd = parseNumberCell(getCell(row, 5));
    const targetDate = getCell(row, 6);
    const aprRaw = parseNumberCell(getCell(row, 7));
    const minPayRaw = parseNumberCell(getCell(row, 8));
    const linkedCategory = unsanitizeDisplay(getCell(row, 9));
    const note = unsanitizeDisplay(getCell(row, 10));

    if (
      !id ||
      isFormulaErrorCell(id) ||
      !name ||
      isFormulaErrorCell(name) ||
      !Number.isFinite(targetSgd) ||
      targetSgd < 0 ||
      !Number.isFinite(currentSgd) ||
      currentSgd < 0
    ) {
      continue;
    }

    const goal: GoalItem = {
      id,
      name,
      kind,
      targetSgd,
      currentSgd,
      monthlyContributionSgd:
        Number.isFinite(monthlyContributionSgd) && monthlyContributionSgd >= 0
          ? monthlyContributionSgd
          : 0,
    };
    if (targetDate && validateISODate(targetDate)) {
      goal.targetDate = targetDate;
    }
    if (Number.isFinite(aprRaw) && aprRaw >= 0) {
      goal.aprPct = aprRaw;
    }
    if (Number.isFinite(minPayRaw) && minPayRaw >= 0) {
      goal.minPaymentSgd = minPayRaw;
    }
    if (linkedCategory && !isFormulaErrorCell(linkedCategory)) {
      goal.linkedCategory = linkedCategory;
    }
    if (note && !isFormulaErrorCell(note)) {
      goal.note = note;
    }
    goals.push(goal);
  }
  return goals;
}

export function serializeGoalRows(
  goals: ReadonlyArray<GoalItem>,
): (string | number)[][] {
  return goals.map((g) => [
    sanitizeForSheetCell(g.id),
    sanitizeForSheetCell(g.name),
    g.kind,
    g.targetSgd,
    g.currentSgd,
    g.monthlyContributionSgd,
    g.targetDate ?? '',
    g.aprPct ?? '',
    g.minPaymentSgd ?? '',
    sanitizeForSheetCell(g.linkedCategory ?? ''),
    sanitizeForSheetCell(g.note ?? ''),
  ]);
}

export function serializeBudgetOptionalCols(
  budgets: ReadonlyArray<BudgetCategory>,
): (string | boolean)[][] {
  return budgets.map((b) => [Boolean(b.rollover), b.flexGroup ?? '']);
}

export function serializeSettingsRows(
  settings: Record<string, string>,
  updatedAt = new Date().toISOString(),
): (string | number | boolean)[][] {
  return Object.entries(settings)
    .filter(([key]) => key.trim().length > 0)
    .map(([key, value]) => [
      sanitizeForSheetCell(key.trim()),
      sanitizeForSheetCell(value),
      updatedAt,
    ]);
}

export function serializeNetWorthLogRows(
  entries: NonNullable<AppDataState['netWorthLog']>,
): (string | number)[][] {
  return entries.map((entry) => [
    entry.date,
    entry.netWorthSgd,
    entry.cashAndSavingsSgd,
    entry.investmentsSgd,
    entry.liabilitiesSgd,
    sanitizeForSheetCell(entry.source),
  ]);
}

export function serializeAppDataToTabRows(
  data: AppDataState,
): Record<EditableV2TabName, (string | number | boolean)[][]> {
  return {
    Transactions: data.transactions.map((t) => [
      t.id,
      t.date,
      t.type,
      sanitizeForSheetCell(t.category),
      t.amountSgd,
      sanitizeForSheetCell(t.note),
      t.recurringId ?? '',
      t.splitGroupId ?? '',
      sanitizeForSheetCell(t.account ?? ''),
      sanitizeForSheetCell(t.importSource ?? ''),
      sanitizeForSheetCell(t.externalRef ?? ''),
      t.entryStatus ?? 'Cleared',
      sanitizeForSheetCell(t.subcategory ?? ''),
      sanitizeForSheetCell(t.owner ?? ''),
    ]),
    Budgets: data.budgets.map((b) => [
      b.id,
      sanitizeForSheetCell(b.category),
      b.bucket,
      b.monthlyLimitSgd,
    ]),
    Recurring: data.recurring.map((r) => [
      r.id,
      sanitizeForSheetCell(r.name),
      sanitizeForSheetCell(r.category),
      r.amountSgd,
      r.frequency,
      r.nextDueDate,
      r.active,
      sanitizeForSheetCell(r.note ?? ''),
      r.type ?? 'Expense',
    ]),
    Investment_Txns: data.investmentTxns.map((inv) => [
      inv.id,
      inv.date,
      inv.action,
      inv.exchangeTicker,
      inv.shares,
      inv.pricePerShare,
      inv.fee,
      inv.currency,
      sanitizeForSheetCell(inv.note),
    ]),
    Accounts: data.accounts.map((a) => [
      a.id,
      sanitizeForSheetCell(a.name),
      a.kind,
      a.balanceSgd,
      sanitizeForSheetCell(a.institution),
      a.updatedAt,
      sanitizeForSheetCell(a.note ?? ''),
      a.currency ?? 'SGD',
      a.nativeBalance ?? (a.currency && a.currency !== 'SGD' ? '' : a.balanceSgd),
      sanitizeForSheetCell(a.owner ?? ''),
    ]),
    Merchant_Rules: (data.merchantRules ?? []).map((rule) => [
      rule.id,
      sanitizeForSheetCell(rule.pattern),
      sanitizeForSheetCell(rule.category),
      rule.type,
      rule.entryStatus ?? 'Cleared',
      rule.active,
    ]),
    Import_Log: (data.importLogs ?? []).map((log) => [
      log.id,
      log.timestamp,
      log.sourceType,
      sanitizeForSheetCell(log.institution),
      sanitizeForSheetCell(log.statementPeriod),
      log.addedCount,
      log.editedCount,
      log.removedCount,
      log.snapshotId,
    ]),
  };
}
