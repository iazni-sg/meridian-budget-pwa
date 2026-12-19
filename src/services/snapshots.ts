import { decryptJson, encryptJson, isEncryptedEnvelope } from '../security/crypto';
import { SNAPSHOTS_KEY } from '../security/pinLock';
import { validateExchangeTicker, validateISODate } from '../security/validation';
import type {
  AccountItem,
  AppDataState,
  BudgetCategory,
  Holding,
  InvestmentTxn,
  MerchantRule,
  RecurringItem,
  SnapshotRecord,
  Transaction,
} from '../types/finance';
import { createDefaultSingaporeMerchantRules } from './merchantRules';

export const MAX_SNAPSHOTS = 15;

export interface ExportedWorkbookPayload {
  app: 'meridian-budget-pwa';
  schemaVersion: 1;
  exportedAt: string;
  sheetTitle: string;
  data: AppDataState;
}

const VALID_TXN_TYPES = new Set(['Expense', 'Income', 'Savings']);
const VALID_ENTRY_STATUSES = new Set(['Cleared', 'Transfer', 'Excluded']);
const VALID_BUCKETS = new Set(['Needs', 'Wants', 'Savings']);
const VALID_FREQUENCIES = new Set(['Weekly', 'Biweekly', 'Monthly', 'Quarterly', 'Yearly']);
const VALID_ACTIONS = new Set(['BUY', 'SELL', 'DIVIDEND']);
const VALID_CURRENCIES = new Set(['SGD', 'USD', 'GBP', 'HKD', 'EUR', 'CNH']);
const VALID_ACCOUNT_KINDS = new Set([
  'Cash',
  'Savings',
  'Debt',
  'CreditCard',
  'CPF_OA',
  'CPF_SA',
  'CPF_MA',
  'CPF_RA',
  'SRS',
]);

function cloneAppData(data: AppDataState): AppDataState {
  if (typeof structuredClone === 'function') {
    return structuredClone(data);
  }
  return JSON.parse(JSON.stringify(data)) as AppDataState;
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `snap-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function validateTransaction(item: unknown, idx: number): Transaction {
  if (!isPlainRecord(item)) {
    throw new Error(`Invalid transaction at index ${idx}.`);
  }
  const id = typeof item.id === 'string' ? item.id.trim() : '';
  const date = typeof item.date === 'string' ? item.date.trim() : '';
  const type = typeof item.type === 'string' ? item.type : '';
  const category = typeof item.category === 'string' ? item.category.trim() : '';
  const amountSgd = typeof item.amountSgd === 'number' ? item.amountSgd : Number.NaN;
  const note = typeof item.note === 'string' ? item.note : '';

  if (!id || !validateISODate(date) || !VALID_TXN_TYPES.has(type) || !category) {
    throw new Error(`Invalid transaction fields at index ${idx}.`);
  }
  if (!Number.isFinite(amountSgd) || amountSgd < 0) {
    throw new Error(`Invalid transaction amountSgd at index ${idx}.`);
  }

  const out: Transaction = {
    id,
    date,
    type: type as Transaction['type'],
    category,
    amountSgd,
    note,
  };
  if (typeof item.recurringId === 'string' && item.recurringId.trim()) {
    out.recurringId = item.recurringId.trim();
  }
  if (typeof item.splitGroupId === 'string' && item.splitGroupId.trim()) {
    out.splitGroupId = item.splitGroupId.trim();
  }
  if (typeof item.account === 'string' && item.account.trim()) {
    out.account = item.account.trim();
  }
  if (typeof item.importSource === 'string' && item.importSource.trim()) {
    out.importSource = item.importSource.trim();
  }
  if (typeof item.externalRef === 'string' && item.externalRef.trim()) {
    out.externalRef = item.externalRef.trim();
  }
  if (typeof item.entryStatus === 'string' && VALID_ENTRY_STATUSES.has(item.entryStatus)) {
    out.entryStatus = item.entryStatus as Transaction['entryStatus'];
  }
  if (typeof item.subcategory === 'string' && item.subcategory.trim()) {
    out.subcategory = item.subcategory.trim();
  }
  if (typeof item.owner === 'string' && item.owner.trim()) {
    out.owner = item.owner.trim();
  }
  return out;
}

function validateBudget(item: unknown, idx: number): BudgetCategory {
  if (!isPlainRecord(item)) {
    throw new Error(`Invalid budget at index ${idx}.`);
  }
  const id = typeof item.id === 'string' ? item.id.trim() : '';
  const category = typeof item.category === 'string' ? item.category.trim() : '';
  const bucket = typeof item.bucket === 'string' ? item.bucket : '';
  const monthlyLimitSgd =
    typeof item.monthlyLimitSgd === 'number' ? item.monthlyLimitSgd : Number.NaN;

  if (
    !id ||
    !category ||
    !VALID_BUCKETS.has(bucket) ||
    !Number.isFinite(monthlyLimitSgd) ||
    monthlyLimitSgd < 0
  ) {
    throw new Error(`Invalid budget fields at index ${idx}.`);
  }

  const out: BudgetCategory = {
    id,
    category,
    bucket: bucket as BudgetCategory['bucket'],
    monthlyLimitSgd,
  };
  if (item.rollover === true) {
    out.rollover = true;
  }
  if (
    item.flexGroup === 'fixed' ||
    item.flexGroup === 'non_monthly' ||
    item.flexGroup === 'flexible'
  ) {
    out.flexGroup = item.flexGroup;
  }
  return out;
}

function validateRecurring(item: unknown, idx: number): RecurringItem {
  if (!isPlainRecord(item)) {
    throw new Error(`Invalid recurring item at index ${idx}.`);
  }
  const id = typeof item.id === 'string' ? item.id.trim() : '';
  const name = typeof item.name === 'string' ? item.name.trim() : '';
  const category = typeof item.category === 'string' ? item.category.trim() : '';
  const amountSgd = typeof item.amountSgd === 'number' ? item.amountSgd : Number.NaN;
  const frequency = typeof item.frequency === 'string' ? item.frequency : '';
  const nextDueDate = typeof item.nextDueDate === 'string' ? item.nextDueDate.trim() : '';
  const active = item.active;

  if (
    !id ||
    !name ||
    !category ||
    !Number.isFinite(amountSgd) ||
    amountSgd < 0 ||
    !VALID_FREQUENCIES.has(frequency) ||
    !validateISODate(nextDueDate) ||
    typeof active !== 'boolean'
  ) {
    throw new Error(`Invalid recurring fields at index ${idx}.`);
  }

  const out: RecurringItem = {
    id,
    name,
    category,
    amountSgd,
    frequency: frequency as RecurringItem['frequency'],
    nextDueDate,
    active,
  };
  if (typeof item.type === 'string' && VALID_TXN_TYPES.has(item.type)) {
    out.type = item.type as RecurringItem['type'];
  }
  if (typeof item.note === 'string' && item.note.length > 0) {
    out.note = item.note;
  }
  return out;
}

function validateInvestmentTxn(item: unknown, idx: number): InvestmentTxn {
  if (!isPlainRecord(item)) {
    throw new Error(`Invalid investment transaction at index ${idx}.`);
  }
  const id = typeof item.id === 'string' ? item.id.trim() : '';
  const date = typeof item.date === 'string' ? item.date.trim() : '';
  const action = typeof item.action === 'string' ? item.action : '';
  const tickerRaw =
    typeof item.exchangeTicker === 'string' ? item.exchangeTicker : '';
  const tickerResult = validateExchangeTicker(tickerRaw);
  const shares = typeof item.shares === 'number' ? item.shares : Number.NaN;
  const pricePerShare =
    typeof item.pricePerShare === 'number' ? item.pricePerShare : Number.NaN;
  const fee =
    item.fee === undefined
      ? 0
      : typeof item.fee === 'number'
        ? item.fee
        : Number.NaN;
  const currency = typeof item.currency === 'string' ? item.currency : '';
  const note = typeof item.note === 'string' ? item.note : '';

  const validShares =
    action === 'DIVIDEND'
      ? Number.isFinite(shares) && shares >= 0
      : Number.isFinite(shares) && shares > 0;

  if (
    !id ||
    !validateISODate(date) ||
    !VALID_ACTIONS.has(action) ||
    !tickerResult.valid ||
    !validShares ||
    !Number.isFinite(pricePerShare) ||
    pricePerShare < 0 ||
    !Number.isFinite(fee) ||
    fee < 0 ||
    !VALID_CURRENCIES.has(currency)
  ) {
    throw new Error(`Invalid investment transaction fields at index ${idx}.`);
  }

  return {
    id,
    date,
    action: action as InvestmentTxn['action'],
    exchangeTicker: tickerResult.normalized,
    shares,
    pricePerShare,
    fee,
    currency: currency as InvestmentTxn['currency'],
    note,
  };
}

function validateAccount(item: unknown, idx: number): AccountItem {
  if (!isPlainRecord(item)) {
    throw new Error(`Invalid account at index ${idx}.`);
  }
  const id = typeof item.id === 'string' ? item.id.trim() : '';
  const name = typeof item.name === 'string' ? item.name.trim() : '';
  const kind = typeof item.kind === 'string' ? item.kind : '';
  const balanceSgd = typeof item.balanceSgd === 'number' ? item.balanceSgd : Number.NaN;
  const institution =
    typeof item.institution === 'string' ? item.institution.trim() : '';
  const updatedAt = typeof item.updatedAt === 'string' ? item.updatedAt.trim() : '';

  if (
    !id ||
    !name ||
    !VALID_ACCOUNT_KINDS.has(kind) ||
    !Number.isFinite(balanceSgd) ||
    !institution ||
    !validateISODate(updatedAt)
  ) {
    throw new Error(`Invalid account fields at index ${idx}.`);
  }

  const out: AccountItem = {
    id,
    name,
    kind: kind as AccountItem['kind'],
    balanceSgd,
    institution,
    updatedAt,
  };
  if (typeof item.note === 'string' && item.note.length > 0) {
    out.note = item.note;
  }
  if (typeof item.currency === 'string' && VALID_CURRENCIES.has(item.currency)) {
    out.currency = item.currency as AccountItem['currency'];
  }
  if (
    typeof item.nativeBalance === 'number' &&
    Number.isFinite(item.nativeBalance) &&
    item.nativeBalance >= 0
  ) {
    out.nativeBalance = item.nativeBalance;
  }
  if (typeof item.owner === 'string' && item.owner.trim()) {
    out.owner = item.owner.trim();
  }
  return out;
}

function validateHolding(item: unknown, idx: number): Holding {
  if (!isPlainRecord(item)) {
    throw new Error(`Invalid holding at index ${idx}.`);
  }
  const tickerRaw =
    typeof item.exchangeTicker === 'string' ? item.exchangeTicker : '';
  const tickerResult = validateExchangeTicker(tickerRaw);
  const currency = typeof item.currency === 'string' ? item.currency : '';
  if (!tickerResult.valid || !VALID_CURRENCIES.has(currency)) {
    throw new Error(`Invalid holding metadata at index ${idx}.`);
  }
  const num = (key: string, fallback = 0): number => {
    const val = item[key];
    return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  };
  const sparkRaw = Array.isArray(item.sparkline30d) ? item.sparkline30d : [];
  const sparkline30d = sparkRaw.filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v),
  );

  return {
    exchangeTicker: tickerResult.normalized,
    name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : tickerResult.normalized,
    currency: currency as Holding['currency'],
    shares: num('shares'),
    avgCostNative: num('avgCostNative'),
    livePriceNative: num('livePriceNative'),
    dayChangeNative: num('dayChangeNative'),
    dayChangePct: num('dayChangePct'),
    high52Native: num('high52Native'),
    low52Native: num('low52Native'),
    peRatio:
      typeof item.peRatio === 'number' && Number.isFinite(item.peRatio)
        ? item.peRatio
        : null,
    marketCapDisplay:
      typeof item.marketCapDisplay === 'string' ? item.marketCapDisplay : '—',
    fxToSgd: num('fxToSgd', currency === 'SGD' ? 1 : 1.34),
    marketValueSgd: num('marketValueSgd'),
    costBasisSgd: num('costBasisSgd'),
    totalGainSgd: num('totalGainSgd'),
    totalGainPct: num('totalGainPct'),
    dayChangeSgd: num('dayChangeSgd'),
    dividendsNative: num('dividendsNative'),
    dividendsSgd: num('dividendsSgd'),
    sparkline30d,
    fromLiveFormula: Boolean(item.fromLiveFormula),
  };
}

function validateAppDataState(candidate: unknown): AppDataState {
  if (!isPlainRecord(candidate)) {
    throw new Error('Workbook JSON must be an object.');
  }

  if (
    !Array.isArray(candidate.transactions) ||
    !Array.isArray(candidate.budgets) ||
    !Array.isArray(candidate.recurring) ||
    !Array.isArray(candidate.investmentTxns) ||
    !Array.isArray(candidate.accounts)
  ) {
    throw new Error(
      'Workbook JSON must include transactions, budgets, recurring, investmentTxns, and accounts arrays.',
    );
  }

  if (
    candidate.holdingsMeta !== undefined &&
    !Array.isArray(candidate.holdingsMeta)
  ) {
    throw new Error('Workbook JSON holdingsMeta must be an array when present.');
  }

  return {
    transactions: candidate.transactions.map((t, i) => validateTransaction(t, i)),
    budgets: candidate.budgets.map((b, i) => validateBudget(b, i)),
    recurring: candidate.recurring.map((r, i) => validateRecurring(r, i)),
    investmentTxns: candidate.investmentTxns.map((inv, i) =>
      validateInvestmentTxn(inv, i),
    ),
    holdingsMeta: Array.isArray(candidate.holdingsMeta)
      ? candidate.holdingsMeta.map((h, i) => validateHolding(h, i))
      : [],
    accounts: candidate.accounts.map((a, i) => validateAccount(a, i)),
    merchantRules: Array.isArray(candidate.merchantRules)
      ? candidate.merchantRules
          .filter(isPlainRecord)
          .filter(
            (r) =>
              typeof r.id === 'string' &&
              typeof r.pattern === 'string' &&
              typeof r.category === 'string' &&
              typeof r.type === 'string' &&
              VALID_TXN_TYPES.has(r.type),
          )
          .map((r) => ({
            id: String(r.id).trim(),
            pattern: String(r.pattern),
            category: String(r.category).trim(),
            type: r.type as MerchantRule['type'],
            entryStatus:
              typeof r.entryStatus === 'string' && VALID_ENTRY_STATUSES.has(r.entryStatus)
                ? (r.entryStatus as MerchantRule['entryStatus'])
                : 'Cleared',
            active: typeof r.active === 'boolean' ? r.active : true,
          }))
      : createDefaultSingaporeMerchantRules(),
    importLogs: Array.isArray(candidate.importLogs)
      ? candidate.importLogs
          .filter(isPlainRecord)
          .filter(
            (l) =>
              typeof l.id === 'string' &&
              typeof l.timestamp === 'string' &&
              typeof l.institution === 'string',
          )
          .map((l) => ({
            id: String(l.id).trim(),
            timestamp: String(l.timestamp).trim(),
            sourceType: l.sourceType === 'IBKR' ? 'IBKR' : 'Bank',
            institution: String(l.institution).trim(),
            statementPeriod:
              typeof l.statementPeriod === 'string' ? l.statementPeriod : '',
            addedCount: typeof l.addedCount === 'number' ? l.addedCount : 0,
            editedCount: typeof l.editedCount === 'number' ? l.editedCount : 0,
            removedCount: typeof l.removedCount === 'number' ? l.removedCount : 0,
            snapshotId: typeof l.snapshotId === 'string' ? l.snapshotId : '',
          }))
      : [],
    ...(isPlainRecord(candidate.settings)
      ? {
          settings: Object.fromEntries(
            Object.entries(candidate.settings).filter(
              ([k, v]) => typeof k === 'string' && typeof v === 'string',
            ),
          ) as Record<string, string>,
        }
      : {}),
    ...(Array.isArray(candidate.netWorthLog)
      ? {
          netWorthLog: candidate.netWorthLog as AppDataState['netWorthLog'],
        }
      : {}),
    ...(isPlainRecord(candidate.priceHistory)
      ? {
          priceHistory: candidate.priceHistory as AppDataState['priceHistory'],
        }
      : {}),
    ...(Array.isArray(candidate.goals)
      ? {
          goals: candidate.goals
            .filter(isPlainRecord)
            .filter(
              (g) =>
                typeof g.id === 'string' &&
                typeof g.name === 'string' &&
                typeof g.targetSgd === 'number' &&
                Number.isFinite(g.targetSgd) &&
                typeof g.currentSgd === 'number' &&
                Number.isFinite(g.currentSgd),
            )
            .map((g) => ({
              id: String(g.id).trim(),
              name: String(g.name).trim(),
              kind:
                g.kind === 'sinking' || g.kind === 'debt' ? g.kind : 'savings',
              targetSgd: g.targetSgd as number,
              currentSgd: g.currentSgd as number,
              monthlyContributionSgd:
                typeof g.monthlyContributionSgd === 'number' &&
                Number.isFinite(g.monthlyContributionSgd)
                  ? g.monthlyContributionSgd
                  : 0,
              ...(typeof g.targetDate === 'string' && g.targetDate
                ? { targetDate: g.targetDate }
                : {}),
              ...(typeof g.aprPct === 'number' && Number.isFinite(g.aprPct)
                ? { aprPct: g.aprPct }
                : {}),
              ...(typeof g.minPaymentSgd === 'number' &&
              Number.isFinite(g.minPaymentSgd)
                ? { minPaymentSgd: g.minPaymentSgd }
                : {}),
              ...(typeof g.linkedCategory === 'string' && g.linkedCategory
                ? { linkedCategory: g.linkedCategory }
                : {}),
              ...(typeof g.note === 'string' && g.note ? { note: g.note } : {}),
            })) as AppDataState['goals'],
        }
      : {}),
  };
}

function isValidSnapshotRecord(val: unknown): val is SnapshotRecord {
  if (!isPlainRecord(val)) return false;
  if (
    typeof val.id !== 'string' ||
    typeof val.label !== 'string' ||
    typeof val.createdAt !== 'string' ||
    typeof val.source !== 'string' ||
    typeof val.sheetTitle !== 'string' ||
    !isPlainRecord(val.counts) ||
    !isPlainRecord(val.data)
  ) {
    return false;
  }
  try {
    validateAppDataState(val.data);
    return true;
  } catch {
    return false;
  }
}

export async function loadSnapshots(pin?: string): Promise<SnapshotRecord[]> {
  if (typeof localStorage === 'undefined') return [];
  const raw = localStorage.getItem(SNAPSHOTS_KEY);
  if (!raw) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }

  if (isEncryptedEnvelope(parsed)) {
    if (!pin) {
      throw new Error('PIN is required to decrypt stored snapshots.');
    }
    const decrypted = await decryptJson<unknown>(parsed, pin);
    if (!Array.isArray(decrypted)) return [];
    return decrypted.filter(isValidSnapshotRecord).slice(0, MAX_SNAPSHOTS);
  }

  if (!Array.isArray(parsed)) return [];
  return parsed.filter(isValidSnapshotRecord).slice(0, MAX_SNAPSHOTS);
}

export async function saveSnapshots(
  records: SnapshotRecord[],
  pin?: string,
): Promise<void> {
  if (typeof localStorage === 'undefined') return;
  const trimmed = records.slice(0, MAX_SNAPSHOTS);

  if (pin && pin.length > 0) {
    const envelope = await encryptJson(trimmed, pin);
    localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(envelope));
    return;
  }

  localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(trimmed));
}

export function createSnapshotRecord(
  data: AppDataState,
  label: string,
  source?: SnapshotRecord['source'],
  sheetTitle?: string,
): SnapshotRecord;
export function createSnapshotRecord(
  data: AppDataState,
  options: {
    label: string;
    source?: SnapshotRecord['source'];
    sheetTitle?: string;
  },
): SnapshotRecord;
export function createSnapshotRecord(
  data: AppDataState,
  labelOrOptions:
    | string
    | {
        label: string;
        source?: SnapshotRecord['source'];
        sheetTitle?: string;
      },
  sourceArg: SnapshotRecord['source'] = 'manual',
  sheetTitleArg = 'Meridian Workbook',
): SnapshotRecord {
  const cloned = cloneAppData(data);
  const label =
    typeof labelOrOptions === 'string' ? labelOrOptions : labelOrOptions.label;
  const source =
    typeof labelOrOptions === 'string'
      ? sourceArg
      : (labelOrOptions.source ?? 'manual');
  const sheetTitle =
    typeof labelOrOptions === 'string'
      ? sheetTitleArg
      : (labelOrOptions.sheetTitle ?? 'Meridian Workbook');

  return {
    id: generateId(),
    label: label.trim() || 'Snapshot',
    createdAt: new Date().toISOString(),
    source,
    sheetTitle: sheetTitle.trim() || 'Meridian Workbook',
    counts: {
      transactions: cloned.transactions.length,
      budgets: cloned.budgets.length,
      recurring: cloned.recurring.length,
      investmentTxns: cloned.investmentTxns.length,
      accounts: cloned.accounts.length,
    },
    data: cloned,
  };
}

export function exportWorkbookJson(
  data: AppDataState,
  sheetTitle = 'Meridian Workbook',
): string {
  const payload: ExportedWorkbookPayload = {
    app: 'meridian-budget-pwa',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    sheetTitle,
    data: cloneAppData(data),
  };
  return JSON.stringify(payload, null, 2);
}

export function parseImportedWorkbookJson(jsonText: string): {
  data: AppDataState;
  sheetTitle: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Imported file is not valid JSON.');
  }

  if (!isPlainRecord(parsed)) {
    throw new Error('Imported JSON must be a workbook object.');
  }

  const candidate = isPlainRecord(parsed.data) ? parsed.data : parsed;
  const data = validateAppDataState(candidate);
  const sheetTitle =
    typeof parsed.sheetTitle === 'string' && parsed.sheetTitle.trim()
      ? parsed.sheetTitle.trim()
      : 'Imported Workbook';

  return { data, sheetTitle };
}
