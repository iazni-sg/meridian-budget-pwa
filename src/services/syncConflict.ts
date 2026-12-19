import type {
  AppDataState,
  NetWorthSnapshotEntry,
  PriceHistoryMap,
  SyncConflictCounts,
  SyncConflictSummary,
} from '../types/finance';

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

function stableHash(input: string): string {
  // Dual 32-bit FNV-1a mix for fast, deterministic browser-pure fingerprinting
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function sortRecordsById<T extends { id: string }>(items: ReadonlyArray<T>): T[] {
  return [...items].sort((a, b) => a.id.localeCompare(b.id));
}

export function getWorkbookCounts(data: AppDataState): SyncConflictCounts {
  return {
    transactions: data.transactions.length,
    budgets: data.budgets.length,
    recurring: data.recurring.length,
    investmentTxns: data.investmentTxns.length,
    accounts: data.accounts.length,
    goals: data.goals?.length ?? 0,
  };
}

export function computeWorkbookFingerprint(data: AppDataState): string {
  const normalized = {
    transactions: sortRecordsById(data.transactions),
    budgets: sortRecordsById(data.budgets),
    recurring: sortRecordsById(data.recurring),
    investmentTxns: sortRecordsById(data.investmentTxns),
    accounts: sortRecordsById(data.accounts),
    merchantRules: sortRecordsById(data.merchantRules),
    goals: sortRecordsById(data.goals ?? []),
    settings: data.settings ?? {},
  };
  return stableHash(canonicalJson(normalized));
}

function diffById<T extends { id: string }>(
  localItems: ReadonlyArray<T>,
  remoteItems: ReadonlyArray<T>,
): { addedLocal: number; addedRemote: number; modifiedBoth: number } {
  const localMap = new Map<string, string>();
  const remoteMap = new Map<string, string>();
  for (const item of localItems) {
    localMap.set(item.id, canonicalJson(item));
  }
  for (const item of remoteItems) {
    remoteMap.set(item.id, canonicalJson(item));
  }

  let addedLocal = 0;
  let addedRemote = 0;
  let modifiedBoth = 0;

  for (const [id, localSig] of localMap) {
    const remoteSig = remoteMap.get(id);
    if (remoteSig === undefined) {
      addedLocal += 1;
    } else if (remoteSig !== localSig) {
      modifiedBoth += 1;
    }
  }
  for (const id of remoteMap.keys()) {
    if (!localMap.has(id)) {
      addedRemote += 1;
    }
  }
  return { addedLocal, addedRemote, modifiedBoth };
}

export interface DetectDivergenceInput {
  lastSyncedFingerprint: string | null;
  localData: AppDataState;
  remoteData: AppDataState;
  localDirtyCount: number;
  remoteTitle: string;
  remoteRawTabs?: Record<string, string[][]>;
  remoteTabTitles?: string[];
  nowIso?: string;
}

export function detectWorkbookDivergence(
  input: DetectDivergenceInput,
): SyncConflictSummary | null {
  const {
    lastSyncedFingerprint,
    localData,
    remoteData,
    localDirtyCount,
    remoteTitle,
    remoteRawTabs,
    remoteTabTitles,
    nowIso,
  } = input;

  if (!lastSyncedFingerprint || localDirtyCount <= 0) {
    return null;
  }

  const remoteFp = computeWorkbookFingerprint(remoteData);
  const localFp = computeWorkbookFingerprint(localData);
  if (remoteFp === lastSyncedFingerprint || remoteFp === localFp) {
    return null;
  }

  const collections = [
    diffById(localData.transactions, remoteData.transactions),
    diffById(localData.budgets, remoteData.budgets),
    diffById(localData.recurring, remoteData.recurring),
    diffById(localData.investmentTxns, remoteData.investmentTxns),
    diffById(localData.accounts, remoteData.accounts),
    diffById(localData.goals ?? [], remoteData.goals ?? []),
  ];

  let addedLocallyCount = 0;
  let addedRemotelyCount = 0;
  let modifiedBothCount = 0;
  for (const diff of collections) {
    addedLocallyCount += diff.addedLocal;
    addedRemotelyCount += diff.addedRemote;
    modifiedBothCount += diff.modifiedBoth;
  }

  return {
    detectedAt: nowIso ?? new Date().toISOString(),
    localDirtyCount,
    localCounts: getWorkbookCounts(localData),
    remoteCounts: getWorkbookCounts(remoteData),
    addedLocallyCount,
    addedRemotelyCount,
    modifiedBothCount,
    remoteTitle,
    remoteData,
    remoteRawTabs,
    remoteTabTitles,
  };
}

function mergeCollectionPreferLocal<T extends { id: string }>(
  localItems: ReadonlyArray<T>,
  remoteItems: ReadonlyArray<T>,
): { merged: T[]; addedFromRemote: number; keptLocalConflicts: number } {
  const merged = [...localItems];
  const localById = new Map<string, string>();
  for (const item of localItems) {
    localById.set(item.id, canonicalJson(item));
  }

  let addedFromRemote = 0;
  let keptLocalConflicts = 0;

  for (const remoteItem of remoteItems) {
    const localSig = localById.get(remoteItem.id);
    if (localSig === undefined) {
      merged.push(remoteItem);
      localById.set(remoteItem.id, canonicalJson(remoteItem));
      addedFromRemote += 1;
    } else if (localSig !== canonicalJson(remoteItem)) {
      keptLocalConflicts += 1;
    }
  }

  return { merged, addedFromRemote, keptLocalConflicts };
}

function mergeNetWorthLog(
  localLog?: ReadonlyArray<NetWorthSnapshotEntry>,
  remoteLog?: ReadonlyArray<NetWorthSnapshotEntry>,
): NetWorthSnapshotEntry[] | undefined {
  if (!localLog && !remoteLog) return undefined;
  const byDate = new Map<string, NetWorthSnapshotEntry>();
  for (const entry of remoteLog ?? []) {
    byDate.set(entry.date, entry);
  }
  for (const entry of localLog ?? []) {
    byDate.set(entry.date, entry);
  }
  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

function mergePriceHistory(
  localMap?: PriceHistoryMap,
  remoteMap?: PriceHistoryMap,
): PriceHistoryMap | undefined {
  if (!localMap && !remoteMap) return undefined;
  const merged: PriceHistoryMap = {};
  const tickers = new Set([
    ...Object.keys(remoteMap ?? {}),
    ...Object.keys(localMap ?? {}),
  ]);
  for (const ticker of tickers) {
    const remoteSeries = remoteMap?.[ticker];
    const localSeries = localMap?.[ticker];
    if (!localSeries && remoteSeries) {
      merged[ticker] = remoteSeries;
    } else if (localSeries && !remoteSeries) {
      merged[ticker] = localSeries;
    } else if (localSeries && remoteSeries) {
      const pointMap = new Map<string, number>();
      for (const p of remoteSeries.points) pointMap.set(p.date, p.close);
      for (const p of localSeries.points) pointMap.set(p.date, p.close);
      const points = Array.from(pointMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, close]) => ({ date, close }));
      merged[ticker] = {
        ...remoteSeries,
        ...localSeries,
        points,
      };
    }
  }
  return merged;
}

export interface MergeWorkbooksResult {
  merged: AppDataState;
  addedFromRemoteCount: number;
  keptLocalConflictCount: number;
}

export function mergeWorkbooksPreferLocal(
  localData: AppDataState,
  remoteData: AppDataState,
): MergeWorkbooksResult {
  const txns = mergeCollectionPreferLocal(
    localData.transactions,
    remoteData.transactions,
  );
  const budgets = mergeCollectionPreferLocal(
    localData.budgets,
    remoteData.budgets,
  );
  const recurring = mergeCollectionPreferLocal(
    localData.recurring,
    remoteData.recurring,
  );
  const investmentTxns = mergeCollectionPreferLocal(
    localData.investmentTxns,
    remoteData.investmentTxns,
  );
  const accounts = mergeCollectionPreferLocal(
    localData.accounts,
    remoteData.accounts,
  );
  const merchantRules = mergeCollectionPreferLocal(
    localData.merchantRules,
    remoteData.merchantRules,
  );
  const goals = mergeCollectionPreferLocal(
    localData.goals ?? [],
    remoteData.goals ?? [],
  );
  const importLogs = mergeCollectionPreferLocal(
    localData.importLogs,
    remoteData.importLogs,
  );

  const settings = {
    ...(remoteData.settings ?? {}),
    ...(localData.settings ?? {}),
  };

  const merged: AppDataState = {
    ...localData,
    transactions: txns.merged,
    budgets: budgets.merged,
    recurring: recurring.merged,
    investmentTxns: investmentTxns.merged,
    accounts: accounts.merged,
    merchantRules: merchantRules.merged,
    goals: goals.merged,
    importLogs: importLogs.merged,
    settings: Object.keys(settings).length > 0 ? settings : undefined,
    netWorthLog: mergeNetWorthLog(localData.netWorthLog, remoteData.netWorthLog),
    priceHistory: mergePriceHistory(localData.priceHistory, remoteData.priceHistory),
  };

  const addedFromRemoteCount =
    txns.addedFromRemote +
    budgets.addedFromRemote +
    recurring.addedFromRemote +
    investmentTxns.addedFromRemote +
    accounts.addedFromRemote +
    goals.addedFromRemote;

  const keptLocalConflictCount =
    txns.keptLocalConflicts +
    budgets.keptLocalConflicts +
    recurring.keptLocalConflicts +
    investmentTxns.keptLocalConflicts +
    accounts.keptLocalConflicts +
    goals.keptLocalConflicts;

  return {
    merged,
    addedFromRemoteCount,
    keptLocalConflictCount,
  };
}
