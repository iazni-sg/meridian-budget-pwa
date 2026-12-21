import { useEffect, useMemo } from 'react';
import { Plus, X } from 'lucide-react';
import type {
  CurrencyCode,
  Holding,
  InvestmentTxn,
  PriceHistoryMap,
} from '../types/finance';
import { resolveAnchorEndDate } from '../services/portfolioPerformance';
import {
  buildInvestmentXirrCashflows,
  computeXirr,
  formatXirrDisplay,
} from '../services/xirr';
import { formatCurrency } from '../utils/calculations';
import { PerformanceChart } from './PerformanceChart';
import '../styles/wealth.css';

export interface TickerDetailModalProps {
  holding: Holding | null;
  transactions: InvestmentTxn[];
  priceHistory?: PriceHistoryMap;
  theme?: 'dark' | 'light';
  onClose: () => void;
  onQuickLogTrade: (ticker: string, currency: CurrencyCode) => void;
}

function splitExchangeTicker(exchangeTicker: string): {
  exchange: string;
  symbol: string;
} {
  const idx = exchangeTicker.indexOf(':');
  if (idx === -1) {
    return { exchange: '', symbol: exchangeTicker };
  }
  return {
    exchange: exchangeTicker.slice(0, idx),
    symbol: exchangeTicker.slice(idx + 1),
  };
}

function formatShares(shares: number): string {
  if (!Number.isFinite(shares)) return '0';
  return Number(shares.toFixed(4)).toString();
}

export function TickerDetailModal({
  holding,
  transactions,
  priceHistory,
  theme = 'dark',
  onClose,
  onQuickLogTrade,
}: TickerDetailModalProps) {
  useEffect(() => {
    if (!holding) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [holding, onClose]);

  const tickerTxns = useMemo(() => {
    if (!holding) return [];
    const target = holding.exchangeTicker.trim().toUpperCase();
    return transactions
      .filter((t) => t.exchangeTicker.trim().toUpperCase() === target)
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [holding, transactions]);

  const holdingXirr = useMemo(() => {
    if (!holding) {
      return {
        ratePct: null,
        status: 'insufficient_flows' as const,
        holdingDays: 0,
      };
    }
    const endDate = resolveAnchorEndDate(tickerTxns, priceHistory);
    const flows = buildInvestmentXirrCashflows({
      txns: tickerTxns,
      terminalValue: holding.marketValueSgd,
      endDate,
      currency: 'SGD',
      priceHistory,
      holdings: [holding],
      tickerFilter: holding.exchangeTicker,
    });
    return computeXirr(flows);
  }, [holding, tickerTxns, priceHistory]);

  if (!holding) {
    return null;
  }

  const { exchange, symbol } = splitExchangeTicker(holding.exchangeTicker);
  const sanitizedTicker = holding.exchangeTicker.replace(/[^a-zA-Z0-9_-]/g, '-');
  const dayPos = holding.dayChangePct >= 0;
  const totalPos = holding.totalGainSgd >= 0;

  const span52 = holding.high52Native - holding.low52Native;
  const rawPct52 =
    span52 > 1e-9
      ? ((holding.livePriceNative - holding.low52Native) / span52) * 100
      : 50;
  const clampedPct52 = Math.max(0, Math.min(100, rawPct52));

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        id={`modal-ticker-${sanitizedTicker}`}
        className="modal-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ticker-detail-title"
      >
        <div className="modal-header">
          <div className="ticker-detail-header">
            <div className="ticker-detail-title-row">
              <h2 id="ticker-detail-title" className="modal-title">
                {symbol}
              </h2>
              {exchange ? (
                <span className="exchange-tag">{exchange}</span>
              ) : null}
              <span
                className={
                  holding.fromLiveFormula
                    ? 'pill pill-pos'
                    : 'pill pill-neutral'
                }
              >
                {holding.fromLiveFormula ? 'GOOGLEFINANCE' : 'Demo / Local Quote'}
              </span>
            </div>
            <div className="text-muted" style={{ fontSize: '0.875rem' }}>
              {holding.name}
            </div>
          </div>

          <button
            type="button"
            id="btn-close-ticker-modal"
            className="icon-btn"
            aria-label={`Close ${holding.exchangeTicker} details`}
            onClick={onClose}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="ticker-detail-price-block">
          <span className="ticker-detail-price">
            <span className="tabular-num stealth-value">
              {formatCurrency(holding.livePriceNative, holding.currency)}
            </span>
          </span>
          <span className={dayPos ? 'text-pos' : 'text-neg'} style={{ fontWeight: 600 }}>
            <span className="tabular-num stealth-value">
              {formatCurrency(holding.dayChangeNative, holding.currency, {
                signed: true,
              })}
            </span>
          </span>
          <span
            className={
              dayPos ? 'holding-change-pill is-pos tabular-num' : 'holding-change-pill is-neg tabular-num'
            }
          >
            {dayPos ? '+' : ''}
            {holding.dayChangePct.toFixed(2)}%
          </span>
        </div>

        <PerformanceChart
          idPrefix="ticker"
          txns={transactions}
          holdings={[holding]}
          priceHistory={priceHistory}
          tickerFilter={holding.exchangeTicker}
          theme={theme}
        />

        <div className="range-52w">
          <div className="range-52w-header">
            <span>52-Week Range</span>
            <span className="tabular-num">{clampedPct52.toFixed(0)}%</span>
          </div>
          <div className="range-52w-track" aria-hidden="true">
            <div
              className="range-52w-fill"
              style={{ width: `${clampedPct52}%` }}
            />
            <div
              className="range-52w-dot"
              style={{ left: `${clampedPct52}%` }}
            />
          </div>
          <div className="range-52w-labels">
            <span>
              Low:{' '}
              <span className="tabular-num stealth-value">
                {formatCurrency(holding.low52Native, holding.currency)}
              </span>
            </span>
            <span>
              High:{' '}
              <span className="tabular-num stealth-value">
                {formatCurrency(holding.high52Native, holding.currency)}
              </span>
            </span>
          </div>
        </div>

        <div className="key-stats-grid">
          <div className="key-stat-cell">
            <span className="key-stat-label">P/E Ratio</span>
            <span className="key-stat-value tabular-num">
              {holding.peRatio !== null ? holding.peRatio.toFixed(1) : '—'}
            </span>
          </div>
          <div className="key-stat-cell">
            <span className="key-stat-label">Market Cap</span>
            <span className="key-stat-value tabular-num">
              {holding.marketCapDisplay || '—'}
            </span>
          </div>
          <div className="key-stat-cell">
            <span className="key-stat-label">FX Rate (to SGD)</span>
            <span className="key-stat-value tabular-num">
              {holding.currency === 'SGD' ? '1.0000' : holding.fxToSgd.toFixed(4)}
            </span>
          </div>
          <div className="key-stat-cell">
            <span className="key-stat-label">Dividends</span>
            <span className="key-stat-value">
              <span className="tabular-num stealth-value">
                {formatCurrency(holding.dividendsSgd, 'SGD')}
              </span>
            </span>
          </div>
        </div>

        <div className="card-elevated">
          <div className="section-heading">Your Position</div>
          <div className="position-grid">
            <div className="portfolio-stat-item">
              <span className="portfolio-stat-label">Shares</span>
              <span className="portfolio-stat-val tabular-num">
                {formatShares(holding.shares)} sh
              </span>
            </div>
            <div className="portfolio-stat-item">
              <span className="portfolio-stat-label">
                Avg Cost ({holding.currency})
              </span>
              <span className="portfolio-stat-val">
                <span className="tabular-num stealth-value">
                  {formatCurrency(holding.avgCostNative, holding.currency)}
                </span>
              </span>
            </div>
            <div className="portfolio-stat-item">
              <span className="portfolio-stat-label">Cost Basis (SGD)</span>
              <span className="portfolio-stat-val">
                <span className="tabular-num stealth-value">
                  {formatCurrency(holding.costBasisSgd, 'SGD')}
                </span>
              </span>
            </div>
            <div className="portfolio-stat-item">
              <span className="portfolio-stat-label">Market Value (SGD)</span>
              <span className="portfolio-stat-val">
                <span className="tabular-num stealth-value">
                  {formatCurrency(holding.marketValueSgd, 'SGD')}
                </span>
              </span>
            </div>
          </div>

          <div
            style={{
              marginTop: 12,
              paddingTop: 10,
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span className="portfolio-stat-label">Total Gain / Loss</span>
            <span className={totalPos ? 'text-pos' : 'text-neg'} style={{ fontWeight: 700 }}>
              <span className="tabular-num stealth-value">
                {formatCurrency(holding.totalGainSgd, 'SGD', { signed: true })}
              </span>
              <span className="portfolio-stat-pct tabular-num">
                ({totalPos ? '+' : ''}
                {holding.totalGainPct.toFixed(2)}%)
              </span>
            </span>
          </div>

          <div
            style={{
              marginTop: 8,
              paddingTop: 8,
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <span
              className="portfolio-stat-label"
              title="Extended Internal Rate of Return (annualized, since inception, SGD, >=90 days)"
            >
              Annualized Return (XIRR)
            </span>
            <span
              id="ticker-detail-xirr"
              className={`tabular-num ${
                holdingXirr.status === 'ok' && holdingXirr.ratePct !== null
                  ? holdingXirr.ratePct >= 0
                    ? 'text-pos'
                    : 'text-neg'
                  : 'text-muted'
              }`}
              style={{ fontWeight: 700 }}
            >
              {formatXirrDisplay(holdingXirr)}
            </span>
          </div>
        </div>

        <div>
          <h3 className="section-heading" style={{ marginBottom: 6 }}>
            Trade History ({tickerTxns.length})
          </h3>
          {tickerTxns.length === 0 ? (
            <p className="field-hint" style={{ margin: 0 }}>
              No recorded trades for {holding.exchangeTicker}.
            </p>
          ) : (
            <div className="ticker-history-list">
              {tickerTxns.map((txn) => (
                <div key={txn.id} className="ticker-history-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span
                      className={
                        txn.action === 'BUY'
                          ? 'pill pill-pos'
                          : txn.action === 'SELL'
                            ? 'pill pill-neg'
                            : 'pill pill-warn'
                      }
                    >
                      {txn.action}
                    </span>
                    <span className="mono-num text-muted">{txn.date}</span>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    {txn.action === 'DIVIDEND' ? (
                      <span className="tabular-num stealth-value">
                        {formatCurrency(
                          txn.shares > 1
                            ? txn.shares * txn.pricePerShare
                            : txn.pricePerShare,
                          txn.currency,
                        )}
                      </span>
                    ) : (
                      <span>
                        <span className="tabular-num">
                          {formatShares(txn.shares)}
                        </span>{' '}
                        ×{' '}
                        <span className="tabular-num stealth-value">
                          {formatCurrency(txn.pricePerShare, txn.currency)}
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          id="btn-ticker-log-trade"
          className="btn btn-primary btn-full"
          aria-label={`Log buy, sell, or dividend for ${holding.exchangeTicker}`}
          onClick={() => onQuickLogTrade(holding.exchangeTicker, holding.currency)}
        >
          <Plus size={18} aria-hidden="true" />
          <span>Log Buy / Sell / Dividend</span>
        </button>
      </div>
    </div>
  );
}

export default TickerDetailModal;
