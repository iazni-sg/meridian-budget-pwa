import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { decryptJson, encryptJson, isEncryptedEnvelope } from '../security/crypto';
import {
  enrollPasskeyForPin,
  isPasskeySilentDismissError,
  unlockWithPasskeyConfig,
} from '../security/passkey';
import {
  APP_PREFS_KEY,
  createRecoveryKeyConfig,
  disablePinLock,
  enablePinLock,
  FIXED_PIN_LENGTH,
  loadPinMeta,
  rotatePinMeta,
  setPasskeyAutoPromptOnPinMeta,
  setPasskeyOnPinMeta,
  setRecoveryOnPinMeta,
  unwrapPinWithRecoveryKey,
  VAULT_DATA_KEY,
  verifyPin,
  wipeLocalVault,
} from '../security/pinLock';
import {
  extractDriveFolderId,
  extractSpreadsheetId,
  validateAppsScriptBridgeUrl,
  validateBridgeSecret,
  validateClientId,
  validateExchangeTicker,
} from '../security/validation';
import {
  clearStoredBridgeConfig,
  clearStoredOAuthCache,
  loadEncryptedBridgeConfig,
  loadEncryptedOAuthCache,
  saveEncryptedBridgeConfig,
  saveEncryptedOAuthCache,
} from '../security/vaultSecrets';
import {
  downloadDriveFileViaBridge,
  ensureSchemaV2ViaBridge,
  fetchWorkbookViaBridge,
  initializeWorkbookViaBridge,
  listDriveStatementFilesViaBridge,
  pingAppsScriptBridge,
  repairWorkbookViaBridge,
  syncWorkbookViaBridge,
  verifyDriveFolderViaBridge,
} from '../services/appsScriptBridge';
import { exportAllTabsCsvBundle } from '../services/csvExport';
import {
  parseCategoryStyles,
  serializeCategoryStyles,
  type CategoryStyle,
} from '../services/visualRegistry';
import {
  createBlankTemplateData,
  createCorruptedDemoRawTabs,
  createStarterSingaporeData,
} from '../services/demoData';
import {
  buildDriveFolderUrl,
  capSeenFilesRecord,
  classifyDriveFileStatus,
  classifyDriveStatementKind,
  createDemoDriveScanBundle,
  downloadDriveFileAsFile,
  listDriveStatementFiles,
  mergeDriveFolderConfigs,
  parseDriveFolderConfigJson,
  serializeDriveFolderConfig,
  verifyDriveFolder,
} from '../services/driveStatements';
import {
  authorizeGoogleDriveReadOnly,
  getTokenSessionSnapshot,
  getValidToken,
  hasDriveReadScope,
  hydrateTokenSession,
  isSignedIn as checkGoogleSignedIn,
  signInWithGoogle,
  signOutGoogle as revokeGoogleSession,
  trySilentGoogleSignIn,
} from '../services/googleAuth';
import { buildIbkrImportPlan } from '../services/ibkrParser';
import {
  INSURANCE_POLICIES_SETTINGS_KEY,
  parsePoliciesFromSettings,
  serializePoliciesForSettings,
  type InsurancePolicy,
} from '../services/insurancePolicies';
import {
  cloneCleanToNewSheet,
  diagnoseWorkbook,
  repairSpreadsheetInPlace,
  salvageCleanData,
} from '../services/sheetDoctor';
import {
  createFreshSpreadsheet,
  ensureSchemaV2,
  fetchWorkbook,
  syncAllInputTabs,
  syncOptionalGoalsTab,
  syncOptionalNetWorthLogTab,
  syncOptionalPriceHistoryTab,
  syncOptionalSettingsTab,
  type FetchedWorkbook,
} from '../services/sheetsApi';
import {
  detectStarterDemoItems,
  type StarterDemoSummary,
  type TemplateCleanupSelection,
} from '../services/templateCleanup';
import { upsertDailyNetWorthSnapshot } from '../services/netWorthHistory';
import {
  fetchHistoricalPricesFromApi,
  inferSeriesCurrency,
  mergePricePoints,
  parseCustomBenchmarksSetting,
  synthesizeDemoPriceSeries,
  upsertDailyPriceSnapshots,
} from '../services/priceHistory';
import {
  createDefaultLayoutConfig,
  parseLayoutConfigJson,
  sanitizeLayoutConfig,
  serializeLayoutConfig,
} from '../services/layoutConfig';
import {
  applyCategoryRemap,
  type CategoryRemapStats,
} from '../services/categoryTaxonomy';
import { createDefaultSingaporeMerchantRules } from '../services/merchantRules';
import {
  ALL_WORKBOOK_TABS,
  REQUIRED_TABS,
  serializeAppDataToTabRows,
  TAB_HEADERS,
  type WorkbookTabName,
} from '../services/sheetsSchema';
import {
  isDuplicateOfExisting,
  normalizeMerchantStem,
} from '../services/recurringDetector';
import { collectHouseholdOwners } from '../services/singaporeWealth';
import {
  buildHybridMergedTransaction,
  ledgerConflictPairKey,
  parseDismissedConflictPairs,
  serializeDismissedConflictPairs,
} from '../services/statementReconciler';
import {
  computeWorkbookFingerprint,
  detectWorkbookDivergence,
  mergeWorkbooksPreferLocal,
} from '../services/syncConflict';
import {
  createSnapshotRecord,
  exportWorkbookJson,
  loadSnapshots,
  MAX_SNAPSHOTS,
  parseImportedWorkbookJson,
  saveSnapshots,
} from '../services/snapshots';
import type {
  AccountItem,
  AppDataState,
  AppsScriptBridgeConfig,
  BankImportApplyInput,
  BankImportApplyResult,
  BankImportConflictResolution,
  BudgetCategory,
  BudgetMode,
  DensityMode,
  DrivePreparedReviewBatch,
  DriveScanItem,
  DriveStatementFile,
  DriveStatementFolderConfig,
  GoalItem,
  IbkrImportApplyInput,
  IbkrImportSummary,
  ImportLogEntry,
  InvestmentTxn,
  LayoutMode,
  MonthlySummary,
  NavTab,
  NetWorthSummary,
  ParsedBankRow,
  PinLockMeta,
  PortfolioSummary,
  RecurringItem,
  ResolveLedgerConflictInput,
  RecurringReconciliationProposal,
  SheetHealthReport,
  SheetRecord,
  SnapshotRecord,
  SyncConflictSummary,
  SyncStatus,
  ThemeMode,
  ToastMessage,
  Transaction,
  UiPreset,
  UserLayoutConfig,
  VaultLockReason,
} from '../types/finance';
import {
  advanceRecurringDate,
  computeHoldingsFromLedger,
  computeMonthlyRecurringTotal,
  computeMonthlySummary,
  computeNetWorth,
  deriveInitialActiveMonth as deriveInitialMonthFromTxns,
  getCurrentYearMonth,
  getMonthTransactions,
  shiftYearMonth,
} from '../utils/calculations';

export type AppMode = 'demo' | 'live';

export type VaultSubtab = 'sync' | 'backup' | 'security' | 'display';

interface StoredAppPrefs {
  mode: AppMode;
  localOnlyMode?: boolean;
  stealthMode: boolean;
  layoutMode: LayoutMode;
  themeMode: ThemeMode;
  densityMode: DensityMode;
  budgetMode?: BudgetMode;
  uiPreset?: UiPreset;
  customBenchmarks?: string[];
  categoryStyles?: Record<string, CategoryStyle>;
  insurancePolicies?: InsurancePolicy[];
  layoutConfig?: UserLayoutConfig;
  clientId: string;
  activeSheet: SheetRecord | null;
  savedSheets: SheetRecord[];
  activeMonth: string;
  autoSyncOnImport: boolean;
  templateCleanupPrompted?: boolean;
  driveFolder?: DriveStatementFolderConfig | null;
}

interface DoctorRawTabsContext {
  rawTabs: Record<string, string[][]>;
  tabTitles: string[];
  simulated: boolean;
}

export interface PinActionResult {
  ok: boolean;
  waitSeconds?: number;
  error?: string;
  dismissed?: boolean;
  recoveryKey?: string;
}

export interface FinanceContextValue {
  mode: AppMode;
  localOnlyMode: boolean;
  data: AppDataState;
  activeMonth: string;
  activeTab: NavTab;
  activeVaultSubtab: VaultSubtab;
  stealthMode: boolean;
  layoutMode: LayoutMode;
  themeMode: ThemeMode;
  resolvedTheme: 'dark' | 'light';
  densityMode: DensityMode;
  budgetMode: BudgetMode;
  uiPreset: UiPreset;
  customBenchmarks: string[];
  categoryStyles: Record<string, CategoryStyle>;
  setCategoryStyle: (category: string, style: CategoryStyle | null) => void;
  insurancePolicies: InsurancePolicy[];
  setInsurancePolicies: (next: InsurancePolicy[]) => void;
  ownerFilter: string;
  setOwnerFilter: (owner: string) => void;
  availableOwners: string[];
  isOffline: boolean;
  pendingSyncConflict: SyncConflictSummary | null;
  resolveSyncConflict: (strategy: 'merge' | 'keep_local' | 'use_remote') => Promise<boolean>;
  dismissSyncConflict: () => void;
  simulateSyncConflict: () => void;
  userLayoutConfig: UserLayoutConfig;
  layoutEditorOpen: boolean;
  uiSwitcherOpen: boolean;
  noApiGuideOpen: boolean;
  templateCleanupOpen: boolean;
  templateCleanupSummary: StarterDemoSummary;
  syncStatus: SyncStatus;
  autoSyncOnImport: boolean;
  needsGoogleReconnect: boolean;
  legacyPinNeedsUpgrade: boolean;
  clientId: string;
  signedIn: boolean;
  bridgeConfig: AppsScriptBridgeConfig | null;
  bridgeConnected: boolean;
  bridgePersistedInVault: boolean;
  hasDriveScope: boolean;
  driveFolder: DriveStatementFolderConfig | null;
  driveScanItems: DriveScanItem[];
  driveScanning: boolean;
  driveBannerDismissed: boolean;
  activeSheet: SheetRecord | null;
  savedSheets: SheetRecord[];
  snapshots: SnapshotRecord[];
  healthReport: SheetHealthReport | null;
  pinMeta: PinLockMeta;
  pendingRecoveryKey: string | null;
  clearPendingRecoveryKey: () => void;
  locked: boolean;
  lockReason: VaultLockReason;
  toasts: ToastMessage[];
  isSyncing: boolean;

  // Derived summaries
  monthlySummary: MonthlySummary;
  monthTransactions: Transaction[];
  portfolio: PortfolioSummary;
  netWorth: NetWorthSummary;
  monthlyRecurringTotalSgd: number;

  // Navigation & UI
  setActiveTab: (tab: NavTab) => void;
  setActiveVaultSubtab: (subtab: VaultSubtab) => void;
  setActiveMonth: (yearMonth: string) => void;
  shiftActiveMonth: (delta: number) => void;
  setLayoutMode: (mode: LayoutMode) => void;
  cycleLayoutMode: () => void;
  setThemeMode: (theme: ThemeMode) => void;
  cycleThemeMode: () => void;
  setDensityMode: (density: DensityMode) => void;
  setBudgetMode: (mode: BudgetMode) => void;
  setUiPreset: (preset: UiPreset) => void;
  setUserLayoutConfig: (
    next: UserLayoutConfig | ((prev: UserLayoutConfig) => UserLayoutConfig),
  ) => void;
  resetUserLayoutConfig: () => void;
  openLayoutEditor: () => void;
  closeLayoutEditor: () => void;
  openUiSwitcher: () => void;
  closeUiSwitcher: () => void;
  openNoApiGuide: () => void;
  closeNoApiGuide: () => void;
  startLocalOnlyMode: () => void;
  openTemplateCleanup: () => void;
  closeTemplateCleanup: () => void;
  applyTemplateCleanup: (selection: TemplateCleanupSelection) => void;
  dismissReconnectBanner: () => void;
  dismissLegacyUpgradePrompt: () => void;
  dismissToast: (id: string) => void;
  pushToast: (kind: ToastMessage['kind'], text: string) => void;

  // Transactions CRUD
  addTransaction: (input: Omit<Transaction, 'id'>) => Transaction;
  addSplitTransactions: (
    items: Array<Omit<Transaction, 'id' | 'splitGroupId'>>,
  ) => Transaction[];
  updateTransaction: (id: string, patch: Partial<Omit<Transaction, 'id'>>) => void;
  deleteTransaction: (id: string) => void;
  duplicateTransaction: (id: string) => Transaction | null;

  // Budget categories CRUD
  addCategory: (input: Omit<BudgetCategory, 'id'>) => BudgetCategory;
  updateCategory: (id: string, patch: Partial<Omit<BudgetCategory, 'id'>>) => void;
  deleteCategory: (id: string) => void;
  remapCategories: (mapping: Record<string, string>) => Promise<CategoryRemapStats>;

  // Recurring CRUD & advance
  addRecurring: (input: Omit<RecurringItem, 'id'>) => RecurringItem;
  updateRecurring: (id: string, patch: Partial<Omit<RecurringItem, 'id'>>) => void;
  deleteRecurring: (id: string) => void;
  logAndAdvanceRecurring: (id: string) => void;

  // Investment transactions CRUD
  addInvestmentTxn: (input: Omit<InvestmentTxn, 'id'>) => InvestmentTxn;
  updateInvestmentTxn: (
    id: string,
    patch: Partial<Omit<InvestmentTxn, 'id'>>,
  ) => void;
  deleteInvestmentTxn: (id: string) => void;
  importIbkrStatement: (input: IbkrImportApplyInput) => Promise<IbkrImportSummary>;
  importBankStatements: (input: BankImportApplyInput) => Promise<BankImportApplyResult>;
  resolveLedgerConflict: (input: ResolveLedgerConflictInput) => Promise<boolean>;
  syncPriceHistoryToSheet: () => Promise<boolean>;
  addCustomBenchmark: (rawTicker: string) => { ok: boolean; error?: string };
  removeCustomBenchmark: (ticker: string) => void;
  backfillPriceHistoryWithApi: (
    provider: 'twelvedata' | 'eodhd',
    apiKey: string,
    tickers?: string[],
  ) => Promise<number>;

  // Google Drive statement folder integration
  linkDriveFolder: (urlOrId: string) => Promise<boolean>;
  unlinkDriveFolder: () => void;
  updateDriveFolderOptions: (patch: {
    includeSubfolders?: boolean;
    autoScanOnOpen?: boolean;
  }) => void;
  authorizeDriveReadOnly: () => Promise<boolean>;
  scanDriveFolder: (options?: { silent?: boolean }) => Promise<DriveScanItem[]>;
  markDriveFilesSeen: (
    files: DriveStatementFile[],
    status: 'imported' | 'ignored',
  ) => void;
  downloadDriveItemsForReview: (
    items: DriveScanItem[],
  ) => Promise<DrivePreparedReviewBatch>;
  dismissDriveBanner: () => void;

  // Accounts CRUD
  addAccount: (input: Omit<AccountItem, 'id'>) => AccountItem;
  updateAccount: (id: string, patch: Partial<Omit<AccountItem, 'id'>>) => void;
  deleteAccount: (id: string) => void;

  // Goals & Sinking Funds CRUD (Track F2)
  addGoal: (input: Omit<GoalItem, 'id'>) => GoalItem;
  updateGoal: (id: string, patch: Partial<Omit<GoalItem, 'id'>>) => void;
  deleteGoal: (id: string) => void;
  contributeToGoal: (id: string, amountSgd: number) => void;
  spendFromGoal: (id: string, amountSgd: number, note?: string) => void;

  // Google Sheets & Sheet Doctor actions
  setAutoSyncOnImport: (enabled: boolean) => void;
  setClientId: (id: string) => boolean;
  signInGoogle: () => Promise<boolean>;
  signOutGoogle: () => void;
  configureAppsScriptBridge: (webAppUrl: string, secret: string) => Promise<boolean>;
  disconnectAppsScriptBridge: () => void;
  connectSheetByUrl: (urlInput: string) => Promise<boolean>;
  switchSavedSheet: (spreadsheetId: string) => Promise<boolean>;
  createFreshSheet: (
    title: string,
    template: 'starter' | 'blank',
  ) => Promise<boolean>;
  syncNow: () => Promise<boolean>;
  upgradeSheetSchemaV2: () => Promise<boolean>;
  runSheetDoctor: (
    simulateCorruption?: boolean,
  ) => Promise<SheetHealthReport | null>;
  repairSheetInPlace: () => Promise<boolean>;
  cloneCleanSheet: (newTitle?: string) => Promise<boolean>;

  // Snapshots & Backup / Export actions
  saveSnapshot: (
    label: string,
    source?: SnapshotRecord['source'],
  ) => Promise<SnapshotRecord>;
  restoreSnapshot: (id: string) => void;
  deleteSnapshot: (id: string) => void;
  importBackupJson: (text: string) => boolean;
  exportBackupJson: () => string;
  exportAllCsv: () => Record<WorkbookTabName, string>;

  // Security & PIN Lock + Passkey actions
  setupPin: (pin: string, autoLockMinutes?: number) => Promise<PinActionResult>;
  changePin: (currentPin: string, newPin: string) => Promise<PinActionResult>;
  resetPinWithRecoveryKey: (
    recoveryKey: string,
    newPin: string,
  ) => Promise<PinActionResult>;
  regenerateRecoveryKey: () => Promise<PinActionResult>;
  migrateToSixDigitPin: (newSixPin: string) => Promise<PinActionResult>;
  unlockWithPin: (pin: string) => Promise<PinActionResult>;
  unlockWithPasskey: (options?: {
    silent?: boolean;
    signal?: AbortSignal;
  }) => Promise<PinActionResult>;
  setupPasskey: () => Promise<PinActionResult>;
  removePasskey: () => void;
  setPasskeyAutoPrompt: (enabled: boolean) => void;
  lockNow: () => void;
  removePin: (pin: string) => Promise<PinActionResult>;
  wipeVault: () => void;
  toggleStealthMode: () => void;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

let idCounter = 0;
function makeId(prefix: string): string {
  idCounter += 1;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now()}-${idCounter}`;
}

function getLocalStorageSafe(): Storage | null {
  try {
    return typeof globalThis.localStorage !== 'undefined'
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

function isValidAppDataShape(val: unknown): val is AppDataState {
  if (!val || typeof val !== 'object') return false;
  const record = val as Record<string, unknown>;
  return (
    Array.isArray(record.transactions) &&
    Array.isArray(record.budgets) &&
    Array.isArray(record.recurring) &&
    Array.isArray(record.investmentTxns) &&
    Array.isArray(record.accounts)
  );
}

function normalizeLoadedAppData(raw: AppDataState): AppDataState {
  return {
    transactions: raw.transactions ?? [],
    budgets: raw.budgets ?? [],
    recurring: raw.recurring ?? [],
    investmentTxns: raw.investmentTxns ?? [],
    holdingsMeta: Array.isArray(raw.holdingsMeta) ? raw.holdingsMeta : [],
    accounts: raw.accounts ?? [],
    merchantRules:
      Array.isArray(raw.merchantRules) && raw.merchantRules.length > 0
        ? raw.merchantRules
        : createDefaultSingaporeMerchantRules(),
    importLogs: Array.isArray(raw.importLogs) ? raw.importLogs : [],
    ...(raw.settings ? { settings: raw.settings } : {}),
    ...(Array.isArray(raw.netWorthLog) ? { netWorthLog: raw.netWorthLog } : {}),
    ...(raw.priceHistory ? { priceHistory: raw.priceHistory } : {}),
    ...(Array.isArray(raw.goals) ? { goals: raw.goals } : {}),
  };
}

function deriveInitialActiveMonth(data: AppDataState): string {
  return deriveInitialMonthFromTxns(data.transactions);
}

function loadStoredPrefs(): Partial<StoredAppPrefs> {
  const storage = getLocalStorageSafe();
  if (!storage) return {};
  try {
    const raw = storage.getItem(APP_PREFS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Partial<StoredAppPrefs>;
  } catch {
    return {};
  }
}

function saveStoredPrefs(prefs: StoredAppPrefs): void {
  const storage = getLocalStorageSafe();
  if (!storage) return;
  try {
    storage.setItem(APP_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

function loadPlainVaultData(): AppDataState | null {
  const storage = getLocalStorageSafe();
  if (!storage) return null;
  try {
    const raw = storage.getItem(VAULT_DATA_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (isEncryptedEnvelope(parsed)) {
      return null;
    }
    if (isValidAppDataShape(parsed)) {
      return normalizeLoadedAppData(parsed);
    }
    return null;
  } catch {
    return null;
  }
}

function buildLocalRawTabs(data: AppDataState): {
  rawTabs: Record<string, string[][]>;
  tabTitles: string[];
} {
  const serialized = serializeAppDataToTabRows(data);
  const rawTabs: Record<string, string[][]> = {
    Transactions: [
      [...TAB_HEADERS.Transactions],
      ...serialized.Transactions.map((row) => row.map((c) => String(c))),
    ],
    Budgets: [
      [...TAB_HEADERS.Budgets],
      ...serialized.Budgets.map((row) => [...row.map((c) => String(c)), '0', '0']),
    ],
    Recurring: [
      [...TAB_HEADERS.Recurring],
      ...serialized.Recurring.map((row) => row.map((c) => String(c))),
    ],
    Investment_Txns: [
      [...TAB_HEADERS.Investment_Txns],
      ...serialized.Investment_Txns.map((row) => row.map((c) => String(c))),
    ],
    Holdings: [
      [...TAB_HEADERS.Holdings],
      ...data.holdingsMeta.map((h) => [
        h.exchangeTicker,
        h.name,
        h.currency,
        String(h.shares),
        String(h.avgCostNative),
        String(h.livePriceNative),
        String(h.dayChangeNative),
        String(h.dayChangePct),
        String(h.high52Native),
        String(h.low52Native),
        h.peRatio === null ? '' : String(h.peRatio),
        h.marketCapDisplay,
        String(h.fxToSgd),
        String(h.marketValueSgd),
        String(h.totalGainSgd),
        String(h.dividendsNative),
        h.sparkline30d.join(','),
      ]),
    ],
    Accounts: [
      [...TAB_HEADERS.Accounts],
      ...serialized.Accounts.map((row) => row.map((c) => String(c))),
    ],
    Merchant_Rules: [
      [...TAB_HEADERS.Merchant_Rules],
      ...serialized.Merchant_Rules.map((row) => row.map((c) => String(c))),
    ],
    Import_Log: [
      [...TAB_HEADERS.Import_Log],
      ...serialized.Import_Log.map((row) => row.map((c) => String(c))),
    ],
  };

  return { rawTabs, tabTitles: [...ALL_WORKBOOK_TABS] };
}

function upsertSheetRecord(
  list: SheetRecord[],
  record: SheetRecord,
): SheetRecord[] {
  const filtered = list.filter((s) => s.spreadsheetId !== record.spreadsheetId);
  return [record, ...filtered];
}

function triggerFileDownload(
  filename: string,
  content: string,
  mimeType: string,
): void {
  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return;
  }
  const blob = new Blob([content], { type: mimeType });
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(href);
  }, 1000);
}

export function FinanceProvider({ children }: { children: ReactNode }) {
  const initialPinMeta = useMemo(() => loadPinMeta(), []);
  const initialPrefs = useMemo(() => loadStoredPrefs(), []);

  const initialData = useMemo(() => {
    if (initialPinMeta.enabled) {
      // Keep zero plaintext financial data in memory while vault is locked
      return createBlankTemplateData();
    }
    return loadPlainVaultData() ?? createStarterSingaporeData();
  }, [initialPinMeta.enabled]);

  const [pinMeta, setPinMeta] = useState<PinLockMeta>(initialPinMeta);
  const [locked, setLocked] = useState<boolean>(initialPinMeta.enabled);
  const [lockReason, setLockReason] = useState<VaultLockReason>('startup');
  const [data, setData] = useState<AppDataState>(initialData);
  const [mode, setMode] = useState<AppMode>(
    initialPrefs.mode === 'live' && checkGoogleSignedIn() ? 'live' : 'demo',
  );
  // "Always current month" on open: ignore any persisted last-viewed activeMonth.
  const [activeMonth, setActiveMonthState] = useState<string>(() => getCurrentYearMonth());
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [stealthMode, setStealthMode] = useState<boolean>(
    Boolean(initialPrefs.stealthMode),
  );
  const [layoutMode, setLayoutModeState] = useState<LayoutMode>(() => {
    const saved = initialPrefs.layoutMode;
    return saved === 'compact' || saved === 'wide' || saved === 'auto'
      ? saved
      : 'auto';
  });
  const [themeMode, setThemeModeState] = useState<ThemeMode>(() => {
    const saved = initialPrefs.themeMode;
    return saved === 'auto' || saved === 'dark' || saved === 'light'
      ? saved
      : 'auto';
  });
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function'
    ) {
      return !window.matchMedia('(prefers-color-scheme: light)').matches;
    }
    return true;
  });
  const resolvedTheme: 'dark' | 'light' =
    themeMode === 'auto' ? (systemPrefersDark ? 'dark' : 'light') : themeMode;
  const [densityMode, setDensityModeState] = useState<DensityMode>(() => {
    const saved = initialPrefs.densityMode;
    return saved === 'compact' || saved === 'standard' ? saved : 'standard';
  });
  const [localOnlyMode, setLocalOnlyMode] = useState<boolean>(() =>
    Boolean(initialPrefs.localOnlyMode),
  );
  const [activeVaultSubtab, setActiveVaultSubtab] =
    useState<VaultSubtab>('sync');
  const [budgetMode, setBudgetModeState] = useState<BudgetMode>(() =>
    initialPrefs.budgetMode === 'flex' ? 'flex' : '50-30-20',
  );
  const [uiPreset, setUiPresetState] = useState<UiPreset>(() =>
    initialPrefs.uiPreset === 'simple' ? 'simple' : 'full',
  );
  const [customBenchmarks, setCustomBenchmarksState] = useState<string[]>(() =>
    parseCustomBenchmarksSetting((initialPrefs.customBenchmarks ?? []).join(',')),
  );
  const [categoryStyles, setCategoryStylesState] = useState<
    Record<string, CategoryStyle>
  >(() =>
    initialPrefs.categoryStyles
      ? parseCategoryStyles(JSON.stringify(initialPrefs.categoryStyles))
      : {},
  );
  const setCategoryStyle = useCallback(
    (category: string, style: CategoryStyle | null) => {
      const key = category.trim();
      if (!key) return;
      setCategoryStylesState((prev) => {
        const next = { ...prev };
        if (style) {
          next[key] = style;
        } else {
          delete next[key];
        }
        return next;
      });
    },
    [],
  );
  const [insurancePolicies, setInsurancePoliciesState] = useState<InsurancePolicy[]>(
    () => parsePoliciesFromSettings(initialPrefs.insurancePolicies),
  );
  const setInsurancePolicies = useCallback((next: InsurancePolicy[]) => {
    setInsurancePoliciesState(
      parsePoliciesFromSettings(serializePoliciesForSettings(next)),
    );
  }, []);
  const [ownerFilter, setOwnerFilter] = useState<string>('ALL');
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [pendingSyncConflict, setPendingSyncConflict] =
    useState<SyncConflictSummary | null>(null);
  const [userLayoutConfig, setUserLayoutConfigState] =
    useState<UserLayoutConfig>(() =>
      sanitizeLayoutConfig(initialPrefs.layoutConfig),
    );
  const [layoutEditorOpen, setLayoutEditorOpen] = useState<boolean>(false);
  const [uiSwitcherOpen, setUiSwitcherOpen] = useState<boolean>(false);
  const [noApiGuideOpen, setNoApiGuideOpen] = useState<boolean>(false);
  const [pendingRecoveryKey, setPendingRecoveryKey] = useState<string | null>(
    null,
  );
  const clearPendingRecoveryKey = useCallback(() => {
    setPendingRecoveryKey(null);
  }, []);
  const [templateCleanupOpen, setTemplateCleanupOpen] = useState<boolean>(false);
  const [templateCleanupPrompted, setTemplateCleanupPrompted] =
    useState<boolean>(() => Boolean(initialPrefs.templateCleanupPrompted));
  const withDailyCheckpoint = useCallback((state: AppDataState): AppDataState => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const portfolioVal = computeHoldingsFromLedger(
      state.investmentTxns,
      state.holdingsMeta,
    ).totalValueSgd;
    const nwSummary = computeNetWorth(state.accounts, portfolioVal);
    return {
      ...state,
      priceHistory:
        state.holdingsMeta.length > 0
          ? upsertDailyPriceSnapshots(state.priceHistory, state.holdingsMeta, todayIso)
          : state.priceHistory,
      netWorthLog: upsertDailyNetWorthSnapshot(
        state.netWorthLog,
        nwSummary,
        todayIso,
        'auto',
      ),
    };
  }, []);
  const [clientId, setClientIdState] = useState<string>(
    typeof initialPrefs.clientId === 'string' ? initialPrefs.clientId : '',
  );
  const [autoSyncOnImport, setAutoSyncOnImportState] = useState<boolean>(
    initialPrefs.autoSyncOnImport ?? true,
  );
  const [needsGoogleReconnect, setNeedsGoogleReconnect] = useState<boolean>(false);
  const [dismissedLegacyUpgrade, setDismissedLegacyUpgrade] = useState<boolean>(false);
  const [dirtyTick, setDirtyTick] = useState<number>(0);
  const [signedIn, setSignedIn] = useState<boolean>(() => checkGoogleSignedIn());
  const [bridgeConfig, setBridgeConfig] = useState<AppsScriptBridgeConfig | null>(
    null,
  );
  const [hasDriveScope, setHasDriveScope] = useState<boolean>(() =>
    hasDriveReadScope(),
  );
  const [driveFolder, setDriveFolderState] =
    useState<DriveStatementFolderConfig | null>(() =>
      initialPrefs.driveFolder
        ? parseDriveFolderConfigJson(JSON.stringify(initialPrefs.driveFolder))
        : null,
    );
  const [driveScanItems, setDriveScanItems] = useState<DriveScanItem[]>([]);
  const [driveScanning, setDriveScanning] = useState<boolean>(false);
  const [driveBannerDismissed, setDriveBannerDismissed] =
    useState<boolean>(false);
  const [activeSheet, setActiveSheet] = useState<SheetRecord | null>(
    initialPrefs.activeSheet ?? null,
  );
  const [savedSheets, setSavedSheets] = useState<SheetRecord[]>(
    Array.isArray(initialPrefs.savedSheets) ? initialPrefs.savedSheets : [],
  );
  const [snapshots, setSnapshots] = useState<SnapshotRecord[]>([]);
  const [healthReport, setHealthReport] = useState<SheetHealthReport | null>(null);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    phase: 'idle',
    lastSyncedAt: initialPrefs.activeSheet?.lastSyncedAt ?? null,
    message: initialPinMeta.enabled
      ? 'Vault locked'
      : 'Demo Mode active (saved locally)',
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Active PIN stays strictly in memory while unlocked; never persisted
  const activePinRef = useRef<string | null>(null);
  const bridgeConfigRef = useRef<AppsScriptBridgeConfig | null>(null);
  const bridgeAutoSyncAttemptedRef = useRef<boolean>(false);
  const oauthCacheRestoredRef = useRef<boolean>(false);
  const doctorRawTabsRef = useRef<DoctorRawTabsContext | null>(null);
  const persistQueueRef = useRef<Promise<void>>(Promise.resolve());
  const dirtyCounterRef = useRef<number>(0);
  const lastPullMsRef = useRef<number>(0);
  const lastDriveAutoScanMsRef = useRef<number>(0);
  const driveScanInFlightRef = useRef<boolean>(false);
  const syncInFlightRef = useRef<boolean>(false);
  const silentReconnectAttemptedRef = useRef<boolean>(false);
  const lastSyncedFingerprintRef = useRef<string | null>(null);
  const performBackgroundPushRef = useRef<() => void>(() => {});
  const setBridgeConfigSync = useCallback((cfg: AppsScriptBridgeConfig | null) => {
    bridgeConfigRef.current = cfg;
    setBridgeConfig(cfg);
  }, []);
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );

  // Track browser online/offline state for offline conflict & sync awareness
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      setIsOffline(false);
    };
    const handleOffline = () => {
      setIsOffline(true);
      setSyncStatus((prev) =>
        prev.phase === 'syncing'
          ? prev
          : {
              ...prev,
              phase: 'offline',
              message:
                dirtyCounterRef.current > 0
                  ? `Offline — ${dirtyCounterRef.current} local change(s) queued`
                  : 'Offline mode (saved locally)',
            },
      );
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Sync system dark/light preference listener
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    ) {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const update = () => setSystemPrefersDark(!mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  // Apply resolved theme and density attributes to documentElement
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.dataset.density = densityMode;
    const metaTheme = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]',
    );
    if (metaTheme) {
      metaTheme.content = resolvedTheme === 'light' ? '#f4f5f7' : '#000000';
    }
  }, [resolvedTheme, densityMode]);

  const setAutoSyncOnImport = useCallback((enabled: boolean) => {
    setAutoSyncOnImportState(Boolean(enabled));
  }, []);

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (kind: ToastMessage['kind'], text: string) => {
      const id = makeId('toast');
      setToasts((prev) => [...prev.slice(-3), { id, kind, text }]);
      const timer = setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
      toastTimersRef.current.set(id, timer);
    },
    [],
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  // Load unencrypted snapshots on initial mount when PIN lock is disabled
  useEffect(() => {
    if (initialPinMeta.enabled) return;
    let cancelled = false;
    loadSnapshots()
      .then((loaded) => {
        if (!cancelled) {
          setSnapshots(loaded);
        }
      })
      .catch(() => {
        // Ignore corrupted snapshots on initial load
      });
    return () => {
      cancelled = true;
    };
  }, [initialPinMeta.enabled]);

  // Persist non-sensitive preferences
  useEffect(() => {
    saveStoredPrefs({
      mode,
      localOnlyMode,
      stealthMode,
      layoutMode,
      themeMode,
      densityMode,
      budgetMode,
      uiPreset,
      customBenchmarks,
      categoryStyles,
      insurancePolicies,
      layoutConfig: userLayoutConfig,
      clientId,
      activeSheet,
      savedSheets,
      activeMonth,
      autoSyncOnImport,
      templateCleanupPrompted,
      driveFolder,
    });
  }, [
    mode,
    localOnlyMode,
    stealthMode,
    layoutMode,
    themeMode,
    densityMode,
    budgetMode,
    uiPreset,
    customBenchmarks,
    categoryStyles,
    insurancePolicies,
    userLayoutConfig,
    clientId,
    activeSheet,
    savedSheets,
    activeMonth,
    autoSyncOnImport,
    templateCleanupPrompted,
    driveFolder,
  ]);

  // Persist vault data whenever unlocked data changes (encrypted when PIN lock enabled)
  const enqueueVaultPersist = useCallback(
    (
      nextData: AppDataState,
      pinEnabled: boolean,
      pin: string | null,
    ): Promise<void> => {
      const nextPromise = persistQueueRef.current
        .then(async () => {
          const storage = getLocalStorageSafe();
          if (!storage) return;
          if (pinEnabled) {
            if (!pin) return;
            const envelope = await encryptJson(nextData, pin);
            storage.setItem(VAULT_DATA_KEY, JSON.stringify(envelope));
          } else {
            storage.setItem(VAULT_DATA_KEY, JSON.stringify(nextData));
          }
        })
        .catch(() => {
          // Avoid unhandled rejections on storage quota or crypto error
        });
      persistQueueRef.current = nextPromise;
      return nextPromise;
    },
    [],
  );

  useEffect(() => {
    if (locked) return;
    if (pinMeta.enabled && !activePinRef.current) return;
    enqueueVaultPersist(data, pinMeta.enabled, activePinRef.current);
  }, [data, locked, pinMeta.enabled, enqueueVaultPersist]);

  const persistSnapshotList = useCallback(
    async (records: SnapshotRecord[]) => {
      const pin = pinMeta.enabled ? activePinRef.current : null;
      if (pinMeta.enabled && !pin) return;
      await saveSnapshots(records, pin ?? undefined);
    },
    [pinMeta.enabled],
  );

  // Lock helper
  const lockVaultWithReason = useCallback(
    (reason: VaultLockReason) => {
      if (!pinMeta.enabled) {
        pushToast('info', 'Enable PIN lock first to lock the vault.');
        return;
      }
      activePinRef.current = null;
      setPendingRecoveryKey(null);
      setBridgeConfigSync(null);
      bridgeAutoSyncAttemptedRef.current = false;
      oauthCacheRestoredRef.current = false;
      setLockReason(reason);
      setLocked(true);
      setData(createBlankTemplateData());
      setSnapshots([]);
      setSyncStatus((prev) => ({
        ...prev,
        message: 'Vault locked',
      }));
    },
    [pinMeta.enabled, pushToast, setBridgeConfigSync],
  );

  const lockNow = useCallback(() => {
    lockVaultWithReason('manual');
  }, [lockVaultWithReason]);

  // Inactivity auto-lock timer when PIN lock is active and unlocked
  useEffect(() => {
    if (!pinMeta.enabled || locked || pinMeta.autoLockMinutes <= 0) {
      return;
    }
    if (typeof window === 'undefined') return;

    const timeoutMs = pinMeta.autoLockMinutes * 60_000;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let lastReset = Date.now();

    const resetTimer = () => {
      const now = Date.now();
      if (now - lastReset < 1000 && timerId !== null) return;
      lastReset = now;
      if (timerId !== null) clearTimeout(timerId);
      timerId = setTimeout(() => {
        lockVaultWithReason('inactivity');
      }, timeoutMs);
    };

    resetTimer();
    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'touchstart',
    ];
    for (const evt of events) {
      window.addEventListener(evt, resetTimer, { passive: true });
    }

    return () => {
      if (timerId !== null) clearTimeout(timerId);
      for (const evt of events) {
        window.removeEventListener(evt, resetTimer);
      }
    };
  }, [pinMeta.enabled, pinMeta.autoLockMinutes, locked, lockVaultWithReason]);

  // Navigation & month helpers
  const setActiveMonth = useCallback((yearMonth: string) => {
    if (/^\d{4}-\d{2}$/.test(yearMonth.trim())) {
      setActiveMonthState(yearMonth.trim());
    }
  }, []);

  const shiftActiveMonth = useCallback((delta: number) => {
    setActiveMonthState((prev) => shiftYearMonth(prev, delta));
  }, []);

  const handleSetActiveTab = useCallback((nextTab: NavTab) => {
    if (dirtyCounterRef.current > 0) {
      performBackgroundPushRef.current();
    }
    setActiveTab(nextTab);
  }, []);

  const markLocalEdit = useCallback(
    (msg?: string) => {
      dirtyCounterRef.current += 1;
      setDirtyTick((t) => t + 1);
      setSyncStatus((prev) => ({
        phase: mode === 'live' ? 'idle' : 'synced',
        lastSyncedAt: prev.lastSyncedAt,
        message:
          msg ??
          (mode === 'live'
            ? 'Pending edits — auto-syncing shortly…'
            : 'Saved locally (Demo Mode)'),
      }));
    },
    [mode],
  );

  const maybePromptTemplateCleanup = useCallback(
    (nextState: AppDataState) => {
      if (templateCleanupPrompted) return;
      const summary = detectStarterDemoItems(nextState);
      if (
        summary.hasAny &&
        (summary.hasRealUserTransactions || summary.hasRealUserInvestments)
      ) {
        setTemplateCleanupPrompted(true);
        setTemplateCleanupOpen(true);
      }
    },
    [templateCleanupPrompted],
  );

  // Transactions CRUD
  const addTransaction = useCallback(
    (input: Omit<Transaction, 'id'>): Transaction => {
      const created: Transaction = {
        ...input,
        id: makeId('txn'),
      };
      setData((prev) => {
        const nextState = {
          ...prev,
          transactions: [created, ...prev.transactions],
        };
        queueMicrotask(() => maybePromptTemplateCleanup(nextState));
        return nextState;
      });
      markLocalEdit();
      return created;
    },
    [markLocalEdit, maybePromptTemplateCleanup],
  );

  const addSplitTransactions = useCallback(
    (
      items: Array<Omit<Transaction, 'id' | 'splitGroupId'>>,
    ): Transaction[] => {
      const splitGroupId = makeId('split');
      const created: Transaction[] = items.map((item) => ({
        ...item,
        id: makeId('txn'),
        splitGroupId,
      }));
      setData((prev) => {
        const nextState = {
          ...prev,
          transactions: [...created, ...prev.transactions],
        };
        queueMicrotask(() => maybePromptTemplateCleanup(nextState));
        return nextState;
      });
      markLocalEdit();
      pushToast('success', `Logged ${created.length} split transactions.`);
      return created;
    },
    [markLocalEdit, maybePromptTemplateCleanup, pushToast],
  );

  const updateTransaction = useCallback(
    (id: string, patch: Partial<Omit<Transaction, 'id'>>) => {
      setData((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          t.id === id ? { ...t, ...patch } : t,
        ),
      }));
      markLocalEdit();
    },
    [markLocalEdit],
  );

  const deleteTransaction = useCallback(
    (id: string) => {
      setData((prev) => ({
        ...prev,
        transactions: prev.transactions.filter((t) => t.id !== id),
      }));
      markLocalEdit();
    },
    [markLocalEdit],
  );

  const duplicateTransaction = useCallback(
    (id: string): Transaction | null => {
      const source = data.transactions.find((t) => t.id === id);
      if (!source) return null;
      const copy: Transaction = {
        id: makeId('txn'),
        date: source.date,
        type: source.type,
        category: source.category,
        ...(source.subcategory ? { subcategory: source.subcategory } : {}),
        amountSgd: source.amountSgd,
        note: source.note,
      };
      setData((prev) => ({
        ...prev,
        transactions: [copy, ...prev.transactions],
      }));
      markLocalEdit();
      pushToast('success', 'Transaction duplicated.');
      return copy;
    },
    [data.transactions, markLocalEdit, pushToast],
  );

  // Budget categories CRUD
  const addCategory = useCallback(
    (input: Omit<BudgetCategory, 'id'>): BudgetCategory => {
      const created: BudgetCategory = {
        ...input,
        id: makeId('bgt'),
      };
      setData((prev) => ({
        ...prev,
        budgets: [...prev.budgets, created],
      }));
      markLocalEdit();
      return created;
    },
    [markLocalEdit],
  );

  const updateCategory = useCallback(
    (id: string, patch: Partial<Omit<BudgetCategory, 'id'>>) => {
      let styleRename: { from: string; to: string } | null = null;
      setData((prev) => {
        const target = prev.budgets.find((b) => b.id === id);
        if (!target) return prev;
        const oldName = target.category;
        const nextName = patch.category?.trim();
        const isRename =
          Boolean(nextName) &&
          nextName!.toLowerCase() !== oldName.trim().toLowerCase();

        if (isRename && nextName) {
          styleRename = { from: oldName, to: nextName };
          const remapped = applyCategoryRemap(
            prev,
            { [oldName]: nextName },
            {},
          );
          return {
            ...remapped.data,
            budgets: remapped.data.budgets.map((b) =>
              b.id === id ? { ...b, ...patch, category: nextName } : b,
            ),
          };
        }

        return {
          ...prev,
          budgets: prev.budgets.map((b) => (b.id === id ? { ...b, ...patch } : b)),
        };
      });
      if (styleRename) {
        const rename = styleRename as { from: string; to: string };
        const oldKey = rename.from.trim().toLowerCase();
        const nextKey = rename.to.trim().toLowerCase();
        setCategoryStylesState((prevStyles) => {
          if (!prevStyles[oldKey]) return prevStyles;
          const nextStyles = { ...prevStyles };
          if (!nextStyles[nextKey]) nextStyles[nextKey] = nextStyles[oldKey];
          delete nextStyles[oldKey];
          return nextStyles;
        });
      }
      markLocalEdit();
    },
    [markLocalEdit],
  );

  const deleteCategory = useCallback(
    (id: string) => {
      setData((prev) => ({
        ...prev,
        budgets: prev.budgets.filter((b) => b.id !== id),
      }));
      markLocalEdit();
    },
    [markLocalEdit],
  );

  const remapCategories = useCallback(
    async (mapping: Record<string, string>): Promise<CategoryRemapStats> => {
      // Save a rollback snapshot before mutating historical categories
      try {
        const sheetTitle =
          activeSheet?.title ??
          (mode === 'demo' ? 'Demo Workbook' : 'Meridian Workbook');
        const record = createSnapshotRecord(
          data,
          'Pre-Category Remap',
          'pre-repair',
          sheetTitle,
        );
        const nextSnaps = [record, ...snapshots].slice(0, MAX_SNAPSHOTS);
        setSnapshots(nextSnaps);
        await persistSnapshotList(nextSnaps);
      } catch {
        // Non-fatal: proceed even if snapshot quota is tight
      }

      const result = applyCategoryRemap(data, mapping, categoryStyles);
      setData(result.data);
      setCategoryStylesState(result.categoryStyles);
      markLocalEdit();
      pushToast(
        'success',
        `Remapped ${result.stats.transactionsUpdated} txn(s), ${result.stats.budgetsRenamed + result.stats.budgetsMerged} budget(s).`,
      );
      return result.stats;
    },
    [
      activeSheet,
      categoryStyles,
      data,
      markLocalEdit,
      mode,
      persistSnapshotList,
      pushToast,
      snapshots,
    ],
  );

  // Recurring CRUD & advance
  const addRecurring = useCallback(
    (input: Omit<RecurringItem, 'id'>): RecurringItem => {
      const created: RecurringItem = {
        ...input,
        id: makeId('rec'),
      };
      setData((prev) => ({
        ...prev,
        recurring: [...prev.recurring, created],
      }));
      markLocalEdit();
      return created;
    },
    [markLocalEdit],
  );

  const updateRecurring = useCallback(
    (id: string, patch: Partial<Omit<RecurringItem, 'id'>>) => {
      setData((prev) => ({
        ...prev,
        recurring: prev.recurring.map((r) =>
          r.id === id ? { ...r, ...patch } : r,
        ),
      }));
      markLocalEdit();
    },
    [markLocalEdit],
  );

  const deleteRecurring = useCallback(
    (id: string) => {
      setData((prev) => ({
        ...prev,
        recurring: prev.recurring.filter((r) => r.id !== id),
      }));
      markLocalEdit();
    },
    [markLocalEdit],
  );

  const logAndAdvanceRecurring = useCallback(
    (id: string) => {
      const target = data.recurring.find((r) => r.id === id);
      if (!target) return;

      const matchingBudget = data.budgets.find(
        (b) =>
          b.category.trim().toLowerCase() ===
          target.category.trim().toLowerCase(),
      );
      const txnType: Transaction['type'] =
        target.type ??
        (matchingBudget?.bucket === 'Savings' ? 'Savings' : 'Expense');
      const loggedDate = target.nextDueDate;
      const nextDueDate = advanceRecurringDate(
        target.nextDueDate,
        target.frequency,
      );

      const loggedTxn: Transaction = {
        id: makeId('txn'),
        date: loggedDate,
        type: txnType,
        category: target.category,
        amountSgd: target.amountSgd,
        note: target.note ? `${target.name} — ${target.note}` : target.name,
        recurringId: target.id,
      };

      setData((prev) => ({
        ...prev,
        transactions: [loggedTxn, ...prev.transactions],
        recurring: prev.recurring.map((r) =>
          r.id === id ? { ...r, nextDueDate } : r,
        ),
      }));

      const loggedMonth = loggedDate.slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(loggedMonth) && loggedMonth !== activeMonth) {
        setActiveMonthState(loggedMonth);
      }

      markLocalEdit();
      pushToast(
        'success',
        `Logged "${target.name}" and advanced next due date to ${nextDueDate}.`,
      );
    },
    [data.recurring, data.budgets, activeMonth, markLocalEdit, pushToast],
  );

  // Investment transactions CRUD
  const addInvestmentTxn = useCallback(
    (input: Omit<InvestmentTxn, 'id'>): InvestmentTxn => {
      const created: InvestmentTxn = {
        ...input,
        exchangeTicker: input.exchangeTicker.trim().toUpperCase(),
        id: makeId('inv'),
      };
      setData((prev) => ({
        ...prev,
        investmentTxns: [created, ...prev.investmentTxns],
      }));
      markLocalEdit();
      return created;
    },
    [markLocalEdit],
  );

  const updateInvestmentTxn = useCallback(
    (id: string, patch: Partial<Omit<InvestmentTxn, 'id'>>) => {
      setData((prev) => ({
        ...prev,
        investmentTxns: prev.investmentTxns.map((inv) =>
          inv.id === id
            ? {
                ...inv,
                ...patch,
                exchangeTicker: (
                  patch.exchangeTicker ?? inv.exchangeTicker
                )
                  .trim()
                  .toUpperCase(),
              }
            : inv,
        ),
      }));
      markLocalEdit();
    },
    [markLocalEdit],
  );

  const deleteInvestmentTxn = useCallback(
    (id: string) => {
      setData((prev) => ({
        ...prev,
        investmentTxns: prev.investmentTxns.filter((inv) => inv.id !== id),
      }));
      markLocalEdit();
    },
    [markLocalEdit],
  );

  const importIbkrStatement = useCallback(
    async (input: IbkrImportApplyInput): Promise<IbkrImportSummary> => {
      const plan = buildIbkrImportPlan(
        data.investmentTxns,
        data.holdingsMeta,
        input,
      );

      const sheetTitle =
        activeSheet?.title ??
        (mode === 'demo' ? 'Demo Workbook' : 'Meridian Workbook');
      const snapRecord = createSnapshotRecord(
        data,
        'Pre-IBKR Import',
        'manual',
        sheetTitle,
      );
      const nextSnapshots = [snapRecord, ...snapshots].slice(0, MAX_SNAPSHOTS);
      setSnapshots(nextSnapshots);
      await persistSnapshotList(nextSnapshots);

      const removedCount = Math.max(
        0,
        data.investmentTxns.length + plan.importedCount - plan.nextInvestmentTxns.length,
      );
      const prevMetaByTicker = new Map(
        data.holdingsMeta.map((h) => [h.exchangeTicker.toUpperCase(), h]),
      );
      let editedCount = 0;
      for (const nextH of plan.nextHoldingsMeta) {
        const prevH = prevMetaByTicker.get(nextH.exchangeTicker.toUpperCase());
        if (
          prevH &&
          (Math.abs(prevH.shares - nextH.shares) > 1e-6 ||
            Math.abs(prevH.avgCostNative - nextH.avgCostNative) > 1e-4)
        ) {
          editedCount += 1;
        }
      }

      const logEntry: ImportLogEntry = {
        id: makeId('imp'),
        timestamp: new Date().toISOString(),
        sourceType: 'IBKR',
        institution: 'Interactive Brokers',
        statementPeriod: input.parsed.periodLabel || input.parsed.endDate || 'CSV',
        addedCount: plan.importedCount,
        editedCount,
        removedCount,
        snapshotId: snapRecord.id,
      };

      const nextData: AppDataState = withDailyCheckpoint({
        ...data,
        investmentTxns: plan.nextInvestmentTxns,
        holdingsMeta: plan.nextHoldingsMeta,
        importLogs: [logEntry, ...data.importLogs].slice(0, 100),
      });

      setData(nextData);
      maybePromptTemplateCleanup(nextData);
      setHealthReport(null);
      doctorRawTabsRef.current = null;
      markLocalEdit(
        `IBKR import (${input.parsed.statementKind.toUpperCase()}): ${plan.importedCount} rows`,
      );

      let syncedToSheets = false;
      const shouldAutoSync = input.autoSyncToSheets ?? autoSyncOnImport;
      const bridge = bridgeConfigRef.current;
      const token = getValidToken();
      if (shouldAutoSync && mode === 'live' && (bridge || (activeSheet && token))) {
        setIsSyncing(true);
        try {
          const syncRes = bridge
            ? await syncWorkbookViaBridge(bridge, nextData, {
                includePriceHistory: true,
              })
            : await syncAllInputTabs(
                activeSheet!.spreadsheetId,
                token!,
                nextData,
              );
          syncedToSheets = true;
          dirtyCounterRef.current = 0;
          lastPullMsRef.current = Date.now();
          if (activeSheet || syncRes.spreadsheetId) {
            const updatedSheet: SheetRecord = {
              spreadsheetId: activeSheet?.spreadsheetId ?? syncRes.spreadsheetId,
              title: activeSheet?.title ?? 'Meridian Workbook',
              url:
                activeSheet?.url ??
                `https://docs.google.com/spreadsheets/d/${syncRes.spreadsheetId}/edit`,
              lastSyncedAt: syncRes.lastSyncedAt,
              tabCount: ALL_WORKBOOK_TABS.length,
            };
            setActiveSheet(updatedSheet);
            setSavedSheets((prev) => upsertSheetRecord(prev, updatedSheet));
          }
          setSyncStatus({
            phase: 'synced',
            lastSyncedAt: syncRes.lastSyncedAt,
            message: `Auto-synced IBKR import at ${new Date(syncRes.lastSyncedAt).toLocaleTimeString()}`,
          });
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : 'Auto-sync to Google Sheets failed.';
          pushToast(
            'warning',
            `IBKR import saved locally, but Google Sheets auto-sync failed: ${msg}`,
          );
        } finally {
          setIsSyncing(false);
        }
      }

      const summaryParts: string[] = [];
      if (plan.holdingsUpdated > 0) {
        summaryParts.push(
          `${plan.holdingsUpdated} ${input.mode === 'holdings_snapshot' ? 'holdings' : 'trades'}`,
        );
      }
      if (plan.dividendsAdded > 0) {
        summaryParts.push(`${plan.dividendsAdded} dividends`);
      }
      if (plan.skippedDuplicates > 0) {
        summaryParts.push(`${plan.skippedDuplicates} duplicates skipped`);
      }
      if (syncedToSheets) {
        summaryParts.push('synced to Sheets');
      }
      const detail =
        summaryParts.length > 0 ? summaryParts.join(', ') : 'no new rows';
      pushToast('success', `IBKR import complete: ${detail}.`);

      return {
        importedCount: plan.importedCount,
        skippedDuplicates: plan.skippedDuplicates,
        holdingsUpdated: plan.holdingsUpdated,
        dividendsAdded: plan.dividendsAdded,
        snapshotId: snapRecord.id,
        syncedToSheets,
      };
    },
    [
      activeSheet,
      autoSyncOnImport,
      mode,
      data,
      snapshots,
      persistSnapshotList,
      withDailyCheckpoint,
      maybePromptTemplateCleanup,
      markLocalEdit,
      pushToast,
    ],
  );

  const importBankStatements = useCallback(
    async (input: BankImportApplyInput): Promise<BankImportApplyResult> => {
      const sheetTitle =
        activeSheet?.title ??
        (mode === 'demo' ? 'Demo Workbook' : 'Meridian Workbook');
      const snapRecord = createSnapshotRecord(
        data,
        'Pre-Bank Import',
        'manual',
        sheetTitle,
      );
      const nextSnapshots = [snapRecord, ...snapshots].slice(0, MAX_SNAPSHOTS);
      setSnapshots(nextSnapshots);
      await persistSnapshotList(nextSnapshots);

      const reconciliationByRowId = new Map<
        string,
        RecurringReconciliationProposal
      >();
      for (const prop of input.recurringReconciliations ?? []) {
        if (!prop.include) continue;
        reconciliationByRowId.set(prop.matchedRowTempId, prop);
      }
      const conflictByRowId = new Map<string, BankImportConflictResolution>();
      for (const resolution of input.conflictResolutions ?? []) {
        if (!resolution || !resolution.rowTempId) continue;
        conflictByRowId.set(resolution.rowTempId, resolution);
      }

      const nextExistingTxns = data.transactions.slice();
      const existingRefs = new Set<string>();
      const existingContentKeys = new Set<string>();
      for (const t of nextExistingTxns) {
        if (t.externalRef && t.externalRef.trim()) {
          existingRefs.add(t.externalRef.trim().toLowerCase());
        }
        const normNote = t.note.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 32);
        existingContentKeys.add(
          `${t.date}|${t.type}|${t.amountSgd.toFixed(2)}|${normNote}`,
        );
      }

      const addedTxns: Transaction[] = [];
      let skippedInCommit = 0;
      let mergedOverlapCount = 0;
      let mergedConflictCount = 0;
      let skippedConflictCount = 0;
      const mergedTxnIds = new Set<string>();
      const appliedReconciliations: Array<{
        proposal: RecurringReconciliationProposal;
        row: ParsedBankRow;
      }> = [];

      for (const row of input.rowsToAdd) {
        const refKey = row.externalRef.trim().toLowerCase();
        const conflictResolution = conflictByRowId.get(row.tempId);
        if (conflictResolution?.action === 'skip') {
          skippedConflictCount += 1;
          skippedInCommit += 1;
          continue;
        }
        if (conflictResolution?.action === 'merge') {
          const targetIdx = nextExistingTxns.findIndex(
            (t) => t.id === conflictResolution.existingTransactionId,
          );
          if (targetIdx >= 0) {
            const reconciliation = reconciliationByRowId.get(row.tempId);
            const merged = buildHybridMergedTransaction(
              nextExistingTxns[targetIdx],
              row,
              { useBankPostDate: Boolean(conflictResolution.useBankPostDate) },
            );
            nextExistingTxns[targetIdx] =
              reconciliation && !merged.recurringId
                ? { ...merged, recurringId: reconciliation.recurringId }
                : merged;
            if (reconciliation) {
              appliedReconciliations.push({ proposal: reconciliation, row });
            }
            if (refKey) existingRefs.add(refKey);
            mergedConflictCount += 1;
            continue;
          }
        }
        if (!row.included) continue;
        const reconciliation = reconciliationByRowId.get(row.tempId);

        if (
          reconciliation?.overlappingTxnId &&
          !mergedTxnIds.has(reconciliation.overlappingTxnId)
        ) {
          const targetIdx = nextExistingTxns.findIndex(
            (t) => t.id === reconciliation.overlappingTxnId,
          );
          if (targetIdx >= 0) {
            const existingTxn = nextExistingTxns[targetIdx];
            const nextNote = row.foreignCurrencyNote
              ? `${row.description} (${row.foreignCurrencyNote})`
              : row.description;
            nextExistingTxns[targetIdx] = {
              ...existingTxn,
              date: row.date,
              type: row.type,
              category: row.category,
              ...(row.subcategory ? { subcategory: row.subcategory } : {}),
              amountSgd: Number(row.amountSgd.toFixed(2)),
              note: nextNote,
              account: row.accountName,
              importSource: row.importSource,
              externalRef: row.externalRef,
              entryStatus: row.entryStatus,
              recurringId: reconciliation.recurringId,
            };
            mergedTxnIds.add(existingTxn.id);
            mergedOverlapCount += 1;
            if (refKey) existingRefs.add(refKey);
            appliedReconciliations.push({ proposal: reconciliation, row });
            continue;
          }
        }

        const normDesc = row.description
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')
          .slice(0, 32);
        const contentKey = `${row.date}|${row.type}|${row.amountSgd.toFixed(2)}|${normDesc}`;

        if (
          (refKey && existingRefs.has(refKey)) ||
          existingContentKeys.has(contentKey)
        ) {
          skippedInCommit += 1;
          continue;
        }
        if (refKey) existingRefs.add(refKey);
        existingContentKeys.add(contentKey);

        addedTxns.push({
          id: makeId('txn'),
          date: row.date,
          type: row.type,
          category: row.category,
          ...(row.subcategory ? { subcategory: row.subcategory } : {}),
          amountSgd: Number(row.amountSgd.toFixed(2)),
          note: row.foreignCurrencyNote
            ? `${row.description} (${row.foreignCurrencyNote})`
            : row.description,
          ...(reconciliation ? { recurringId: reconciliation.recurringId } : {}),
          account: row.accountName,
          importSource: row.importSource,
          externalRef: row.externalRef,
          entryStatus: row.entryStatus,
        });

        if (reconciliation) {
          appliedReconciliations.push({ proposal: reconciliation, row });
        }
      }

      const transferCount = addedTxns.filter(
        (t) => t.entryStatus === 'Transfer' || t.entryStatus === 'Excluded',
      ).length;

      const totalStatementRows = input.statements.reduce(
        (sum, stmt) => sum + stmt.rows.length,
        0,
      );
      const skippedCount = Math.max(
        skippedInCommit,
        totalStatementRows -
          (addedTxns.length + mergedOverlapCount + mergedConflictCount),
      );

      let nextRecurring = data.recurring.slice();
      let advancedRecurringCount = 0;

      if (appliedReconciliations.length > 0) {
        const bySchedule = new Map<
          string,
          Array<{ proposal: RecurringReconciliationProposal; row: ParsedBankRow }>
        >();
        for (const entry of appliedReconciliations) {
          const arr = bySchedule.get(entry.proposal.recurringId);
          if (arr) {
            arr.push(entry);
          } else {
            bySchedule.set(entry.proposal.recurringId, [entry]);
          }
        }

        nextRecurring = nextRecurring.map((item) => {
          const entries = bySchedule.get(item.id);
          if (!entries || entries.length === 0) return item;

          entries.sort((a, b) => a.row.date.localeCompare(b.row.date));
          let bestNextDue = item.nextDueDate;
          let nextAmount = item.amountSgd;
          let amountChanged = false;

          for (const { proposal, row } of entries) {
            if (
              /^\d{4}-\d{2}-\d{2}$/.test(proposal.proposedNextDueDate) &&
              (!/^\d{4}-\d{2}-\d{2}$/.test(bestNextDue) ||
                proposal.proposedNextDueDate > bestNextDue)
            ) {
              bestNextDue = proposal.proposedNextDueDate;
            }
            if (proposal.updateScheduleAmount && row.amountSgd > 0) {
              nextAmount = Number(row.amountSgd.toFixed(2));
              amountChanged = true;
            }
          }

          if (bestNextDue !== item.nextDueDate || amountChanged) {
            advancedRecurringCount += 1;
          }
          return {
            ...item,
            nextDueDate: bestNextDue,
            amountSgd: nextAmount,
          };
        });
      }

      let addedRecurringCount = 0;
      for (const newSched of input.newRecurringSchedules ?? []) {
        if (!newSched.include) continue;
        const cleanName = newSched.name.trim();
        if (
          !cleanName ||
          !Number.isFinite(newSched.amountSgd) ||
          newSched.amountSgd <= 0
        ) {
          continue;
        }
        const stem = normalizeMerchantStem(cleanName);
        if (
          isDuplicateOfExisting(
            {
              name: cleanName,
              stem,
              category: newSched.category,
              type: newSched.type,
              amountSgd: newSched.amountSgd,
            },
            nextRecurring,
          )
        ) {
          continue;
        }
        nextRecurring = [
          ...nextRecurring,
          {
            id: makeId('rec'),
            name: cleanName,
            category: newSched.category,
            type: newSched.type ?? 'Expense',
            amountSgd: Number(newSched.amountSgd.toFixed(2)),
            frequency: newSched.frequency,
            nextDueDate: newSched.nextDueDate,
            active: true,
            note: 'Auto-detected from imported bank statement',
          },
        ];
        addedRecurringCount += 1;
      }

      let nextAccounts = data.accounts.slice();
      let editedAccountsCount = 0;
      for (const proposal of input.accountUpdates) {
        if (!proposal.include) continue;
        const matchIdx = nextAccounts.findIndex(
          (a) =>
            (proposal.accountId && a.id === proposal.accountId) ||
            a.name.trim().toLowerCase() === proposal.name.trim().toLowerCase(),
        );
        if (matchIdx >= 0) {
          nextAccounts[matchIdx] = {
            ...nextAccounts[matchIdx],
            balanceSgd: proposal.newBalanceSgd,
            updatedAt: proposal.updatedAt,
          };
          editedAccountsCount += 1;
        } else {
          nextAccounts = [
            ...nextAccounts,
            {
              id: makeId('acc'),
              name: proposal.name,
              kind: proposal.kind,
              institution: proposal.institution,
              balanceSgd: proposal.newBalanceSgd,
              updatedAt: proposal.updatedAt,
              note: 'Added from bank statement import',
            },
          ];
          editedAccountsCount += 1;
        }
      }

      const institutions = Array.from(
        new Set(input.statements.map((s) => s.institution)),
      ).join(', ');
      const periods = Array.from(
        new Set(input.statements.map((s) => s.periodLabel)),
      )
        .join(' | ')
        .slice(0, 80);

      const logEntry: ImportLogEntry = {
        id: makeId('imp'),
        timestamp: new Date().toISOString(),
        sourceType: 'Bank',
        institution: institutions || 'Bank Import',
        statementPeriod: periods || new Date().toISOString().slice(0, 7),
        addedCount: addedTxns.length,
        editedCount:
          editedAccountsCount +
          mergedOverlapCount +
          mergedConflictCount +
          advancedRecurringCount,
        removedCount: 0,
        snapshotId: snapRecord.id,
      };

      const mergedTransactions = [...addedTxns, ...nextExistingTxns].sort(
        (a, b) => b.date.localeCompare(a.date),
      );

      const nextData: AppDataState = withDailyCheckpoint({
        ...data,
        transactions: mergedTransactions,
        accounts: nextAccounts,
        recurring: nextRecurring,
        importLogs: [logEntry, ...data.importLogs].slice(0, 100),
      });

      setData(nextData);
      maybePromptTemplateCleanup(nextData);
      setHealthReport(null);
      doctorRawTabsRef.current = null;
      markLocalEdit(
        `Bank import: +${addedTxns.length} rows (${mergedOverlapCount} overlaps merged, ${transferCount} transfers excluded)`,
      );

      let syncedToSheets = false;
      const shouldAutoSync = input.autoSyncToSheets ?? autoSyncOnImport;
      const bridge = bridgeConfigRef.current;
      const token = getValidToken();
      if (
        shouldAutoSync &&
        mode === 'live' &&
        (bridge || (activeSheet && token))
      ) {
        setIsSyncing(true);
        try {
          const syncRes = bridge
            ? await syncWorkbookViaBridge(bridge, nextData, {
                settings: {
                  layout_config: serializeLayoutConfig(userLayoutConfig),
                  theme_mode: themeMode,
                  density_mode: densityMode,
                  budget_mode: budgetMode,
                  ui_preset: uiPreset,
                  custom_benchmarks: customBenchmarks.join(','),
                  category_styles: serializeCategoryStyles(categoryStyles),
                  [INSURANCE_POLICIES_SETTINGS_KEY]:
                    serializePoliciesForSettings(insurancePolicies),
                  drive_statement_folder: serializeDriveFolderConfig(driveFolder),
                  ...(typeof data.settings?.conflict_dismissed_pairs === 'string'
                    ? {
                        conflict_dismissed_pairs: serializeDismissedConflictPairs(
                          parseDismissedConflictPairs(
                            data.settings.conflict_dismissed_pairs,
                          ),
                        ),
                      }
                    : {}),
                },
                includePriceHistory: true,
                customBenchmarks,
              })
            : await syncAllInputTabs(
                activeSheet!.spreadsheetId,
                token!,
                nextData,
              );
          syncedToSheets = true;
          dirtyCounterRef.current = 0;
          lastPullMsRef.current = Date.now();
          const resolvedId = activeSheet?.spreadsheetId ?? syncRes.spreadsheetId;
          const updatedSheet: SheetRecord = {
            spreadsheetId: resolvedId,
            title:
              activeSheet?.title ??
              bridge?.spreadsheetTitle ??
              'Meridian Workbook',
            url:
              activeSheet?.url ??
              bridge?.spreadsheetUrl ??
              `https://docs.google.com/spreadsheets/d/${resolvedId}/edit`,
            lastSyncedAt: syncRes.lastSyncedAt,
            tabCount: ALL_WORKBOOK_TABS.length,
          };
          setActiveSheet(updatedSheet);
          setSavedSheets((prev) => upsertSheetRecord(prev, updatedSheet));
          setSyncStatus({
            phase: 'synced',
            lastSyncedAt: syncRes.lastSyncedAt,
            message: `Auto-synced bank import at ${new Date(syncRes.lastSyncedAt).toLocaleTimeString()}`,
          });
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : 'Auto-sync to Google Sheets failed.';
          pushToast(
            'warning',
            `Bank import saved locally, but Google Sheets auto-sync failed: ${msg}`,
          );
        } finally {
          setIsSyncing(false);
        }
      }

      const msgParts = [`+${addedTxns.length} added`];
      if (mergedOverlapCount > 0) {
        msgParts.push(`${mergedOverlapCount} overlap(s) merged`);
      }
      if (mergedConflictCount > 0) {
        msgParts.push(`${mergedConflictCount} conflict(s) merged`);
      }
      if (skippedConflictCount > 0) {
        msgParts.push(`${skippedConflictCount} conflict(s) skipped`);
      }
      if (advancedRecurringCount > 0) {
        msgParts.push(`${advancedRecurringCount} recurring synced`);
      }
      if (addedRecurringCount > 0) {
        msgParts.push(`+${addedRecurringCount} new recurring`);
      }
      if (editedAccountsCount > 0) {
        msgParts.push(`${editedAccountsCount} account(s) updated`);
      }
      if (transferCount > 0) {
        msgParts.push(`${transferCount} transfer(s) excluded from totals`);
      }
      if (syncedToSheets) {
        msgParts.push('synced to Sheets');
      }
      pushToast('success', `Bank import complete: ${msgParts.join(', ')}.`);

      return {
        addedCount: addedTxns.length,
        editedAccountsCount,
        skippedCount,
        transferCount,
        mergedOverlapCount,
        mergedConflictCount,
        skippedConflictCount,
        advancedRecurringCount,
        addedRecurringCount,
        snapshotId: snapRecord.id,
        syncedToSheets,
      };
    },
    [
      activeSheet,
      autoSyncOnImport,
      mode,
      data,
      snapshots,
      userLayoutConfig,
      themeMode,
      densityMode,
      budgetMode,
      uiPreset,
      customBenchmarks,
      categoryStyles,
      insurancePolicies,
      driveFolder,
      persistSnapshotList,
      withDailyCheckpoint,
      maybePromptTemplateCleanup,
      markLocalEdit,
      pushToast,
    ],
  );

  const resolveLedgerConflict = useCallback(
    async (input: ResolveLedgerConflictInput): Promise<boolean> => {
      const manual = data.transactions.find(
        (t) => t.id === input.manualTransactionId,
      );
      const bank = data.transactions.find(
        (t) => t.id === input.bankTransactionId,
      );
      if (!manual || !bank) {
        pushToast('error', 'Conflict transaction not found. Refresh and try again.');
        return false;
      }

      if (input.action === 'not_dup') {
        const pairKey = ledgerConflictPairKey(manual, bank);
        const existing = parseDismissedConflictPairs(
          data.settings?.conflict_dismissed_pairs,
        );
        const serialized = serializeDismissedConflictPairs([
          pairKey,
          ...existing.filter((key) => key !== pairKey),
        ]);
        setData((prev) => ({
          ...prev,
          settings: {
            ...(prev.settings ?? {}),
            conflict_dismissed_pairs: serialized,
          },
        }));
        markLocalEdit('Conflict marked Not a Dup');
        pushToast('info', 'Marked as not a duplicate — hidden from conflict lists.');
        return true;
      }

      if (input.action !== 'merge' && input.action !== 'delete') return false;

      const sheetTitle =
        activeSheet?.title ??
        (mode === 'demo' ? 'Demo Workbook' : 'Meridian Workbook');
      const snapRecord = createSnapshotRecord(
        data,
        'Pre-Conflict Cleanup',
        'pre-repair',
        sheetTitle,
      );
      const nextSnapshots = [snapRecord, ...snapshots].slice(0, MAX_SNAPSHOTS);
      setSnapshots(nextSnapshots);
      await persistSnapshotList(nextSnapshots);

      setData((prev) => {
        const latestManual = prev.transactions.find(
          (t) => t.id === input.manualTransactionId,
        );
        const latestBank = prev.transactions.find(
          (t) => t.id === input.bankTransactionId,
        );
        if (!latestManual || !latestBank) return prev;
        let nextTxns = prev.transactions.slice();
        if (input.action === 'merge') {
          const merged = buildHybridMergedTransaction(latestManual, latestBank, {
            useBankPostDate: Boolean(input.useBankPostDate),
          });
          nextTxns = nextTxns
            .map((t) => (t.id === latestManual.id ? merged : t))
            .filter((t) => t.id !== latestBank.id);
        } else {
          const deleteTarget = input.deleteTarget ?? 'bank';
          const targetId =
            deleteTarget === 'manual' ? latestManual.id : latestBank.id;
          nextTxns = nextTxns.filter((t) => t.id !== targetId);
        }
        return withDailyCheckpoint({
          ...prev,
          transactions: nextTxns,
        });
      });
      setHealthReport(null);
      doctorRawTabsRef.current = null;
      markLocalEdit(
        input.action === 'merge'
          ? 'Conflict cleanup: merged duplicate transaction'
          : 'Conflict cleanup: deleted duplicate transaction',
      );
      pushToast(
        'success',
        input.action === 'merge'
          ? 'Merged duplicate into tap transaction (Pre-Conflict Cleanup snapshot saved).'
          : 'Deleted duplicate transaction (Pre-Conflict Cleanup snapshot saved).',
      );
      return true;
    },
    [
      data,
      snapshots,
      persistSnapshotList,
      activeSheet?.title,
      mode,
      withDailyCheckpoint,
      markLocalEdit,
      pushToast,
    ],
  );

  // Google Drive Statement Folder linking & foreground scan
  const linkDriveFolder = useCallback(
    async (urlOrId: string): Promise<boolean> => {
      const folderId = extractDriveFolderId(urlOrId);
      if (!folderId) {
        pushToast(
          'error',
          'Enter a valid https://drive.google.com/drive/folders/... URL or Folder ID.',
        );
        return false;
      }

      const nowIso = new Date().toISOString();
      const prevSeen =
        driveFolder?.folderId === folderId ? driveFolder.seenFiles : {};
      let folderName =
        mode === 'demo' ? 'Demo Statements Folder' : `Drive Folder (${folderId.slice(0, 6)}…)`;
      let folderUrl = buildDriveFolderUrl(folderId);

      const bridge = bridgeConfigRef.current;
      const token = getValidToken();
      if (mode === 'live' && bridge) {
        try {
          const verified = await verifyDriveFolderViaBridge(bridge, folderId);
          folderName = verified.folderName;
          folderUrl = verified.folderUrl;
        } catch (err) {
          pushToast(
            'error',
            err instanceof Error
              ? err.message
              : 'Unable to verify Google Drive folder via bridge.',
          );
          return false;
        }
      } else if (mode === 'live' && token && hasDriveReadScope()) {
        try {
          const verified = await verifyDriveFolder(folderId, token);
          folderName = verified.folderName;
          folderUrl = verified.folderUrl;
        } catch (err) {
          pushToast(
            'error',
            err instanceof Error
              ? err.message
              : 'Unable to verify Google Drive folder.',
          );
          return false;
        }
      }

      const nextCfg: DriveStatementFolderConfig = {
        folderId,
        folderName,
        folderUrl,
        includeSubfolders: driveFolder?.includeSubfolders ?? true,
        autoScanOnOpen: driveFolder?.autoScanOnOpen ?? true,
        linkedAt: nowIso,
        seenFiles: prevSeen,
      };
      setDriveFolderState(nextCfg);
      setDriveScanItems([]);
      setDriveBannerDismissed(false);
      markLocalEdit('Linked Google Drive statement folder');
      pushToast('success', `Linked Drive folder "${folderName}".`);
      return true;
    },
    [driveFolder, mode, markLocalEdit, pushToast],
  );

  const unlinkDriveFolder = useCallback(() => {
    setDriveFolderState(null);
    setDriveScanItems([]);
    setDriveBannerDismissed(false);
    markLocalEdit('Unlinked Google Drive statement folder');
    pushToast('info', 'Unlinked Google Drive statement folder.');
  }, [markLocalEdit, pushToast]);

  const updateDriveFolderOptions = useCallback(
    (patch: { includeSubfolders?: boolean; autoScanOnOpen?: boolean }) => {
      setDriveFolderState((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          ...(typeof patch.includeSubfolders === 'boolean'
            ? { includeSubfolders: patch.includeSubfolders }
            : {}),
          ...(typeof patch.autoScanOnOpen === 'boolean'
            ? { autoScanOnOpen: patch.autoScanOnOpen }
            : {}),
        };
      });
      markLocalEdit();
    },
    [markLocalEdit],
  );

  const authorizeDriveReadOnlyAction = useCallback(async (): Promise<boolean> => {
    const trimmed = clientId.trim();
    if (!validateClientId(trimmed)) {
      pushToast(
        'error',
        'Enter and save your Google OAuth Client ID before connecting Google Drive.',
      );
      return false;
    }
    try {
      const token = await authorizeGoogleDriveReadOnly(trimmed);
      setSignedIn(true);
      setHasDriveScope(true);
      setNeedsGoogleReconnect(false);
      if (pinMeta.enabled && activePinRef.current) {
        await saveEncryptedOAuthCache(
          getTokenSessionSnapshot(),
          activePinRef.current,
        );
      }
      if (driveFolder) {
        try {
          const verified = await verifyDriveFolder(driveFolder.folderId, token);
          setDriveFolderState((prev) =>
            prev && prev.folderId === verified.folderId
              ? {
                  ...prev,
                  folderName: verified.folderName,
                  folderUrl: verified.folderUrl,
                }
              : prev,
          );
        } catch {
          // Folder verification error will surface on manual scan
        }
      }
      pushToast('success', 'Google Drive read-only access granted.');
      return true;
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : 'Google Drive read-only authorization failed.',
      );
      return false;
    }
  }, [clientId, driveFolder, pinMeta.enabled, pushToast]);

  const scanDriveFolder = useCallback(
    async (options?: { silent?: boolean }): Promise<DriveScanItem[]> => {
      if (!driveFolder) {
        if (!options?.silent) {
          pushToast('error', 'Link a Google Drive statement folder first.');
        }
        return [];
      }
      if (driveScanInFlightRef.current) {
        return [];
      }

      driveScanInFlightRef.current = true;
      setDriveScanning(true);
      try {
        const nowIso = new Date().toISOString();

        if (mode === 'demo') {
          const bundle = createDemoDriveScanBundle();
          const items: DriveScanItem[] = bundle.map((entry) => ({
            file: entry.file,
            category: entry.category,
            status: classifyDriveFileStatus(entry.file, driveFolder.seenFiles),
            isDemo: true,
          }));
          setDriveScanItems(items);
          setDriveFolderState((prev) =>
            prev ? { ...prev, lastScannedAt: nowIso } : prev,
          );
          const pendingCount = items.filter(
            (i) => i.status === 'new' || i.status === 'updated',
          ).length;
          if (pendingCount > 0) {
            setDriveBannerDismissed(false);
          }
          if (!options?.silent) {
            pushToast(
              pendingCount > 0 ? 'info' : 'success',
              pendingCount > 0
                ? `Demo Drive scan found ${pendingCount} new statement(s) ready for review.`
                : 'Demo Drive scan complete: all statements already reviewed.',
            );
          }
          return items;
        }

        const bridge = bridgeConfigRef.current;
        let verified: { folderId: string; folderName: string; folderUrl: string };
        let files: DriveStatementFile[];

        if (bridge) {
          const listed = await listDriveStatementFilesViaBridge(
            bridge,
            driveFolder.folderId,
            {
              includeSubfolders: driveFolder.includeSubfolders,
              maxDepth: 2,
              maxFiles: 100,
            },
          );
          verified = {
            folderId: listed.folderId,
            folderName: listed.folderName,
            folderUrl: listed.folderUrl,
          };
          files = listed.files;
        } else {
          let token = getValidToken();
          if (!token || !hasDriveReadScope()) {
            if (options?.silent) {
              return [];
            }
            const ok = await authorizeDriveReadOnlyAction();
            if (!ok) return [];
            token = getValidToken();
            if (!token) return [];
          }

          verified = await verifyDriveFolder(driveFolder.folderId, token);
          files = await listDriveStatementFiles(verified.folderId, token, {
            includeSubfolders: driveFolder.includeSubfolders,
            maxDepth: 2,
            maxFiles: 100,
          });
        }

        const items: DriveScanItem[] = files.map((file) => ({
          file,
          category: classifyDriveStatementKind(file.name),
          status: classifyDriveFileStatus(file, driveFolder.seenFiles),
        }));

        setDriveFolderState((prev) =>
          prev && prev.folderId === verified.folderId
            ? {
                ...prev,
                folderName: verified.folderName,
                folderUrl: verified.folderUrl,
                lastScannedAt: nowIso,
              }
            : prev,
        );
        setDriveScanItems(items);

        const pendingCount = items.filter(
          (i) => i.status === 'new' || i.status === 'updated',
        ).length;
        if (pendingCount > 0) {
          setDriveBannerDismissed(false);
        }
        if (!options?.silent) {
          pushToast(
            pendingCount > 0 ? 'info' : 'success',
            pendingCount > 0
              ? `Found ${pendingCount} new/updated statement(s) in "${verified.folderName}".`
              : `Scanned "${verified.folderName}" (${files.length} statement files) — everything is up to date.`,
          );
        }
        return items;
      } catch (err) {
        if (!options?.silent) {
          pushToast(
            'error',
            err instanceof Error
              ? err.message
              : 'Failed to scan Google Drive statement folder.',
          );
        }
        return [];
      } finally {
        driveScanInFlightRef.current = false;
        setDriveScanning(false);
      }
    },
    [authorizeDriveReadOnlyAction, driveFolder, mode, pushToast],
  );

  const markDriveFilesSeen = useCallback(
    (files: DriveStatementFile[], status: 'imported' | 'ignored') => {
      if (files.length === 0) return;
      const nowIso = new Date().toISOString();
      const ids = new Set(files.map((f) => f.id));

      setDriveFolderState((prev) => {
        if (!prev) return prev;
        const nextSeen = { ...prev.seenFiles };
        for (const f of files) {
          nextSeen[f.id] = {
            fileId: f.id,
            name: f.name,
            modifiedTime: f.modifiedTime,
            ...(f.md5Checksum ? { md5Checksum: f.md5Checksum } : {}),
            status,
            recordedAt: nowIso,
          };
        }
        return {
          ...prev,
          seenFiles: capSeenFilesRecord(nextSeen),
        };
      });

      setDriveScanItems((prev) =>
        prev.map((item) =>
          ids.has(item.file.id) ? { ...item, status } : item,
        ),
      );
      markLocalEdit();
    },
    [markLocalEdit],
  );

  const downloadDriveItemsForReview = useCallback(
    async (items: DriveScanItem[]): Promise<DrivePreparedReviewBatch> => {
      const bankFiles: File[] = [];
      const bankDriveFiles: DriveStatementFile[] = [];
      const ibkrFiles: File[] = [];
      const ibkrDriveFiles: DriveStatementFile[] = [];
      const demoBundle = createDemoDriveScanBundle();

      const bridge = bridgeConfigRef.current;
      let token: string | null = null;
      const needsLiveToken = !bridge && items.some((item) => !item.isDemo);
      if (needsLiveToken) {
        token = getValidToken();
        if (!token || !hasDriveReadScope()) {
          const ok = await authorizeDriveReadOnlyAction();
          if (!ok) {
            throw new Error(
              'Google Drive read-only permission is required to download statements.',
            );
          }
          token = getValidToken();
        }
      }

      for (const item of items) {
        let browserFile: File;
        if (item.isDemo) {
          const match = demoBundle.find((d) => d.file.id === item.file.id);
          if (!match) continue;
          browserFile = match.buildBrowserFile();
        } else if (bridge) {
          if (!driveFolder?.folderId) {
            throw new Error('Link a Google Drive statement folder first.');
          }
          browserFile = await downloadDriveFileViaBridge(
            bridge,
            driveFolder.folderId,
            item.file,
          );
        } else {
          if (!token) {
            throw new Error('Google Drive session expired. Please sign in again.');
          }
          browserFile = await downloadDriveFileAsFile(item.file, token);
        }

        let category = item.category;
        if (browserFile.name.toLowerCase().endsWith('.csv')) {
          const head = await browserFile.slice(0, 2048).text();
          category = classifyDriveStatementKind(browserFile.name, head);
        }

        if (category === 'ibkr') {
          ibkrFiles.push(browserFile);
          ibkrDriveFiles.push(item.file);
        } else {
          bankFiles.push(browserFile);
          bankDriveFiles.push(item.file);
        }
      }

      return { bankFiles, bankDriveFiles, ibkrFiles, ibkrDriveFiles };
    },
    [authorizeDriveReadOnlyAction, driveFolder],
  );

  const dismissDriveBanner = useCallback(() => {
    setDriveBannerDismissed(true);
  }, []);

  // Accounts CRUD
  const addAccount = useCallback(
    (input: Omit<AccountItem, 'id'>): AccountItem => {
      const created: AccountItem = {
        ...input,
        id: makeId('acc'),
      };
      setData((prev) =>
        withDailyCheckpoint({
          ...prev,
          accounts: [...prev.accounts, created],
        }),
      );
      markLocalEdit();
      return created;
    },
    [withDailyCheckpoint, markLocalEdit],
  );

  const updateAccount = useCallback(
    (id: string, patch: Partial<Omit<AccountItem, 'id'>>) => {
      setData((prev) =>
        withDailyCheckpoint({
          ...prev,
          accounts: prev.accounts.map((a) =>
            a.id === id ? { ...a, ...patch } : a,
          ),
        }),
      );
      markLocalEdit();
    },
    [withDailyCheckpoint, markLocalEdit],
  );

  const deleteAccount = useCallback(
    (id: string) => {
      setData((prev) =>
        withDailyCheckpoint({
          ...prev,
          accounts: prev.accounts.filter((a) => a.id !== id),
        }),
      );
      markLocalEdit();
    },
    [withDailyCheckpoint, markLocalEdit],
  );

  // Goals & Sinking Funds CRUD (Track F2)
  const addGoal = useCallback(
    (input: Omit<GoalItem, 'id'>): GoalItem => {
      const created: GoalItem = {
        ...input,
        id: makeId('goal'),
      };
      setData((prev) => ({
        ...prev,
        goals: [...(prev.goals ?? []), created],
      }));
      markLocalEdit();
      return created;
    },
    [markLocalEdit],
  );

  const updateGoal = useCallback(
    (id: string, patch: Partial<Omit<GoalItem, 'id'>>) => {
      setData((prev) => ({
        ...prev,
        goals: (prev.goals ?? []).map((g) => (g.id === id ? { ...g, ...patch } : g)),
      }));
      markLocalEdit();
    },
    [markLocalEdit],
  );

  const deleteGoal = useCallback(
    (id: string) => {
      setData((prev) => ({
        ...prev,
        goals: (prev.goals ?? []).filter((g) => g.id !== id),
      }));
      markLocalEdit();
    },
    [markLocalEdit],
  );

  const contributeToGoal = useCallback(
    (id: string, amountSgd: number) => {
      if (!Number.isFinite(amountSgd) || amountSgd <= 0) return;
      setData((prev) => ({
        ...prev,
        goals: (prev.goals ?? []).map((g) =>
          g.id === id
            ? {
                ...g,
                currentSgd: Number((g.currentSgd + amountSgd).toFixed(2)),
              }
            : g,
        ),
      }));
      markLocalEdit();
      pushToast('success', `Added S$${amountSgd.toFixed(2)} toward goal.`);
    },
    [markLocalEdit, pushToast],
  );

  const spendFromGoal = useCallback(
    (id: string, amountSgd: number, note?: string) => {
      if (!Number.isFinite(amountSgd) || amountSgd <= 0) return;
      const todayIso = new Date().toISOString().slice(0, 10);
      setData((prev) => {
        const target = (prev.goals ?? []).find((g) => g.id === id);
        if (!target) return prev;
        const draw = Number(Math.min(target.currentSgd, amountSgd).toFixed(2));
        if (draw <= 0) return prev;
        const drawdownTxn: Transaction = {
          id: makeId('txn'),
          date: todayIso,
          type: 'Expense',
          category: target.linkedCategory || target.name,
          amountSgd: draw,
          note: note?.trim() || `Sinking fund drawdown: ${target.name}`,
          entryStatus: 'Excluded',
          externalRef: `goal-drawdown:${id}`,
        };
        return {
          ...prev,
          goals: (prev.goals ?? []).map((g) =>
            g.id === id
              ? { ...g, currentSgd: Number(Math.max(0, g.currentSgd - draw).toFixed(2)) }
              : g,
          ),
          transactions: [drawdownTxn, ...prev.transactions],
        };
      });
      markLocalEdit();
      pushToast('info', `Recorded Excluded sinking-fund drawdown (S$${amountSgd.toFixed(2)}).`);
    },
    [markLocalEdit, pushToast],
  );

  // Snapshots
  const saveSnapshot = useCallback(
    async (
      label: string,
      source: SnapshotRecord['source'] = 'manual',
    ): Promise<SnapshotRecord> => {
      const sheetTitle =
        activeSheet?.title ??
        (mode === 'demo' ? 'Demo Workbook' : 'Meridian Workbook');
      const record = createSnapshotRecord(data, label, source, sheetTitle);
      const next = [record, ...snapshots].slice(0, MAX_SNAPSHOTS);
      setSnapshots(next);
      await persistSnapshotList(next);
      pushToast('success', `Snapshot "${record.label}" saved.`);
      return record;
    },
    [activeSheet?.title, mode, data, snapshots, persistSnapshotList, pushToast],
  );

  const restoreSnapshot = useCallback(
    (id: string) => {
      const snap = snapshots.find((s) => s.id === id);
      if (!snap) {
        pushToast('error', 'Snapshot not found.');
        return;
      }
      const cloned: AppDataState =
        typeof structuredClone === 'function'
          ? structuredClone(snap.data)
          : (JSON.parse(JSON.stringify(snap.data)) as AppDataState);
      setData(normalizeLoadedAppData(cloned));
      setHealthReport(null);
      doctorRawTabsRef.current = null;
      markLocalEdit(`Restored snapshot "${snap.label}"`);
      pushToast('success', `Restored snapshot "${snap.label}".`);
    },
    [snapshots, markLocalEdit, pushToast],
  );

  const deleteSnapshot = useCallback(
    (id: string) => {
      const next = snapshots.filter((s) => s.id !== id);
      setSnapshots(next);
      persistSnapshotList(next).catch(() => {});
      pushToast('info', 'Snapshot deleted.');
    },
    [snapshots, persistSnapshotList, pushToast],
  );

  const importBackupJson = useCallback(
    (text: string): boolean => {
      try {
        const imported = parseImportedWorkbookJson(text);
        const snap = createSnapshotRecord(
          imported.data,
          `Imported: ${imported.sheetTitle}`,
          'import',
          imported.sheetTitle,
        );
        const nextSnapshots = [snap, ...snapshots].slice(0, MAX_SNAPSHOTS);
        setSnapshots(nextSnapshots);
        persistSnapshotList(nextSnapshots).catch(() => {});
        setData(normalizeLoadedAppData(imported.data));
        setHealthReport(null);
        doctorRawTabsRef.current = null;
        markLocalEdit(`Imported "${imported.sheetTitle}"`);
        pushToast(
          'success',
          `Imported "${imported.sheetTitle}" (${imported.data.transactions.length} transactions).`,
        );
        return true;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to import JSON backup.';
        pushToast('error', message);
        return false;
      }
    },
    [snapshots, persistSnapshotList, markLocalEdit, pushToast],
  );

  const exportBackupJson = useCallback((): string => {
    const title = activeSheet?.title ?? 'Meridian Personal Finance';
    const json = exportWorkbookJson(data, title);
    const dateStamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(
      `meridian-backup-${dateStamp}.json`,
      json,
      'application/json',
    );
    pushToast('success', 'JSON workbook backup exported.');
    return json;
  }, [activeSheet?.title, data, pushToast]);

  const syncPriceHistoryToSheet = useCallback(async (): Promise<boolean> => {
    const bridge = bridgeConfigRef.current;
    const token = getValidToken();
    if (mode !== 'live' || (!bridge && (!activeSheet || !token))) {
      pushToast('info', 'Connect a Google Sheet (not Demo Mode) to sync price history.');
      return false;
    }
    try {
      if (bridge) {
        await syncWorkbookViaBridge(bridge, data, {
          includePriceHistory: true,
          customBenchmarks,
        });
      } else {
        await syncOptionalPriceHistoryTab(
          activeSheet!.spreadsheetId,
          token!,
          data.holdingsMeta.map((h) => h.exchangeTicker),
          data.priceHistory,
          customBenchmarks,
        );
      }
      pushToast(
        'success',
        'Price_History GOOGLEFINANCE formulas synced. Tap Refresh in a few seconds once Google Sheets finishes evaluating quotes.',
      );
      return true;
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Price history sync failed.');
      return false;
    }
  }, [mode, activeSheet, data, customBenchmarks, pushToast]);

  const addCustomBenchmark = useCallback(
    (rawTicker: string): { ok: boolean; error?: string } => {
      const checked = validateExchangeTicker(rawTicker.trim());
      if (!checked.valid) {
        return {
          ok: false,
          error: checked.error ?? 'Use EXCHANGE:TICKER format (e.g., SGX:ES3).',
        };
      }
      const norm = checked.normalized;
      if (
        norm === 'LON:CSPX' ||
        norm === 'LON:CNDX' ||
        norm === 'LON:VWRA' ||
        norm === 'LON:VALU'
      ) {
        return { ok: false, error: `${norm} is already a built-in benchmark.` };
      }
      if (customBenchmarks.includes(norm)) {
        return { ok: false, error: `${norm} is already added.` };
      }
      if (customBenchmarks.length >= 6) {
        return { ok: false, error: 'Maximum of 6 custom benchmarks reached.' };
      }
      setCustomBenchmarksState((prev) =>
        prev.includes(norm) ? prev : [...prev, norm],
      );
      if (mode === 'demo' || localOnlyMode || !data.priceHistory?.[norm]) {
        const series = synthesizeDemoPriceSeries(norm, data.holdingsMeta);
        setData((prev) =>
          prev.priceHistory?.[norm]
            ? prev
            : {
                ...prev,
                priceHistory: {
                  ...(prev.priceHistory ?? {}),
                  [norm]: series,
                },
              },
        );
      }
      if (mode === 'live') {
        markLocalEdit(`Custom benchmark ${norm} queued for sync`);
      }
      pushToast('success', `Added custom benchmark ${norm}.`);
      return { ok: true };
    },
    [customBenchmarks, data.holdingsMeta, data.priceHistory, localOnlyMode, mode, markLocalEdit, pushToast],
  );

  const removeCustomBenchmark = useCallback(
    (ticker: string) => {
      const norm = ticker.trim().toUpperCase();
      setCustomBenchmarksState((prev) => prev.filter((item) => item !== norm));
      if (mode === 'live') {
        markLocalEdit(`Removed custom benchmark ${norm}`);
      }
      pushToast('info', `Removed benchmark ${norm}.`);
    },
    [mode, markLocalEdit, pushToast],
  );

  const backfillPriceHistoryWithApi = useCallback(
    async (
      provider: 'twelvedata' | 'eodhd',
      apiKey: string,
      tickers?: string[],
    ): Promise<number> => {
      const targets =
        tickers && tickers.length > 0
          ? tickers
          : data.holdingsMeta.map((h) => h.exchangeTicker);
      let updated = 0;
      const nextMap = { ...(data.priceHistory ?? {}) };
      for (const raw of targets) {
        const ticker = raw.trim().toUpperCase();
        if (!ticker) continue;
        try {
          const pts = await fetchHistoricalPricesFromApi(provider, apiKey, ticker);
          if (pts.length === 0) continue;
          const prev = nextMap[ticker];
          nextMap[ticker] = {
            exchangeTicker: ticker,
            currency:
              prev?.currency ?? inferSeriesCurrency(ticker, data.holdingsMeta),
            points: mergePricePoints(prev?.points ?? [], pts),
            manualPoints: mergePricePoints(prev?.manualPoints ?? [], pts),
            lastUpdated: new Date().toISOString().slice(0, 10),
          };
          updated += 1;
        } catch (err) {
          pushToast(
            'error',
            `${ticker}: ${err instanceof Error ? err.message : 'backfill failed'}`,
          );
          break;
        }
      }
      if (updated > 0) {
        setData((prev) => ({ ...prev, priceHistory: nextMap }));
        markLocalEdit();
        pushToast('success', `Backfilled price history for ${updated} ticker(s).`);
      }
      return updated;
    },
    [data, markLocalEdit, pushToast],
  );

  const exportAllCsv = useCallback((): Record<WorkbookTabName, string> => {
    const bundle = exportAllTabsCsvBundle(data);
    const dateStamp = new Date().toISOString().slice(0, 10);
    for (const tab of ALL_WORKBOOK_TABS) {
      triggerFileDownload(
        `meridian-${tab.toLowerCase()}-${dateStamp}.csv`,
        bundle[tab],
        'text/csv;charset=utf-8',
      );
    }
    pushToast('success', 'Exported all 8 worksheet CSV files.');
    return bundle;
  }, [data, pushToast]);

  // Google Auth & Sheets management
  const setClientId = useCallback(
    (id: string): boolean => {
      const trimmed = id.trim();
      if (!trimmed) {
        setClientIdState('');
        pushToast('info', 'Google OAuth Client ID cleared.');
        return true;
      }
      if (!validateClientId(trimmed)) {
        pushToast(
          'error',
          'Invalid Google OAuth Client ID (must end with .apps.googleusercontent.com).',
        );
        return false;
      }
      setClientIdState(trimmed);
      pushToast('success', 'Google OAuth Client ID saved.');
      return true;
    },
    [pushToast],
  );

  const applyRemoteSettings = useCallback(
    (settings?: Record<string, string>) => {
      if (!settings) return;
      if (settings.layout_config) {
        const parsedLayout = parseLayoutConfigJson(settings.layout_config);
        if (parsedLayout) {
          setUserLayoutConfigState(parsedLayout);
        }
      }
      if (
        settings.theme_mode === 'auto' ||
        settings.theme_mode === 'dark' ||
        settings.theme_mode === 'light'
      ) {
        setThemeModeState(settings.theme_mode);
      }
      if (
        settings.density_mode === 'standard' ||
        settings.density_mode === 'compact'
      ) {
        setDensityModeState(settings.density_mode);
      }
      if (
        settings.budget_mode === '50-30-20' ||
        settings.budget_mode === 'flex'
      ) {
        setBudgetModeState(settings.budget_mode);
      }
      if (settings.ui_preset === 'full' || settings.ui_preset === 'simple') {
        setUiPresetState(settings.ui_preset);
      }
      if (typeof settings.custom_benchmarks === 'string') {
        setCustomBenchmarksState(
          parseCustomBenchmarksSetting(settings.custom_benchmarks),
        );
      }
      if (typeof settings.category_styles === 'string') {
        setCategoryStylesState(parseCategoryStyles(settings.category_styles));
      }
      if (typeof settings[INSURANCE_POLICIES_SETTINGS_KEY] === 'string') {
        setInsurancePoliciesState(
          parsePoliciesFromSettings(settings[INSURANCE_POLICIES_SETTINGS_KEY]),
        );
      }
      if (typeof settings.drive_statement_folder === 'string') {
        const remoteDrive = parseDriveFolderConfigJson(
          settings.drive_statement_folder,
        );
        if (remoteDrive) {
          setDriveFolderState((prev) => mergeDriveFolderConfigs(prev, remoteDrive));
        }
      }
    },
    [],
  );

  const applyFetchedWorkbook = useCallback(
    (
      workbook: FetchedWorkbook,
      options?: { viaBridge?: boolean; silent?: boolean },
    ) => {
      doctorRawTabsRef.current = {
        rawTabs: workbook.rawTabs,
        tabTitles: workbook.tabTitles,
        simulated: false,
      };
      const report = diagnoseWorkbook(workbook.rawTabs, workbook.tabTitles);
      setHealthReport(report);

      const nowIso = new Date().toISOString();
      const record: SheetRecord = {
        spreadsheetId: workbook.spreadsheetId,
        title: workbook.title,
        url: workbook.url,
        lastSyncedAt: nowIso,
        tabCount: workbook.tabTitles.length,
      };

      setActiveSheet(record);
      setSavedSheets((prev) => upsertSheetRecord(prev, record));
      const loadedNormalized = withDailyCheckpoint(
        normalizeLoadedAppData(workbook.data),
      );
      setData(loadedNormalized);
      setActiveMonthState(deriveInitialActiveMonth(loadedNormalized));
      applyRemoteSettings(workbook.data.settings);
      dirtyCounterRef.current = 0;
      lastPullMsRef.current = Date.now();
      lastSyncedFingerprintRef.current = computeWorkbookFingerprint(loadedNormalized);
      setPendingSyncConflict(null);
      setMode('live');
      if (!options?.viaBridge) {
        setSignedIn(true);
      }
      setNeedsGoogleReconnect(false);
      setSyncStatus({
        phase: 'synced',
        lastSyncedAt: nowIso,
        message: options?.viaBridge
          ? `Auto-synced "${workbook.title}" via Seamless Bridge`
          : `Synced "${workbook.title}"`,
      });

      if (!options?.silent) {
        if (report.status !== 'healthy') {
          pushToast(
            'warning',
            `Loaded "${workbook.title}" with ${report.issues.length} Sheet Doctor notice(s).`,
          );
        } else {
          pushToast('success', `Connected to "${workbook.title}".`);
        }
      }
    },
    [applyRemoteSettings, pushToast, withDailyCheckpoint],
  );

  const loadLiveSheetIntoState = useCallback(
    async (
      spreadsheetId: string,
      token: string,
      options?: { silent?: boolean },
    ): Promise<boolean> => {
      setIsSyncing(true);
      setSyncStatus((prev) => ({
        ...prev,
        phase: 'syncing',
        message: 'Fetching workbook from Google Sheets…',
      }));
      try {
        const workbook = await fetchWorkbook(spreadsheetId, token);
        applyFetchedWorkbook(workbook, { silent: options?.silent });
        return true;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to load Google Spreadsheet.';
        setSyncStatus((prev) => ({
          ...prev,
          phase: 'error',
          message: msg,
        }));
        if (!options?.silent) {
          pushToast('error', msg);
        }
        return false;
      } finally {
        setIsSyncing(false);
      }
    },
    [applyFetchedWorkbook, pushToast],
  );

  const latestDataRef = useRef<AppDataState>(data);
  useEffect(() => {
    latestDataRef.current = data;
  }, [data]);

  const buildSettingsPayload = useCallback((): Record<string, string> => {
    const dismissedConflictSetting = data.settings?.conflict_dismissed_pairs;
    return {
      layout_config: serializeLayoutConfig(userLayoutConfig),
      theme_mode: themeMode,
      density_mode: densityMode,
      budget_mode: budgetMode,
      ui_preset: uiPreset,
      custom_benchmarks: customBenchmarks.join(','),
      category_styles: serializeCategoryStyles(categoryStyles),
      [INSURANCE_POLICIES_SETTINGS_KEY]:
        serializePoliciesForSettings(insurancePolicies),
      drive_statement_folder: serializeDriveFolderConfig(driveFolder),
      ...(typeof dismissedConflictSetting === 'string'
        ? {
            conflict_dismissed_pairs: serializeDismissedConflictPairs(
              parseDismissedConflictPairs(dismissedConflictSetting),
            ),
          }
        : {}),
    };
  }, [
    userLayoutConfig,
    themeMode,
    densityMode,
    budgetMode,
    uiPreset,
    customBenchmarks,
    categoryStyles,
    insurancePolicies,
    driveFolder,
    data.settings?.conflict_dismissed_pairs,
  ]);

  const latestSettingsRef =
    useRef<() => Record<string, string>>(buildSettingsPayload);
  useEffect(() => {
    latestSettingsRef.current = buildSettingsPayload;
  }, [buildSettingsPayload]);

  const configureAppsScriptBridge = useCallback(
    async (webAppUrl: string, secret: string): Promise<boolean> => {
      const cleanUrl = validateAppsScriptBridgeUrl(webAppUrl);
      if (!cleanUrl) {
        pushToast(
          'error',
          'Enter a valid https://script.google.com/macros/s/.../exec Web App URL.',
        );
        return false;
      }
      const cleanSecret = secret.trim();
      if (!validateBridgeSecret(cleanSecret)) {
        pushToast(
          'error',
          'Bridge secret must be 32–256 non-whitespace characters (tap Generate Secret).',
        );
        return false;
      }

      setIsSyncing(true);
      setSyncStatus((prev) => ({
        ...prev,
        phase: 'syncing',
        message: 'Testing Apps Script Sync Bridge…',
      }));
      try {
        const ping = await pingAppsScriptBridge(cleanUrl, cleanSecret);
        const nextCfg: AppsScriptBridgeConfig = {
          webAppUrl: cleanUrl,
          secret: cleanSecret,
          spreadsheetId: ping.spreadsheetId,
          spreadsheetTitle: ping.title,
          spreadsheetUrl: ping.url,
          lastVerifiedAt: new Date().toISOString(),
          driveReady: Boolean(ping.driveReady),
          allowedFolderLocked: Boolean(ping.allowedFolderLocked),
        };

        if (pinMeta.enabled && activePinRef.current) {
          await saveEncryptedBridgeConfig(nextCfg, activePinRef.current);
        }

        setBridgeConfigSync(nextCfg);
        bridgeAutoSyncAttemptedRef.current = true;
        setNeedsGoogleReconnect(false);

        const needsBootstrap = !REQUIRED_TABS.some((tab) =>
          ping.tabTitles.includes(tab),
        );
        let bootstrapped = false;
        let workbook;
        if (needsBootstrap) {
          const currentData = latestDataRef.current;
          const seedData =
            currentData.budgets.length > 0 ||
            currentData.transactions.length > 0
              ? currentData
              : createStarterSingaporeData();
          await initializeWorkbookViaBridge(nextCfg, seedData, {
            settings: latestSettingsRef.current(),
            includePriceHistory: seedData.holdingsMeta.length > 0,
          });
          bootstrapped = true;
          workbook = await fetchWorkbookViaBridge(nextCfg);
          const hasFetchedRows =
            workbook.data.budgets.length > 0 ||
            workbook.data.transactions.length > 0 ||
            workbook.data.accounts.length > 0 ||
            workbook.data.recurring.length > 0;
          if (!hasFetchedRows) {
            workbook = {
              ...workbook,
              data: seedData,
              tabTitles: [...ALL_WORKBOOK_TABS],
              rawTabs: buildLocalRawTabs(seedData).rawTabs,
            };
          }
        } else {
          workbook = await fetchWorkbookViaBridge(nextCfg);
        }
        applyFetchedWorkbook(workbook, { viaBridge: true, silent: true });

        pushToast(
          'success',
          bootstrapped
            ? pinMeta.enabled && activePinRef.current
              ? `Bootstrapped all 8 Meridian tabs + formulas in "${workbook.title}" (AES-256-GCM encrypted).`
              : `Bootstrapped all 8 Meridian tabs + formulas in "${workbook.title}" (session only — enable 6-digit PIN Lock to persist across reloads).`
            : pinMeta.enabled && activePinRef.current
              ? `Seamless Bridge enabled for "${workbook.title}" (AES-256-GCM encrypted).`
              : `Seamless Bridge connected for "${workbook.title}" (session only — enable 6-digit PIN Lock to persist across reloads).`,
        );
        return true;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to verify Google Apps Script Sync Bridge.';
        setSyncStatus((prev) => ({
          ...prev,
          phase: 'error',
          message: msg,
        }));
        pushToast('error', msg);
        return false;
      } finally {
        setIsSyncing(false);
      }
    },
    [
      applyFetchedWorkbook,
      pinMeta.enabled,
      pushToast,
      setBridgeConfigSync,
    ],
  );

  const disconnectAppsScriptBridge = useCallback(() => {
    clearStoredBridgeConfig();
    setBridgeConfigSync(null);
    bridgeAutoSyncAttemptedRef.current = false;
    const hasOAuth = getValidToken() !== null;
    if (!hasOAuth) {
      setMode('demo');
      setSyncStatus((prev) => ({
        phase: 'idle',
        lastSyncedAt: prev.lastSyncedAt,
        message: 'Bridge disconnected — running in Demo Mode',
      }));
    } else {
      setSyncStatus((prev) => ({
        ...prev,
        message: 'Bridge disconnected — using active Google OAuth session',
      }));
    }
    pushToast('info', 'Disconnected Google Apps Script Sync Bridge.');
  }, [pushToast, setBridgeConfigSync]);

  const signInGoogle = useCallback(async (): Promise<boolean> => {
    const trimmed = clientId.trim();
    if (!validateClientId(trimmed)) {
      pushToast(
        'error',
        'Enter a valid Google OAuth Client ID before signing in.',
      );
      return false;
    }
    try {
      const token = await signInWithGoogle(trimmed);
      setSignedIn(true);
      setHasDriveScope(hasDriveReadScope());
      setNeedsGoogleReconnect(false);
      if (pinMeta.enabled && activePinRef.current) {
        await saveEncryptedOAuthCache(
          getTokenSessionSnapshot(),
          activePinRef.current,
        );
      }
      if (activeSheet) {
        await loadLiveSheetIntoState(activeSheet.spreadsheetId, token);
      } else {
        pushToast('success', 'Signed in with Google.');
      }
      return true;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Google sign-in failed.';
      pushToast('error', msg);
      return false;
    }
  }, [
    clientId,
    activeSheet,
    loadLiveSheetIntoState,
    pinMeta.enabled,
    pushToast,
  ]);

  const signOutGoogle = useCallback(() => {
    revokeGoogleSession();
    clearStoredOAuthCache();
    oauthCacheRestoredRef.current = false;
    setSignedIn(false);
    setHasDriveScope(false);
    if (!bridgeConfigRef.current) {
      setMode('demo');
      setSyncStatus((prev) => ({
        phase: 'idle',
        lastSyncedAt: prev.lastSyncedAt,
        message: 'Signed out — running in Demo Mode',
      }));
      pushToast('info', 'Signed out of Google. Switched to Demo Mode.');
    } else {
      pushToast('info', 'Signed out of OAuth; Seamless Bridge remains active.');
    }
  }, [pushToast]);

  const connectSheetByUrl = useCallback(
    async (urlInput: string): Promise<boolean> => {
      const id = extractSpreadsheetId(urlInput);
      if (!id) {
        pushToast(
          'error',
          'Enter a valid https://docs.google.com/spreadsheets/d/... URL or Spreadsheet ID.',
        );
        return false;
      }

      const token = getValidToken();
      if (token) {
        return loadLiveSheetIntoState(id, token);
      }

      const record: SheetRecord = {
        spreadsheetId: id,
        title: `Linked Sheet (${id.slice(0, 6)}…)`,
        url: `https://docs.google.com/spreadsheets/d/${id}/edit`,
        lastSyncedAt: new Date().toISOString(),
        tabCount: ALL_WORKBOOK_TABS.length,
      };
      setActiveSheet(record);
      setSavedSheets((prev) => upsertSheetRecord(prev, record));
      setSignedIn(false);
      pushToast(
        'info',
        'Spreadsheet link saved. Sign in with Google to sync live sheet cells.',
      );
      return true;
    },
    [loadLiveSheetIntoState, pushToast],
  );

  const switchSavedSheet = useCallback(
    async (spreadsheetId: string): Promise<boolean> => {
      const target = savedSheets.find((s) => s.spreadsheetId === spreadsheetId);
      if (!target) {
        pushToast('error', 'Saved spreadsheet not found.');
        return false;
      }

      const token = getValidToken();
      if (token) {
        return loadLiveSheetIntoState(target.spreadsheetId, token);
      }

      setActiveSheet(target);
      pushToast(
        'info',
        `Selected "${target.title}". Sign in with Google to pull live data.`,
      );
      return true;
    },
    [savedSheets, loadLiveSheetIntoState, pushToast],
  );

  const createFreshSheet = useCallback(
    async (
      title: string,
      template: 'starter' | 'blank',
    ): Promise<boolean> => {
      const nextData =
        template === 'starter'
          ? createStarterSingaporeData()
          : createBlankTemplateData();
      const cleanTitle = title.trim() || 'Meridian Personal Finance';
      const token = getValidToken();

      if (token) {
        setIsSyncing(true);
        setSyncStatus((prev) => ({
          ...prev,
          phase: 'syncing',
          message: `Creating "${cleanTitle}" in Google Sheets…`,
        }));
        try {
          const sheet = await createFreshSpreadsheet(token, cleanTitle, nextData);
          doctorRawTabsRef.current = {
            ...buildLocalRawTabs(nextData),
            simulated: false,
          };
          setActiveSheet(sheet);
          setSavedSheets((prev) => upsertSheetRecord(prev, sheet));
          setData(nextData);
          setActiveMonthState(deriveInitialActiveMonth(nextData));
          setMode('live');
          setSignedIn(true);
          setHealthReport({
            checkedAt: new Date().toISOString(),
            score: 100,
            status: 'healthy',
            issues: [],
            totalRowsScanned:
              nextData.transactions.length +
              nextData.budgets.length +
              nextData.recurring.length +
              nextData.investmentTxns.length +
              nextData.accounts.length,
            salvageableRows:
              nextData.transactions.length +
              nextData.budgets.length +
              nextData.recurring.length +
              nextData.investmentTxns.length +
              nextData.accounts.length,
            corruptedRows: 0,
            missingTabs: [],
          });
          setSyncStatus({
            phase: 'synced',
            lastSyncedAt: sheet.lastSyncedAt,
            message: `Created "${sheet.title}"`,
          });
          pushToast('success', `Created Google Sheet "${sheet.title}".`);
          return true;
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : 'Failed to create Google Sheet.';
          setSyncStatus((prev) => ({
            ...prev,
            phase: 'error',
            message: msg,
          }));
          pushToast('error', msg);
          return false;
        } finally {
          setIsSyncing(false);
        }
      }

      const activeBridge = bridgeConfigRef.current;
      if (activeBridge && !token) {
        setIsSyncing(true);
        setSyncStatus((prev) => ({
          ...prev,
          phase: 'syncing',
          message: `Resetting "${activeBridge.spreadsheetTitle || cleanTitle}" via Bridge…`,
        }));
        try {
          const res = await initializeWorkbookViaBridge(
            activeBridge,
            nextData,
            {
              settings: latestSettingsRef.current(),
              includePriceHistory: nextData.holdingsMeta.length > 0,
            },
          );
          const resolvedTitle =
            res.title || activeBridge.spreadsheetTitle || cleanTitle;
          const resolvedId =
            res.spreadsheetId || activeBridge.spreadsheetId || '';
          const sheet: SheetRecord = {
            spreadsheetId: resolvedId,
            title: resolvedTitle,
            url:
              res.url ||
              activeBridge.spreadsheetUrl ||
              (resolvedId
                ? `https://docs.google.com/spreadsheets/d/${resolvedId}/edit`
                : ''),
            lastSyncedAt: res.initializedAt,
            tabCount: ALL_WORKBOOK_TABS.length,
          };
          doctorRawTabsRef.current = {
            ...buildLocalRawTabs(nextData),
            simulated: false,
          };
          if (sheet.spreadsheetId) {
            setActiveSheet(sheet);
            setSavedSheets((prev) => upsertSheetRecord(prev, sheet));
          }
          setData(nextData);
          setActiveMonthState(
            template === 'starter'
              ? deriveInitialActiveMonth(nextData)
              : getCurrentYearMonth(),
          );
          setMode('live');
          const totalRows =
            nextData.transactions.length +
            nextData.budgets.length +
            nextData.recurring.length +
            nextData.investmentTxns.length +
            nextData.accounts.length;
          setHealthReport({
            checkedAt: res.initializedAt,
            score: 100,
            status: 'healthy',
            issues: [],
            totalRowsScanned: totalRows,
            salvageableRows: totalRows,
            corruptedRows: 0,
            missingTabs: [],
          });
          setSyncStatus({
            phase: 'synced',
            lastSyncedAt: res.initializedAt,
            message: `Reset "${resolvedTitle}" via Bridge`,
          });
          pushToast(
            'success',
            `Reset "${resolvedTitle}" with ${template === 'starter' ? 'Singapore Starter' : 'Blank'} template via Apps Script Bridge.`,
          );
          return true;
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : 'Failed to reset connected Google Sheet via Apps Script Bridge.';
          setSyncStatus((prev) => ({
            ...prev,
            phase: 'error',
            message: msg,
          }));
          pushToast('error', msg);
          return false;
        } finally {
          setIsSyncing(false);
        }
      }

      // Demo Mode template reset
      doctorRawTabsRef.current = null;
      setHealthReport(null);
      setData(nextData);
      setActiveMonthState(
        template === 'starter'
          ? deriveInitialActiveMonth(nextData)
          : getCurrentYearMonth(),
      );
      setMode('demo');
      setSyncStatus({
        phase: 'synced',
        lastSyncedAt: new Date().toISOString(),
        message: `Loaded ${template === 'starter' ? 'Singapore Starter' : 'Blank'} template`,
      });
      pushToast(
        'success',
        `Loaded ${template === 'starter' ? 'Singapore Starter' : 'Blank'} template in Demo Mode.`,
      );
      return true;
    },
    [pushToast],
  );

  const syncNow = useCallback(async (): Promise<boolean> => {
    const bridge = bridgeConfigRef.current;
    const token = getValidToken();
    if (mode === 'live' && (bridge || (activeSheet && token))) {
      setIsSyncing(true);
      setSyncStatus((prev) => ({
        ...prev,
        phase: 'syncing',
        message: `Syncing "${activeSheet?.title ?? bridge?.spreadsheetTitle ?? 'Meridian Workbook'}"…`,
      }));
      try {
        if (dirtyCounterRef.current > 0 && lastSyncedFingerprintRef.current) {
          try {
            const remoteWb = bridge
              ? await fetchWorkbookViaBridge(bridge)
              : await fetchWorkbook(activeSheet!.spreadsheetId, token!);
            const normalizedRemote = normalizeLoadedAppData(remoteWb.data);
            const conflict = detectWorkbookDivergence({
              lastSyncedFingerprint: lastSyncedFingerprintRef.current,
              localData: data,
              remoteData: normalizedRemote,
              localDirtyCount: dirtyCounterRef.current,
              remoteTitle: remoteWb.title,
              remoteRawTabs: remoteWb.rawTabs,
              remoteTabTitles: remoteWb.tabTitles,
            });
            if (conflict) {
              setPendingSyncConflict(conflict);
              setSyncStatus((prev) => ({
                ...prev,
                phase: 'error',
                message: 'Sync paused — remote changes detected',
              }));
              pushToast(
                'warning',
                'Remote sheet changed while you had local edits. Choose Merge, Keep Local, or Use Sheet.',
              );
              return false;
            }
          } catch {
            // Proceed to push if pre-check read fails transiently
          }
        }
        const res = bridge
          ? await syncWorkbookViaBridge(bridge, data, {
              settings: buildSettingsPayload(),
              includePriceHistory: true,
              customBenchmarks,
            })
          : await syncAllInputTabs(
              activeSheet!.spreadsheetId,
              token!,
              data,
            );
        if (!bridge) {
          try {
            await syncOptionalSettingsTab(
              activeSheet!.spreadsheetId,
              token!,
              buildSettingsPayload(),
            );
            if (data.netWorthLog && data.netWorthLog.length > 0) {
              await syncOptionalNetWorthLogTab(
                activeSheet!.spreadsheetId,
                token!,
                data.netWorthLog,
              );
            }
            if (data.holdingsMeta.length > 0) {
              await syncOptionalPriceHistoryTab(
                activeSheet!.spreadsheetId,
                token!,
                data.holdingsMeta.map((h) => h.exchangeTicker),
                data.priceHistory,
                customBenchmarks,
              );
            }
            if (data.goals && data.goals.length > 0) {
              await syncOptionalGoalsTab(
                activeSheet!.spreadsheetId,
                token!,
                data.goals,
              );
            }
          } catch {
            // Optional v3 Settings / NetWorth_Log sync should not block core ledger sync
          }
        }
        dirtyCounterRef.current = 0;
        lastPullMsRef.current = Date.now();
        lastSyncedFingerprintRef.current = computeWorkbookFingerprint(data);
        setPendingSyncConflict(null);
        const resolvedId = activeSheet?.spreadsheetId ?? res.spreadsheetId;
        const resolvedTitle =
          activeSheet?.title ?? bridge?.spreadsheetTitle ?? 'Meridian Workbook';
        if (resolvedId) {
          const updatedSheet: SheetRecord = {
            spreadsheetId: resolvedId,
            title: resolvedTitle,
            url:
              activeSheet?.url ??
              `https://docs.google.com/spreadsheets/d/${resolvedId}/edit`,
            lastSyncedAt: res.lastSyncedAt,
            tabCount: activeSheet?.tabCount ?? ALL_WORKBOOK_TABS.length,
          };
          setActiveSheet(updatedSheet);
          setSavedSheets((prev) => upsertSheetRecord(prev, updatedSheet));
        }
        setSyncStatus({
          phase: 'synced',
          lastSyncedAt: res.lastSyncedAt,
          message: `Synced at ${new Date(res.lastSyncedAt).toLocaleTimeString()}`,
        });
        pushToast('success', `Synced "${resolvedTitle}" to Google Sheets.`);
        return true;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Sync to Google Sheets failed.';
        setSyncStatus((prev) => ({
          ...prev,
          phase: 'error',
          message: msg,
        }));
        pushToast('error', msg);
        return false;
      } finally {
        setIsSyncing(false);
      }
    }

    dirtyCounterRef.current = 0;
    const nowIso = new Date().toISOString();
    setSyncStatus({
      phase: 'synced',
      lastSyncedAt: nowIso,
      message: 'Demo Mode saved locally',
    });
    pushToast('success', 'Demo Mode changes saved locally.');
    return true;
  }, [mode, activeSheet, data, customBenchmarks, buildSettingsPayload, pushToast]);

  const dismissSyncConflict = useCallback(() => {
    setPendingSyncConflict(null);
  }, []);

  const simulateSyncConflict = useCallback(() => {
    const baseline = JSON.parse(JSON.stringify(data)) as AppDataState;
    const remote = JSON.parse(JSON.stringify(data)) as AppDataState;
    const todayIso = `${activeMonth}-18`;
    const sampleTxnId = 'txn-remote-conflict-demo';
    remote.transactions = remote.transactions.filter((t) => t.id !== sampleTxnId);
    if (remote.transactions.length > 0) {
      remote.transactions[0] = {
        ...remote.transactions[0],
        note: `${remote.transactions[0].note} (edited on sheet)`.trim(),
      };
    }
    remote.transactions.unshift({
      id: sampleTxnId,
      date: /^\d{4}-\d{2}-\d{2}$/.test(todayIso)
        ? todayIso
        : new Date().toISOString().slice(0, 10),
      type: 'Expense',
      category: data.budgets[0]?.category ?? 'Dining',
      amountSgd: 18.5,
      note: 'Remote sheet entry (simulated)',
      account: data.accounts[0]?.name,
      owner: 'Partner',
    });
    const conflict = detectWorkbookDivergence({
      lastSyncedFingerprint: computeWorkbookFingerprint(baseline),
      localData: data,
      remoteData: remote,
      localDirtyCount: Math.max(1, dirtyCounterRef.current),
      remoteTitle: activeSheet?.title ?? 'Meridian Test Workbook (Simulated)',
    });
    if (conflict) {
      setPendingSyncConflict(conflict);
      pushToast('info', 'Simulated offline sync conflict ready to review.');
    }
  }, [data, activeMonth, activeSheet, pushToast]);

  const resolveSyncConflict = useCallback(
    async (strategy: 'merge' | 'keep_local' | 'use_remote'): Promise<boolean> => {
      if (!pendingSyncConflict) return false;
      const snapLabel =
        strategy === 'merge'
          ? 'Pre-Conflict Merge'
          : strategy === 'keep_local'
            ? 'Pre-Conflict Keep Local'
            : 'Pre-Conflict Use Remote';
      await saveSnapshot(snapLabel, 'pre-repair');

      const remoteData = normalizeLoadedAppData(pendingSyncConflict.remoteData);
      const remoteFp = computeWorkbookFingerprint(remoteData);

      if (strategy === 'merge') {
        const result = mergeWorkbooksPreferLocal(data, remoteData);
        const nextState = withDailyCheckpoint(result.merged);
        setData(nextState);
        lastSyncedFingerprintRef.current = remoteFp;
        setPendingSyncConflict(null);
        markLocalEdit(
          `Conflict merged (+${result.addedFromRemoteCount} remote, kept ${result.keptLocalConflictCount} local)`,
        );
        if (mode === 'live' && (bridgeConfigRef.current || activeSheet)) {
          setTimeout(() => performBackgroundPushRef.current(), 80);
        }
        pushToast(
          'success',
          `Merged +${result.addedFromRemoteCount} remote record(s), kept ${result.keptLocalConflictCount} local edit(s).`,
        );
        return true;
      }

      if (strategy === 'keep_local') {
        lastSyncedFingerprintRef.current = remoteFp;
        setPendingSyncConflict(null);
        markLocalEdit('Resolved sync conflict (kept local changes)');
        if (mode === 'live' && (bridgeConfigRef.current || activeSheet)) {
          setTimeout(() => performBackgroundPushRef.current(), 80);
        }
        pushToast('success', 'Kept local changes. Snapshot saved for rollback.');
        return true;
      }

      const nextState = withDailyCheckpoint(remoteData);
      setData(nextState);
      dirtyCounterRef.current = 0;
      lastSyncedFingerprintRef.current = remoteFp;
      setPendingSyncConflict(null);
      setSyncStatus({
        phase: 'synced',
        lastSyncedAt: new Date().toISOString(),
        message: `Loaded "${pendingSyncConflict.remoteTitle}"`,
      });
      pushToast('success', 'Applied remote sheet version. Snapshot saved for rollback.');
      return true;
    },
    [
      pendingSyncConflict,
      saveSnapshot,
      data,
      withDailyCheckpoint,
      markLocalEdit,
      mode,
      activeSheet,
      pushToast,
    ],
  );

  const performBackgroundPush = useCallback(async (): Promise<void> => {
    const bridge = bridgeConfigRef.current;
    if (
      locked ||
      mode !== 'live' ||
      (!bridge && !activeSheet) ||
      dirtyCounterRef.current <= 0 ||
      syncInFlightRef.current
    ) {
      return;
    }

    let token: string | null = null;
    if (!bridge) {
      token = getValidToken();
      if (!token && clientId.trim()) {
        token = await trySilentGoogleSignIn(clientId, 3500);
        if (token) {
          setSignedIn(true);
          setNeedsGoogleReconnect(false);
          if (pinMeta.enabled && activePinRef.current) {
            void saveEncryptedOAuthCache(
              getTokenSessionSnapshot(),
              activePinRef.current,
            );
          }
        }
      }

      if (!token) {
        setSignedIn(false);
        setNeedsGoogleReconnect(true);
        return;
      }
    }

    syncInFlightRef.current = true;
    const snapshotDirtyCount = dirtyCounterRef.current;
    setSyncStatus((prev) => ({
      ...prev,
      phase: 'syncing',
      message: 'Auto-syncing changes…',
    }));
    try {
      const res = bridge
        ? await syncWorkbookViaBridge(bridge, data, {
            settings: buildSettingsPayload(),
            includePriceHistory: true,
            customBenchmarks,
          })
        : await syncAllInputTabs(
            activeSheet!.spreadsheetId,
            token!,
            data,
          );
      if (!bridge && activeSheet && token) {
        try {
          await syncOptionalSettingsTab(
            activeSheet.spreadsheetId,
            token,
            buildSettingsPayload(),
          );
          if (data.netWorthLog && data.netWorthLog.length > 0) {
            await syncOptionalNetWorthLogTab(
              activeSheet.spreadsheetId,
              token,
              data.netWorthLog,
            );
          }
          if (data.holdingsMeta.length > 0) {
            await syncOptionalPriceHistoryTab(
              activeSheet.spreadsheetId,
              token,
              data.holdingsMeta.map((h) => h.exchangeTicker),
              data.priceHistory,
              customBenchmarks,
            );
          }
          if (data.goals && data.goals.length > 0) {
            await syncOptionalGoalsTab(
              activeSheet.spreadsheetId,
              token,
              data.goals,
            );
          }
        } catch {
          // Non-fatal optional v3 Settings / NetWorth_Log write failure
        }
      }
      if (dirtyCounterRef.current <= snapshotDirtyCount) {
        dirtyCounterRef.current = 0;
        lastSyncedFingerprintRef.current = computeWorkbookFingerprint(data);
      }
      const resolvedId = activeSheet?.spreadsheetId ?? res.spreadsheetId;
      if (resolvedId) {
        const updatedSheet: SheetRecord = {
          spreadsheetId: resolvedId,
          title:
            activeSheet?.title ?? bridge?.spreadsheetTitle ?? 'Meridian Workbook',
          url:
            activeSheet?.url ??
            `https://docs.google.com/spreadsheets/d/${resolvedId}/edit`,
          lastSyncedAt: res.lastSyncedAt,
          tabCount: activeSheet?.tabCount ?? ALL_WORKBOOK_TABS.length,
        };
        setActiveSheet(updatedSheet);
        setSavedSheets((prev) => upsertSheetRecord(prev, updatedSheet));
      }
      setSyncStatus({
        phase: 'synced',
        lastSyncedAt: res.lastSyncedAt,
        message: `Auto-synced at ${new Date(res.lastSyncedAt).toLocaleTimeString()}`,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Auto-sync to Google Sheets failed.';
      setSyncStatus((prev) => ({
        ...prev,
        phase: 'error',
        message: msg,
      }));
    } finally {
      syncInFlightRef.current = false;
    }
  }, [
    locked,
    mode,
    activeSheet,
    clientId,
    pinMeta.enabled,
    data,
    customBenchmarks,
    buildSettingsPayload,
  ]);

  useEffect(() => {
    performBackgroundPushRef.current = () => {
      void performBackgroundPush();
    };
  }, [performBackgroundPush]);

  // Debounced auto-push 3s after edits while in live connected mode
  useEffect(() => {
    if (
      dirtyTick === 0 ||
      locked ||
      mode !== 'live' ||
      (!activeSheet && !bridgeConfig)
    ) {
      return;
    }
    const timer = setTimeout(() => {
      void performBackgroundPush();
    }, 3000);
    return () => clearTimeout(timer);
  }, [dirtyTick, locked, mode, activeSheet, bridgeConfig, performBackgroundPush]);

  // Flush dirty edits on background/pagehide & throttled silent pull on resume (every 5 min)
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') {
      return;
    }

    const handleVisibilityOrPageHide = () => {
      if (document.visibilityState === 'hidden') {
        void performBackgroundPush();
        return;
      }
      const bridge = bridgeConfigRef.current;
      if (
        document.visibilityState === 'visible' &&
        !locked &&
        mode === 'live' &&
        (bridge || activeSheet) &&
        dirtyCounterRef.current === 0 &&
        !syncInFlightRef.current &&
        Date.now() - lastPullMsRef.current > 5 * 60_000
      ) {
        if (bridge) {
          lastPullMsRef.current = Date.now();
          void fetchWorkbookViaBridge(bridge)
            .then((wb) => {
              const normalized = normalizeLoadedAppData(wb.data);
              if (dirtyCounterRef.current === 0) {
                doctorRawTabsRef.current = {
                  rawTabs: wb.rawTabs,
                  tabTitles: wb.tabTitles,
                  simulated: false,
                };
                setHealthReport(diagnoseWorkbook(wb.rawTabs, wb.tabTitles));
                setData(normalized);
                lastSyncedFingerprintRef.current = computeWorkbookFingerprint(normalized);
                applyRemoteSettings(wb.data.settings);
                setSyncStatus({
                  phase: 'synced',
                  lastSyncedAt: new Date().toISOString(),
                  message: `Synced "${wb.title}" via Seamless Bridge`,
                });
              } else {
                const conflict = detectWorkbookDivergence({
                  lastSyncedFingerprint: lastSyncedFingerprintRef.current,
                  localData: latestDataRef.current,
                  remoteData: normalized,
                  localDirtyCount: dirtyCounterRef.current,
                  remoteTitle: wb.title,
                  remoteRawTabs: wb.rawTabs,
                  remoteTabTitles: wb.tabTitles,
                });
                if (conflict) {
                  setPendingSyncConflict(conflict);
                }
              }
            })
            .catch(() => {
              // Silent background pull error should not interrupt active work
            });
          return;
        }
        const token = getValidToken();
        if (token && activeSheet) {
          lastPullMsRef.current = Date.now();
          void fetchWorkbook(activeSheet.spreadsheetId, token)
            .then((wb) => {
              const normalized = normalizeLoadedAppData(wb.data);
              if (dirtyCounterRef.current === 0) {
                doctorRawTabsRef.current = {
                  rawTabs: wb.rawTabs,
                  tabTitles: wb.tabTitles,
                  simulated: false,
                };
                setHealthReport(diagnoseWorkbook(wb.rawTabs, wb.tabTitles));
                setData(normalized);
                lastSyncedFingerprintRef.current = computeWorkbookFingerprint(normalized);
                applyRemoteSettings(wb.data.settings);
                setSyncStatus({
                  phase: 'synced',
                  lastSyncedAt: new Date().toISOString(),
                  message: `Synced "${wb.title}"`,
                });
              } else {
                const conflict = detectWorkbookDivergence({
                  lastSyncedFingerprint: lastSyncedFingerprintRef.current,
                  localData: latestDataRef.current,
                  remoteData: normalized,
                  localDirtyCount: dirtyCounterRef.current,
                  remoteTitle: wb.title,
                  remoteRawTabs: wb.rawTabs,
                  remoteTabTitles: wb.tabTitles,
                });
                if (conflict) {
                  setPendingSyncConflict(conflict);
                }
              }
            })
            .catch(() => {
              // Silent background pull error should not interrupt active work
            });
        } else if (clientId.trim()) {
          setNeedsGoogleReconnect(true);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrPageHide);
    window.addEventListener('pagehide', handleVisibilityOrPageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrPageHide);
      window.removeEventListener('pagehide', handleVisibilityOrPageHide);
    };
  }, [
    locked,
    mode,
    activeSheet,
    clientId,
    performBackgroundPush,
    applyRemoteSettings,
  ]);

  // Seamless zero-tap auto-sync once unlocked (Bridge first, else encrypted OAuth cache or GIS silent prompt)
  useEffect(() => {
    if (locked) {
      return;
    }

    if (bridgeConfig && !bridgeAutoSyncAttemptedRef.current) {
      bridgeAutoSyncAttemptedRef.current = true;
      let cancelled = false;
      void (async () => {
        setIsSyncing(true);
        setSyncStatus((prev) => ({
          ...prev,
          phase: 'syncing',
          message: 'Auto-syncing with Seamless Bridge…',
        }));
        try {
          if (dirtyCounterRef.current > 0) {
            await syncWorkbookViaBridge(bridgeConfig, latestDataRef.current, {
              settings: latestSettingsRef.current(),
              includePriceHistory: true,
            });
            dirtyCounterRef.current = 0;
          }
          const wb = await fetchWorkbookViaBridge(bridgeConfig);
          if (!cancelled) {
            applyFetchedWorkbook(wb, { viaBridge: true, silent: true });
          }
        } catch {
          if (!cancelled) {
            setNeedsGoogleReconnect(false);
            setSyncStatus((prev) => ({
              ...prev,
              phase: 'error',
              message: 'Offline — changes saved locally for Bridge auto-sync',
            }));
          }
        } finally {
          if (!cancelled) {
            setIsSyncing(false);
          }
        }
      })();
      return () => {
        cancelled = true;
      };
    }

    if (oauthCacheRestoredRef.current && signedIn && activeSheet) {
      oauthCacheRestoredRef.current = false;
      const tok = getValidToken();
      if (tok) {
        let cancelled = false;
        const timer = setTimeout(() => {
          if (!cancelled) {
            void loadLiveSheetIntoState(activeSheet.spreadsheetId, tok, {
              silent: true,
            });
          }
        }, 0);
        return () => {
          cancelled = true;
          clearTimeout(timer);
        };
      }
      return;
    }

    if (
      !bridgeConfig &&
      !signedIn &&
      clientId.trim() &&
      activeSheet &&
      !silentReconnectAttemptedRef.current
    ) {
      silentReconnectAttemptedRef.current = true;
      let cancelled = false;
      void trySilentGoogleSignIn(clientId, 4000).then((token) => {
        if (cancelled) return;
        if (token) {
          setSignedIn(true);
          setHasDriveScope(hasDriveReadScope());
          setNeedsGoogleReconnect(false);
          if (pinMeta.enabled && activePinRef.current) {
            void saveEncryptedOAuthCache(
              getTokenSessionSnapshot(),
              activePinRef.current,
            );
          }
          void loadLiveSheetIntoState(activeSheet.spreadsheetId, token, {
            silent: true,
          });
        } else {
          setNeedsGoogleReconnect(true);
        }
      });
      return () => {
        cancelled = true;
      };
    }
  }, [
    locked,
    bridgeConfig,
    signedIn,
    clientId,
    activeSheet,
    pinMeta.enabled,
    applyFetchedWorkbook,
    loadLiveSheetIntoState,
  ]);

  // Semi-automated foreground Drive folder watch when app unlocks/resumes (live + Bridge or Drive OAuth + autoScanOnOpen)
  useEffect(() => {
    if (
      locked ||
      mode !== 'live' ||
      (!bridgeConfig && (!signedIn || !hasDriveScope)) ||
      !driveFolder?.folderId ||
      !driveFolder.autoScanOnOpen
    ) {
      return;
    }

    const maybeRunAutoScan = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        return;
      }
      if (driveScanInFlightRef.current) return;
      const now = Date.now();
      if (now - lastDriveAutoScanMsRef.current < 15 * 60_000) {
        return;
      }
      lastDriveAutoScanMsRef.current = now;
      void scanDriveFolder({ silent: true });
    };

    const mountTimer = setTimeout(maybeRunAutoScan, 800);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        maybeRunAutoScan();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }

    return () => {
      clearTimeout(mountTimer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [
    locked,
    mode,
    bridgeConfig,
    signedIn,
    hasDriveScope,
    driveFolder?.folderId,
    driveFolder?.autoScanOnOpen,
    scanDriveFolder,
  ]);

  const upgradeSheetSchemaV2 = useCallback(async (): Promise<boolean> => {
    const bridge = bridgeConfigRef.current;
    const token = getValidToken();
    if (mode === 'live' && (bridge || (activeSheet && token))) {
      setIsSyncing(true);
      try {
        const res = bridge
          ? await ensureSchemaV2ViaBridge(bridge, data.budgets)
          : await ensureSchemaV2(
              activeSheet!.spreadsheetId,
              token!,
              data.budgets,
            );
        const nowIso = new Date().toISOString();
        if (activeSheet) {
          const updatedSheet: SheetRecord = {
            ...activeSheet,
            lastSyncedAt: nowIso,
            tabCount: ALL_WORKBOOK_TABS.length,
          };
          setActiveSheet(updatedSheet);
          setSavedSheets((prev) => upsertSheetRecord(prev, updatedSheet));
        }
        doctorRawTabsRef.current = null;
        setHealthReport(null);
        setSyncStatus({
          phase: 'synced',
          lastSyncedAt: nowIso,
          message: 'Schema v2 active (8 tabs)',
        });
        pushToast(
          'success',
          res.upgraded
            ? 'Upgraded connected Google Sheet to Schema v2 (8 tabs & Transfer exclusion).'
            : 'Connected Google Sheet already matches Schema v2 (8 tabs).',
        );
        return true;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Schema v2 upgrade failed.';
        pushToast('error', msg);
        return false;
      } finally {
        setIsSyncing(false);
      }
    }

    const localTabs = buildLocalRawTabs(data);
    setHealthReport(diagnoseWorkbook(localTabs.rawTabs, localTabs.tabTitles));
    pushToast('info', 'Demo workbook already uses Schema v2 (8 tabs).');
    return true;
  }, [mode, activeSheet, data, pushToast]);

  const runSheetDoctor = useCallback(
    async (
      simulateCorruption = false,
    ): Promise<SheetHealthReport | null> => {
      if (simulateCorruption) {
        const rawTabs = createCorruptedDemoRawTabs();
        const tabTitles = Object.keys(rawTabs);
        doctorRawTabsRef.current = {
          rawTabs,
          tabTitles,
          simulated: true,
        };
        const report = diagnoseWorkbook(rawTabs, tabTitles);
        setHealthReport(report);
        pushToast(
          'warning',
          `Sheet Doctor detected ${report.issues.length} issue(s) (Health: ${report.score}/100).`,
        );
        return report;
      }

      const bridge = bridgeConfigRef.current;
      const token = getValidToken();
      if (mode === 'live' && (bridge || (activeSheet && token))) {
        setIsSyncing(true);
        try {
          const wb = bridge
            ? await fetchWorkbookViaBridge(bridge)
            : await fetchWorkbook(activeSheet!.spreadsheetId, token!);
          doctorRawTabsRef.current = {
            rawTabs: wb.rawTabs,
            tabTitles: wb.tabTitles,
            simulated: false,
          };
          const report = diagnoseWorkbook(wb.rawTabs, wb.tabTitles);
          setHealthReport(report);
          pushToast(
            report.status === 'healthy' ? 'success' : 'warning',
            `Sheet Doctor check complete: ${report.score}/100 (${report.issues.length} issue(s)).`,
          );
          return report;
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : 'Sheet Doctor scan failed.';
          pushToast('error', msg);
          return null;
        } finally {
          setIsSyncing(false);
        }
      }

      const localContext =
        doctorRawTabsRef.current ?? {
          ...buildLocalRawTabs(data),
          simulated: false,
        };
      const report = diagnoseWorkbook(
        localContext.rawTabs,
        localContext.tabTitles,
      );
      setHealthReport(report);
      pushToast(
        report.status === 'healthy' ? 'success' : 'warning',
        `Sheet Doctor check complete: ${report.score}/100.`,
      );
      return report;
    },
    [mode, activeSheet, data, pushToast],
  );

  const repairSheetInPlace = useCallback(async (): Promise<boolean> => {
    const preSnap = createSnapshotRecord(
      data,
      'Pre-Repair Backup',
      'pre-repair',
      activeSheet?.title ?? 'Demo Workbook',
    );
    const nextSnapshots = [preSnap, ...snapshots].slice(0, MAX_SNAPSHOTS);
    setSnapshots(nextSnapshots);
    await persistSnapshotList(nextSnapshots);

    const rawContext = doctorRawTabsRef.current;
    const bridge = bridgeConfigRef.current;
    const token = getValidToken();

    if (mode === 'live' && (bridge || (activeSheet && token)) && !rawContext?.simulated) {
      setIsSyncing(true);
      try {
        const sourceContext = rawContext
          ? rawContext
          : await (bridge
              ? fetchWorkbookViaBridge(bridge)
              : fetchWorkbook(activeSheet!.spreadsheetId, token!)
            ).then((wb) => ({
              rawTabs: wb.rawTabs,
              tabTitles: wb.tabTitles,
              simulated: false,
            }));

        let cleanData: AppDataState;
        let repairedAt: string;
        if (bridge) {
          const diag = diagnoseWorkbook(
            sourceContext.rawTabs,
            sourceContext.tabTitles,
          );
          cleanData = normalizeLoadedAppData(
            salvageCleanData(sourceContext.rawTabs),
          );
          const repairedBridge = await repairWorkbookViaBridge(
            bridge,
            diag.missingTabs,
            cleanData,
          );
          repairedAt = repairedBridge.repairedAt;
        } else {
          const repaired = await repairSpreadsheetInPlace(
            activeSheet!.spreadsheetId,
            token!,
            sourceContext.rawTabs,
            sourceContext.tabTitles,
          );
          cleanData = normalizeLoadedAppData(repaired.cleanData);
          repairedAt = repaired.repairedAt;
        }

        setData(cleanData);
        const cleanTabs = buildLocalRawTabs(cleanData);
        doctorRawTabsRef.current = { ...cleanTabs, simulated: false };
        const cleanReport = diagnoseWorkbook(
          cleanTabs.rawTabs,
          cleanTabs.tabTitles,
        );
        setHealthReport(cleanReport);

        if (activeSheet) {
          const updatedSheet: SheetRecord = {
            ...activeSheet,
            lastSyncedAt: repairedAt,
            tabCount: ALL_WORKBOOK_TABS.length,
          };
          setActiveSheet(updatedSheet);
          setSavedSheets((prev) => upsertSheetRecord(prev, updatedSheet));
        }
        setSyncStatus({
          phase: 'synced',
          lastSyncedAt: repairedAt,
          message: 'Repaired workbook in place',
        });
        pushToast(
          'success',
          'Repaired Google Sheet in place and saved pre-repair snapshot.',
        );
        return true;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to repair sheet.';
        pushToast('error', msg);
        return false;
      } finally {
        setIsSyncing(false);
      }
    }

    // Demo Mode / Simulated corruption repair
    const salvaged = rawContext
      ? normalizeLoadedAppData(salvageCleanData(rawContext.rawTabs))
      : data;
    setData(salvaged);
    doctorRawTabsRef.current = null;
    const cleanTabs = buildLocalRawTabs(salvaged);
    const cleanReport = diagnoseWorkbook(
      cleanTabs.rawTabs,
      cleanTabs.tabTitles,
    );
    setHealthReport(cleanReport);
    markLocalEdit('Repaired corrupted rows into clean Demo workspace');
    pushToast(
      'success',
      `Salvaged clean rows into Demo Mode (Health: ${cleanReport.score}/100) & saved pre-repair snapshot.`,
    );
    return true;
  }, [
    data,
    activeSheet,
    snapshots,
    persistSnapshotList,
    mode,
    markLocalEdit,
    pushToast,
  ]);

  const cloneCleanSheet = useCallback(
    async (newTitle?: string): Promise<boolean> => {
      const preSnap = createSnapshotRecord(
        data,
        'Pre-Clone Backup',
        'pre-repair',
        activeSheet?.title ?? 'Demo Workbook',
      );
      const nextSnapshots = [preSnap, ...snapshots].slice(0, MAX_SNAPSHOTS);
      setSnapshots(nextSnapshots);
      await persistSnapshotList(nextSnapshots);

      const rawContext = doctorRawTabsRef.current;
      const token = getValidToken();
      const targetTitle =
        newTitle?.trim() ||
        `${activeSheet?.title ?? 'Meridian Workbook'} (Clean Clone)`;

      if (mode === 'live' && token && !rawContext?.simulated) {
        setIsSyncing(true);
        try {
          let sourceRawTabs = rawContext?.rawTabs;
          if (!sourceRawTabs && activeSheet) {
            const wb = await fetchWorkbook(activeSheet.spreadsheetId, token);
            sourceRawTabs = wb.rawTabs;
          }
          if (!sourceRawTabs) {
            sourceRawTabs = buildLocalRawTabs(data).rawTabs;
          }

          const cloned = await cloneCleanToNewSheet(
            token,
            targetTitle,
            sourceRawTabs,
          );
          const cleanData = normalizeLoadedAppData(cloned.cleanData);
          setData(cleanData);
          setActiveSheet(cloned.sheet);
          setSavedSheets((prev) => upsertSheetRecord(prev, cloned.sheet));
          const cleanTabs = buildLocalRawTabs(cleanData);
          doctorRawTabsRef.current = { ...cleanTabs, simulated: false };
          setHealthReport(
            diagnoseWorkbook(cleanTabs.rawTabs, cleanTabs.tabTitles),
          );
          setSyncStatus({
            phase: 'synced',
            lastSyncedAt: cloned.sheet.lastSyncedAt,
            message: `Cloned "${cloned.sheet.title}"`,
          });
          pushToast(
            'success',
            `Cloned clean Google Sheet "${cloned.sheet.title}".`,
          );
          return true;
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : 'Failed to clone sheet.';
          pushToast('error', msg);
          return false;
        } finally {
          setIsSyncing(false);
        }
      }

      // Demo Mode clone
      const salvaged = rawContext
        ? normalizeLoadedAppData(salvageCleanData(rawContext.rawTabs))
        : data;
      setData(salvaged);
      doctorRawTabsRef.current = null;
      const cleanTabs = buildLocalRawTabs(salvaged);
      const cleanReport = diagnoseWorkbook(
        cleanTabs.rawTabs,
        cleanTabs.tabTitles,
      );
      setHealthReport(cleanReport);
      markLocalEdit(`Cloned clean workspace "${targetTitle}"`);
      pushToast(
        'success',
        `Cloned salvaged data into clean workspace (Health: ${cleanReport.score}/100).`,
      );
      return true;
    },
    [
      data,
      activeSheet,
      snapshots,
      persistSnapshotList,
      mode,
      markLocalEdit,
      pushToast,
    ],
  );

  // Security & PIN Lock + Passkey (WebAuthn PRF) + Recovery Key
  const setupPin = useCallback(
    async (pin: string, autoLockMinutes = 5): Promise<PinActionResult> => {
      try {
        await enablePinLock(pin, autoLockMinutes);
        const { recoveryKey, config: recovery } = await createRecoveryKeyConfig(pin);
        const nextMeta = setRecoveryOnPinMeta(recovery);
        activePinRef.current = pin;
        await enqueueVaultPersist(data, true, pin);
        await saveSnapshots(snapshots, pin);
        if (bridgeConfigRef.current) {
          await saveEncryptedBridgeConfig(bridgeConfigRef.current, pin);
        }
        const oauthSnap = getTokenSessionSnapshot();
        if (oauthSnap) {
          await saveEncryptedOAuthCache(oauthSnap, pin);
        }
        setPinMeta(nextMeta);
        setPendingRecoveryKey(recoveryKey);
        setLocked(false);
        setDismissedLegacyUpgrade(false);
        pushToast('success', 'AES-256-GCM 6-digit PIN lock enabled. Save your Recovery Key.');
        return { ok: true, recoveryKey };
      } catch (err) {
        const error =
          err instanceof Error ? err.message : 'Failed to enable PIN lock.';
        pushToast('error', error);
        return { ok: false, error };
      }
    },
    [data, snapshots, enqueueVaultPersist, pushToast],
  );

  const changePin = useCallback(
    async (currentPin: string, newPin: string): Promise<PinActionResult> => {
      if (locked) {
        return { ok: false, error: 'Unlock your vault before changing PIN.' };
      }
      if (!/^\d{6}$/.test(newPin)) {
        return { ok: false, error: 'New PIN must be exactly 6 numeric digits.' };
      }
      const check = await verifyPin(currentPin);
      setPinMeta(check.meta);
      if (!check.ok) {
        const error =
          check.waitSeconds > 0
            ? `Too many failed attempts. Wait ${check.waitSeconds}s.`
            : 'Current PIN is incorrect.';
        return { ok: false, waitSeconds: check.waitSeconds, error };
      }
      try {
        const rotated = await rotatePinMeta(newPin, check.meta.autoLockMinutes);
        activePinRef.current = newPin;
        await enqueueVaultPersist(data, true, newPin);
        await saveSnapshots(snapshots, newPin);
        if (bridgeConfigRef.current) {
          await saveEncryptedBridgeConfig(bridgeConfigRef.current, newPin);
        }
        const oauthSnap = getTokenSessionSnapshot();
        if (oauthSnap) {
          await saveEncryptedOAuthCache(oauthSnap, newPin);
        }
        setPinMeta(rotated.meta);
        setPendingRecoveryKey(rotated.recoveryKey);
        setDismissedLegacyUpgrade(false);
        pushToast(
          'success',
          'PIN updated and new Recovery Key generated. Re-enroll Face ID if desired.',
        );
        return { ok: true, recoveryKey: rotated.recoveryKey };
      } catch (err) {
        const error =
          err instanceof Error ? err.message : 'Failed to change PIN.';
        pushToast('error', error);
        return { ok: false, error };
      }
    },
    [locked, data, snapshots, enqueueVaultPersist, pushToast],
  );

  const resetPinWithRecoveryKey = useCallback(
    async (recoveryKey: string, newPin: string): Promise<PinActionResult> => {
      if (!/^\d{6}$/.test(newPin)) {
        return { ok: false, error: 'New PIN must be exactly 6 numeric digits.' };
      }
      const unwrapped = await unwrapPinWithRecoveryKey(recoveryKey);
      if (!unwrapped.ok || !unwrapped.pin) {
        return {
          ok: false,
          error: unwrapped.error ?? 'Invalid recovery key.',
        };
      }
      const oldPin = unwrapped.pin;
      try {
        const storage = getLocalStorageSafe();
        let restoredData: AppDataState | null = null;
        if (storage) {
          const rawVault = storage.getItem(VAULT_DATA_KEY);
          if (rawVault) {
            try {
              const parsed = JSON.parse(rawVault) as unknown;
              if (isEncryptedEnvelope(parsed)) {
                const decrypted = await decryptJson<AppDataState>(parsed, oldPin);
                if (isValidAppDataShape(decrypted)) {
                  restoredData = normalizeLoadedAppData(decrypted);
                }
              } else if (isValidAppDataShape(parsed)) {
                restoredData = normalizeLoadedAppData(parsed);
              }
            } catch {
              // Keep safe fallback if local vault envelope was missing/corrupted
            }
          }
        }
        const finalData = restoredData ?? latestDataRef.current;
        let loadedSnaps: SnapshotRecord[] = [];
        try {
          loadedSnaps = await loadSnapshots(oldPin);
        } catch {
          loadedSnaps = [];
        }
        const restoredBridge = await loadEncryptedBridgeConfig(oldPin);
        const restoredOAuth = restoredBridge
          ? null
          : await loadEncryptedOAuthCache(oldPin);

        const rotated = await rotatePinMeta(newPin);
        activePinRef.current = newPin;
        latestDataRef.current = finalData;
        setData(finalData);
        setSnapshots(loadedSnaps);
        await enqueueVaultPersist(finalData, true, newPin);
        await saveSnapshots(loadedSnaps, newPin);
        if (restoredBridge) {
          await saveEncryptedBridgeConfig(restoredBridge, newPin);
          setBridgeConfigSync(restoredBridge);
          bridgeAutoSyncAttemptedRef.current = false;
          setNeedsGoogleReconnect(false);
          setMode('live');
        } else if (restoredOAuth) {
          await saveEncryptedOAuthCache(restoredOAuth, newPin);
          if (hydrateTokenSession(restoredOAuth)) {
            setSignedIn(true);
            setHasDriveScope(hasDriveReadScope());
            setNeedsGoogleReconnect(false);
          }
        }

        setPinMeta(rotated.meta);
        setPendingRecoveryKey(rotated.recoveryKey);
        setLocked(false);
        setActiveTab('vault');
        setActiveVaultSubtab('security');
        setDismissedLegacyUpgrade(false);
        pushToast(
          'success',
          'PIN reset! Save your new Recovery Key shown in Security.',
        );
        return { ok: true, recoveryKey: rotated.recoveryKey };
      } catch (err) {
        const error =
          err instanceof Error
            ? err.message
            : 'Failed to reset PIN with recovery key.';
        return { ok: false, error };
      }
    },
    [enqueueVaultPersist, pushToast, setBridgeConfigSync],
  );

  const regenerateRecoveryKey = useCallback(async (): Promise<PinActionResult> => {
    if (locked || !pinMeta.enabled || !activePinRef.current) {
      const error = 'Unlock your PIN vault before generating a Recovery Key.';
      pushToast('error', error);
      return { ok: false, error };
    }
    try {
      const { recoveryKey, config } = await createRecoveryKeyConfig(
        activePinRef.current,
      );
      const nextMeta = setRecoveryOnPinMeta(config);
      setPinMeta(nextMeta);
      setPendingRecoveryKey(recoveryKey);
      pushToast('success', 'New 24-character Recovery Key generated. Save it offline.');
      return { ok: true, recoveryKey };
    } catch (err) {
      const error =
        err instanceof Error ? err.message : 'Failed to generate Recovery Key.';
      pushToast('error', error);
      return { ok: false, error };
    }
  }, [locked, pinMeta.enabled, pushToast]);

  const migrateToSixDigitPin = useCallback(
    async (newSixPin: string): Promise<PinActionResult> => {
      if (locked) {
        return { ok: false, error: 'Unlock your vault before updating PIN.' };
      }
      if (!/^\d{6}$/.test(newSixPin)) {
        return { ok: false, error: 'New PIN must be exactly 6 numeric digits.' };
      }
      try {
        const nextMeta = await enablePinLock(newSixPin, pinMeta.autoLockMinutes);
        activePinRef.current = newSixPin;
        await enqueueVaultPersist(data, true, newSixPin);
        await saveSnapshots(snapshots, newSixPin);
        if (bridgeConfigRef.current) {
          await saveEncryptedBridgeConfig(bridgeConfigRef.current, newSixPin);
        }
        const oauthSnap = getTokenSessionSnapshot();
        if (oauthSnap) {
          await saveEncryptedOAuthCache(oauthSnap, newSixPin);
        }
        setPinMeta(nextMeta);
        setDismissedLegacyUpgrade(false);
        pushToast(
          'success',
          'Upgraded to a 6-digit auto-unlock PIN. Re-enroll Face ID / Passkey if desired.',
        );
        return { ok: true };
      } catch (err) {
        const error =
          err instanceof Error ? err.message : 'Failed to upgrade PIN.';
        pushToast('error', error);
        return { ok: false, error };
      }
    },
    [locked, pinMeta.autoLockMinutes, data, snapshots, enqueueVaultPersist, pushToast],
  );

  const unlockWithPin = useCallback(
    async (pin: string): Promise<PinActionResult> => {
      const result = await verifyPin(pin);
      setPinMeta(result.meta);
      if (!result.ok) {
        const error =
          result.waitSeconds > 0
            ? `Too many failed attempts. Wait ${result.waitSeconds}s before trying again.`
            : 'Incorrect PIN.';
        return { ok: false, waitSeconds: result.waitSeconds, error };
      }

      activePinRef.current = pin;
      const storage = getLocalStorageSafe();
      let restoredData: AppDataState | null = null;

      if (storage) {
        const rawVault = storage.getItem(VAULT_DATA_KEY);
        if (rawVault) {
          try {
            const parsed = JSON.parse(rawVault) as unknown;
            if (isEncryptedEnvelope(parsed)) {
              const decrypted = await decryptJson<AppDataState>(parsed, pin);
              if (isValidAppDataShape(decrypted)) {
                restoredData = normalizeLoadedAppData(decrypted);
              }
            } else if (isValidAppDataShape(parsed)) {
              restoredData = normalizeLoadedAppData(parsed);
            }
          } catch {
            // Fall back to starter data if vault was absent or corrupted
          }
        }
      }

      const finalData = restoredData ?? createStarterSingaporeData();
      latestDataRef.current = finalData;
      setData(finalData);
      await enqueueVaultPersist(finalData, true, pin);

      try {
        const loadedSnaps = await loadSnapshots(pin);
        setSnapshots(loadedSnaps);
      } catch {
        setSnapshots([]);
      }

      const restoredBridge = await loadEncryptedBridgeConfig(pin);
      if (restoredBridge) {
        setBridgeConfigSync(restoredBridge);
        bridgeAutoSyncAttemptedRef.current = false;
        oauthCacheRestoredRef.current = false;
        setNeedsGoogleReconnect(false);
        setMode('live');
        if (!activeSheet && restoredBridge.spreadsheetId) {
          const rec: SheetRecord = {
            spreadsheetId: restoredBridge.spreadsheetId,
            title: restoredBridge.spreadsheetTitle ?? 'Meridian Workbook',
            url:
              restoredBridge.spreadsheetUrl ??
              `https://docs.google.com/spreadsheets/d/${restoredBridge.spreadsheetId}/edit`,
            lastSyncedAt:
              restoredBridge.lastVerifiedAt ?? new Date().toISOString(),
            tabCount: ALL_WORKBOOK_TABS.length,
          };
          setActiveSheet(rec);
          setSavedSheets((prev) => upsertSheetRecord(prev, rec));
        }
      } else {
        setBridgeConfigSync(null);
        const restoredOAuth = await loadEncryptedOAuthCache(pin);
        if (restoredOAuth && hydrateTokenSession(restoredOAuth)) {
          setSignedIn(true);
          setHasDriveScope(hasDriveReadScope());
          setNeedsGoogleReconnect(false);
          oauthCacheRestoredRef.current = true;
          if (activeSheet) {
            setMode('live');
          }
        }
      }

      setLocked(false);
      silentReconnectAttemptedRef.current = false;
      setSyncStatus((prev) => ({
        ...prev,
        message: restoredBridge
          ? 'Vault unlocked — auto-syncing via Seamless Bridge…'
          : mode === 'live'
            ? 'Vault unlocked (Live Mode)'
            : 'Vault unlocked',
      }));
      return { ok: true, waitSeconds: 0 };
    },
    [activeSheet, enqueueVaultPersist, mode, setBridgeConfigSync],
  );

  const unlockWithPasskey = useCallback(
    async (options?: {
      silent?: boolean;
      signal?: AbortSignal;
    }): Promise<PinActionResult> => {
      if (!pinMeta.passkey?.enabled) {
        return { ok: false, error: 'Face ID / Passkey is not set up on this vault.' };
      }
      try {
        const recoveredPin = await unlockWithPasskeyConfig(pinMeta.passkey, {
          signal: options?.signal,
        });
        return await unlockWithPin(recoveredPin);
      } catch (err) {
        if (options?.silent && isPasskeySilentDismissError(err)) {
          return { ok: false, dismissed: true };
        }
        const error =
          err instanceof Error
            ? err.message
            : 'Biometric unlock failed. Enter your PIN.';
        return { ok: false, error };
      }
    },
    [pinMeta.passkey, unlockWithPin],
  );

  const setupPasskey = useCallback(async (): Promise<PinActionResult> => {
    if (locked || !pinMeta.enabled || !activePinRef.current) {
      const error = 'Enable and unlock your 6-digit PIN before registering Face ID / Passkey.';
      pushToast('error', error);
      return { ok: false, error };
    }
    try {
      const config = await enrollPasskeyForPin(activePinRef.current);
      const nextMeta = setPasskeyOnPinMeta(config);
      setPinMeta(nextMeta);
      pushToast('success', 'Face ID / Passkey unlock enabled for this vault.');
      return { ok: true };
    } catch (err) {
      const error =
        err instanceof Error ? err.message : 'Unable to register Face ID / Passkey.';
      pushToast('error', error);
      return { ok: false, error };
    }
  }, [locked, pinMeta.enabled, pushToast]);

  const removePasskey = useCallback(() => {
    const nextMeta = setPasskeyOnPinMeta(null);
    setPinMeta(nextMeta);
    pushToast('info', 'Removed Face ID / Passkey unlock.');
  }, [pushToast]);

  const setPasskeyAutoPrompt = useCallback(
    (enabled: boolean) => {
      const nextMeta = setPasskeyAutoPromptOnPinMeta(enabled);
      setPinMeta(nextMeta);
      pushToast(
        'info',
        enabled
          ? 'Auto-prompt Face ID on launch enabled.'
          : 'Auto-prompt Face ID on launch disabled.',
      );
    },
    [pushToast],
  );

  const removePin = useCallback(
    async (pin: string): Promise<PinActionResult> => {
      if (!pinMeta.enabled) {
        return { ok: true };
      }
      const res = await verifyPin(pin);
      setPinMeta(res.meta);
      if (!res.ok) {
        const error =
          res.waitSeconds > 0
            ? `Too many failed attempts. Wait ${res.waitSeconds}s.`
            : 'Incorrect PIN.';
        return { ok: false, waitSeconds: res.waitSeconds, error };
      }

      disablePinLock();
      clearStoredBridgeConfig();
      clearStoredOAuthCache();
      const disabledMeta = loadPinMeta();
      activePinRef.current = null;
      setPendingRecoveryKey(null);
      await enqueueVaultPersist(data, false, null);
      await saveSnapshots(snapshots);
      setPinMeta(disabledMeta);
      setLocked(false);
      pushToast('info', 'PIN lock disabled. Bridge & OAuth session stay in memory for this tab only.');
      return { ok: true };
    },
    [pinMeta.enabled, data, snapshots, enqueueVaultPersist, pushToast],
  );

  const wipeVault = useCallback(() => {
    wipeLocalVault();
    clearStoredBridgeConfig();
    clearStoredOAuthCache();
    revokeGoogleSession();
    const storage = getLocalStorageSafe();
    if (storage) {
      storage.removeItem(APP_PREFS_KEY);
    }

    activePinRef.current = null;
    setPendingRecoveryKey(null);
    doctorRawTabsRef.current = null;
    dirtyCounterRef.current = 0;
    bridgeAutoSyncAttemptedRef.current = false;
    oauthCacheRestoredRef.current = false;
    setBridgeConfigSync(null);
    const starter = createStarterSingaporeData();
    const freshMeta = loadPinMeta();

    setPinMeta(freshMeta);
    setLocked(false);
    setSignedIn(false);
    setHasDriveScope(false);
    setDriveFolderState(null);
    setDriveScanItems([]);
    setDriveBannerDismissed(false);
    setNeedsGoogleReconnect(false);
    setLocalOnlyMode(false);
    setMode('demo');
    setActiveSheet(null);
    setSavedSheets([]);
    setHealthReport(null);
    setSnapshots([]);
    setData(starter);
    setUserLayoutConfigState(createDefaultLayoutConfig());
    setLayoutEditorOpen(false);
    setActiveMonthState(deriveInitialActiveMonth(starter));
    setSyncStatus({
      phase: 'idle',
      lastSyncedAt: null,
      message: 'Vault wiped — fresh Demo Mode',
    });
    pushToast('warning', 'Local vault wiped. Reset to Demo Mode.');
  }, [pushToast, setBridgeConfigSync]);

  const toggleStealthMode = useCallback(() => {
    setStealthMode((prev) => !prev);
  }, []);

  const setLayoutMode = useCallback((nextMode: LayoutMode) => {
    setLayoutModeState(nextMode);
  }, []);

  const cycleLayoutMode = useCallback(() => {
    setLayoutModeState((prev) => {
      const next: LayoutMode =
        prev === 'auto' ? 'wide' : prev === 'wide' ? 'compact' : 'auto';
      const label =
        next === 'wide'
          ? 'Fullscreen Wide (iPad / MacBook)'
          : next === 'compact'
            ? 'Compact (iPhone frame)'
            : 'Adaptive (Auto)';
      pushToast('info', `Display layout: ${label}`);
      return next;
    });
  }, [pushToast]);

  const setThemeMode = useCallback(
    (nextTheme: ThemeMode) => {
      setThemeModeState(nextTheme);
      if (mode === 'live') markLocalEdit('Appearance setting queued for sync');
    },
    [mode, markLocalEdit],
  );

  const cycleThemeMode = useCallback(() => {
    setThemeModeState((prev) => {
      const next: ThemeMode =
        prev === 'auto' ? 'dark' : prev === 'dark' ? 'light' : 'auto';
      const label =
        next === 'auto'
          ? 'System Auto'
          : next === 'dark'
            ? 'Dark Mode'
            : 'Light Mode';
      pushToast('info', `Appearance: ${label}`);
      return next;
    });
    if (mode === 'live') markLocalEdit('Appearance setting queued for sync');
  }, [mode, markLocalEdit, pushToast]);

  const setDensityMode = useCallback(
    (nextDensity: DensityMode) => {
      setDensityModeState(nextDensity);
      if (mode === 'live') markLocalEdit('Density preference queued for sync');
    },
    [mode, markLocalEdit],
  );

  const setUserLayoutConfig = useCallback(
    (
      next: UserLayoutConfig | ((prev: UserLayoutConfig) => UserLayoutConfig),
    ) => {
      setUserLayoutConfigState((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        return sanitizeLayoutConfig(resolved);
      });
      if (mode === 'live') markLocalEdit('Layout customization queued for sync');
    },
    [mode, markLocalEdit],
  );

  const resetUserLayoutConfig = useCallback(() => {
    setUserLayoutConfigState(createDefaultLayoutConfig());
    if (mode === 'live') markLocalEdit('Layout reset queued for sync');
    pushToast('info', 'Navigation & card layout reset to default.');
  }, [mode, markLocalEdit, pushToast]);

  const openLayoutEditor = useCallback(() => {
    setLayoutEditorOpen(true);
  }, []);

  const closeLayoutEditor = useCallback(() => {
    setLayoutEditorOpen(false);
  }, []);

  const setBudgetMode = useCallback(
    (nextMode: BudgetMode) => {
      setBudgetModeState(nextMode);
      if (mode === 'live') markLocalEdit('Budget mode queued for sync');
    },
    [mode, markLocalEdit],
  );

  const setUiPreset = useCallback(
    (nextPreset: UiPreset) => {
      setUiPresetState(nextPreset);
      if (mode === 'live') markLocalEdit('UI preset queued for sync');
    },
    [mode, markLocalEdit],
  );

  const openUiSwitcher = useCallback(() => {
    setUiSwitcherOpen(true);
  }, []);

  const closeUiSwitcher = useCallback(() => {
    setUiSwitcherOpen(false);
  }, []);

  const openNoApiGuide = useCallback(() => {
    setNoApiGuideOpen(true);
  }, []);

  const closeNoApiGuide = useCallback(() => {
    setNoApiGuideOpen(false);
  }, []);

  const startLocalOnlyMode = useCallback(() => {
    const starter = createStarterSingaporeData();
    const cleanLocal: AppDataState = {
      budgets: starter.budgets,
      transactions: [],
      recurring: [],
      investmentTxns: [],
      holdingsMeta: [],
      accounts: [],
      merchantRules: starter.merchantRules,
      importLogs: [],
    };
    clearStoredBridgeConfig();
    clearStoredOAuthCache();
    revokeGoogleSession();
    setBridgeConfigSync(null);
    setSignedIn(false);
    setHasDriveScope(false);
    setActiveSheet(null);
    setNeedsGoogleReconnect(false);
    setLocalOnlyMode(true);
    setMode('demo');
    setData(cleanLocal);
    setActiveMonthState(getCurrentYearMonth());
    setNoApiGuideOpen(false);
    setSyncStatus({
      phase: 'synced',
      lastSyncedAt: new Date().toISOString(),
      message: 'Local-Only Private Vault active (browser encrypted)',
    });
    pushToast(
      'success',
      'Local-Only Private Mode ready. Your 50/30/20 categories are set — enable a 6-digit PIN in Security to encrypt.',
    );
  }, [pushToast, setBridgeConfigSync]);

  const templateCleanupSummary = useMemo(
    () => detectStarterDemoItems(data),
    [data],
  );

  const openTemplateCleanup = useCallback(() => {
    if (!templateCleanupSummary.hasAny) {
      pushToast('info', 'No starter template entries remain in this workspace.');
      return;
    }
    setTemplateCleanupOpen(true);
  }, [templateCleanupSummary.hasAny, pushToast]);

  const closeTemplateCleanup = useCallback(() => {
    setTemplateCleanupPrompted(true);
    setTemplateCleanupOpen(false);
  }, []);

  const applyTemplateCleanup = useCallback(
    (selection: TemplateCleanupSelection) => {
      const txnRemove = new Set(
        selection.removeTransactions ? templateCleanupSummary.txnIds : [],
      );
      const recRemove = new Set(
        selection.removeRecurring ? templateCleanupSummary.recurringIds : [],
      );
      const accRemove = new Set(
        selection.removeAccounts ? templateCleanupSummary.accountIds : [],
      );
      const invRemove = new Set(
        selection.removeInvestments
          ? templateCleanupSummary.investmentTxnIds
          : [],
      );

      const nextState = withDailyCheckpoint({
        ...data,
        transactions: data.transactions.filter((t) => !txnRemove.has(t.id)),
        recurring: data.recurring.filter((r) => !recRemove.has(r.id)),
        accounts: data.accounts.filter((a) => !accRemove.has(a.id)),
        investmentTxns: data.investmentTxns.filter(
          (inv) => !invRemove.has(inv.id),
        ),
      });

      setData(nextState);
      setActiveMonthState(deriveInitialActiveMonth(nextState));
      setTemplateCleanupPrompted(true);
      setTemplateCleanupOpen(false);
      markLocalEdit('Removed selected starter template items');
      pushToast(
        'success',
        'Starter template entries cleaned. Your budgets remain intact.',
      );
    },
    [
      data,
      templateCleanupSummary,
      withDailyCheckpoint,
      markLocalEdit,
      pushToast,
    ],
  );

  const dismissReconnectBanner = useCallback(() => {
    setNeedsGoogleReconnect(false);
  }, []);

  const dismissLegacyUpgradePrompt = useCallback(() => {
    setDismissedLegacyUpgrade(true);
  }, []);

  const legacyPinNeedsUpgrade =
    pinMeta.enabled &&
    !locked &&
    pinMeta.pinLength !== FIXED_PIN_LENGTH &&
    !dismissedLegacyUpgrade;

  // Derived calculations
  const monthTransactions = useMemo(
    () => getMonthTransactions(data.transactions, activeMonth),
    [data.transactions, activeMonth],
  );

  const monthlySummary = useMemo(
    () => computeMonthlySummary(data.transactions, data.budgets, activeMonth),
    [data.transactions, data.budgets, activeMonth],
  );

  const portfolio = useMemo(
    () => computeHoldingsFromLedger(data.investmentTxns, data.holdingsMeta),
    [data.investmentTxns, data.holdingsMeta],
  );

  const netWorth = useMemo(
    () =>
      computeNetWorth(
        data.accounts,
        portfolio.totalValueSgd,
        data.priceHistory,
        portfolio.holdings,
      ),
    [data.accounts, portfolio.totalValueSgd, data.priceHistory, portfolio.holdings],
  );

  const monthlyRecurringTotalSgd = useMemo(
    () => computeMonthlyRecurringTotal(data.recurring),
    [data.recurring],
  );

  const availableOwners = useMemo(
    () => collectHouseholdOwners(data.transactions, data.accounts),
    [data.transactions, data.accounts],
  );

  const bridgeConnected = Boolean(bridgeConfig);
  const bridgePersistedInVault = Boolean(bridgeConfig && pinMeta.enabled);

  const value = useMemo<FinanceContextValue>(
    () => ({
      mode,
      localOnlyMode,
      data,
      activeMonth,
      activeTab,
      activeVaultSubtab,
      stealthMode,
      layoutMode,
      themeMode,
      resolvedTheme,
      densityMode,
      budgetMode,
      uiPreset,
      customBenchmarks,
      categoryStyles,
      setCategoryStyle,
      insurancePolicies,
      setInsurancePolicies,
      ownerFilter,
      setOwnerFilter,
      availableOwners,
      isOffline,
      pendingSyncConflict,
      resolveSyncConflict,
      dismissSyncConflict,
      simulateSyncConflict,
      userLayoutConfig,
      layoutEditorOpen,
      uiSwitcherOpen,
      noApiGuideOpen,
      templateCleanupOpen,
      templateCleanupSummary,
      syncStatus,
      autoSyncOnImport,
      needsGoogleReconnect,
      legacyPinNeedsUpgrade,
      clientId,
      signedIn,
      bridgeConfig,
      bridgeConnected,
      bridgePersistedInVault,
      activeSheet,
      savedSheets,
      snapshots,
      healthReport,
      pinMeta,
      pendingRecoveryKey,
      clearPendingRecoveryKey,
      locked,
      lockReason,
      toasts,
      isSyncing,
      monthlySummary,
      monthTransactions,
      portfolio,
      netWorth,
      monthlyRecurringTotalSgd,
      setActiveTab: handleSetActiveTab,
      setActiveVaultSubtab,
      setActiveMonth,
      shiftActiveMonth,
      setLayoutMode,
      cycleLayoutMode,
      setThemeMode,
      cycleThemeMode,
      setDensityMode,
      setBudgetMode,
      setUiPreset,
      setUserLayoutConfig,
      resetUserLayoutConfig,
      openLayoutEditor,
      closeLayoutEditor,
      openUiSwitcher,
      closeUiSwitcher,
      openNoApiGuide,
      closeNoApiGuide,
      startLocalOnlyMode,
      openTemplateCleanup,
      closeTemplateCleanup,
      applyTemplateCleanup,
      dismissReconnectBanner,
      dismissLegacyUpgradePrompt,
      dismissToast,
      pushToast,
      addTransaction,
      addSplitTransactions,
      updateTransaction,
      deleteTransaction,
      duplicateTransaction,
      addCategory,
      updateCategory,
      deleteCategory,
      remapCategories,
      addRecurring,
      updateRecurring,
      deleteRecurring,
      logAndAdvanceRecurring,
      addInvestmentTxn,
      updateInvestmentTxn,
      deleteInvestmentTxn,
      importIbkrStatement,
      importBankStatements,
      resolveLedgerConflict,
      addAccount,
      updateAccount,
      deleteAccount,
      addGoal,
      updateGoal,
      deleteGoal,
      contributeToGoal,
      spendFromGoal,
      setAutoSyncOnImport,
      setClientId,
      configureAppsScriptBridge,
      disconnectAppsScriptBridge,
      signInGoogle,
      signOutGoogle,
      connectSheetByUrl,
      switchSavedSheet,
      createFreshSheet,
      syncNow,
      upgradeSheetSchemaV2,
      runSheetDoctor,
      repairSheetInPlace,
      cloneCleanSheet,
      saveSnapshot,
      restoreSnapshot,
      deleteSnapshot,
      importBackupJson,
      exportBackupJson,
      exportAllCsv,
      syncPriceHistoryToSheet,
      addCustomBenchmark,
      removeCustomBenchmark,
      backfillPriceHistoryWithApi,
      hasDriveScope,
      driveFolder,
      driveScanItems,
      driveScanning,
      driveBannerDismissed,
      linkDriveFolder,
      unlinkDriveFolder,
      updateDriveFolderOptions,
      authorizeDriveReadOnly: authorizeDriveReadOnlyAction,
      scanDriveFolder,
      markDriveFilesSeen,
      downloadDriveItemsForReview,
      dismissDriveBanner,
      setupPin,
      changePin,
      resetPinWithRecoveryKey,
      regenerateRecoveryKey,
      migrateToSixDigitPin,
      unlockWithPin,
      unlockWithPasskey,
      setupPasskey,
      removePasskey,
      setPasskeyAutoPrompt,
      lockNow,
      removePin,
      wipeVault,
      toggleStealthMode,
    }),
    [
      mode,
      localOnlyMode,
      data,
      activeMonth,
      activeTab,
      activeVaultSubtab,
      stealthMode,
      layoutMode,
      themeMode,
      resolvedTheme,
      densityMode,
      budgetMode,
      uiPreset,
      customBenchmarks,
      categoryStyles,
      setCategoryStyle,
      insurancePolicies,
      setInsurancePolicies,
      ownerFilter,
      availableOwners,
      isOffline,
      pendingSyncConflict,
      resolveSyncConflict,
      dismissSyncConflict,
      simulateSyncConflict,
      userLayoutConfig,
      layoutEditorOpen,
      uiSwitcherOpen,
      noApiGuideOpen,
      templateCleanupOpen,
      templateCleanupSummary,
      syncStatus,
      autoSyncOnImport,
      needsGoogleReconnect,
      legacyPinNeedsUpgrade,
      clientId,
      signedIn,
      bridgeConfig,
      bridgeConnected,
      bridgePersistedInVault,
      activeSheet,
      savedSheets,
      snapshots,
      healthReport,
      pinMeta,
      pendingRecoveryKey,
      clearPendingRecoveryKey,
      locked,
      lockReason,
      toasts,
      isSyncing,
      monthlySummary,
      monthTransactions,
      portfolio,
      netWorth,
      monthlyRecurringTotalSgd,
      handleSetActiveTab,
      setActiveMonth,
      shiftActiveMonth,
      setLayoutMode,
      cycleLayoutMode,
      setThemeMode,
      cycleThemeMode,
      setDensityMode,
      setBudgetMode,
      setUiPreset,
      setUserLayoutConfig,
      resetUserLayoutConfig,
      openLayoutEditor,
      closeLayoutEditor,
      openUiSwitcher,
      closeUiSwitcher,
      openNoApiGuide,
      closeNoApiGuide,
      startLocalOnlyMode,
      openTemplateCleanup,
      closeTemplateCleanup,
      applyTemplateCleanup,
      dismissReconnectBanner,
      dismissLegacyUpgradePrompt,
      dismissToast,
      pushToast,
      addTransaction,
      addSplitTransactions,
      updateTransaction,
      deleteTransaction,
      duplicateTransaction,
      addCategory,
      updateCategory,
      deleteCategory,
      remapCategories,
      addRecurring,
      updateRecurring,
      deleteRecurring,
      logAndAdvanceRecurring,
      addInvestmentTxn,
      updateInvestmentTxn,
      deleteInvestmentTxn,
      importIbkrStatement,
      importBankStatements,
      resolveLedgerConflict,
      addAccount,
      updateAccount,
      deleteAccount,
      addGoal,
      updateGoal,
      deleteGoal,
      contributeToGoal,
      spendFromGoal,
      setAutoSyncOnImport,
      setClientId,
      configureAppsScriptBridge,
      disconnectAppsScriptBridge,
      signInGoogle,
      signOutGoogle,
      connectSheetByUrl,
      switchSavedSheet,
      createFreshSheet,
      syncNow,
      upgradeSheetSchemaV2,
      runSheetDoctor,
      repairSheetInPlace,
      cloneCleanSheet,
      saveSnapshot,
      restoreSnapshot,
      deleteSnapshot,
      importBackupJson,
      exportBackupJson,
      exportAllCsv,
      syncPriceHistoryToSheet,
      addCustomBenchmark,
      removeCustomBenchmark,
      backfillPriceHistoryWithApi,
      hasDriveScope,
      driveFolder,
      driveScanItems,
      driveScanning,
      driveBannerDismissed,
      linkDriveFolder,
      unlinkDriveFolder,
      updateDriveFolderOptions,
      authorizeDriveReadOnlyAction,
      scanDriveFolder,
      markDriveFilesSeen,
      downloadDriveItemsForReview,
      dismissDriveBanner,
      setupPin,
      changePin,
      resetPinWithRecoveryKey,
      regenerateRecoveryKey,
      migrateToSixDigitPin,
      unlockWithPin,
      unlockWithPasskey,
      setupPasskey,
      removePasskey,
      setPasskeyAutoPrompt,
      lockNow,
      removePin,
      wipeVault,
      toggleStealthMode,
    ],
  );

  return (
    <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>
  );
}

// oxlint-disable-next-line react/only-export-components
export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) {
    throw new Error('useFinance must be used within a FinanceProvider.');
  }
  return ctx;
}
