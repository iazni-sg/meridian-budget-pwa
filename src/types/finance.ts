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
export type AccountKind =
  | 'Cash'
  | 'Savings'
  | 'Debt'
  | 'CreditCard'
  | 'CPF_OA'
  | 'CPF_SA'
  | 'CPF_MA'
  | 'CPF_RA'
  | 'SRS';

export type NavTab = 'home' | 'accounts' | 'overview' | 'budgets' | 'vault';
export type LayoutMode = 'auto' | 'compact' | 'wide';
export type ThemeMode = 'auto' | 'dark' | 'light';
export type DensityMode = 'standard' | 'compact';
export type BudgetMode = '50-30-20' | 'flex';
export type UiPreset = 'full' | 'simple';
export type GoalKind = 'savings' | 'sinking' | 'debt';
export type FlexGroup = 'fixed' | 'non_monthly' | 'flexible';

export interface GoalItem {
  id: string;
  name: string;
  kind: GoalKind;
  targetSgd: number;
  currentSgd: number;
  monthlyContributionSgd: number;
  targetDate?: string; // YYYY-MM-DD
  aprPct?: number; // annual % for debt
  minPaymentSgd?: number; // minimum monthly payment for debt
  linkedCategory?: string;
  note?: string;
}

export interface UserLayoutConfig {
  tabOrder: NavTab[];
  heroTab: NavTab;
  cardOrder: Record<NavTab, string[]>;
  hiddenCards: Record<NavTab, string[]>;
}

export type TransactionEntryStatus = 'Cleared' | 'Transfer' | 'Excluded';

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD
  type: TransactionType;
  category: string;
  subcategory?: string;
  amountSgd: number;
  note: string;
  recurringId?: string;
  splitGroupId?: string;
  account?: string;
  importSource?: string;
  externalRef?: string;
  entryStatus?: TransactionEntryStatus;
  owner?: string;
}

export interface BudgetCategory {
  id: string;
  category: string;
  bucket: BudgetBucket;
  monthlyLimitSgd: number;
  rollover?: boolean;
  flexGroup?: FlexGroup;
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
  type?: TransactionType;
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
  currency?: CurrencyCode;
  nativeBalance?: number;
  owner?: string;
}

export interface MerchantRule {
  id: string;
  pattern: string;
  category: string;
  type: TransactionType;
  entryStatus?: TransactionEntryStatus;
  active: boolean;
}

export interface ImportLogEntry {
  id: string;
  timestamp: string;
  sourceType: 'Bank' | 'IBKR';
  institution: string;
  statementPeriod: string;
  addedCount: number;
  editedCount: number;
  removedCount: number;
  snapshotId: string;
}

export interface PriceHistoryPoint {
  date: string; // YYYY-MM-DD
  close: number;
}

export interface PriceHistorySeries {
  exchangeTicker: string;
  currency: CurrencyCode;
  points: PriceHistoryPoint[];
  manualPoints?: PriceHistoryPoint[];
  lastUpdated?: string;
}

export type PriceHistoryMap = Record<string, PriceHistorySeries>;

export type PerformanceRange =
  | '1W'
  | 'MTD'
  | '1M'
  | '3M'
  | 'YTD'
  | '1Y'
  | '2Y'
  | '5Y'
  | 'All';

export type PerformanceMetric = 'value' | 'pnl' | 'twr';

export type DisplayCurrency = 'SGD' | 'USD' | 'GBP';

export type BuiltInBenchmarkId = 'LON:CSPX' | 'LON:CNDX' | 'LON:VWRA' | 'LON:VALU';
export type BenchmarkId = BuiltInBenchmarkId | (string & {});

export interface AppDataState {
  transactions: Transaction[];
  budgets: BudgetCategory[];
  recurring: RecurringItem[];
  investmentTxns: InvestmentTxn[];
  holdingsMeta: Holding[];
  accounts: AccountItem[];
  merchantRules: MerchantRule[];
  importLogs: ImportLogEntry[];
  settings?: Record<string, string>;
  netWorthLog?: NetWorthSnapshotEntry[];
  priceHistory?: PriceHistoryMap;
  goals?: GoalItem[];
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
    | 'MISSING_FIELD'
    | 'SCHEMA_UPGRADE_AVAILABLE';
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

export interface PasskeyConfig {
  enabled: boolean;
  credentialId: string; // base64url
  prfSalt: string; // base64
  wrappedPin: EncryptedEnvelope;
  autoPrompt?: boolean;
  label?: string;
  createdAt: string;
}

export interface RecoveryKeyConfig {
  enabled: boolean;
  wrappedPin: EncryptedEnvelope;
  createdAt: string;
}

export type VaultLockReason = 'startup' | 'inactivity' | 'manual';

export interface PinLockMeta {
  enabled: boolean;
  autoLockMinutes: number;
  pinLength?: number;
  failedAttempts: number;
  lockedUntil: number | null;
  verifier: EncryptedEnvelope | null;
  passkey?: PasskeyConfig | null;
  recovery?: RecoveryKeyConfig | null;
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
  unbudgetedSpentSgd?: number;
  netCashflowSgd: number;
  savingsRatePct: number;
  buckets: BucketSummary[];
  categories: CategoryBudgetProgress[];
}

export interface NetWorthSnapshotEntry {
  date: string;
  netWorthSgd: number;
  cashAndSavingsSgd: number;
  investmentsSgd: number;
  liabilitiesSgd: number;
  source: 'auto' | 'manual' | 'backfill';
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
  retirementSgd?: number;
  liquidNetWorthSgd?: number;
  netWorthSgd: number;
}

export interface SyncConflictCounts {
  transactions: number;
  budgets: number;
  recurring: number;
  investmentTxns: number;
  accounts: number;
  goals: number;
}

export interface SyncConflictSummary {
  detectedAt: string;
  localDirtyCount: number;
  localCounts: SyncConflictCounts;
  remoteCounts: SyncConflictCounts;
  addedLocallyCount: number;
  addedRemotelyCount: number;
  modifiedBothCount: number;
  remoteTitle: string;
  remoteData: AppDataState;
  remoteRawTabs?: Record<string, string[][]>;
  remoteTabTitles?: string[];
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
  autoSyncToSheets?: boolean;
}

export interface IbkrImportSummary {
  importedCount: number;
  skippedDuplicates: number;
  holdingsUpdated: number;
  dividendsAdded: number;
  snapshotId: string;
  syncedToSheets?: boolean;
}

export type BankInstitution = 'UOB' | 'DBS' | 'OCBC' | 'CITI' | 'HSBC' | 'GENERIC';

export type BankStatementKind =
  | 'uob_bank_pdf'
  | 'uob_cc_pdf'
  | 'checkmcc_csv'
  | 'dbs_pdf'
  | 'dbs_csv'
  | 'ocbc_pdf'
  | 'ocbc_csv'
  | 'citi_pdf'
  | 'citi_csv'
  | 'hsbc_pdf'
  | 'hsbc_csv'
  | 'generic_csv';

export interface ParsedBankRow {
  tempId: string;
  date: string; // YYYY-MM-DD
  postDate?: string; // YYYY-MM-DD
  description: string;
  amountSgd: number;
  direction: 'debit' | 'credit';
  type: TransactionType;
  category: string;
  entryStatus: TransactionEntryStatus;
  accountName: string;
  importSource: string;
  subcategory?: string;
  externalRef: string;
  foreignCurrencyNote?: string;
  matchedRuleId?: string;
  isDuplicate: boolean;
  included: boolean;
}

export interface BankBalanceCheck {
  checked: boolean;
  balanced: boolean;
  expectedDeltaSgd?: number;
  computedDeltaSgd?: number;
  discrepancySgd: number;
  note: string;
}

export interface ParsedBankStatement {
  fileName: string;
  institution: BankInstitution;
  kind: BankStatementKind;
  isBeta: boolean;
  accountName: string;
  accountKind: AccountKind;
  periodLabel: string;
  statementDate?: string;
  openingBalance?: number;
  closingBalance?: number;
  amountToPay?: number;
  totalDebits: number;
  totalCredits: number;
  needsYearSelection?: boolean;
  inferredYearMonth?: string;
  balanceCheck: BankBalanceCheck;
  rows: ParsedBankRow[];
  warnings: string[];
}

export interface BankAccountBalanceProposal {
  accountId?: string;
  name: string;
  kind: AccountKind;
  institution: string;
  oldBalanceSgd: number | null;
  newBalanceSgd: number;
  updatedAt: string;
  include: boolean;
}

export interface RecurringReconciliationProposal {
  recurringId: string;
  recurringName: string;
  matchedRowTempId: string;
  matchedRowDate: string;
  matchedRowDescription: string;
  matchedRowAmountSgd: number;
  scheduleAmountSgd: number;
  frequency: RecurringFrequency;
  currentNextDueDate: string;
  proposedNextDueDate: string;
  willAdvanceDueDate: boolean;
  overlappingTxnId?: string;
  overlappingTxnDate?: string;
  overlappingTxnAmountSgd?: number;
  overlappingTxnNote?: string;
  amountDrifted: boolean;
  updateScheduleAmount: boolean;
  include: boolean;
}

export interface RecurringNewScheduleProposal {
  key: string;
  name: string;
  category: string;
  type: TransactionType;
  amountSgd: number;
  frequency: RecurringFrequency;
  nextDueDate: string;
  occurrences: number;
  confidence: 'high' | 'medium';
  reason: string;
  include: boolean;
}

export type BankImportConflictAction = 'merge' | 'keep_both' | 'skip';

export interface BankImportConflictResolution {
  rowTempId: string;
  existingTransactionId: string;
  action: BankImportConflictAction;
  useBankPostDate?: boolean;
}

export interface BankImportApplyInput {
  statements: ParsedBankStatement[];
  rowsToAdd: ParsedBankRow[];
  accountUpdates: BankAccountBalanceProposal[];
  recurringReconciliations?: RecurringReconciliationProposal[];
  newRecurringSchedules?: RecurringNewScheduleProposal[];
  conflictResolutions?: BankImportConflictResolution[];
  autoSyncToSheets?: boolean;
}

export interface BankImportApplyResult {
  addedCount: number;
  editedAccountsCount: number;
  skippedCount: number;
  transferCount: number;
  mergedOverlapCount?: number;
  mergedConflictCount?: number;
  skippedConflictCount?: number;
  advancedRecurringCount?: number;
  addedRecurringCount?: number;
  snapshotId: string;
  syncedToSheets: boolean;
}

export type LedgerConflictAction = 'merge' | 'delete' | 'not_dup';

export interface ResolveLedgerConflictInput {
  manualTransactionId: string;
  bankTransactionId: string;
  action: LedgerConflictAction;
  useBankPostDate?: boolean;
  deleteTarget?: 'manual' | 'bank';
}

export interface AppsScriptBridgeConfig {
  webAppUrl: string;
  secret: string;
  spreadsheetTitle?: string;
  spreadsheetId?: string;
  spreadsheetUrl?: string;
  lastVerifiedAt?: string;
  driveReady?: boolean;
  allowedFolderLocked?: boolean;
}

export interface CachedGoogleOAuthToken {
  accessToken: string;
  expiresAt: number;
  grantedScopes: string[];
}

export type DriveStatementCategory = 'bank' | 'ibkr';
export type DriveScanFileStatus = 'new' | 'updated' | 'imported' | 'ignored';

export interface DriveStatementFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  modifiedTime: string;
  md5Checksum?: string;
  parentFolderName?: string;
  webViewLink?: string;
}

export interface DriveSeenFileRecord {
  fileId: string;
  name: string;
  modifiedTime: string;
  md5Checksum?: string;
  status: 'imported' | 'ignored';
  recordedAt: string;
}

export interface DriveStatementFolderConfig {
  folderId: string;
  folderName: string;
  folderUrl: string;
  includeSubfolders: boolean;
  autoScanOnOpen: boolean;
  linkedAt: string;
  lastScannedAt?: string;
  seenFiles: Record<string, DriveSeenFileRecord>;
}

export interface DriveScanItem {
  file: DriveStatementFile;
  category: DriveStatementCategory;
  status: DriveScanFileStatus;
  isDemo?: boolean;
}

export interface DrivePreparedReviewBatch {
  bankFiles: File[];
  bankDriveFiles: DriveStatementFile[];
  ibkrFiles: File[];
  ibkrDriveFiles: DriveStatementFile[];
}

