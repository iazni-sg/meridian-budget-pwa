export type TransactionType = 'Expense' | 'Income' | 'Savings';
export type BudgetBucket = 'Needs' | 'Wants' | 'Savings';
export type RecurringFrequency =
  | 'Weekly'
  | 'Biweekly'
  | 'Monthly'
  | 'Quarterly'
  | 'Yearly';
export type InvestmentAction = 'BUY' | 'SELL' | 'DIVIDEND';
export type CurrencyCode = 'SGD' | 'USD' | 'GBP' | 'HKD' | 'EUR' | 'CNH';
export type AccountKind = 'Cash' | 'Savings' | 'Debt' | 'CreditCard';

export type NavTab = 'overview' | 'activity' | 'recurring' | 'investments' | 'sheets';
export type LayoutMode = 'auto' | 'compact' | 'wide';

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD
  type: TransactionType;
  category: string;
  amountSgd: number;
  note: string;
  recurringId?: string;
  splitGroupId?: string;
}

export interface BudgetCategory {
  id: string;
  category: string;
  bucket: BudgetBucket;
  monthlyLimitSgd: number;
}

export interface RecurringItem {
  id: string;
  name: string;
  category: string;
  amountSgd: number;
  frequency: RecurringFrequency;
  nextDueDate: string; // YYYY-MM-DD
  active: boolean;
  note?: string;
}

export interface InvestmentTxn {
  id: string;
  date: string; // YYYY-MM-DD
  action: InvestmentAction;
  exchangeTicker: string; // e.g., NASDAQ:NVDA, NYSE:VOO, SGX:D05
  shares: number;
  pricePerShare: number; // Native currency
  fee: number; // Native currency
  currency: CurrencyCode;
  note: string;
}

export interface Holding {
  exchangeTicker: string;
  name: string;
  currency: CurrencyCode;
  shares: number;
  avgCostNative: number;
  livePriceNative: number;
  dayChangeNative: number;
  dayChangePct: number;
  high52Native: number;
  low52Native: number;
  peRatio: number | null;
  marketCapDisplay: string;
  fxToSgd: number;
  marketValueSgd: number;
  costBasisSgd: number;
  totalGainSgd: number;
  totalGainPct: number;
  dayChangeSgd: number;
  dividendsNative: number;
  dividendsSgd: number;
  sparkline30d: number[];
  fromLiveFormula: boolean;
}

export interface AccountItem {
  id: string;
  name: string;
  kind: AccountKind;
  balanceSgd: number; // Positive for assets, positive amount owed for Debt/CreditCard
  institution: string;
  updatedAt: string; // YYYY-MM-DD
  note?: string;
}

export interface AppDataState {
  transactions: Transaction[];
  budgets: BudgetCategory[];
  recurring: RecurringItem[];
  investmentTxns: InvestmentTxn[];
  holdingsMeta: Holding[];
  accounts: AccountItem[];
}

export interface SheetRecord {
  spreadsheetId: string;
  title: string;
  url: string;
  lastSyncedAt: string;
  tabCount: number;
}

export type HealthSeverity = 'critical' | 'warning' | 'info';

export interface HealthIssue {
  id: string;
  tab: string;
  row?: number;
  column?: string;
  severity: HealthSeverity;
  code:
    | 'MISSING_TAB'
    | 'INVALID_HEADER'
    | 'FORMULA_ERROR'
    | 'INVALID_DATE'
    | 'INVALID_NUMBER'
    | 'INVALID_TICKER'
    | 'DUPLICATE_ID'
    | 'MISSING_FIELD';
  message: string;
  repairable: boolean;
}

export interface SheetHealthReport {
  checkedAt: string;
  score: number; // 0..100
  status: 'healthy' | 'degraded' | 'corrupted';
  issues: HealthIssue[];
  totalRowsScanned: number;
  salvageableRows: number;
  corruptedRows: number;
  missingTabs: string[];
}

export interface SnapshotRecord {
  id: string;
  label: string;
  createdAt: string;
  source: 'auto' | 'manual' | 'pre-repair' | 'import';
  sheetTitle: string;
  counts: {
    transactions: number;
    budgets: number;
    recurring: number;
    investmentTxns: number;
    accounts: number;
  };
  data: AppDataState;
}

export interface EncryptedEnvelope {
  v: 1;
  alg: 'AES-GCM';
  iter: number;
  salt: string; // base64
  iv: string; // base64
  ct: string; // base64
}

export interface PinLockMeta {
  enabled: boolean;
  autoLockMinutes: number;
  failedAttempts: number;
  lockedUntil: number | null;
  verifier: EncryptedEnvelope | null;
}

export type SyncPhase = 'idle' | 'syncing' | 'synced' | 'error' | 'offline';

export interface SyncStatus {
  phase: SyncPhase;
  lastSyncedAt: string | null;
  message: string | null;
}

export interface ToastMessage {
  id: string;
  kind: 'success' | 'error' | 'info' | 'warning';
  text: string;
}

export interface BucketSummary {
  bucket: BudgetBucket;
  targetPct: number;
  actualPctOfIncome: number;
  budgetedSgd: number;
  actualSgd: number;
  remainingSgd: number;
  status: 'ok' | 'warn' | 'over';
}

export interface CategoryBudgetProgress {
  id: string;
  category: string;
  bucket: BudgetBucket;
  monthlyLimitSgd: number;
  spentSgd: number;
  remainingSgd: number;
  pctUsed: number;
  status: 'ok' | 'warn' | 'over';
}

export interface MonthlySummary {
  yearMonth: string;
  totalIncomeSgd: number;
  totalExpensesSgd: number;
  totalSavingsSgd: number;
  netCashflowSgd: number;
  savingsRatePct: number;
  buckets: BucketSummary[];
  categories: CategoryBudgetProgress[];
}

export interface PortfolioSummary {
  totalValueSgd: number;
  totalCostSgd: number;
  totalGainSgd: number;
  totalGainPct: number;
  dayChangeSgd: number;
  dayChangePct: number;
  totalDividendsSgd: number;
  holdings: Holding[];
}

export interface NetWorthSummary {
  cashAndSavingsSgd: number;
  investmentsSgd: number;
  liabilitiesSgd: number;
  netWorthSgd: number;
}

export type IbkrStatementKind =
  | 'ytd'
  | 'daily'
  | 'monthly'
  | 'annual'
  | 'transaction_history'
  | 'custom'
  | 'unknown';

export type IbkrImportMode = 'holdings_snapshot' | 'trades_ledger';
export type IbkrReplaceScope = 'replace_all' | 'replace_ibkr_only';

export interface IbkrParsedPosition {
  symbol: string;
  exchangeTicker: string;
  listingExchange: string;
  name: string;
  currency: CurrencyCode;
  quantity: number;
  costPriceNative: number;
  costBasisNative: number;
  closePriceNative: number;
  marketValueNative: number;
  unrealizedPnlNative: number;
  needsExchangeReview: boolean;
}

export interface IbkrParsedTrade {
  date: string; // YYYY-MM-DD
  action: 'BUY' | 'SELL';
  symbol: string;
  exchangeTicker: string;
  shares: number;
  pricePerShare: number;
  fee: number;
  currency: CurrencyCode;
  note: string;
  needsExchangeReview?: boolean;
}

export interface IbkrParsedDividend {
  date: string; // YYYY-MM-DD
  symbol: string;
  exchangeTicker: string;
  amount: number;
  currency: CurrencyCode;
  note: string;
  needsExchangeReview?: boolean;
}

export interface IbkrParseResult {
  statementTitle: string;
  baseCurrency?: CurrencyCode;
  periodLabel: string;
  startDate: string | null;
  endDate: string | null;
  statementKind: IbkrStatementKind;
  recommendationLevel: 'recommended' | 'caution' | 'warning';
  recommendationText: string;
  positions: IbkrParsedPosition[];
  trades: IbkrParsedTrade[];
  dividends: IbkrParsedDividend[];
  skippedForexCount: number;
  skippedUnsupportedCount: number;
  warnings: string[];
}

export interface IbkrImportApplyInput {
  parsed: IbkrParseResult;
  mode: IbkrImportMode;
  replaceScope: IbkrReplaceScope;
  includeTrades?: boolean;
  includeDividends: boolean;
  tickerOverrides?: Record<string, string>;
}

export interface IbkrImportSummary {
  importedCount: number;
  skippedDuplicates: number;
  holdingsUpdated: number;
  dividendsAdded: number;
  snapshotId: string;
}

