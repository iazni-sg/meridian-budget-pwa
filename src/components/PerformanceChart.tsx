import { useMemo, useState, type PointerEvent } from 'react';
import { CloudUpload, Plus, RefreshCw, X } from 'lucide-react';
import {
  computeBenchmarkPerformance,
  computePortfolioPerformance,
} from '../services/portfolioPerformance';
import {
  BENCHMARK_SPECS,
  buildCustomBenchmarkSpecs,
} from '../services/priceHistory';
import { formatXirrDisplay } from '../services/xirr';
import type {
  BenchmarkId,
  DisplayCurrency,
  Holding,
  InvestmentTxn,
  PerformanceMetric,
  PerformanceRange,
  PriceHistoryMap,
} from '../types/finance';
import { formatCurrency } from '../utils/calculations';
import '../styles/wealth.css';

const RANGES: readonly PerformanceRange[] = [
  '1W',
  'MTD',
  '1M',
  '3M',
  'YTD',
  '1Y',
  '2Y',
  '5Y',
  'All',
];

const CURRENCIES: readonly DisplayCurrency[] = ['SGD', 'USD', 'GBP'];

export interface PerformanceChartProps {
  txns: ReadonlyArray<InvestmentTxn>;
  holdings: ReadonlyArray<Holding>;
  priceHistory?: PriceHistoryMap;
  tickerFilter?: string;
  idPrefix?: 'portfolio' | 'ticker';
  onSyncPriceHistory?: () => Promise<boolean>;
  onBackfillApi?: (
    provider: 'twelvedata' | 'eodhd',
    apiKey: string,
    tickers?: string[],
  ) => Promise<number>;
  isLiveConnected?: boolean;
  theme?: 'dark' | 'light';
  customBenchmarks?: readonly string[];
  onAddCustomBenchmark?: (rawTicker: string) => { ok: boolean; error?: string };
  onRemoveCustomBenchmark?: (ticker: string) => void;
}

const SVG_W = 360;
const SVG_H = 152;
const PAD_X = 8;
const PAD_Y = 12;
const PLOT_W = SVG_W - PAD_X * 2;
const PLOT_H = SVG_H - PAD_Y * 2;

export function PerformanceChart({
  txns,
  holdings,
  priceHistory,
  tickerFilter,
  idPrefix = 'portfolio',
  onSyncPriceHistory,
  onBackfillApi,
  isLiveConnected = false,
  theme = 'dark',
  customBenchmarks,
  onAddCustomBenchmark,
  onRemoveCustomBenchmark,
}: PerformanceChartProps) {
  const [range, setRange] = useState<PerformanceRange>('1M');
  const [metric, setMetric] = useState<PerformanceMetric>('value');
  const [currency, setCurrency] = useState<DisplayCurrency>('SGD');
  const [activeBenchmarks, setActiveBenchmarks] = useState<BenchmarkId[]>([]);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);

  const [toolsOpen, setToolsOpen] = useState(false);
  const [apiProvider, setApiProvider] = useState<'twelvedata' | 'eodhd'>('twelvedata');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [customFormOpen, setCustomFormOpen] = useState(false);
  const [customInput, setCustomInput] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);

  const perf = useMemo(
    () =>
      computePortfolioPerformance({
        txns,
        holdings,
        priceHistory,
        range,
        currency,
        tickerFilter,
      }),
    [txns, holdings, priceHistory, range, currency, tickerFilter],
  );

  const builtInIds = useMemo(
    () => new Set<string>(BENCHMARK_SPECS.map((b) => b.id)),
    [],
  );

  const allBenchmarkSpecs = useMemo(
    () => [
      ...BENCHMARK_SPECS,
      ...buildCustomBenchmarkSpecs(customBenchmarks ?? [], holdings),
    ],
    [customBenchmarks, holdings],
  );

  const benchmarkSeries = useMemo(() => {
    const dates = perf.points.map((p) => p.date);
    return allBenchmarkSpecs.map((spec) =>
      computeBenchmarkPerformance({
        benchmarkId: spec.id,
        dates,
        priceHistory,
        currency,
        holdings,
        spec,
      }),
    );
  }, [allBenchmarkSpecs, perf.points, priceHistory, currency, holdings]);

  const points = perf.points;
  const clampedScrub =
    scrubIndex !== null && points.length > 0
      ? Math.max(0, Math.min(points.length - 1, scrubIndex))
      : null;
  const activeIdx = clampedScrub ?? Math.max(0, points.length - 1);
  const activePoint = points[activeIdx] ?? {
    date: perf.endDate,
    value: 0,
    costBasis: 0,
    pnl: 0,
    twrPct: 0,
  };

  const visibleBenchmarks = useMemo(() => {
    if (metric !== 'twr') return [];
    const activeSet = new Set(activeBenchmarks);
    return benchmarkSeries.filter((b) => activeSet.has(b.id) && b.eligible);
  }, [metric, activeBenchmarks, benchmarkSeries]);

  const chartGeometry = useMemo(() => {
    if (points.length === 0) {
      return {
        primaryPath: '',
        areaPath: '',
        zeroY: PAD_Y + PLOT_H / 2,
        dots: [] as Array<{ x: number; y: number }>,
        benchPaths: [] as Array<{
          id: BenchmarkId;
          color: string;
          path: string;
          dots: Array<{ x: number; y: number }>;
        }>,
      };
    }

    const primaryValues = points.map((p) =>
      metric === 'value' ? p.value : metric === 'pnl' ? p.pnl : p.twrPct,
    );

    const allY = [...primaryValues];
    for (const b of visibleBenchmarks) {
      for (const pt of b.points) {
        allY.push(pt.pctChange);
      }
    }
    if (metric !== 'value') {
      allY.push(0);
    }

    const rawMin = Math.min(...allY);
    const rawMax = Math.max(...allY);
    const padSpan = Math.max((rawMax - rawMin) * 0.1, metric === 'twr' ? 1 : 5);
    const yMin = rawMin - padSpan;
    const yMax = rawMax + padSpan;
    const ySpan = Math.max(yMax - yMin, 1e-6);

    const xForIndex = (idx: number) =>
      points.length === 1
        ? PAD_X + PLOT_W / 2
        : PAD_X + (idx / (points.length - 1)) * PLOT_W;

    const yForVal = (val: number) =>
      PAD_Y + PLOT_H - ((val - yMin) / ySpan) * PLOT_H;

    const dots = primaryValues.map((val, i) => ({
      x: xForIndex(i),
      y: yForVal(val),
    }));

    const primaryPath = dots
      .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
      .join(' ');

    const baselineY = Math.min(PAD_Y + PLOT_H, Math.max(PAD_Y, yForVal(metric === 'value' ? yMin : 0)));
    const firstDot = dots[0];
    const lastDot = dots[dots.length - 1];
    const areaPath =
      dots.length >= 2
        ? `${primaryPath} L${lastDot.x.toFixed(1)},${baselineY.toFixed(1)} L${firstDot.x.toFixed(1)},${baselineY.toFixed(1)} Z`
        : '';

    const benchPaths = visibleBenchmarks.map((b) => {
      const bDots = b.points.map((pt, i) => ({
        x: xForIndex(i),
        y: yForVal(pt.pctChange),
      }));
      const path = bDots
        .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
        .join(' ');
      return { id: b.id, color: b.color, path, dots: bDots };
    });

    return {
      primaryPath,
      areaPath,
      zeroY: yForVal(0),
      dots,
      benchPaths,
    };
  }, [points, metric, visibleBenchmarks]);

  const handleToggleBenchmark = (id: BenchmarkId, eligible: boolean) => {
    if (!eligible) return;
    if (!activeBenchmarks.includes(id)) setMetric('twr');
    setActiveBenchmarks((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handlePointer = (e: PointerEvent<SVGSVGElement>) => {
    if (points.length <= 1) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((e.clientX - rect.left) / rect.width) * SVG_W;
    const frac = Math.max(0, Math.min(1, (relX - PAD_X) / PLOT_W));
    setScrubIndex(Math.round(frac * (points.length - 1)));
  };

  const mainValPos =
    metric === 'value'
      ? perf.periodChange >= 0
      : metric === 'pnl'
        ? activePoint.pnl >= 0
        : activePoint.twrPct >= 0;

  const lineStroke = mainValPos
    ? theme === 'light'
      ? '#047857'
      : '#00C896'
    : theme === 'light'
      ? '#BE123C'
      : '#F43F5E';
  const dotHaloStroke = theme === 'light' ? '#FFFFFF' : '#000000';
  const zeroStroke =
    theme === 'light' ? 'rgba(15, 23, 42, 0.22)' : 'rgba(255, 255, 255, 0.18)';
  const crosshairStroke =
    theme === 'light' ? 'rgba(15, 23, 42, 0.34)' : 'rgba(255, 255, 255, 0.28)';
  const scrubDot = chartGeometry.dots[activeIdx];
  const gradientId = `perf-grad-${idPrefix}`;

  const handleSyncSheet = async () => {
    if (!onSyncPriceHistory || isBusy) return;
    setIsBusy(true);
    try {
      await onSyncPriceHistory();
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunBackfill = async () => {
    if (!onBackfillApi || isBusy || !apiKeyInput.trim()) return;
    setIsBusy(true);
    try {
      await onBackfillApi(
        apiProvider,
        apiKeyInput.trim(),
        tickerFilter ? [tickerFilter] : undefined,
      );
      setApiKeyInput('');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div
      id={`perf-chart-card-${idPrefix}`}
      className="card perf-chart-card"
      role="region"
      aria-label={`${tickerFilter ?? 'Portfolio'} performance chart`}
    >
      <div className="perf-header-row">
        <div className="perf-readout-block">
          <span className="perf-readout-kicker">
            {clampedScrub !== null ? activePoint.date : `${range} · ${perf.startDate} → ${perf.endDate}`}
          </span>
          <div className="perf-readout-main">
            {metric === 'twr' ? (
              <span className={activePoint.twrPct >= 0 ? 'text-pos tabular-num' : 'text-neg tabular-num'}>
                {activePoint.twrPct >= 0 ? '+' : ''}
                {activePoint.twrPct.toFixed(2)}%
              </span>
            ) : metric === 'pnl' ? (
              <span className={activePoint.pnl >= 0 ? 'text-pos tabular-num stealth-value' : 'text-neg tabular-num stealth-value'}>
                {formatCurrency(activePoint.pnl, currency, { signed: true })}
              </span>
            ) : (
              <span className="tabular-num stealth-value">
                {formatCurrency(activePoint.value, currency)}
              </span>
            )}
          </div>
          <div className="perf-readout-sub">
            <span className={perf.periodChange >= 0 ? 'text-pos' : 'text-neg'}>
              <span className="tabular-num stealth-value">
                {formatCurrency(perf.periodChange, currency, { signed: true })}
              </span>{' '}
              ({perf.periodChangePct >= 0 ? '+' : ''}
              {perf.periodChangePct.toFixed(2)}%)
            </span>
            <span>·</span>
            {range === '1Y' || range === '2Y' || range === '5Y' || range === 'All' ? (
              <span
                className="tabular-num"
                title="Time-Weighted Return neutralizes cash deposits; XIRR is the annualized money-weighted return (gated to >=90 days)"
              >
                TWR {perf.twrPct >= 0 ? '+' : ''}
                {perf.twrPct.toFixed(1)}% · XIRR{' '}
                {formatXirrDisplay({
                  ratePct: perf.xirrPct,
                  status: perf.xirrStatus,
                  holdingDays: perf.xirrHoldingDays,
                })}
              </span>
            ) : (
              <span
                className="tabular-num"
                title="Time-Weighted Return neutralizes cash deposits; MWR reflects timing of buys/sells"
              >
                TWR {perf.twrPct >= 0 ? '+' : ''}
                {perf.twrPct.toFixed(1)}% (MWR {perf.mwrPct >= 0 ? '+' : ''}
                {perf.mwrPct.toFixed(1)}%)
              </span>
            )}
          </div>
        </div>

        <div
          className="perf-pill-group"
          role="group"
          aria-label="Chart display currency"
        >
          {CURRENCIES.map((c) => (
            <button
              key={c}
              type="button"
              id={`btn-${idPrefix}-ccy-${c}`}
              className={`perf-mini-btn ${currency === c ? 'is-active' : ''}`}
              aria-pressed={currency === c}
              onClick={() => setCurrency(c)}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className="perf-controls-row">
        <div
          className="perf-pill-group"
          role="group"
          aria-label="Performance metric"
        >
          {(
            [
              { key: 'value', label: `Value (${currency})` },
              { key: 'pnl', label: 'P&L' },
              { key: 'twr', label: 'Return %' },
            ] as const
          ).map((m) => (
            <button
              key={m.key}
              type="button"
              id={`btn-${idPrefix}-metric-${m.key}`}
              className={`perf-mini-btn ${metric === m.key ? 'is-active' : ''}`}
              aria-pressed={metric === m.key}
              onClick={() => setMetric(m.key)}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <div
        className="perf-range-strip"
        role="group"
        aria-label="Timeframe selector"
      >
        {RANGES.map((r) => (
          <button
            key={r}
            type="button"
            id={`btn-${idPrefix}-range-${r}`}
            className={`perf-range-btn ${range === r ? 'is-active' : ''}`}
            aria-pressed={range === r}
            onClick={() => {
              setRange(r);
              setScrubIndex(null);
            }}
          >
            {r}
          </button>
        ))}
      </div>

      <div className="perf-svg-wrap">
        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="perf-svg"
          role="img"
          aria-label={`${range} ${metric} chart in ${currency}`}
          onPointerDown={handlePointer}
          onPointerMove={(e) => {
            if (e.buttons > 0 || e.pointerType === 'mouse') {
              handlePointer(e);
            }
          }}
          onPointerLeave={() => setScrubIndex(null)}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={lineStroke} stopOpacity="0.28" />
              <stop offset="100%" stopColor={lineStroke} stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {metric !== 'value' ? (
            <line
              x1={PAD_X}
              x2={SVG_W - PAD_X}
              y1={Math.max(PAD_Y, Math.min(SVG_H - PAD_Y, chartGeometry.zeroY))}
              y2={Math.max(PAD_Y, Math.min(SVG_H - PAD_Y, chartGeometry.zeroY))}
              stroke={zeroStroke}
              strokeDasharray="3 3"
              strokeWidth="1"
            />
          ) : null}

          {chartGeometry.areaPath && visibleBenchmarks.length === 0 ? (
            <path d={chartGeometry.areaPath} fill={`url(#${gradientId})`} />
          ) : null}

          {chartGeometry.benchPaths.map((bp) => (
            <path
              key={bp.id}
              d={bp.path}
              fill="none"
              stroke={bp.color}
              strokeWidth="1.75"
              strokeLinejoin="round"
              strokeLinecap="round"
              strokeOpacity="0.9"
            />
          ))}

          {chartGeometry.primaryPath ? (
            <path
              id={`perf-primary-line-${idPrefix}`}
              data-stroke-color={lineStroke}
              d={chartGeometry.primaryPath}
              fill="none"
              stroke={lineStroke}
              strokeWidth="2.3"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : null}

          {scrubDot ? (
            <>
              <line
                x1={scrubDot.x}
                x2={scrubDot.x}
                y1={PAD_Y}
                y2={SVG_H - PAD_Y}
                stroke={crosshairStroke}
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              <circle
                cx={scrubDot.x}
                cy={scrubDot.y}
                r="4"
                fill={lineStroke}
                stroke={dotHaloStroke}
                strokeWidth="1.5"
              />
              {chartGeometry.benchPaths.map((bp) => {
                const pt = bp.dots[activeIdx];
                if (!pt) return null;
                return (
                  <circle
                    key={bp.id}
                    cx={pt.x}
                    cy={pt.y}
                    r="3.2"
                    fill={bp.color}
                    stroke={dotHaloStroke}
                    strokeWidth="1"
                  />
                );
              })}
            </>
          ) : null}
        </svg>
      </div>

      <div className="perf-bench-pills" role="group" aria-label="Benchmark comparison">
        {benchmarkSeries.map((b) => {
          const isActive = activeBenchmarks.includes(b.id) && b.eligible;
          const isCustom = !builtInIds.has(b.id);
          const activePct =
            b.eligible && b.points[activeIdx] !== undefined
              ? b.points[activeIdx].pctChange
              : b.latestPct;
          return (
            <span key={b.id} className="perf-bench-pill-wrap">
              <button
                type="button"
                id={`btn-${idPrefix}-bench-${b.shortLabel}`}
                className={`perf-bench-pill ${isActive ? 'is-active' : ''}`}
                disabled={!b.eligible}
                title={b.unavailableReason ?? b.label}
                onClick={() => handleToggleBenchmark(b.id, b.eligible)}
              >
                <span
                  className="perf-bench-dot"
                  style={{ backgroundColor: b.color }}
                  aria-hidden="true"
                />
                <span>
                  {b.shortLabel}
                  {!b.eligible && b.id === 'LON:VALU' ? ' (18 Aug 26+)' : ''}
                  {isActive && metric === 'twr'
                    ? ` ${activePct >= 0 ? '+' : ''}${activePct.toFixed(1)}%`
                    : ''}
                </span>
              </button>
              {isCustom && onRemoveCustomBenchmark ? (
                <button
                  type="button"
                  id={`btn-${idPrefix}-remove-bench-${b.shortLabel}`}
                  className="perf-bench-remove"
                  aria-label={`Remove custom benchmark ${b.id}`}
                  onClick={() => {
                    setActiveBenchmarks((prev) => prev.filter((x) => x !== b.id));
                    onRemoveCustomBenchmark(b.id);
                  }}
                >
                  <X size={11} aria-hidden="true" />
                </button>
              ) : null}
            </span>
          );
        })}

        {idPrefix === 'portfolio' && onAddCustomBenchmark ? (
          <button
            type="button"
            id="btn-toggle-custom-benchmark"
            className="perf-bench-pill"
            aria-expanded={customFormOpen}
            onClick={() => {
              setCustomFormOpen((prev) => !prev);
              setCustomError(null);
            }}
          >
            <Plus size={12} aria-hidden="true" />
            <span>Custom</span>
          </button>
        ) : null}
      </div>

      {idPrefix === 'portfolio' && customFormOpen && onAddCustomBenchmark ? (
        <div className="perf-custom-bench-form">
          <div className="perf-custom-bench-row">
            <input
              id="input-custom-benchmark"
              type="text"
              className="field-input"
              placeholder="EXCHANGE:TICKER (e.g., SGX:ES3)"
              aria-label="Custom benchmark ticker"
              value={customInput}
              onChange={(e) => {
                setCustomInput(e.target.value.toUpperCase());
                setCustomError(null);
              }}
            />
            <button
              id="btn-add-custom-benchmark"
              type="button"
              className="btn btn-primary btn-compact"
              onClick={() => {
                const res = onAddCustomBenchmark(customInput);
                if (!res.ok) {
                  setCustomError(res.error ?? 'Invalid ticker.');
                } else {
                  setCustomInput('');
                  setCustomError(null);
                  setCustomFormOpen(false);
                }
              }}
            >
              Add
            </button>
          </div>
          {customError ? (
            <span className="field-hint text-neg" role="alert">
              {customError}
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="perf-footnote">
        Return % shows Time-Weighted Return (TWR) in {currency}; tap any benchmark to compare rebased to 0%. VALU appears on ranges starting 18 Aug 2026 or later.
      </div>

      {idPrefix === 'portfolio' && (onSyncPriceHistory || onBackfillApi) ? (
        <div className="perf-api-drawer">
          <button
            type="button"
            id="btn-toggle-price-history-tools"
            className="btn btn-secondary btn-compact"
            style={{ alignSelf: 'flex-start' }}
            onClick={() => setToolsOpen((prev) => !prev)}
          >
            <RefreshCw size={14} aria-hidden="true" />
            <span>
              {toolsOpen ? 'Hide Price History Tools' : 'Price_History Sync & Backfill'}
            </span>
          </button>

          {toolsOpen ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {onSyncPriceHistory ? (
                <button
                  type="button"
                  id="btn-sync-price-history"
                  className="btn btn-secondary btn-compact"
                  disabled={!isLiveConnected || isBusy}
                  onClick={() => {
                    void handleSyncSheet();
                  }}
                >
                  <CloudUpload size={14} aria-hidden="true" />
                  <span>
                    {isLiveConnected
                      ? 'Sync Hidden Price_History Tab to Google Sheet'
                      : 'Connect Google Sheet to Sync Price_History Tab'}
                  </span>
                </button>
              ) : null}

              {onBackfillApi ? (
                <div className="perf-api-grid">
                  <select
                    id="select-backfill-provider"
                    aria-label="Historical data provider"
                    className="field-select"
                    value={apiProvider}
                    onChange={(e) =>
                      setApiProvider(
                        e.target.value === 'eodhd' ? 'eodhd' : 'twelvedata',
                      )
                    }
                    disabled={isBusy}
                  >
                    <option value="twelvedata">Twelve Data (Free API Key)</option>
                    <option value="eodhd">EODHD (Free API Token)</option>
                  </select>
                  <input
                    id="input-backfill-api-key"
                    type="password"
                    className="field-input"
                    placeholder="Paste optional API key (in-memory only)"
                    aria-label="Optional historical data API key"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    disabled={isBusy}
                  />
                  <button
                    type="button"
                    id="btn-run-history-backfill"
                    className="btn btn-primary btn-compact"
                    disabled={isBusy || !apiKeyInput.trim()}
                    onClick={() => {
                      void handleRunBackfill();
                    }}
                  >
                    {isBusy ? 'Fetching...' : 'Backfill 5Y Closes to Vault'}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export default PerformanceChart;
