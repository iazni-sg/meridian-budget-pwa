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
  FileSpreadsheet,
  Info,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { validateExchangeTicker } from '../security/validation';
import {
  buildIbkrImportPlan,
  mergeIbkrStatements,
  parseIbkrActivityCsv,
} from '../services/ibkrParser';
import {
  parseBrokerCsv,
  type BrokerSource,
} from '../services/brokerParsers';
import { parseStashawayCsv } from '../services/stashawayParser';
import { useFinance } from '../store/financeStore';
import type {
  CurrencyCode,
  DriveStatementFile,
  IbkrImportMode,
  IbkrParseResult,
  IbkrStatementKind,
} from '../types/finance';
import { formatCurrency } from '../utils/calculations';
import '../styles/wealth.css';

export interface IbkrImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialFiles?: File[];
  initialDriveFiles?: DriveStatementFile[];
  onDriveImportConfirmed?: (files: DriveStatementFile[]) => void;
}

interface PreviewTickerRow {
  symbol: string;
  defaultTicker: string;
  subtitle: string;
  currency: CurrencyCode;
  summaryText: string;
  needsReview: boolean;
}

interface LoadedIbkrFile {
  fileName: string;
  parsed: IbkrParseResult;
}

function formatKindBadge(kind: IbkrStatementKind): string {
  switch (kind) {
    case 'ytd':
      return 'YTD STATEMENT';
    case 'daily':
      return 'DAILY STATEMENT';
    case 'monthly':
      return 'MONTHLY STATEMENT';
    case 'annual':
      return 'ANNUAL STATEMENT';
    case 'transaction_history':
      return 'TRANSACTION HISTORY';
    case 'custom':
      return 'CUSTOM PERIOD';
    case 'unknown':
      return 'IBKR CSV';
  }
}

function getKindPillClass(level: IbkrParseResult['recommendationLevel']): string {
  switch (level) {
    case 'recommended':
      return 'pill pill-pos';
    case 'caution':
      return 'pill pill-warn';
    case 'warning':
      return 'pill pill-neg';
  }
}

function formatQtyCompact(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return Number(value.toFixed(4)).toString();
}

type ImportBrokerSource = 'IBKR' | BrokerSource | 'StashAway';

const BROKER_SOURCE_OPTIONS: ReadonlyArray<{
  id: ImportBrokerSource;
  btnId: string;
  label: string;
}> = [
  { id: 'IBKR', btnId: 'btn-broker-source-ibkr', label: 'IBKR' },
  { id: 'Moomoo', btnId: 'btn-broker-source-moomoo', label: 'Moomoo (Beta)' },
  { id: 'Syfe', btnId: 'btn-broker-source-syfe', label: 'Syfe (Beta)' },
  { id: 'Endowus', btnId: 'btn-broker-source-endowus', label: 'Endowus (Beta)' },
  { id: 'StashAway', btnId: 'btn-broker-source-stashaway', label: 'StashAway (Beta)' },
];

function convertBrokerCsvToIbkrResult(
  source: Exclude<ImportBrokerSource, 'IBKR'>,
  text: string,
  knownTickersBySymbol: Record<string, string>,
): IbkrParseResult {
  if (source === 'StashAway') {
    const parsed = parseStashawayCsv(text, {
      tickerOverrides: knownTickersBySymbol,
    });
    const trades: IbkrParseResult['trades'] = [];
    const dividends: IbkrParseResult['dividends'] = [];
    let skippedCashCount = 0;

    for (const row of parsed.trades) {
      if (row.action === 'BUY' || row.action === 'SELL') {
        trades.push({
          date: row.date,
          action: row.action,
          symbol: row.symbol,
          exchangeTicker: row.exchangeTicker,
          shares: row.shares,
          pricePerShare: row.pricePerShare,
          fee: row.fee,
          currency: row.currency,
          note: row.note || 'StashAway CSV (Beta)',
          needsExchangeReview: row.needsExchangeReview,
        });
      } else if (row.action === 'DIVIDEND') {
        dividends.push({
          date: row.date,
          symbol: row.symbol,
          exchangeTicker: row.exchangeTicker,
          amount: row.amountNative ?? Number((row.shares * row.pricePerShare).toFixed(2)),
          currency: row.currency,
          note: row.note || 'StashAway Dividend (Beta)',
          needsExchangeReview: row.needsExchangeReview,
        });
      } else {
        skippedCashCount += 1;
      }
    }

    const warnings = [...parsed.warnings];
    if (skippedCashCount > 0) {
      warnings.push(
        `${skippedCashCount} non-trade cash movement(s) skipped from the securities trade ledger.`,
      );
    }

    const dates = [...trades.map((t) => t.date), ...dividends.map((d) => d.date)].sort();
    return {
      statementTitle: 'StashAway CSV (Beta)',
      periodLabel: dates.length > 0 ? `${dates[0]} – ${dates[dates.length - 1]}` : 'StashAway CSV',
      startDate: dates[0] ?? null,
      endDate: dates[dates.length - 1] ?? null,
      statementKind: 'custom',
      recommendationLevel: 'caution',
      recommendationText:
        'Synthetic-first beta parser — verify EXCHANGE:TICKER mappings, quantities, and currencies before confirming import.',
      positions: [],
      trades,
      dividends,
      skippedForexCount: 0,
      skippedUnsupportedCount: skippedCashCount + parsed.skippedRows,
      warnings,
    };
  }

  const parsed = parseBrokerCsv(text, source, {
    tickerOverrides: knownTickersBySymbol,
  });
  const trades: IbkrParseResult['trades'] = [];
  const dividends: IbkrParseResult['dividends'] = [];

  for (const row of parsed.trades) {
    if (row.action === 'BUY' || row.action === 'SELL') {
      trades.push({
        date: row.date,
        action: row.action,
        symbol: row.symbol,
        exchangeTicker: row.exchangeTicker,
        shares: row.shares,
        pricePerShare: row.pricePerShare,
        fee: row.fee,
        currency: row.currency,
        note: row.note || `${source} CSV (Beta)`,
        needsExchangeReview: row.needsExchangeReview,
      });
    } else if (row.action === 'DIVIDEND') {
      dividends.push({
        date: row.date,
        symbol: row.symbol,
        exchangeTicker: row.exchangeTicker,
        amount: row.amountNative ?? Number((row.shares * row.pricePerShare).toFixed(2)),
        currency: row.currency,
        note: row.note || `${source} Dividend (Beta)`,
        needsExchangeReview: row.needsExchangeReview,
      });
    }
  }

  const dates = [...trades.map((t) => t.date), ...dividends.map((d) => d.date)].sort();
  return {
    statementTitle: `${source} CSV (Beta)`,
    periodLabel: dates.length > 0 ? `${dates[0]} – ${dates[dates.length - 1]}` : `${source} CSV`,
    startDate: dates[0] ?? null,
    endDate: dates[dates.length - 1] ?? null,
    statementKind: 'custom',
    recommendationLevel: 'caution',
    recommendationText:
      'Synthetic-first beta parser — verify EXCHANGE:TICKER mappings, quantities, and currencies before confirming import.',
    positions: [],
    trades,
    dividends,
    skippedForexCount: 0,
    skippedUnsupportedCount: parsed.skippedRows,
    warnings: [...parsed.warnings],
  };
}

function IbkrImportContent({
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
    mode: appMode,
    signedIn,
    bridgeConnected,
    activeSheet,
    autoSyncOnImport,
    importIbkrStatement,
    pushToast,
  } = useFinance();

  const [loadedFiles, setLoadedFiles] = useState<LoadedIbkrFile[]>([]);
  const [brokerSource, setBrokerSource] = useState<ImportBrokerSource>('IBKR');
  const [parseError, setParseError] = useState<string | null>(null);
  const [mode, setMode] = useState<IbkrImportMode>('holdings_snapshot');
  const [keepManualHoldings, setKeepManualHoldings] = useState(true);
  const [includeTrades, setIncludeTrades] = useState(true);
  const [includeDividends, setIncludeDividends] = useState(true);
  const [autoSync, setAutoSync] = useState<boolean>(autoSyncOnImport);
  const [tickerOverrides, setTickerOverrides] = useState<Record<string, string>>({});
  const [isApplying, setIsApplying] = useState(false);
  const preloadedRef = useRef(false);

  const parsed = useMemo(
    () =>
      loadedFiles.length > 0
        ? mergeIbkrStatements(loadedFiles.map((f) => f.parsed))
        : null,
    [loadedFiles],
  );
  const fileName = useMemo(
    () => loadedFiles.map((f) => f.fileName).join(' + '),
    [loadedFiles],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isApplying) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isApplying, onClose]);

  const knownTickersBySymbol = useMemo(() => {
    const map: Record<string, string> = {};
    const recordTicker = (exchangeTicker: string) => {
      const idx = exchangeTicker.indexOf(':');
      if (idx === -1) return;
      const sym = exchangeTicker.slice(idx + 1).trim().toUpperCase();
      if (sym && !map[sym]) {
        map[sym] = exchangeTicker.trim().toUpperCase();
      }
    };
    for (const h of data.holdingsMeta) {
      recordTicker(h.exchangeTicker);
    }
    for (const txn of data.investmentTxns) {
      recordTicker(txn.exchangeTicker);
    }
    return map;
  }, [data.holdingsMeta, data.investmentTxns]);

  const processIbkrFiles = useCallback(
    async (fileList: File[]) => {
      if (fileList.length === 0) return;

      try {
        const nextLoaded: LoadedIbkrFile[] = [...loadedFiles];
        for (const file of fileList) {
          const text = await file.text();
          const result =
            brokerSource === 'IBKR'
              ? parseIbkrActivityCsv(text, knownTickersBySymbol)
              : convertBrokerCsvToIbkrResult(brokerSource, text, knownTickersBySymbol);
          const existingIdx = nextLoaded.findIndex(
            (f) => f.fileName === file.name,
          );
          if (existingIdx >= 0) {
            nextLoaded[existingIdx] = { fileName: file.name, parsed: result };
          } else {
            nextLoaded.push({ fileName: file.name, parsed: result });
          }
        }

        const merged = mergeIbkrStatements(nextLoaded.map((f) => f.parsed));
        const hasPositions = merged.positions.length > 0;
        const isTxOnly =
          !hasPositions && merged.statementKind === 'transaction_history';

        setLoadedFiles(nextLoaded);
        setParseError(null);
        setMode(hasPositions ? 'holdings_snapshot' : 'trades_ledger');
        setKeepManualHoldings(true);
        setIncludeTrades((brokerSource !== 'IBKR' || !isTxOnly) && merged.trades.length > 0);
        setIncludeDividends(merged.dividends.length > 0);
        setTickerOverrides({});
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to read the selected CSV file(s).';
        setParseError(message);
      }
    },
    [brokerSource, knownTickersBySymbol, loadedFiles],
  );

  useEffect(() => {
    if (!initialFiles || initialFiles.length === 0 || preloadedRef.current) {
      return;
    }
    const timer = setTimeout(() => {
      if (preloadedRef.current) return;
      preloadedRef.current = true;
      void processIbkrFiles(initialFiles);
    }, 0);
    return () => clearTimeout(timer);
  }, [initialFiles, processIbkrFiles]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = '';
    await processIbkrFiles(fileList);
  };

  const resetToUpload = () => {
    setLoadedFiles([]);
    setParseError(null);
    setTickerOverrides({});
  };

  const previewRows = useMemo<PreviewTickerRow[]>(() => {
    if (!parsed) return [];

    if (mode === 'holdings_snapshot') {
      return parsed.positions.map((pos) => ({
        symbol: pos.symbol,
        defaultTicker: pos.exchangeTicker,
        subtitle: pos.name,
        currency: pos.currency,
        summaryText: `${formatQtyCompact(pos.quantity)} sh @ avg ${formatCurrency(pos.costPriceNative, pos.currency)}`,
        needsReview: pos.needsExchangeReview,
      }));
    }

    const bySymbol = new Map<string, PreviewTickerRow>();

    if (includeTrades || !includeDividends) {
      for (const tr of parsed.trades) {
        const existing = bySymbol.get(tr.symbol);
        if (!existing) {
          bySymbol.set(tr.symbol, {
            symbol: tr.symbol,
            defaultTicker: tr.exchangeTicker,
            subtitle: `${tr.action} trade ledger (${tr.currency})`,
            currency: tr.currency,
            summaryText: '1 trade',
            needsReview: Boolean(tr.needsExchangeReview),
          });
        } else {
          const prevCount = Number(existing.summaryText.split(' ')[0]) || 1;
          existing.summaryText = `${prevCount + 1} trades`;
        }
      }
    }

    if (includeDividends) {
      for (const div of parsed.dividends) {
        const existing = bySymbol.get(div.symbol);
        if (!existing) {
          bySymbol.set(div.symbol, {
            symbol: div.symbol,
            defaultTicker: div.exchangeTicker,
            subtitle: `Cash dividend (${div.currency})`,
            currency: div.currency,
            summaryText: 'Dividends',
            needsReview: Boolean(div.needsExchangeReview),
          });
        } else if (!existing.summaryText.includes('dividend')) {
          existing.summaryText = `${existing.summaryText} + dividends`;
        }
      }
    }

    return Array.from(bySymbol.values());
  }, [parsed, mode, includeTrades, includeDividends]);

  const tickerValidationErrors = useMemo(() => {
    const errors: Record<string, string> = {};
    for (const row of previewRows) {
      const candidate = tickerOverrides[row.symbol] ?? row.defaultTicker;
      const check = validateExchangeTicker(candidate);
      if (!check.valid) {
        errors[row.symbol] = check.error || 'Use EXCHANGE:TICKER format';
      }
    }
    return errors;
  }, [previewRows, tickerOverrides]);

  const hasInvalidTickers = Object.keys(tickerValidationErrors).length > 0;

  const nothingSelectedToImport = useMemo(() => {
    if (!parsed) return true;
    if (mode === 'holdings_snapshot') {
      return (
        parsed.positions.length === 0 &&
        !(includeDividends && parsed.dividends.length > 0)
      );
    }
    const tradesSelected = includeTrades && parsed.trades.length > 0;
    const divsSelected = includeDividends && parsed.dividends.length > 0;
    return !tradesSelected && !divsSelected;
  }, [parsed, mode, includeTrades, includeDividends]);

  const liveDiff = useMemo(() => {
    if (!parsed) return null;
    try {
      const normalizedOverrides: Record<string, string> = {};
      for (const row of previewRows) {
        const candidate = (tickerOverrides[row.symbol] ?? row.defaultTicker).trim();
        const checked = validateExchangeTicker(candidate);
        if (!checked.valid) return null;
        if (checked.normalized !== row.defaultTicker) {
          normalizedOverrides[row.symbol] = checked.normalized;
        }
      }
      const plan = buildIbkrImportPlan(data.investmentTxns, data.holdingsMeta, {
        parsed,
        mode,
        replaceScope:
          mode === 'holdings_snapshot' && !keepManualHoldings
            ? 'replace_all'
            : 'replace_ibkr_only',
        includeTrades: mode === 'trades_ledger' ? includeTrades : false,
        includeDividends,
        tickerOverrides:
          Object.keys(normalizedOverrides).length > 0
            ? normalizedOverrides
            : undefined,
      });

      const removedCount = Math.max(
        0,
        data.investmentTxns.length +
          plan.importedCount -
          plan.nextInvestmentTxns.length,
      );
      const prevByTicker = new Map(
        data.holdingsMeta.map((h) => [h.exchangeTicker.toUpperCase(), h]),
      );
      const editedHoldings: string[] = [];
      for (const nextH of plan.nextHoldingsMeta) {
        const prevH = prevByTicker.get(nextH.exchangeTicker.toUpperCase());
        if (
          prevH &&
          (Math.abs(prevH.shares - nextH.shares) > 1e-6 ||
            Math.abs(prevH.avgCostNative - nextH.avgCostNative) > 1e-4)
        ) {
          editedHoldings.push(
            `${nextH.exchangeTicker}: ${formatQtyCompact(prevH.shares)} -> ${formatQtyCompact(nextH.shares)} sh`,
          );
        }
      }

      return {
        addedCount: plan.importedCount,
        editedHoldings,
        removedCount,
        skippedCount: plan.skippedDuplicates,
      };
    } catch {
      return null;
    }
  }, [
    parsed,
    previewRows,
    tickerOverrides,
    data.investmentTxns,
    data.holdingsMeta,
    mode,
    keepManualHoldings,
    includeTrades,
    includeDividends,
  ]);

  const handleConfirmImport = async () => {
    if (!parsed || hasInvalidTickers || nothingSelectedToImport || isApplying) {
      return;
    }

    const normalizedOverrides: Record<string, string> = {};
    for (const row of previewRows) {
      const candidate = (tickerOverrides[row.symbol] ?? row.defaultTicker).trim();
      const checked = validateExchangeTicker(candidate);
      if (!checked.valid) {
        pushToast('error', `Invalid ticker format for ${row.symbol}.`);
        return;
      }
      if (checked.normalized !== row.defaultTicker) {
        normalizedOverrides[row.symbol] = checked.normalized;
      }
    }

    setIsApplying(true);
    try {
      await importIbkrStatement({
        parsed,
        mode,
        replaceScope:
          mode === 'holdings_snapshot' && !keepManualHoldings
            ? 'replace_all'
            : 'replace_ibkr_only',
        includeTrades: mode === 'trades_ledger' ? includeTrades : false,
        includeDividends,
        tickerOverrides:
          Object.keys(normalizedOverrides).length > 0
            ? normalizedOverrides
            : undefined,
        autoSyncToSheets: autoSync,
      });
      if (initialDriveFiles && initialDriveFiles.length > 0) {
        onDriveImportConfirmed?.(initialDriveFiles);
      }
      onClose();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to apply IBKR import.';
      pushToast('error', message);
    } finally {
      setIsApplying(false);
    }
  };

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
        id="modal-ibkr-import"
        className="modal-sheet ibkr-modal-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ibkr-modal-title"
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileSpreadsheet size={20} className="text-pos" aria-hidden="true" />
            <h2 id="ibkr-modal-title" className="modal-title">
              Broker / IBKR Import
            </h2>
          </div>
          <button
            type="button"
            id="btn-close-ibkr-modal"
            className="icon-btn"
            aria-label="Close broker import modal"
            onClick={onClose}
            disabled={isApplying}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {!parsed ? (
          <>
            <div
              id="broker-source-selector"
              role="group"
              aria-label="Select broker CSV format"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 6,
                marginBottom: 10,
              }}
            >
              {BROKER_SOURCE_OPTIONS.map((opt) => {
                const isActive = brokerSource === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    id={opt.btnId}
                    aria-pressed={isActive}
                    className={`btn btn-compact ${isActive ? 'btn-primary' : 'btn-secondary'}`}
                    style={{
                      flex: '0 0 auto',
                      whiteSpace: 'nowrap',
                      minHeight: 34,
                      padding: '6px 10px',
                      fontSize: '0.78rem',
                    }}
                    onClick={() => {
                      setBrokerSource(opt.id);
                      setParseError(null);
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {brokerSource !== 'IBKR' ? (
              <div className="ibkr-banner is-caution" role="note" style={{ marginBottom: 10 }}>
                <AlertTriangle size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
                <span>
                  Synthetic-first beta parser — verify <strong>EXCHANGE:TICKER</strong> mappings, quantities, and currencies before confirming import.
                </span>
              </div>
            ) : null}

            <div className="ibkr-dropzone">
              <div className="ibkr-dropzone-head">
                <Upload size={22} className="text-pos" aria-hidden="true" />
                <div>
                  <label
                    className="field-label"
                    htmlFor="input-ibkr-csv"
                    style={{ display: 'block', marginBottom: 4 }}
                  >
                    {brokerSource === 'IBKR'
                      ? 'Upload One or More IBKR CSVs (YTD + Transaction History Smart Merge)'
                      : `Upload ${brokerSource} CSV Export (Beta)`}
                  </label>
                  <p className="field-hint" style={{ margin: 0 }}>
                    {brokerSource === 'IBKR'
                      ? 'Select your YTD / Daily Activity Statement plus optional Transaction History CSV together. Holdings, trades, and dividends merge safely in your browser vault.'
                      : `Trades and dividends are mapped locally for review before updating your ledger.${brokerSource === 'StashAway' ? ' Non-trade cash movements (deposits, withdrawals, fees) are skipped.' : ''}`}
                  </p>
                </div>
              </div>
              <input
                id="input-ibkr-csv"
                className="file-input-control"
                type="file"
                multiple
                accept=".csv,text/csv"
                aria-label={`Upload ${brokerSource} CSV statement`}
                onChange={(e) => {
                  void handleFileChange(e);
                }}
              />
            </div>

            {parseError ? (
              <div className="field-error" role="alert">
                {parseError}
              </div>
            ) : null}

            <div className="ibkr-privacy-note">
              <ShieldCheck size={16} className="text-pos" aria-hidden="true" />
              <span>
                Parsed 100% locally on your device. Account IDs, legal names, deposits, and withdrawals are discarded automatically.
              </span>
            </div>

            {brokerSource === 'IBKR' ? (
            <div className="ibkr-guide-card">
              <h3 className="ibkr-guide-title">
                Which IBKR CSV Should I Upload?
              </h3>
              <div className="ibkr-guide-grid">
                <div className="ibkr-guide-item is-recommended">
                  <div className="ibkr-guide-item-head">
                    <strong>1. Activity Statement — Year-to-Date (YTD)</strong>
                    <span className="pill pill-pos">Best All-in-One</span>
                  </div>
                  <p className="field-hint" style={{ margin: 0 }}>
                    Upload this weekly or monthly. Gives Meridian your latest Open Positions, listing exchanges, plus full YTD trades &amp; dividends.
                  </p>
                </div>

                <div className="ibkr-guide-item is-recommended">
                  <div className="ibkr-guide-item-head">
                    <strong>2. Activity Statement — Daily</strong>
                    <span className="pill pill-pos">Fastest Sync</span>
                  </div>
                  <p className="field-hint" style={{ margin: 0 }}>
                    Great for a quick holdings refresh after making trades (note: quiet days omit earlier trades and dividends).
                  </p>
                </div>

                <div className="ibkr-guide-item is-caution">
                  <div className="ibkr-guide-item-head">
                    <strong>3. Transaction History — Custom Dates</strong>
                    <span className="pill pill-warn">Dividend Backfill</span>
                  </div>
                  <p className="field-hint" style={{ margin: 0 }}>
                    Covers custom date ranges from account opening to today in base currency. Ideal for historical <strong>Dividends</strong>, but do not use it to build current holdings (it lacks stock splits, ticker changes, and listing exchanges).
                  </p>
                </div>

                <div className="ibkr-guide-item">
                  <div className="ibkr-guide-item-head">
                    <strong>Monthly &amp; Annual Activity Statements</strong>
                    <span className="pill pill-neutral">Archive Only</span>
                  </div>
                  <p className="field-hint" style={{ margin: 0 }}>
                    Freeze positions at month-end or year-end. Avoid overwriting active holdings with older Monthly or Annual files.
                  </p>
                </div>
              </div>

              <div className="ibkr-steps-box">
                <div className="field-label" style={{ marginBottom: 4 }}>
                  How to download from IBKR Client Portal:
                </div>
                <ol className="ibkr-steps-list">
                  <li>
                    Sign in to IBKR Client Portal &rarr; <strong>Performance &amp; Reports</strong> &rarr; <strong>Statements</strong>.
                  </li>
                  <li>
                    Choose <strong>Activity</strong>, set Period to <strong>Year to Date (YTD)</strong> (or Daily), and download <strong>CSV</strong>.
                  </li>
                  <li>
                    <em>Optional multi-year dividends:</em> open <strong>Transaction History</strong>, pick your custom date range, and export <strong>CSV</strong>.
                  </li>
                </ol>
              </div>
            </div>
            ) : null}
          </>
        ) : (
          <>
            <div className="ibkr-preview-header">
              <div className="recurring-badges-row">
                <span className={getKindPillClass(parsed.recommendationLevel)}>
                  {formatKindBadge(parsed.statementKind)}
                </span>
                {parsed.statementTitle ? (
                  <span className="pill pill-neutral">{parsed.statementTitle}</span>
                ) : null}
                {loadedFiles.length > 1 ? (
                  <span id="ibkr-smart-merge-badge" className="pill pill-pos">
                    Smart Merge ({loadedFiles.length} CSVs)
                  </span>
                ) : null}
                <span className="pill pill-neutral">{parsed.periodLabel}</span>
                {parsed.baseCurrency ? (
                  <span className="pill pill-sky">Base: {parsed.baseCurrency}</span>
                ) : null}
              </div>
              {fileName ? (
                <div className="bank-file-card-top" style={{ marginTop: 4 }}>
                  <span className="field-hint" style={{ margin: 0, wordBreak: 'break-word' }}>
                    Files: {fileName}
                  </span>
                  <label
                    htmlFor="input-ibkr-add-more"
                    className="btn btn-secondary btn-compact"
                    style={{ cursor: 'pointer' }}
                  >
                    <Upload size={14} aria-hidden="true" />
                    <span>+ Add CSV (Merge)</span>
                    <input
                      id="input-ibkr-add-more"
                      type="file"
                      multiple
                      accept=".csv,text/csv"
                      className="sr-only-input"
                      onChange={(e) => {
                        void handleFileChange(e);
                      }}
                      disabled={isApplying}
                    />
                  </label>
                </div>
              ) : null}
            </div>

            <div className={`ibkr-banner is-${parsed.recommendationLevel}`}>
              {parsed.recommendationLevel === 'recommended' ? (
                <CheckCircle2 size={18} aria-hidden="true" />
              ) : parsed.recommendationLevel === 'warning' ? (
                <AlertTriangle size={18} aria-hidden="true" />
              ) : (
                <Info size={18} aria-hidden="true" />
              )}
              <span>{parsed.recommendationText}</span>
            </div>

            <div className="doctor-metrics-grid ibkr-metrics-grid">
              <div className="doctor-metric-cell">
                <div className="doctor-metric-val tabular-num">
                  {parsed.positions.length}
                </div>
                <div className="doctor-metric-label">Open Positions</div>
              </div>
              <div className="doctor-metric-cell">
                <div className="doctor-metric-val tabular-num">
                  {parsed.trades.length}
                </div>
                <div className="doctor-metric-label">Stock Trades</div>
              </div>
              <div className="doctor-metric-cell">
                <div className="doctor-metric-val tabular-num text-pos">
                  {parsed.dividends.length}
                </div>
                <div className="doctor-metric-label">Dividends</div>
              </div>
              <div className="doctor-metric-cell">
                <div className="doctor-metric-val tabular-num text-muted">
                  {parsed.skippedForexCount + parsed.skippedUnsupportedCount}
                </div>
                <div className="doctor-metric-label">Skipped FX/Other</div>
              </div>
            </div>

            <div className="field-group">
              <span className="field-label">Import Mode</span>
              <div className="ibkr-mode-toggle">
                <button
                  type="button"
                  id="btn-ibkr-mode-holdings"
                  className={
                    mode === 'holdings_snapshot'
                      ? 'btn btn-primary btn-compact'
                      : 'btn btn-secondary btn-compact'
                  }
                  disabled={parsed.positions.length === 0 || isApplying}
                  onClick={() => setMode('holdings_snapshot')}
                >
                  Update Current Holdings ({parsed.positions.length})
                </button>
                <button
                  type="button"
                  id="btn-ibkr-mode-trades"
                  className={
                    mode === 'trades_ledger'
                      ? 'btn btn-primary btn-compact'
                      : 'btn btn-secondary btn-compact'
                  }
                  disabled={isApplying}
                  onClick={() => setMode('trades_ledger')}
                >
                  Append Trades / Dividends
                </button>
              </div>
              {parsed.positions.length === 0 ? (
                <p className="field-hint" style={{ margin: '4px 0 0' }}>
                  Current Holdings sync is unavailable because this file has no Open Positions section.
                </p>
              ) : null}
            </div>

            <div className="ibkr-options-box">
              {mode === 'holdings_snapshot' ? (
                <label className="ibkr-checkbox-row" htmlFor="chk-ibkr-keep-manual">
                  <input
                    id="chk-ibkr-keep-manual"
                    type="checkbox"
                    checked={keepManualHoldings}
                    onChange={(e) => setKeepManualHoldings(e.target.checked)}
                    disabled={isApplying}
                  />
                  <span>
                    Keep non-IBKR manual holdings (such as CDP/SGX or SRS stocks)
                  </span>
                </label>
              ) : (
                <label className="ibkr-checkbox-row" htmlFor="chk-ibkr-include-trades">
                  <input
                    id="chk-ibkr-include-trades"
                    type="checkbox"
                    checked={includeTrades}
                    onChange={(e) => setIncludeTrades(e.target.checked)}
                    disabled={parsed.trades.length === 0 || isApplying}
                  />
                  <span>
                    Include Buy/Sell Trades ({parsed.trades.length})
                    {parsed.statementKind === 'transaction_history'
                      ? ' — unchecked by default so stock splits or transfers never distort current shares'
                      : ''}
                  </span>
                </label>
              )}

              {parsed.dividends.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <label className="ibkr-checkbox-row" htmlFor="chk-ibkr-include-divs">
                    <input
                      id="chk-ibkr-include-divs"
                      type="checkbox"
                      checked={includeDividends}
                      onChange={(e) => setIncludeDividends(e.target.checked)}
                      disabled={isApplying}
                    />
                    <span>
                      Include Dividends ({parsed.dividends.length}) — duplicates are skipped automatically
                    </span>
                  </label>
                  {parsed.statementKind === 'transaction_history' ? (
                    <p className="field-hint" style={{ margin: '0 0 0 26px' }}>
                      Note: Transaction History dividends are recorded in your account base currency ({parsed.baseCurrency ?? 'SGD'}). Avoid re-importing dates already imported from a YTD Activity Statement to prevent double-counting.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>

            {previewRows.length > 0 ? (
              <div className="field-group">
                <span className="field-label">
                  GOOGLEFINANCE Ticker Mapping ({previewRows.length})
                </span>
                <div className="ibkr-preview-table">
                  {previewRows.map((row, index) => {
                    const currentVal = tickerOverrides[row.symbol] ?? row.defaultTicker;
                    const rowError = tickerValidationErrors[row.symbol];
                    return (
                      <div key={row.symbol} className="ibkr-preview-row">
                        <div className="ibkr-preview-meta">
                          <div className="ibkr-preview-title-row">
                            <span className="ibkr-raw-symbol">{row.symbol}</span>
                            {row.needsReview ? (
                              <span className="ibkr-review-badge">Verify exchange</span>
                            ) : null}
                          </div>
                          <div className="field-hint" style={{ margin: 0 }}>
                            {row.subtitle} · {row.summaryText}
                          </div>
                          {rowError ? (
                            <div className="field-error" role="alert">
                              {rowError}
                            </div>
                          ) : null}
                        </div>
                        <input
                          id={`input-ibkr-ticker-${index}`}
                          type="text"
                          className="field-input ibkr-ticker-input"
                          aria-label={`Exchange ticker for ${row.symbol}`}
                          value={currentVal}
                          onChange={(e) =>
                            setTickerOverrides((prev) => ({
                              ...prev,
                              [row.symbol]: e.target.value.toUpperCase(),
                            }))
                          }
                          disabled={isApplying}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="ibkr-banner is-caution">
                <Info size={18} aria-hidden="true" />
                <span>
                  Select at least one import item above (Trades or Dividends) to continue.
                </span>
              </div>
            )}

            {liveDiff ? (
              <div className="field-group">
                <span className="field-label">
                  Human Confirmation Diff Summary
                </span>
                <div
                  id="ibkr-diff-summary"
                  className="diff-summary-grid"
                  role="region"
                  aria-label="IBKR confirmation diff summary"
                >
                  <div className="diff-bucket is-added">
                    <div className="diff-bucket-num tabular-num">
                      +{liveDiff.addedCount}
                    </div>
                    <div className="diff-bucket-label">Added Rows</div>
                  </div>
                  <div className="diff-bucket is-edited">
                    <div className="diff-bucket-num tabular-num">
                      ~{liveDiff.editedHoldings.length}
                    </div>
                    <div className="diff-bucket-label">Edited Holdings</div>
                  </div>
                  <div className="diff-bucket is-removed">
                    <div className="diff-bucket-num tabular-num">
                      -{liveDiff.removedCount}
                    </div>
                    <div className="diff-bucket-label">Replaced Rows</div>
                  </div>
                  <div className="diff-bucket is-skipped">
                    <div className="diff-bucket-num tabular-num">
                      ={liveDiff.skippedCount}
                    </div>
                    <div className="diff-bucket-label">Skipped Dups</div>
                  </div>
                </div>
                {liveDiff.editedHoldings.length > 0 ? (
                  <div className="field-hint" style={{ margin: '4px 0 0' }}>
                    Updated positions:{' '}
                    {liveDiff.editedHoldings.slice(0, 5).join(' · ')}
                    {liveDiff.editedHoldings.length > 5
                      ? ` (+${liveDiff.editedHoldings.length - 5} more)`
                      : ''}
                  </div>
                ) : null}
              </div>
            ) : null}

            {parsed.warnings.length > 0 ? (
              <div className="ibkr-warnings-box">
                <div className="field-label">Import Notices</div>
                <ul className="ibkr-warnings-list">
                  {parsed.warnings.slice(0, 4).map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <details className="import-meta-collapse">
              <summary className="import-meta-summary">
                <ShieldCheck size={14} className="text-pos" aria-hidden="true" />
                <span>
                  Auto-sync: <strong>{autoSync ? 'ON' : 'OFF'}</strong> · Pre-IBKR snapshot
                </span>
              </summary>
              <div className="import-meta-body">
                <label
                  className="ibkr-checkbox-row"
                  htmlFor="chk-ibkr-autosync-sheets"
                >
                  <input
                    id="chk-ibkr-autosync-sheets"
                    type="checkbox"
                    checked={autoSync}
                    onChange={(e) => setAutoSync(e.target.checked)}
                    disabled={isApplying}
                  />
                  <span>
                    {appMode === 'live' && activeSheet && (signedIn || bridgeConnected)
                      ? `Sync portfolio & Import_Log to "${activeSheet.title}"`
                      : 'Auto-sync to Google Sheets when connected (saved locally in Demo Mode)'}
                  </span>
                </label>
                <p className="import-meta-hint">
                  A local <strong>Pre-IBKR Import</strong> snapshot is saved automatically before updating your portfolio.
                </p>
              </div>
            </details>

            <div className="import-sticky-footer">
              <button
                type="button"
                id="btn-ibkr-choose-other"
                className="btn btn-secondary"
                onClick={resetToUpload}
                disabled={isApplying}
              >
                Change File
              </button>
              <button
                type="button"
                id="btn-confirm-ibkr-import"
                className="btn btn-primary"
                onClick={() => {
                  void handleConfirmImport();
                }}
                disabled={hasInvalidTickers || nothingSelectedToImport || isApplying}
              >
                {isApplying ? 'Importing...' : 'Import'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function IbkrImportModal({
  isOpen,
  onClose,
  initialFiles,
  initialDriveFiles,
  onDriveImportConfirmed,
}: IbkrImportModalProps) {
  if (!isOpen) return null;
  return (
    <IbkrImportContent
      onClose={onClose}
      initialFiles={initialFiles}
      initialDriveFiles={initialDriveFiles}
      onDriveImportConfirmed={onDriveImportConfirmed}
    />
  );
}

export default IbkrImportModal;
