import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileText,
  GitMerge,
  HelpCircle,
  KeyRound,
  Landmark,
  Repeat,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { unsanitizeDisplay } from '../security/sanitize';
import { CategoryIconBadge } from './CategoryIconBadge';
import {
  buildBankAccountProposals,
  exportCombinedBankStatementsToCsv,
  exportParsedBankStatementToCsv,
  parseBankCsv,
  parseBankPdfPages,
} from '../services/bankStatementParser';
import { getSubcategoriesForCategory } from '../services/categoryCatalog';
import {
  STANDARD_EXPENSE_CATEGORIES,
  STANDARD_INCOME_CATEGORIES,
  STANDARD_SAVINGS_CATEGORIES,
} from '../services/categoryTaxonomy';
import {
  combineCandidatesDeduplicated,
  detectRecurringSuggestions,
  normalizeMerchantStem,
  reconcileBankRowsWithRecurring,
  rowsToCandidates,
  txnsToCandidates,
  type RecurringSuggestion,
} from '../services/recurringDetector';
import {
  extractPdfPagesFromBuffer,
  PdfPasswordRequiredError,
} from '../services/pdfTextExtractor';
import { resolveLiveFxRates } from '../services/singaporeWealth';
import { parseSpendeeCsv, type SpendeeParseResult } from '../services/spendeeImporter';
import {
  findStatementConflicts,
  type StatementConflictMatch,
} from '../services/statementReconciler';
import { useFinance } from '../store/financeStore';
import type {
  BankAccountBalanceProposal,
  BankImportConflictAction,
  BankImportConflictResolution,
  DriveStatementFile,
  ParsedBankRow,
  ParsedBankStatement,
  RecurringNewScheduleProposal,
  RecurringReconciliationProposal,
  Transaction,
  TransactionEntryStatus,
} from '../types/finance';
import { formatCurrency } from '../utils/calculations';
import '../styles/wealth.css';

export interface BankImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialFiles?: File[];
  initialDriveFiles?: DriveStatementFile[];
  onDriveImportConfirmed?: (files: DriveStatementFile[]) => void;
}

interface LoadedStatementEntry {
  entryId: string;
  fileName: string;
  rawCsvText?: string;
  overrideYearMonth?: string;
  statement: ParsedBankStatement;
}

interface EditableBankRow extends ParsedBankRow {
  entryId: string;
}

interface PendingEncryptedPdf {
  id: string;
  fileName: string;
  buffer: ArrayBuffer;
  errorMessage: string;
}

type ReviewFilter = 'all' | 'new' | 'transfers' | 'duplicates' | 'conflicts';

interface ConflictDecision {
  action: BankImportConflictAction;
  useBankPostDate?: boolean;
}

const STANDARD_SG_CATEGORIES = [
  ...STANDARD_EXPENSE_CATEGORIES,
  ...STANDARD_SAVINGS_CATEGORIES,
  ...STANDARD_INCOME_CATEGORIES,
  'Transfer',
  'Others',
];

function triggerCsvDownload(filename: string, csvText: string): void {
  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return;
  }
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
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

function makeLocalId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function convertSpendeeResultToBankStatement(
  fileName: string,
  result: SpendeeParseResult,
): ParsedBankStatement {
  let totalDebits = 0;
  let totalCredits = 0;
  const rows: ParsedBankRow[] = result.transactions.map((txn, idx) => {
    const isCredit = txn.type === 'Income';
    if (isCredit) {
      totalCredits += txn.amountSgd;
    } else {
      totalDebits += txn.amountSgd;
    }

    let foreignCurrencyNote: string | undefined;
    if (txn.needsFxConversion) {
      const code = txn.rawCurrency ?? txn.currency ?? 'FX';
      foreignCurrencyNote = `FX review needed: ${code} ${txn.amountNative.toFixed(2)} (no SGD rate)`;
    } else if (txn.currency && txn.currency !== 'SGD') {
      foreignCurrencyNote = `Converted from ${txn.currency} ${txn.amountNative.toFixed(2)}`;
    }

    return {
      tempId: `spendee-${idx}-${txn.id}`,
      date: txn.date,
      description: txn.note || txn.unmappedCategory || txn.category,
      amountSgd: txn.amountSgd,
      direction: isCredit ? 'credit' : 'debit',
      type: txn.type,
      category: txn.category,
      entryStatus: 'Cleared',
      accountName: txn.account || 'Spendee Wallet',
      importSource: txn.importSource,
      externalRef: txn.externalRef,
      foreignCurrencyNote,
      isDuplicate: txn.isDuplicate,
      included: !txn.isDuplicate,
    };
  });

  const warnings = [...result.warnings];
  if (result.nonSgdRows > 0) {
    warnings.push(
      `${result.nonSgdRows} non-SGD row(s) detected — verify FX conversion and native amounts before importing.`,
    );
  }
  if (result.unmappedCategories.length > 0) {
    warnings.push(
      `Unmapped Spendee categories defaulted for review: ${result.unmappedCategories.join(', ')}.`,
    );
  }

  return {
    fileName,
    institution: 'GENERIC',
    kind: 'generic_csv',
    isBeta: false,
    accountName: 'Spendee CSV',
    accountKind: 'Cash',
    periodLabel: rows.length > 0 ? `${rows[0].date} – ${rows[rows.length - 1].date}` : 'Spendee CSV',
    totalDebits: Number(totalDebits.toFixed(2)),
    totalCredits: Number(totalCredits.toFixed(2)),
    balanceCheck: {
      checked: false,
      balanced: true,
      discrepancySgd: 0,
      note: 'Spendee CSV exports do not include opening/closing balances.',
    },
    rows,
    warnings,
  };
}

function BankImportContent({
  onClose,
  initialFiles,
  initialDriveFiles,
  onDriveImportConfirmed,
}: {
  onClose: () => void;
  initialFiles?: File[];
  initialDriveFiles?: DriveStatementFile[];
  onDriveImportConfirmed?: (files: DriveStatementFile[]) => void;
}) {
  const {
    data,
    mode,
    signedIn,
    bridgeConnected,
    activeSheet,
    autoSyncOnImport,
    importBankStatements,
    addRecurring,
    pushToast,
  } = useFinance();

  const [entries, setEntries] = useState<LoadedStatementEntry[]>([]);
  const [rows, setRows] = useState<EditableBankRow[]>([]);
  const [importSourceMode, setImportSourceMode] = useState<'bank' | 'spendee'>('bank');
  const [proposals, setProposals] = useState<BankAccountBalanceProposal[]>([]);
  const [pendingPdfs, setPendingPdfs] = useState<PendingEncryptedPdf[]>([]);
  const [pdfPassword, setPdfPassword] = useState('');
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('all');
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [expandedConflictKey, setExpandedConflictKey] = useState<string | null>(null);
  const [conflictDecisions, setConflictDecisions] = useState<
    Record<string, ConflictDecision>
  >({});
  const [guideOpen, setGuideOpen] = useState(false);
  const [autoSync, setAutoSync] = useState(autoSyncOnImport);
  const [isParsing, setIsParsing] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [dismissedRecKeys, setDismissedRecKeys] = useState<string[]>([]);
  const [recOverrides, setRecOverrides] = useState<
    Record<string, { name: string; amountSgd: string }>
  >({});
  const [reconcileIncludeMap, setReconcileIncludeMap] = useState<
    Record<string, boolean>
  >({});
  const [reconcileUpdateAmtMap, setReconcileUpdateAmtMap] = useState<
    Record<string, boolean>
  >({});
  const [selectedNewRecKeys, setSelectedNewRecKeys] = useState<
    Record<string, boolean>
  >({});
  const preloadedRef = useRef(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isApplying) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isApplying, onClose]);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>(STANDARD_SG_CATEGORIES);
    for (const b of data.budgets) {
      if (b.category.trim()) set.add(b.category.trim());
    }
    for (const r of rows) {
      if (r.category.trim()) set.add(r.category.trim());
    }
    return Array.from(set);
  }, [data.budgets, rows]);

  const batchExistingTxns = useMemo(() => {
    const synthetic: Transaction[] = rows.map((r) => ({
      id: r.tempId,
      date: r.date,
      type: r.type,
      category: r.category,
      amountSgd: r.amountSgd,
      note: r.description,
      account: r.accountName,
      externalRef: r.externalRef,
      entryStatus: r.entryStatus,
    }));
    return [...data.transactions, ...synthetic];
  }, [data.transactions, rows]);

  const statementConflicts = useMemo(
    () =>
      findStatementConflicts({
        existingTransactions: data.transactions,
        statementRows: rows.filter((r) => !r.isDuplicate),
        dismissedPairs: data.settings?.conflict_dismissed_pairs,
      }),
    [data.transactions, data.settings?.conflict_dismissed_pairs, rows],
  );

  const conflictByRowTempId = useMemo(() => {
    const map = new Map<string, StatementConflictMatch>();
    for (const match of statementConflicts) {
      map.set(match.row.tempId, match);
    }
    return map;
  }, [statementConflicts]);

  const highConfidenceConflicts = useMemo(
    () => statementConflicts.filter((m) => m.confidence === 'high'),
    [statementConflicts],
  );

  const setConflictDecision = (
    match: StatementConflictMatch,
    action: BankImportConflictAction,
    useBankPostDate?: boolean,
  ) => {
    setConflictDecisions((prev) => {
      const previous = prev[match.pairKey];
      const nextUsePostDate =
        useBankPostDate === undefined
          ? previous?.useBankPostDate
          : useBankPostDate;
      return {
        ...prev,
        [match.pairKey]: {
          action,
          ...(nextUsePostDate ? { useBankPostDate: true } : {}),
        },
      };
    });
    setRows((prev) =>
      prev.map((r) =>
        r.tempId === match.row.tempId
          ? { ...r, included: action === 'keep_both' }
          : r,
      ),
    );
  };

  const applyHighConfidenceMerges = () => {
    if (highConfidenceConflicts.length === 0) return;
    setConflictDecisions((prev) => {
      const next = { ...prev };
      for (const match of highConfidenceConflicts) {
        const previous = prev[match.pairKey];
        next[match.pairKey] = {
          action: 'merge',
          ...(previous?.useBankPostDate ? { useBankPostDate: true } : {}),
        };
      }
      return next;
    });
    const tempIds = new Set(highConfidenceConflicts.map((m) => m.row.tempId));
    setRows((prev) =>
      prev.map((r) => (tempIds.has(r.tempId) ? { ...r, included: false } : r)),
    );
  };

  const promoteManualOverlapRows = useCallback(
    (incoming: EditableBankRow[]): EditableBankRow[] => {
      const existingRefs = new Set<string>();
      for (const t of data.transactions) {
        if (t.externalRef && t.externalRef.trim()) {
          existingRefs.add(t.externalRef.trim().toLowerCase());
        }
      }
      return incoming.map((row) => {
        if (!row.isDuplicate) return row;
        if (
          row.externalRef &&
          row.externalRef.trim() &&
          existingRefs.has(row.externalRef.trim().toLowerCase())
        ) {
          return row;
        }
        const check = reconcileBankRowsWithRecurring(
          [{ ...row, included: true }],
          data.recurring,
          data.transactions,
        );
        if (check.some((p) => Boolean(p.overlappingTxnId))) {
          return { ...row, isDuplicate: false, included: true };
        }
        return row;
      });
    },
    [data.recurring, data.transactions],
  );

  const appendParsedStatement = (
    stmt: ParsedBankStatement,
    rawCsvText?: string,
    overrideYearMonth?: string,
  ) => {
    const entryId = makeLocalId('stmt');
    const newEntry: LoadedStatementEntry = {
      entryId,
      fileName: stmt.fileName,
      rawCsvText,
      overrideYearMonth,
      statement: stmt,
    };
    const taggedRows: EditableBankRow[] = promoteManualOverlapRows(
      stmt.rows.map((r) => ({
        ...r,
        entryId,
      })),
    );

    setEntries((prev) => {
      const nextEntries = [...prev, newEntry];
      setProposals(
        buildBankAccountProposals(
          nextEntries.map((e) => e.statement),
          data.accounts,
        ),
      );
      return nextEntries;
    });
    setRows((prev) => [...prev, ...taggedRows]);
  };

  const processBankFiles = useCallback(
    async (fileList: File[]) => {
      if (fileList.length === 0) return;

      setIsParsing(true);
      const nextErrors: string[] = [];
      const nextEncrypted: PendingEncryptedPdf[] = [];
      const nextEntries: LoadedStatementEntry[] = [...entries];
      const nextRows: EditableBankRow[] = [...rows];
      const runningExisting: Transaction[] = [...batchExistingTxns];

      for (const file of fileList) {
        const lowerName = file.name.toLowerCase();
        try {
          if (lowerName.endsWith('.pdf') || file.type === 'application/pdf') {
            const buffer = await file.arrayBuffer();
            try {
              const pages = await extractPdfPagesFromBuffer(buffer);
              const parsedStmt = parseBankPdfPages(pages, file.name, {
                rules: data.merchantRules,
                budgets: data.budgets,
                existingTxns: runningExisting,
              });
              const entryId = makeLocalId('stmt');
              nextEntries.push({
                entryId,
                fileName: file.name,
                statement: parsedStmt,
              });
              for (const r of parsedStmt.rows) {
                nextRows.push({ ...r, entryId });
                runningExisting.push({
                  id: r.tempId,
                  date: r.date,
                  type: r.type,
                  category: r.category,
                  amountSgd: r.amountSgd,
                  note: r.description,
                  account: r.accountName,
                  externalRef: r.externalRef,
                  entryStatus: r.entryStatus,
                });
              }
            } catch (pdfErr) {
              if (pdfErr instanceof PdfPasswordRequiredError) {
                nextEncrypted.push({
                  id: makeLocalId('enc'),
                  fileName: file.name,
                  buffer,
                  errorMessage: pdfErr.message,
                });
              } else {
                throw pdfErr;
              }
            }
          } else {
            const text = await file.text();
            const parsedStmt =
              importSourceMode === 'spendee'
                ? convertSpendeeResultToBankStatement(
                    file.name,
                    parseSpendeeCsv(text, {
                      existingTransactions: runningExisting,
                      budgets: data.budgets,
                      fxToSgd: resolveLiveFxRates(
                        data.priceHistory,
                        data.holdingsMeta,
                      ).rates,
                    }),
                  )
                : parseBankCsv(text, file.name, {
                    rules: data.merchantRules,
                    budgets: data.budgets,
                    existingTxns: runningExisting,
                  });
            const entryId = makeLocalId('stmt');
            nextEntries.push({
              entryId,
              fileName: file.name,
              rawCsvText: importSourceMode === 'spendee' ? undefined : text,
              overrideYearMonth: parsedStmt.inferredYearMonth,
              statement: parsedStmt,
            });
            for (const r of parsedStmt.rows) {
              nextRows.push({ ...r, entryId });
              runningExisting.push({
                id: r.tempId,
                date: r.date,
                type: r.type,
                category: r.category,
                amountSgd: r.amountSgd,
                note: r.description,
                account: r.accountName,
                externalRef: r.externalRef,
                entryStatus: r.entryStatus,
              });
            }
          }
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : `Failed to parse "${file.name}".`;
          nextErrors.push(`${file.name}: ${msg}`);
        }
      }

      setEntries(nextEntries);
      setRows(promoteManualOverlapRows(nextRows));
      setProposals(
        buildBankAccountProposals(
          nextEntries.map((ent) => ent.statement),
          data.accounts,
        ),
      );
      if (nextEncrypted.length > 0) {
        setPendingPdfs((prev) => [...prev, ...nextEncrypted]);
      }
      setParseErrors(nextErrors);
      setIsParsing(false);
    },
    [
      batchExistingTxns,
      data.accounts,
      data.budgets,
      data.holdingsMeta,
      data.merchantRules,
      data.priceHistory,
      entries,
      importSourceMode,
      promoteManualOverlapRows,
      rows,
    ],
  );

  useEffect(() => {
    if (!initialFiles || initialFiles.length === 0 || preloadedRef.current) {
      return;
    }
    const timer = setTimeout(() => {
      if (preloadedRef.current) return;
      preloadedRef.current = true;
      void processBankFiles(initialFiles);
    }, 0);
    return () => clearTimeout(timer);
  }, [initialFiles, processBankFiles]);

  const handleFilesChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = '';
    await processBankFiles(fileList);
  };

  const handleUnlockPdf = async () => {
    const active = pendingPdfs[0];
    if (!active || !pdfPassword || isParsing) return;

    const candidatePassword = pdfPassword;
    setIsParsing(true);
    try {
      const pages = await extractPdfPagesFromBuffer(
        active.buffer,
        candidatePassword,
      );
      const stmt = parseBankPdfPages(pages, active.fileName, {
        rules: data.merchantRules,
        budgets: data.budgets,
        existingTxns: batchExistingTxns,
      });
      setPdfPassword('');
      setPendingPdfs((prev) => prev.slice(1));
      appendParsedStatement(stmt);
      setParseErrors([]);
    } catch (err) {
      if (err instanceof PdfPasswordRequiredError) {
        setPendingPdfs((prev) =>
          prev.map((p, idx) =>
            idx === 0 ? { ...p, errorMessage: err.message } : p,
          ),
        );
      } else {
        const msg =
          err instanceof Error ? err.message : `Failed to read "${active.fileName}".`;
        setParseErrors((prev) => [...prev, `${active.fileName}: ${msg}`]);
        setPendingPdfs((prev) => prev.slice(1));
      }
      setPdfPassword('');
    } finally {
      setIsParsing(false);
    }
  };

  const handleOverrideCsvMonth = (entryId: string, yearMonth: string) => {
    const target = entries.find((e) => e.entryId === entryId);
    if (!target || !target.rawCsvText || !/^\d{4}-\d{2}$/.test(yearMonth)) {
      return;
    }

    const otherRows = rows.filter((r) => r.entryId !== entryId);
    const otherTxns: Transaction[] = [
      ...data.transactions,
      ...otherRows.map((r) => ({
        id: r.tempId,
        date: r.date,
        type: r.type,
        category: r.category,
        amountSgd: r.amountSgd,
        note: r.description,
        account: r.accountName,
        externalRef: r.externalRef,
        entryStatus: r.entryStatus,
      })),
    ];

    try {
      const reparsed = parseBankCsv(target.rawCsvText, target.fileName, {
        rules: data.merchantRules,
        budgets: data.budgets,
        existingTxns: otherTxns,
        overrideYearMonth: yearMonth,
      });

      const updatedEntries = entries.map((e) =>
        e.entryId === entryId
          ? { ...e, overrideYearMonth: yearMonth, statement: reparsed }
          : e,
      );
      setEntries(updatedEntries);
      setRows([
        ...otherRows,
        ...promoteManualOverlapRows(reparsed.rows.map((r) => ({ ...r, entryId }))),
      ]);
      setProposals(
        buildBankAccountProposals(
          updatedEntries.map((e) => e.statement),
          data.accounts,
        ),
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to apply month override.';
      pushToast('error', msg);
    }
  };

  const reconciliationProposals = useMemo<RecurringReconciliationProposal[]>(() => {
    const raw = reconcileBankRowsWithRecurring(
      rows,
      data.recurring,
      data.transactions,
    );
    return raw.map((prop) => ({
      ...prop,
      include: reconcileIncludeMap[prop.matchedRowTempId] ?? prop.include,
      updateScheduleAmount:
        reconcileUpdateAmtMap[prop.matchedRowTempId] ??
        prop.updateScheduleAmount,
    }));
  }, [
    rows,
    data.recurring,
    data.transactions,
    reconcileIncludeMap,
    reconcileUpdateAmtMap,
  ]);

  const reconciliationByRowId = useMemo(() => {
    const map = new Map<string, RecurringReconciliationProposal>();
    for (const prop of reconciliationProposals) {
      map.set(prop.matchedRowTempId, prop);
    }
    return map;
  }, [reconciliationProposals]);

  const recurringSuggestions = useMemo(() => {
    const includedRows = rows.filter((r) => r.included);
    if (includedRows.length === 0) return [];
    const matchedRowIds = new Set(
      reconciliationProposals
        .filter((p) => p.include)
        .map((p) => p.matchedRowTempId),
    );
    const unmatchedUploadCandidates = rowsToCandidates(
      includedRows.filter((r) => !matchedRowIds.has(r.tempId)),
    );
    if (unmatchedUploadCandidates.length === 0) return [];

    const allowedKeys = new Set(
      unmatchedUploadCandidates.map(
        (c) => `${c.type}:${normalizeMerchantStem(c.description || c.category)}`,
      ),
    );
    const combined = combineCandidatesDeduplicated(
      rowsToCandidates(includedRows),
      txnsToCandidates(data.transactions),
    );

    return detectRecurringSuggestions(
      combined,
      data.recurring,
      new Set(dismissedRecKeys),
    ).filter((s) => allowedKeys.has(s.key));
  }, [
    rows,
    reconciliationProposals,
    data.transactions,
    data.recurring,
    dismissedRecKeys,
  ]);

  const selectedNewSchedules = useMemo<RecurringNewScheduleProposal[]>(() => {
    return recurringSuggestions
      .slice(0, 6)
      .filter((sug) => Boolean(selectedNewRecKeys[sug.key]))
      .map((sug) => {
        const ov = recOverrides[sug.key];
        const cleanName = (ov?.name ?? sug.name).trim() || sug.name;
        const parsedAmt = ov ? Number(ov.amountSgd) : sug.amountSgd;
        const validAmt =
          Number.isFinite(parsedAmt) && parsedAmt > 0 ? parsedAmt : sug.amountSgd;
        return {
          key: sug.key,
          name: cleanName,
          category: sug.category,
          type: sug.type,
          amountSgd: Number(validAmt.toFixed(2)),
          frequency: sug.frequency,
          nextDueDate: sug.nextDueDate,
          occurrences: sug.occurrences,
          confidence: sug.confidence,
          reason: sug.reason,
          include: true,
        };
      });
  }, [recurringSuggestions, selectedNewRecKeys, recOverrides]);

  const handleDownloadCleanCsv = (stmt: ParsedBankStatement) => {
    const csv = exportParsedBankStatementToCsv(stmt);
    const slug = stmt.accountName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32);
    const periodTag = stmt.inferredYearMonth || stmt.statementDate || 'extract';
    triggerCsvDownload(`meridian_${slug || 'bank'}_${periodTag}.csv`, csv);
    pushToast('info', `Downloaded clean CSV (${stmt.rows.length} rows).`);
  };

  const handleDownloadAllCleanCsv = () => {
    if (entries.length === 0) return;
    const csv = exportCombinedBankStatementsToCsv(
      entries.map((e) => e.statement),
      rows,
    );
    const exportDate = new Date().toISOString().slice(0, 10);
    const count = rows.filter((r) => r.included).length;
    triggerCsvDownload(`meridian_bank_statements_combined_${exportDate}.csv`, csv);
    pushToast(
      'success',
      `Exported ${entries.length} statement(s) (${count} selected rows) as combined clean CSV.`,
    );
  };

  const handleAcceptRecurringSuggestion = (sug: RecurringSuggestion) => {
    const ov = recOverrides[sug.key];
    const cleanName = (ov?.name ?? sug.name).trim();
    const rawAmt = ov ? Number(ov.amountSgd) : sug.amountSgd;
    if (!cleanName || !Number.isFinite(rawAmt) || rawAmt <= 0) {
      pushToast('error', 'Enter a valid schedule name and positive SGD amount.');
      return;
    }
    addRecurring({
      name: cleanName,
      category: sug.category,
      type: sug.type,
      amountSgd: Number(rawAmt.toFixed(2)),
      frequency: sug.frequency,
      nextDueDate: sug.nextDueDate,
      active: true,
      note: 'Auto-detected from imported bank statement',
    });
    setDismissedRecKeys((prev) =>
      prev.includes(sug.key) ? prev : [...prev, sug.key],
    );
    setSelectedNewRecKeys((prev) => {
      if (!prev[sug.key]) return prev;
      const copy = { ...prev };
      delete copy[sug.key];
      return copy;
    });
    pushToast('success', `Added "${cleanName}" (${sug.type}) to Recurring.`);
  };

  const handleDismissRecurringSuggestion = (key: string) => {
    setDismissedRecKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
    setSelectedNewRecKeys((prev) => {
      if (!prev[key]) return prev;
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
  };

  const updateRowPatch = (
    tempId: string,
    patch: Partial<EditableBankRow>,
  ) => {
    setRows((prev) =>
      prev.map((r) => (r.tempId === tempId ? { ...r, ...patch } : r)),
    );
  };

  const toggleProposal = (idx: number) => {
    setProposals((prev) =>
      prev.map((p, i) => (i === idx ? { ...p, include: !p.include } : p)),
    );
  };

  const resetAll = () => {
    setEntries([]);
    setRows([]);
    setProposals([]);
    setPendingPdfs([]);
    setPdfPassword('');
    setParseErrors([]);
    setReviewFilter('all');
    setExpandedConflictKey(null);
    setConflictDecisions({});
    setDismissedRecKeys([]);
    setRecOverrides({});
    setReconcileIncludeMap({});
    setReconcileUpdateAmtMap({});
    setSelectedNewRecKeys({});
  };

  const counts = useMemo(() => {
    const newRows = rows.filter((r) => !r.isDuplicate && r.entryStatus === 'Cleared');
    const transferRows = rows.filter(
      (r) => r.entryStatus === 'Transfer' || r.entryStatus === 'Excluded',
    );
    const dupRows = rows.filter((r) => r.isDuplicate);
    const includedRows = rows.filter((r) => r.included);
    const includedTransfers = includedRows.filter(
      (r) => r.entryStatus === 'Transfer' || r.entryStatus === 'Excluded',
    ).length;
    const editedAccounts = proposals.filter((p) => p.include).length;
    const includedReconciliations = reconciliationProposals.filter((p) => p.include);
    const mergedOverlaps = includedReconciliations.filter((p) =>
      Boolean(p.overlappingTxnId),
    ).length;
    const reconciledSchedules = new Set(
      includedReconciliations.map((p) => p.recurringId),
    ).size;
    const selectedNewRecurring = selectedNewSchedules.length;
    const conflictMergeCount = statementConflicts.filter(
      (m) => (conflictDecisions[m.pairKey]?.action ?? 'keep_both') === 'merge',
    ).length;
    const addedNewTxns = Math.max(0, includedRows.length - mergedOverlaps);

    return {
      total: rows.length,
      added: includedRows.length,
      addedNewTxns,
      mergedOverlaps,
      conflictMergeCount,
      reconciledSchedules,
      selectedNewRecurring,
      editedAccounts,
      removed: 0,
      skipped: Math.max(0, rows.length - includedRows.length - conflictMergeCount),
      includedTransfers,
      filterNewCount: newRows.length,
      filterTransferCount: transferRows.length,
      filterDupCount: dupRows.length,
      filterConflictCount: statementConflicts.length,
    };
  }, [
    rows,
    proposals,
    reconciliationProposals,
    selectedNewSchedules,
    statementConflicts,
    conflictDecisions,
  ]);

  const filteredRows = useMemo(() => {
    switch (reviewFilter) {
      case 'new':
        return rows.filter((r) => !r.isDuplicate && r.entryStatus === 'Cleared');
      case 'transfers':
        return rows.filter(
          (r) => r.entryStatus === 'Transfer' || r.entryStatus === 'Excluded',
        );
      case 'duplicates':
        return rows.filter((r) => r.isDuplicate);
      case 'conflicts':
        return rows.filter((r) => conflictByRowTempId.has(r.tempId));
      case 'all':
      default:
        return rows;
    }
  }, [rows, reviewFilter, conflictByRowTempId]);

  const handleConfirm = async () => {
    if (
      isApplying ||
      (counts.added === 0 &&
        counts.conflictMergeCount === 0 &&
        counts.editedAccounts === 0 &&
        counts.selectedNewRecurring === 0)
    ) {
      return;
    }
    setIsApplying(true);
    try {
      const conflictResolutions: BankImportConflictResolution[] =
        statementConflicts.map((match) => {
          const decision = conflictDecisions[match.pairKey];
          return {
            rowTempId: match.row.tempId,
            existingTransactionId: match.transaction.id,
            action: decision?.action ?? 'keep_both',
            ...(decision?.useBankPostDate ? { useBankPostDate: true } : {}),
          };
        });
      await importBankStatements({
        statements: entries.map((e) => e.statement),
        rowsToAdd: rows,
        accountUpdates: proposals,
        recurringReconciliations: reconciliationProposals,
        newRecurringSchedules: selectedNewSchedules,
        conflictResolutions,
        autoSyncToSheets: autoSync,
      });
      if (initialDriveFiles && initialDriveFiles.length > 0) {
        onDriveImportConfirmed?.(initialDriveFiles);
      }
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to apply bank import.';
      pushToast('error', msg);
    } finally {
      setIsApplying(false);
    }
  };

  const activeEncrypted = pendingPdfs[0] ?? null;
  const hasStatements = entries.length > 0;
  const isLiveConnected =
    mode === 'live' && Boolean(activeSheet) && (signedIn || bridgeConnected);
  const importSummaryParts: string[] = [];
  if (counts.addedNewTxns > 0) importSummaryParts.push(String(counts.addedNewTxns));
  if (counts.mergedOverlaps > 0) {
    importSummaryParts.push(`${counts.mergedOverlaps} merge`);
  }
  if (counts.conflictMergeCount > 0) {
    importSummaryParts.push(`${counts.conflictMergeCount} conflict merge`);
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isApplying) {
          onClose();
        }
      }}
    >
      <div
        id="modal-bank-import"
        className="modal-sheet bank-modal-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bank-modal-title"
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Landmark size={20} className="text-pos" aria-hidden="true" />
            <h2 id="bank-modal-title" className="modal-title">
              Import SG Bank Statements (PDF / CSV)
            </h2>
          </div>
          <button
            type="button"
            id="btn-close-bank-modal"
            className="icon-btn"
            aria-label="Close bank statement import modal"
            onClick={onClose}
            disabled={isApplying}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div
          id="bank-import-source-toggle"
          className="revamp-subtabs"
          role="group"
          aria-label="Import file source"
          style={{ marginBottom: 10 }}
        >
          <button
            type="button"
            id="btn-source-bank"
            aria-pressed={importSourceMode === 'bank'}
            className={`revamp-subtab-btn${importSourceMode === 'bank' ? ' is-active' : ''}`}
            onClick={() => setImportSourceMode('bank')}
            disabled={isParsing || isApplying}
          >
            SG Bank PDF / CSV
          </button>
          <button
            type="button"
            id="btn-source-spendee"
            aria-pressed={importSourceMode === 'spendee'}
            className={`revamp-subtab-btn${importSourceMode === 'spendee' ? ' is-active' : ''}`}
            onClick={() => setImportSourceMode('spendee')}
            disabled={isParsing || isApplying}
          >
            Spendee CSV
          </button>
        </div>

        <label className="bank-upload-zone" htmlFor="input-bank-files">
          <span className="bank-upload-cta">
            <Upload size={18} aria-hidden="true" />
            <span>
              {importSourceMode === 'spendee'
                ? hasStatements
                  ? 'Add More Spendee CSVs'
                  : 'Choose Spendee CSV File'
                : hasStatements
                  ? 'Add More Bank PDFs or CSVs'
                  : 'Choose Bank PDF / CSV Files'}
            </span>
          </span>
          <span className="bank-upload-subtext">
            {importSourceMode === 'spendee'
              ? 'Maps categories to your active Budgets first and flags non-SGD rows for FX review (100% browser-local)'
              : 'UOB Bank Account PDF, UOB Credit Card PDF, Check-MCC CSV, DBS & OCBC CSV/PDF (100% browser-local)'}
          </span>
          <input
            id="input-bank-files"
            type="file"
            multiple
            accept={
              importSourceMode === 'spendee'
                ? '.csv,text/csv'
                : '.pdf,.csv,application/pdf,text/csv'
            }
            onChange={(e) => {
              void handleFilesChange(e);
            }}
            disabled={isParsing || isApplying}
            className="sr-only-input"
          />
        </label>

        {importSourceMode === 'bank' ? (
          <div className="bank-external-helper">
            <div style={{ minWidth: 0 }}>
              <strong style={{ fontSize: '0.82rem', display: 'block' }}>
                Need Check-MCC CSV format first?
              </strong>
              <span className="field-hint" style={{ margin: 0 }}>
                You can parse UOB/DBS/OCBC PDFs directly above or open Check-MCC externally and upload its CSV.
              </span>
            </div>
            <a
              id="link-check-mcc-parser"
              className="bank-external-link"
              href="https://www.check-mcc.sg/tools/bank-statement-parser"
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>Open Check-MCC Parser</span>
              <ExternalLink size={14} aria-hidden="true" />
            </a>
          </div>
        ) : null}

        {isParsing ? (
          <div className="ibkr-banner is-caution">
            <FileText size={18} aria-hidden="true" />
            <span>Extracting text locally inside your browser...</span>
          </div>
        ) : null}

        {activeEncrypted ? (
          <div className="bank-password-box" role="region" aria-label="Encrypted PDF Unlock">
            <div className="bank-password-head">
              <KeyRound size={16} className="text-warn" aria-hidden="true" />
              <strong>Unlock Password-Protected PDF: {activeEncrypted.fileName}</strong>
            </div>
            <p className="field-hint" style={{ margin: 0 }}>
              {activeEncrypted.errorMessage} Your password stays in memory for this file only and is never stored.
            </p>
            <div className="bank-password-row">
              <input
                id="input-bank-pdf-password"
                type="password"
                className="field-input"
                placeholder="Enter PDF password (often NRIC / DOB format)"
                value={pdfPassword}
                onChange={(e) => setPdfPassword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleUnlockPdf();
                  }
                }}
              />
              <button
                type="button"
                id="btn-unlock-bank-pdf"
                className="btn btn-primary btn-compact"
                disabled={!pdfPassword || isParsing}
                onClick={() => {
                  void handleUnlockPdf();
                }}
              >
                Unlock PDF
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-compact"
                onClick={() => {
                  setPendingPdfs((prev) => prev.slice(1));
                  setPdfPassword('');
                }}
              >
                Skip File
              </button>
            </div>
          </div>
        ) : null}

        {parseErrors.length > 0 ? (
          <div className="ibkr-banner is-warning" role="alert">
            <AlertTriangle size={18} aria-hidden="true" />
            <div>
              {parseErrors.map((err, i) => (
                <div key={i}>{err}</div>
              ))}
            </div>
          </div>
        ) : null}

        <div className="bank-guide-toggle-row">
          <button
            type="button"
            id="btn-toggle-bank-guide"
            className="btn btn-secondary btn-compact"
            aria-expanded={guideOpen}
            onClick={() => setGuideOpen((v) => !v)}
          >
            <HelpCircle size={15} aria-hidden="true" />
            <span>
              {guideOpen
                ? 'Hide Supported Banks & Privacy Guide'
                : 'Supported Singapore Banks, Limitations & Privacy'}
            </span>
          </button>
        </div>

        {guideOpen || !hasStatements ? (
          <div className="ibkr-guide-card">
            <div className="ibkr-guide-grid">
              <div className="ibkr-guide-item is-recommended">
                <div className="ibkr-guide-item-head">
                  <strong>UOB Bank Account &amp; Card PDFs</strong>
                  <span className="pill pill-pos">Verified</span>
                </div>
                <p className="field-hint" style={{ margin: 0 }}>
                  Upload native UOB eStatements directly from iPhone Files / iCloud Drive — includes running-balance cross-checks and Clean CSV export.
                </p>
              </div>
              <div className="ibkr-guide-item is-recommended">
                <div className="ibkr-guide-item-head">
                  <strong>Check-MCC CSV / DBS &amp; OCBC CSV</strong>
                  <span className="pill pill-pos">Clean CSV</span>
                </div>
                <p className="field-hint" style={{ margin: 0 }}>
                  Supports Check-MCC UOB CSV exports (auto-strips card-total bleed) plus DBS/POSB &amp; OCBC native CSV downloads.
                </p>
              </div>
              <div className="ibkr-guide-item is-caution">
                <div className="ibkr-guide-item-head">
                  <strong>DBS / POSB &amp; OCBC eStatement PDFs</strong>
                  <span className="pill pill-warn">Beta</span>
                </div>
                <p className="field-hint" style={{ margin: 0 }}>
                  Text-based PDFs parse locally in Beta. Verify Debit/Credit direction before confirming, or download CSV from internet banking.
                </p>
              </div>
              <div className="ibkr-guide-item">
                <div className="ibkr-guide-item-head">
                  <strong>Internal Transfers &amp; Limitations</strong>
                  <span className="pill pill-neutral">Zero Double-Count</span>
                </div>
                <p className="field-hint" style={{ margin: 0 }}>
                  Card repayments (<code className="mono-num">PAYMT THRU E-BANK</code>,{' '}
                  <code className="mono-num">mBK-UOB Cards</code>) are tagged{' '}
                  <strong>Transfer</strong> (excluded from 50/30/20 budgets), while brokerage transfers (
                  <code className="mono-num">INTERACTIVE BROKERS</code>) are logged as{' '}
                  <strong>Cleared Savings</strong> toward your 20% Savings goal. Scanned image PDFs are not supported.
                </p>
              </div>
            </div>
          </div>
        ) : null}

        {hasStatements ? (
          <>
            <div className="field-group">
              <div className="bank-file-card-top">
                <span className="field-label" style={{ margin: 0 }}>
                  Parsed Statements ({entries.length})
                </span>
                {rows.length > 0 ? (
                  <button
                    type="button"
                    id="btn-mass-export-bank-csv"
                    className="btn btn-secondary btn-compact"
                    onClick={handleDownloadAllCleanCsv}
                  >
                    <Download size={14} aria-hidden="true" />
                    <span>Mass Export All Clean CSVs ({counts.added} rows)</span>
                  </button>
                ) : null}
              </div>
              <div className="bank-file-list">
                {entries.map((ent, idx) => {
                  const st = ent.statement;
                  return (
                    <div key={ent.entryId} className="bank-file-card">
                      <div className="bank-file-card-top">
                        <div className="bank-file-meta">
                          <div className="recurring-badges-row">
                            <span
                              className={
                                st.isBeta ? 'pill pill-warn' : 'pill pill-pos'
                              }
                            >
                              {st.institution} · {st.isBeta ? 'Beta' : 'Verified'}
                            </span>
                            <span className="pill pill-sky">{st.accountName}</span>
                            <span className="pill pill-neutral">{st.periodLabel}</span>
                          </div>
                          <div className="field-hint" style={{ margin: '4px 0 0' }}>
                            {st.fileName} — {st.rows.length} rows (Debits:{' '}
                            {formatCurrency(st.totalDebits, 'SGD')}, Credits:{' '}
                            {formatCurrency(st.totalCredits, 'SGD')})
                          </div>
                          <div
                            className={`bank-balance-note ${
                              st.balanceCheck.checked
                                ? st.balanceCheck.balanced
                                  ? 'text-pos'
                                  : 'text-warn'
                                : 'text-muted'
                            }`}
                          >
                            {st.balanceCheck.checked ? (
                              <CheckCircle2 size={14} aria-hidden="true" />
                            ) : null}
                            <span>{st.balanceCheck.note}</span>
                          </div>
                        </div>

                        <div className="bank-file-actions">
                          {st.needsYearSelection ? (
                            <label
                              className="bank-ym-label"
                              htmlFor={`input-bank-csv-ym-${idx}`}
                            >
                              <span>Statement Month</span>
                              <input
                                id={`input-bank-csv-ym-${idx}`}
                                type="month"
                                className="field-input bank-ym-input"
                                value={
                                  ent.overrideYearMonth ||
                                  st.inferredYearMonth ||
                                  ''
                                }
                                onChange={(e) =>
                                  handleOverrideCsvMonth(
                                    ent.entryId,
                                    e.target.value,
                                  )
                                }
                              />
                            </label>
                          ) : null}

                          <button
                            type="button"
                            id={`btn-download-extracted-csv-${idx}`}
                            className="btn btn-secondary btn-compact"
                            onClick={() => handleDownloadCleanCsv(st)}
                          >
                            <Download size={14} aria-hidden="true" />
                            <span>Download Clean CSV</span>
                          </button>
                        </div>
                      </div>

                      {st.warnings.length > 0 ? (
                        <ul className="ibkr-warnings-list" style={{ marginTop: 6 }}>
                          {st.warnings.slice(0, 3).map((w, wIdx) => (
                            <li key={wIdx}>{w}</li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            {reconciliationProposals.length > 0 ? (
              <div
                id="bank-recurring-sync-panel"
                className="field-group"
                role="region"
                aria-label="Matched recurring schedules and overlap reconciliation"
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Repeat size={15} className="text-pos" aria-hidden="true" />
                  <span className="field-label" style={{ margin: 0 }}>
                    Recurring Schedule Sync &amp; Overlap Check ({reconciliationProposals.length})
                  </span>
                </div>
                <p className="field-hint" style={{ margin: '2px 0 6px' }}>
                  Matched statement payments advance upcoming due dates automatically without double-advancing and upgrade matching manual / &ldquo;Log &amp; Advance&rdquo; rows in-place.
                </p>
                <div className="bank-rec-sync-list">
                  {reconciliationProposals.map((prop, idx) => (
                    <div
                      key={`${prop.recurringId}-${prop.matchedRowTempId}`}
                      className={`bank-rec-sync-row ${prop.overlappingTxnId ? 'is-overlap' : ''}`}
                    >
                      <label
                        className="ibkr-checkbox-row"
                        htmlFor={`chk-bank-reconcile-${idx}`}
                      >
                        <input
                          id={`chk-bank-reconcile-${idx}`}
                          type="checkbox"
                          checked={prop.include}
                          disabled={isApplying}
                          onChange={(e) =>
                            setReconcileIncludeMap((prev) => ({
                              ...prev,
                              [prop.matchedRowTempId]: e.target.checked,
                            }))
                          }
                        />
                        <span className="bank-rec-sync-top">
                          <strong>{prop.recurringName}</strong>
                          <span className="tabular-num">
                            ({formatCurrency(prop.matchedRowAmountSgd, 'SGD')} on{' '}
                            {prop.matchedRowDate})
                          </span>
                          {prop.overlappingTxnId ? (
                            <span className="pill pill-pos">
                              Merges Manual Overlap
                            </span>
                          ) : (
                            <span className="pill pill-sky">
                              Recurring Match
                            </span>
                          )}
                        </span>
                      </label>
                      <div className="bank-rec-sync-meta">
                        {prop.overlappingTxnId ? (
                          <span>
                            Upgrades existing entry ({prop.overlappingTxnDate},{' '}
                            {formatCurrency(
                              prop.overlappingTxnAmountSgd ??
                                prop.scheduleAmountSgd,
                              'SGD',
                            )}
                            ) in-place — zero duplicates
                          </span>
                        ) : null}
                        <span>
                          {prop.willAdvanceDueDate
                            ? `Next due (${prop.frequency}): ${prop.currentNextDueDate} → ${prop.proposedNextDueDate}`
                            : `Next due (${prop.frequency}): stays ${prop.currentNextDueDate} (cycle already current)`}
                        </span>
                      </div>
                      {prop.amountDrifted && prop.include ? (
                        <label
                          className="ibkr-checkbox-row bank-rec-drift-row"
                          htmlFor={`chk-bank-reconcile-amt-${idx}`}
                        >
                          <input
                            id={`chk-bank-reconcile-amt-${idx}`}
                            type="checkbox"
                            checked={prop.updateScheduleAmount}
                            disabled={isApplying}
                            onChange={(e) =>
                              setReconcileUpdateAmtMap((prev) => ({
                                ...prev,
                                [prop.matchedRowTempId]: e.target.checked,
                              }))
                            }
                          />
                          <span>
                            Update schedule baseline from{' '}
                            {formatCurrency(prop.scheduleAmountSgd, 'SGD')} to{' '}
                            {formatCurrency(prop.matchedRowAmountSgd, 'SGD')}
                          </span>
                        </label>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {recurringSuggestions.length > 0 ? (
              <div
                id="bank-recurring-suggestions"
                className="field-group"
                role="region"
                aria-label="Suggested recurring payments from statements"
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Repeat size={15} className="text-pos" aria-hidden="true" />
                  <span className="field-label" style={{ margin: 0 }}>
                    Detected Recurring Schedules ({recurringSuggestions.length})
                  </span>
                </div>
                <p className="field-hint" style={{ margin: '2px 0 6px' }}>
                  Review, adjust amount or name, and either opt in to create on Confirm Import or add immediately (already-tracked schedules are deduplicated).
                </p>
                <div className="rec-suggest-list">
                  {recurringSuggestions.slice(0, 6).map((sug, sIdx) => {
                    const ov = recOverrides[sug.key];
                    const nameVal = ov?.name ?? sug.name;
                    const amtVal = ov?.amountSgd ?? String(sug.amountSgd);
                    return (
                      <div key={sug.key} className="rec-suggest-row">
                        <div className="rec-suggest-top">
                          <span className="pill pill-sky">{sug.type}</span>
                          <span className="pill pill-neutral">
                            {sug.category} · {sug.frequency}
                          </span>
                          <span className="field-hint" style={{ margin: 0 }}>
                            Next: {sug.nextDueDate}
                          </span>
                        </div>
                        <label
                          className="rec-suggest-optin"
                          htmlFor={`chk-bank-new-rec-${sIdx}`}
                        >
                          <input
                            id={`chk-bank-new-rec-${sIdx}`}
                            type="checkbox"
                            checked={Boolean(selectedNewRecKeys[sug.key])}
                            disabled={isApplying}
                            onChange={(e) =>
                              setSelectedNewRecKeys((prev) => ({
                                ...prev,
                                [sug.key]: e.target.checked,
                              }))
                            }
                          />
                          <span>Add on Confirm Import</span>
                        </label>
                        <div className="bank-review-controls">
                          <input
                            type="text"
                            aria-label={`Suggested schedule name ${sIdx + 1}`}
                            className="field-input bank-review-subinput"
                            value={nameVal}
                            onChange={(e) =>
                              setRecOverrides((prev) => ({
                                ...prev,
                                [sug.key]: {
                                  name: e.target.value,
                                  amountSgd: prev[sug.key]?.amountSgd ?? String(sug.amountSgd),
                                },
                              }))
                            }
                          />
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            aria-label={`Suggested schedule amount ${sIdx + 1}`}
                            className="field-input bank-review-subinput"
                            value={amtVal}
                            onChange={(e) =>
                              setRecOverrides((prev) => ({
                                ...prev,
                                [sug.key]: {
                                  name: prev[sug.key]?.name ?? sug.name,
                                  amountSgd: e.target.value,
                                },
                              }))
                            }
                          />
                        </div>
                        <div className="rec-suggest-actions">
                          <button
                            type="button"
                            id={`btn-bank-add-rec-${sIdx}`}
                            className="btn btn-primary btn-compact"
                            onClick={() => handleAcceptRecurringSuggestion(sug)}
                          >
                            <Sparkles size={14} aria-hidden="true" />
                            <span>Add to Recurring</span>
                          </button>
                          <button
                            type="button"
                            id={`btn-bank-dismiss-rec-${sIdx}`}
                            className="btn btn-secondary btn-compact"
                            onClick={() => handleDismissRecurringSuggestion(sug.key)}
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="field-group">
              <span className="field-label">
                Human Confirmation Diff Summary
              </span>
              <div
                id="bank-diff-summary"
                className="diff-summary-grid"
                role="region"
                aria-label="Human confirmation diff summary"
              >
                <div className="diff-bucket is-added">
                  <div className="diff-bucket-num tabular-num">
                    +{counts.addedNewTxns}
                  </div>
                  <div className="diff-bucket-label">New Txns</div>
                </div>
                <div className="diff-bucket is-recurring">
                  <div className="diff-bucket-num tabular-num">
                    ~{counts.mergedOverlaps}
                  </div>
                  <div className="diff-bucket-label">Merged Overlaps</div>
                </div>
                <div className="diff-bucket is-recurring">
                  <div className="diff-bucket-num tabular-num">
                    {counts.reconciledSchedules + counts.selectedNewRecurring}
                  </div>
                  <div className="diff-bucket-label">Recurring Sync</div>
                </div>
                <div className="diff-bucket is-edited">
                  <div className="diff-bucket-num tabular-num">
                    ~{counts.editedAccounts}
                  </div>
                  <div className="diff-bucket-label">Edited Accounts</div>
                </div>
                <div className="diff-bucket is-removed">
                  <div className="diff-bucket-num tabular-num">
                    -{counts.removed}
                  </div>
                  <div className="diff-bucket-label">Removed Rows</div>
                </div>
                <div className="diff-bucket is-skipped">
                  <div className="diff-bucket-num tabular-num">
                    ={counts.skipped}
                  </div>
                  <div className="diff-bucket-label">Skipped / Dups</div>
                </div>
              </div>
              {counts.includedTransfers > 0 ? (
                <div className="ibkr-banner is-caution" style={{ marginTop: 6 }}>
                  <ShieldCheck size={16} className="text-pos" aria-hidden="true" />
                  <span>
                    <strong>{counts.includedTransfers}</strong> internal transfer / exclusion row(s) will be logged for audit and{' '}
                    <strong>excluded from 50/30/20 spending &amp; Budgets formulas</strong>.
                  </span>
                </div>
              ) : null}
            </div>

            {proposals.length > 0 ? (
              <div className="field-group">
                <span className="field-label">
                  Proposed Account Balance Updates ({proposals.length})
                </span>
                <div className="ibkr-options-box">
                  {proposals.map((p, idx) => (
                    <label
                      key={`${p.name}-${idx}`}
                      className="ibkr-checkbox-row"
                      htmlFor={`chk-bank-update-account-${idx}`}
                    >
                      <input
                        id={`chk-bank-update-account-${idx}`}
                        type="checkbox"
                        checked={p.include}
                        onChange={() => toggleProposal(idx)}
                        disabled={isApplying}
                      />
                      <span>
                        <strong>{p.name}</strong> ({p.kind}):{' '}
                        {p.oldBalanceSgd !== null
                          ? `${formatCurrency(p.oldBalanceSgd, 'SGD')} -> `
                          : 'New account -> '}
                        <strong className="text-pos">
                          {formatCurrency(p.newBalanceSgd, 'SGD')}
                        </strong>{' '}
                        <span className="text-muted">({p.updatedAt})</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="field-group">
              <div className="bank-review-head">
                <span className="field-label">
                  Review Rows ({filteredRows.length}/{counts.total})
                </span>
                <div className="bank-bulk-actions">
                  <button
                    type="button"
                    className="bank-bulk-chip"
                    disabled={isApplying}
                    onClick={() =>
                      setRows((prev) =>
                        prev.map((r) => {
                          const conflict = conflictByRowTempId.get(r.tempId);
                          const decision = conflict
                            ? conflictDecisions[conflict.pairKey]?.action
                            : undefined;
                          if (decision === 'merge' || decision === 'skip') {
                            return r;
                          }
                          return !r.isDuplicate && r.entryStatus === 'Cleared'
                            ? { ...r, included: true }
                            : r;
                        }),
                      )
                    }
                  >
                    Select New
                  </button>
                  <button
                    type="button"
                    className="bank-bulk-chip"
                    disabled={isApplying}
                    onClick={() =>
                      setRows((prev) =>
                        prev.map((r) =>
                          r.entryStatus === 'Transfer'
                            ? { ...r, included: false }
                            : r,
                        ),
                      )
                    }
                  >
                    Skip Transfers
                  </button>
                </div>
              </div>

              <div className="bank-filter-pills" role="group" aria-label="Filter parsed rows">
                {(
                  [
                    ['all', `All (${counts.total})`],
                    ['new', `New (${counts.filterNewCount})`],
                    ['transfers', `Transfers (${counts.filterTransferCount})`],
                    ['conflicts', `Conflicts (${counts.filterConflictCount})`],
                    ['duplicates', `Exact Dup (${counts.filterDupCount})`],
                  ] as Array<[ReviewFilter, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    id={`btn-bank-filter-${key}`}
                    className={
                      reviewFilter === key
                        ? 'btn btn-primary btn-compact'
                        : 'btn btn-secondary btn-compact'
                    }
                    onClick={() => setReviewFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {statementConflicts.length > 0 ? (
                <div id="bank-conflict-panel" className="bank-conflict-panel">
                  <div className="bank-review-head">
                    <div>
                      <span className="field-label">
                        Statement Conflicts ({statementConflicts.length})
                      </span>
                      <div className="field-hint" style={{ margin: 0 }}>
                        Exact/near amount match with an existing tap or manual transaction.
                        Merge keeps your category &amp; note; Keep Both imports the bank row;
                        Skip leaves your ledger untouched.
                      </div>
                    </div>
                    {highConfidenceConflicts.length > 0 ? (
                      <button
                        type="button"
                        id="btn-bank-merge-high-confidence"
                        className="btn btn-primary btn-compact"
                        disabled={isApplying}
                        onClick={applyHighConfidenceMerges}
                      >
                        <GitMerge size={14} aria-hidden="true" />
                        <span>
                          Merge {highConfidenceConflicts.length} High-Confidence{' '}
                          {highConfidenceConflicts.length === 1 ? 'Match' : 'Matches'}
                        </span>
                      </button>
                    ) : null}
                  </div>

                  <div className="bank-conflict-list">
                    {statementConflicts.map((match) => {
                      const manual = match.transaction;
                      const row = match.row;
                      const decision = conflictDecisions[match.pairKey];
                      const decisionAction = decision?.action ?? 'keep_both';
                      const useBankPostDate = Boolean(decision?.useBankPostDate);
                      const isOpen = expandedConflictKey === match.pairKey;
                      const decisionLabel = !decision
                        ? 'Unresolved · defaults to Keep Both'
                        : decision.action === 'merge'
                          ? 'Will merge into tap'
                          : decision.action === 'skip'
                            ? 'Will skip bank row'
                            : 'Keep both';
                      return (
                        <div
                          key={match.pairKey}
                          id={`bank-conflict-card-${row.tempId}`}
                          className="bank-conflict-card"
                        >
                          <button
                            type="button"
                            id={`btn-bank-conflict-toggle-${row.tempId}`}
                            className="bank-conflict-summary-btn"
                            aria-expanded={isOpen}
                            onClick={() =>
                              setExpandedConflictKey((cur) =>
                                cur === match.pairKey ? null : match.pairKey,
                              )
                            }
                          >
                            <span className="bank-conflict-summary-main">
                              <span className="bank-conflict-summary-title">
                                {unsanitizeDisplay(row.description)} ↔{' '}
                                {unsanitizeDisplay(manual.note || manual.category)}
                              </span>
                              <span className="bank-conflict-summary-meta">
                                {row.date}
                                {row.postDate ? ` (posted ${row.postDate})` : ''} ·{' '}
                                <span className="tabular-num stealth-value">
                                  {formatCurrency(row.amountSgd, 'SGD')}
                                </span>{' '}
                                ·{' '}
                                <span
                                  className={`pill pill-xs ${
                                    match.confidence === 'high'
                                      ? 'pill-warn'
                                      : 'pill-neutral'
                                  }`}
                                >
                                  {match.confidence === 'high' ? 'High' : 'Possible'} ·{' '}
                                  {match.score}%
                                </span>{' '}
                                · {decisionLabel}
                              </span>
                            </span>
                            {isOpen ? (
                              <ChevronUp size={16} aria-hidden="true" />
                            ) : (
                              <ChevronDown size={16} aria-hidden="true" />
                            )}
                          </button>

                          {isOpen ? (
                            <div className="bank-conflict-expanded">
                              <div className="bank-conflict-head">
                                {match.reasons.map((reason) => (
                                  <span key={reason} className="pill pill-sky pill-xs">
                                    {reason}
                                  </span>
                                ))}
                              </div>
                              <div className="bank-conflict-compare">
                                <div className="conflict-side">
                                  <div className="field-label">Tap / Manual</div>
                                  <div className="conflict-desc">
                                    {unsanitizeDisplay(manual.note || manual.category)}
                                  </div>
                                  <div className="field-hint conflict-side-meta">
                                    {manual.date} · {unsanitizeDisplay(manual.category)}
                                    {manual.account
                                      ? ` · ${unsanitizeDisplay(manual.account)}`
                                      : ''}
                                  </div>
                                  <div className="conflict-amt tabular-num stealth-value">
                                    {formatCurrency(manual.amountSgd, 'SGD')}
                                  </div>
                                </div>
                                <div className="conflict-side">
                                  <div className="field-label">Bank Statement</div>
                                  <div className="conflict-desc">
                                    {unsanitizeDisplay(row.description)}
                                  </div>
                                  <div className="field-hint conflict-side-meta">
                                    {row.date}
                                    {row.postDate ? ` · post ${row.postDate}` : ''} ·{' '}
                                    {unsanitizeDisplay(row.accountName)}
                                  </div>
                                  <div className="conflict-amt tabular-num stealth-value">
                                    {formatCurrency(row.amountSgd, 'SGD')}
                                  </div>
                                </div>
                              </div>
                              <label className="bank-conflict-toggle-row">
                                <input
                                  type="checkbox"
                                  aria-label="Use bank post date"
                                  checked={useBankPostDate}
                                  disabled={isApplying}
                                  onChange={(e) =>
                                    setConflictDecision(
                                      match,
                                      decisionAction,
                                      e.target.checked,
                                    )
                                  }
                                />
                                <span>
                                  Use bank post date ({row.postDate ?? row.date})
                                </span>
                              </label>
                              <div className="bank-conflict-actions">
                                <button
                                  type="button"
                                  id={`btn-bank-conflict-merge-${row.tempId}`}
                                  className={
                                    decisionAction === 'merge'
                                      ? 'btn btn-primary btn-compact'
                                      : 'btn btn-secondary btn-compact'
                                  }
                                  disabled={isApplying}
                                  onClick={() => setConflictDecision(match, 'merge')}
                                >
                                  <GitMerge size={14} aria-hidden="true" />
                                  <span>Merge &amp; Keep Category</span>
                                </button>
                                <button
                                  type="button"
                                  id={`btn-bank-conflict-keep-both-${row.tempId}`}
                                  className={
                                    decisionAction === 'keep_both'
                                      ? 'btn btn-primary btn-compact'
                                      : 'btn btn-secondary btn-compact'
                                  }
                                  disabled={isApplying}
                                  onClick={() => setConflictDecision(match, 'keep_both')}
                                >
                                  Keep Both
                                </button>
                                <button
                                  type="button"
                                  id={`btn-bank-conflict-skip-${row.tempId}`}
                                  className={
                                    decisionAction === 'skip'
                                      ? 'btn btn-primary btn-compact'
                                      : 'btn btn-secondary btn-compact'
                                  }
                                  disabled={isApplying}
                                  onClick={() => setConflictDecision(match, 'skip')}
                                >
                                  Skip
                                </button>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className="bank-review-list">
                {filteredRows.map((row) => {
                  const isExpanded = expandedRowId === row.tempId;
                  const recProp = reconciliationByRowId.get(row.tempId);
                  return (
                    <div
                      key={row.tempId}
                      className={`bank-review-row is-compact ${
                        !row.included ? 'is-unchecked' : ''
                      } ${row.isDuplicate ? 'is-duplicate' : ''} ${
                        isExpanded ? 'is-expanded' : ''
                      }`}
                    >
                      <div className="bank-review-top">
                        <label className="bank-review-check">
                          <input
                            type="checkbox"
                            aria-label={`Include ${row.description}`}
                            checked={row.included}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              const conflict = conflictByRowTempId.get(row.tempId);
                              if (conflict) {
                                setConflictDecision(
                                  conflict,
                                  checked ? 'keep_both' : 'skip',
                                );
                              } else {
                                updateRowPatch(row.tempId, {
                                  included: checked,
                                });
                              }
                            }}
                            disabled={isApplying}
                          />
                        </label>

                        <button
                          type="button"
                          className="bank-review-summary-btn"
                          aria-expanded={isExpanded}
                          onClick={() =>
                            setExpandedRowId((cur) =>
                              cur === row.tempId ? null : row.tempId,
                            )
                          }
                        >
                          <CategoryIconBadge category={row.category} size={32} />
                          <div className="bank-review-summary-text">
                            <div className="bank-review-line1">
                              <span className="bank-review-desc">{row.description}</span>
                              <span
                                className={`bank-review-amount tabular-num ${
                                  row.type === 'Income' ? 'text-pos' : ''
                                }`}
                              >
                                {row.type === 'Income' ? '+' : '-'}
                                {formatCurrency(row.amountSgd, 'SGD')}
                              </span>
                            </div>
                            <div className="bank-review-line2">
                              <span className="tabular-num">{row.date}</span>
                              <span>·</span>
                              <span className="bank-review-meta-trunc">{row.category}</span>
                              {row.entryStatus !== 'Cleared' ? (
                                <span className="pill pill-warn pill-xs">{row.entryStatus}</span>
                              ) : null}
                              {conflictByRowTempId.has(row.tempId) ? (
                                <span className="pill pill-warn pill-xs">Conflict</span>
                              ) : null}
                              {row.isDuplicate ? (
                                <span className="pill pill-neg pill-xs">Dup</span>
                              ) : null}
                              {recProp && recProp.include ? (
                                <span className={`pill pill-xs ${recProp.overlappingTxnId ? 'pill-pos' : 'pill-sky'}`}>
                                  {recProp.overlappingTxnId ? 'Merge' : 'Rec'}
                                </span>
                              ) : null}
                            </div>
                          </div>
                          <span className="bank-review-chevron" aria-hidden="true">
                            {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                          </span>
                        </button>
                      </div>

                      {isExpanded ? (
                        <div className="bank-review-expanded">
                          <div className="bank-review-badges">
                            <span className="pill pill-sky">{row.accountName}</span>
                            {row.foreignCurrencyNote ? (
                              <span className="pill pill-neutral">
                                {row.foreignCurrencyNote}
                              </span>
                            ) : null}
                          </div>
                          <div className="bank-review-controls">
                            <select
                              aria-label={`Category for ${row.description}`}
                              className="field-select bank-inline-select"
                              value={row.category}
                              onChange={(e) =>
                                updateRowPatch(row.tempId, {
                                  category: e.target.value,
                                })
                              }
                              disabled={isApplying}
                            >
                              {categoryOptions.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                            </select>

                            <input
                              type="text"
                              list={`subcat-list-${row.tempId}`}
                              aria-label={`Subcategory for ${row.description}`}
                              placeholder="Subcategory (optional)"
                              className="field-input bank-review-subinput"
                              value={row.subcategory ?? ''}
                              onChange={(e) =>
                                updateRowPatch(row.tempId, {
                                  subcategory: e.target.value,
                                })
                              }
                              disabled={isApplying}
                            />
                            <datalist id={`subcat-list-${row.tempId}`}>
                              {getSubcategoriesForCategory(
                                row.category,
                                data.transactions,
                              ).map((sub) => (
                                <option key={sub} value={sub} />
                              ))}
                            </datalist>

                            <select
                              aria-label={`Entry status for ${row.description}`}
                              className="field-select bank-inline-select"
                              value={row.entryStatus}
                              onChange={(e) =>
                                updateRowPatch(row.tempId, {
                                  entryStatus: e.target.value as TransactionEntryStatus,
                                })
                              }
                              disabled={isApplying}
                            >
                              <option value="Cleared">Cleared (Count in Budget)</option>
                              <option value="Transfer">Transfer (Exclude)</option>
                              <option value="Excluded">Excluded (Ignore)</option>
                            </select>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            <details className="import-meta-collapse">
              <summary className="import-meta-summary">
                <ShieldCheck size={14} className="text-pos" aria-hidden="true" />
                <span>
                  Auto-sync: <strong>{autoSync ? 'ON' : 'OFF'}</strong> · Local PII redaction
                </span>
              </summary>
              <div className="import-meta-body">
                <label className="ibkr-checkbox-row" htmlFor="chk-bank-autosync-sheets">
                  <input
                    id="chk-bank-autosync-sheets"
                    type="checkbox"
                    checked={autoSync}
                    onChange={(e) => setAutoSync(e.target.checked)}
                    disabled={isApplying}
                  />
                  <span>
                    {isLiveConnected
                      ? `Sync Transactions, Accounts & Import_Log to "${activeSheet?.title}"`
                      : 'Auto-sync to Google Sheets when signed in (saves locally in Demo Mode)'}
                  </span>
                </label>
                <p className="import-meta-hint">
                  100% browser-local PDF/CSV parsing with automatic card &amp; holder PII redaction. A <strong>Pre-Bank Import</strong> snapshot is saved automatically.
                </p>
              </div>
            </details>

            <div className="import-sticky-footer">
              <button
                type="button"
                id="btn-bank-reset"
                className="btn btn-secondary"
                onClick={resetAll}
                disabled={isApplying}
              >
                Clear
              </button>
              <button
                type="button"
                id="btn-confirm-bank-import"
                className="btn btn-primary"
                disabled={
                  isApplying ||
                  (counts.added === 0 &&
                    counts.conflictMergeCount === 0 &&
                    counts.editedAccounts === 0 &&
                    counts.selectedNewRecurring === 0)
                }
                onClick={() => {
                  void handleConfirm();
                }}
              >
                {isApplying
                  ? 'Importing...'
                  : importSummaryParts.length > 0
                    ? `Import (${importSummaryParts.join(' + ')})`
                    : counts.editedAccounts > 0
                      ? `Update ${counts.editedAccounts} Accts`
                      : 'Import'}
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

export function BankImportModal({
  isOpen,
  onClose,
  initialFiles,
  initialDriveFiles,
  onDriveImportConfirmed,
}: BankImportModalProps) {
  if (!isOpen) return null;
  return (
    <BankImportContent
      onClose={onClose}
      initialFiles={initialFiles}
      initialDriveFiles={initialDriveFiles}
      onDriveImportConfirmed={onDriveImportConfirmed}
    />
  );
}

export default BankImportModal;
