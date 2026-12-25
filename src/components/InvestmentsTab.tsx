import { lazy, Suspense, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Pencil, Plus, Search, Trash2, TrendingUp, Upload, X } from 'lucide-react';
import {
  validateExchangeTicker,
  validateISODate,
  validateNonNegativeNumber,
  validatePositiveNumber,
} from '../security/validation';
import { useFinance } from '../store/financeStore';
import type {
  CurrencyCode,
  InvestmentAction,
  InvestmentTxn,
} from '../types/finance';
import { formatCurrency } from '../utils/calculations';
import { DividendCalendarCard } from './DividendCalendarCard';
import { PerformanceChart } from './PerformanceChart';
import { Sparkline } from './Sparkline';
import { TickerDetailModal } from './TickerDetailModal';
import '../styles/wealth.css';

const IbkrImportModal = lazy(() => import('./IbkrImportModal'));

const EXAMPLE_TICKERS = ['NYSE:VOO', 'NASDAQ:NVDA', 'SGX:D05'] as const;

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function splitTicker(exchangeTicker: string): {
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

interface InvestmentFormState {
  action: InvestmentAction;
  exchangeTicker: string;
  date: string;
  shares: string;
  pricePerShare: string;
  fee: string;
  currency: CurrencyCode;
  note: string;
}

export function InvestmentsTab() {
  const {
    data,
    mode,
    signedIn,
    bridgeConnected,
    activeSheet,
    resolvedTheme,
    portfolio,
    addInvestmentTxn,
    updateInvestmentTxn,
    deleteInvestmentTxn,
    syncPriceHistoryToSheet,
    customBenchmarks,
    addCustomBenchmark,
    removeCustomBenchmark,
    backfillPriceHistoryWithApi,
    pushToast,
  } = useFinance();

  const orderedCards = [
    'invest-hero',
    'invest-chart',
    'invest-dividends',
    'invest-toolbar',
    'invest-search',
    'invest-list',
  ] as const;

  const [subView, setSubView] = useState<'holdings' | 'ledger'>('holdings');
  const [selectedTicker, setSelectedTicker] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [ibkrModalOpen, setIbkrModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const todayIso = getTodayIso();

  const [form, setForm] = useState<InvestmentFormState>(() => ({
    action: 'BUY',
    exchangeTicker: '',
    date: todayIso,
    shares: '',
    pricePerShare: '',
    fee: '0',
    currency: 'USD',
    note: '',
  }));

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const selectedHolding = useMemo(() => {
    if (!selectedTicker) return null;
    return (
      portfolio.holdings.find(
        (h) => h.exchangeTicker.toUpperCase() === selectedTicker.toUpperCase(),
      ) ?? null
    );
  }, [portfolio.holdings, selectedTicker]);

  const sortedLedger = useMemo(() => {
    return data.investmentTxns
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [data.investmentTxns]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredHoldings = useMemo(() => {
    if (!normalizedQuery) return portfolio.holdings;
    return portfolio.holdings.filter(
      (h) =>
        h.exchangeTicker.toLowerCase().includes(normalizedQuery) ||
        h.name.toLowerCase().includes(normalizedQuery) ||
        h.currency.toLowerCase().includes(normalizedQuery),
    );
  }, [normalizedQuery, portfolio.holdings]);

  const filteredLedger = useMemo(() => {
    if (!normalizedQuery) return sortedLedger;
    return sortedLedger.filter(
      (txn) =>
        txn.exchangeTicker.toLowerCase().includes(normalizedQuery) ||
        txn.action.toLowerCase().includes(normalizedQuery) ||
        txn.currency.toLowerCase().includes(normalizedQuery) ||
        txn.date.includes(normalizedQuery) ||
        (txn.note ?? '').toLowerCase().includes(normalizedQuery),
    );
  }, [normalizedQuery, sortedLedger]);

  const tickerValidation = useMemo(
    () => validateExchangeTicker(form.exchangeTicker),
    [form.exchangeTicker],
  );

  const openAddModal = (
    prefillTicker = '',
    prefillCurrency: CurrencyCode = 'USD',
  ) => {
    setEditingId(null);
    setFormError(null);
    setForm({
      action: 'BUY',
      exchangeTicker: prefillTicker,
      date: todayIso,
      shares: '',
      pricePerShare: '',
      fee: '0',
      currency: prefillCurrency,
      note: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (txn: InvestmentTxn) => {
    setEditingId(txn.id);
    setFormError(null);
    setForm({
      action: txn.action,
      exchangeTicker: txn.exchangeTicker,
      date: txn.date,
      shares: String(txn.shares),
      pricePerShare: String(txn.pricePerShare),
      fee: String(txn.fee),
      currency: txn.currency,
      note: txn.note,
    });
    setModalOpen(true);
  };

  const handleTickerChange = (raw: string) => {
    const upper = raw.toUpperCase();
    setForm((prev) => {
      const nextCurrency: CurrencyCode = upper.startsWith('SGX:')
        ? 'SGD'
        : upper.startsWith('NYSE:') || upper.startsWith('NASDAQ:')
          ? 'USD'
          : prev.currency;
      return {
        ...prev,
        exchangeTicker: upper,
        currency: editingId ? prev.currency : nextCurrency,
      };
    });
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const check = validateExchangeTicker(form.exchangeTicker);
    if (!check.valid) {
      setFormError(
        check.error ??
          'Ticker must use EXCHANGE:TICKER format (e.g. NASDAQ:NVDA).',
      );
      return;
    }

    if (!validateISODate(form.date)) {
      setFormError('Enter a valid trade date (YYYY-MM-DD).');
      return;
    }

    const parsedShares =
      form.shares.trim() === '' && form.action === 'DIVIDEND'
        ? 0
        : Number(form.shares);
    const parsedPrice = Number(form.pricePerShare);
    const parsedFee = form.fee.trim() === '' ? 0 : Number(form.fee);

    if (form.action === 'DIVIDEND') {
      if (!validateNonNegativeNumber(parsedShares)) {
        setFormError('Shares must be 0 or greater for a dividend entry.');
        return;
      }
      if (!validatePositiveNumber(parsedPrice)) {
        setFormError('Enter a valid dividend amount greater than 0.');
        return;
      }
    } else {
      if (!validatePositiveNumber(parsedShares)) {
        setFormError('Enter a valid share quantity greater than 0.');
        return;
      }
      if (!validateNonNegativeNumber(parsedPrice)) {
        setFormError('Enter a valid price per share (0 or greater).');
        return;
      }
    }

    if (!validateNonNegativeNumber(parsedFee)) {
      setFormError('Fee must be 0 or greater.');
      return;
    }

    // Store shares >= 1 for DIVIDEND rows so Sheets schema & JSON backup remain valid
    const storedShares =
      form.action === 'DIVIDEND' && parsedShares <= 0 ? 1 : parsedShares;

    const payload: Omit<InvestmentTxn, 'id'> = {
      date: form.date,
      action: form.action,
      exchangeTicker: check.normalized,
      shares: storedShares,
      pricePerShare: parsedPrice,
      fee: parsedFee,
      currency: form.currency,
      note: form.note.trim(),
    };

    if (editingId) {
      updateInvestmentTxn(editingId, payload);
      pushToast('success', `Updated ${payload.action} ${payload.exchangeTicker}.`);
    } else {
      addInvestmentTxn(payload);
      pushToast('success', `Logged ${payload.action} ${payload.exchangeTicker}.`);
    }

    setModalOpen(false);
  };

  const dayPos = portfolio.dayChangePct >= 0;
  const gainPos = portfolio.totalGainSgd >= 0;

  return (
    <section className="wealth-page" aria-label="Investments">
      <header className="wealth-page-header">
        <div>
          <h1 className="wealth-page-title">Investments</h1>
          <p className="wealth-page-subtitle">
            Live GOOGLEFINANCE portfolio &amp; trade ledger
          </p>
        </div>
      </header>

      {orderedCards.map((cardId) => {
        if (cardId === 'invest-hero') {
          return (
            <div key={cardId} className="card portfolio-hero">
              <div>
                <div className="portfolio-hero-label">Total Portfolio Value (SGD)</div>
                <div className="portfolio-hero-value">
                  <span className="tabular-num stealth-value">
                    {formatCurrency(portfolio.totalValueSgd, 'SGD')}
                  </span>
                </div>
                <div className="portfolio-pnl-row">
                  <span className="portfolio-pnl-caption">Today</span>
                  <span className={dayPos ? 'text-pos' : 'text-neg'}>
                    <span className="tabular-num stealth-value">
                      {formatCurrency(portfolio.dayChangeSgd, 'SGD', { signed: true })}
                    </span>
                  </span>
                  <span
                    className={
                      dayPos
                        ? 'pill pill-pos tabular-num'
                        : 'pill pill-neg tabular-num'
                    }
                  >
                    {dayPos ? '+' : ''}
                    {portfolio.dayChangePct.toFixed(2)}%
                  </span>
                </div>
              </div>

              <div className="portfolio-stats-grid">
                <div className="portfolio-stat-item">
                  <span className="portfolio-stat-label">Total Unrealized Return</span>
                  <span className={gainPos ? 'portfolio-stat-val text-pos' : 'portfolio-stat-val text-neg'}>
                    <span className="tabular-num stealth-value">
                      {formatCurrency(portfolio.totalGainSgd, 'SGD', { signed: true })}
                    </span>
                    <span className="portfolio-stat-pct tabular-num">
                      ({gainPos ? '+' : ''}
                      {portfolio.totalGainPct.toFixed(2)}%)
                    </span>
                  </span>
                </div>
                <div className="portfolio-stat-item">
                  <span className="portfolio-stat-label">Total Dividends</span>
                  <span className="portfolio-stat-val text-pos">
                    <span className="tabular-num stealth-value">
                      {formatCurrency(portfolio.totalDividendsSgd, 'SGD')}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          );
        }

        if (cardId === 'invest-chart') {
          return (
            <div key={cardId} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <PerformanceChart
                idPrefix="portfolio"
                txns={data.investmentTxns}
                holdings={portfolio.holdings}
                priceHistory={data.priceHistory}
                onSyncPriceHistory={syncPriceHistoryToSheet}
                onBackfillApi={backfillPriceHistoryWithApi}
                isLiveConnected={mode === 'live' && Boolean(activeSheet) && (signedIn || bridgeConnected)}
                theme={resolvedTheme}
                customBenchmarks={customBenchmarks}
                onAddCustomBenchmark={addCustomBenchmark}
                onRemoveCustomBenchmark={removeCustomBenchmark}
              />

              <details id="invest-yahoo-note" className="invest-yahoo-disclosure">
                <summary>
                  <span>Why Google Sheets feeds quotes instead of Yahoo Finance API?</span>
                  <span className="pill pill-neutral">2026 Note</span>
                </summary>
                <p>
                  Yahoo Finance has no official public consumer portfolio API; unofficial query endpoints are CORS-blocked in mobile PWAs and subject to unannounced token breaks. Meridian instead pulls live &amp; historical equity/FX data via your private Google Sheet (<code className="mono-num">GOOGLEFINANCE</code> + hidden <code className="mono-num">Price_History</code> tab) with optional one-time 5Y backfill using your own free Twelve Data or EODHD key.
                </p>
              </details>
            </div>
          );
        }

        if (cardId === 'invest-dividends') {
          return (
            <DividendCalendarCard
              key={cardId}
              investmentTxns={data.investmentTxns}
              holdings={portfolio.holdings}
              priceHistory={data.priceHistory}
              asOfDate={mode === 'demo' ? '2026-12-12' : undefined}
            />
          );
        }

        if (cardId === 'invest-toolbar') {
          return (
            <div key={cardId} className="investments-toolbar">
              <div
                className="segmented-control"
                role="tablist"
                aria-label="Investment views"
              >
                <button
                  type="button"
                  id="btn-inv-view-holdings"
                  role="tab"
                  aria-selected={subView === 'holdings'}
                  aria-label="Show holdings view"
                  className={
                    subView === 'holdings'
                      ? 'segmented-btn is-active'
                      : 'segmented-btn'
                  }
                  onClick={() => setSubView('holdings')}
                >
                  Holdings
                </button>
                <button
                  type="button"
                  id="btn-inv-view-ledger"
                  role="tab"
                  aria-selected={subView === 'ledger'}
                  aria-label={`Show investment ledger (${data.investmentTxns.length} entries)`}
                  className={
                    subView === 'ledger'
                      ? 'segmented-btn is-active'
                      : 'segmented-btn'
                  }
                  onClick={() => setSubView('ledger')}
                >
                  Ledger ({data.investmentTxns.length})
                </button>
              </div>

              <div className="inv-toolbar-actions">
                <button
                  type="button"
                  id="btn-import-ibkr"
                  className="btn btn-secondary btn-compact"
                  aria-label="Import Broker or Interactive Brokers CSV"
                  onClick={() => setIbkrModalOpen(true)}
                >
                  <Upload size={16} aria-hidden="true" />
                  <span>Broker / IBKR</span>
                </button>
                <button
                  type="button"
                  id="btn-add-investment"
                  className="btn btn-primary btn-compact"
                  aria-label="Log investment trade"
                  onClick={() => openAddModal()}
                >
                  <Plus size={18} aria-hidden="true" />
                  <span>Log Trade</span>
                </button>
              </div>
            </div>
          );
        }

        if (cardId === 'invest-search') {
          return (
            <div key={cardId} className="tab-search-bar">
              <Search size={16} className="search-input-icon" aria-hidden="true" />
              <input
                id="input-invest-search"
                type="search"
                className="field-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tickers, holdings, actions, or notes..."
                aria-label="Search investments and trade ledger"
              />
            </div>
          );
        }

        if (cardId === 'invest-list') {
          if (subView === 'holdings') {
            return portfolio.holdings.length === 0 ? (
              <div key={cardId} className="card empty-state-card">
                <TrendingUp size={28} className="text-muted" aria-hidden="true" />
                <h2 className="empty-state-title">No open equity positions</h2>
                <p className="empty-state-desc">
                  Log a BUY trade using EXCHANGE:TICKER format (e.g. NYSE:VOO or SGX:D05), or import your IBKR, Moomoo, Syfe, Endowus, or StashAway CSV.
                </p>
                <div className="inv-toolbar-actions" style={{ justifyContent: 'center' }}>
                  <button
                    type="button"
                    id="btn-empty-import-ibkr"
                    className="btn btn-secondary"
                    aria-label="Import Broker or Interactive Brokers CSV"
                    onClick={() => setIbkrModalOpen(true)}
                  >
                    <Upload size={16} aria-hidden="true" />
                    <span>Import Broker / IBKR CSV</span>
                  </button>
                  <button
                    type="button"
                    id="btn-empty-add-investment"
                    className="btn btn-primary"
                    aria-label="Log your first trade"
                    onClick={() => openAddModal()}
                  >
                    <Plus size={18} aria-hidden="true" />
                    <span>Log Trade</span>
                  </button>
                </div>
              </div>
            ) : filteredHoldings.length === 0 ? (
              <div key={cardId} className="card empty-state-card">
                <Search size={24} className="text-muted" aria-hidden="true" />
                <h2 className="empty-state-title">No matching holdings</h2>
                <p className="empty-state-desc">
                  No open holdings match "{searchQuery.trim()}".
                </p>
              </div>
            ) : (
              <div key={cardId} className="card holdings-card" role="list" aria-label="Portfolio holdings">
                {filteredHoldings.map((holding) => {
                  const sanitizedTicker = holding.exchangeTicker.replace(
                    /[^a-zA-Z0-9_-]/g,
                    '-',
                  );
                  const { exchange, symbol } = splitTicker(holding.exchangeTicker);
                  const rowPos = holding.dayChangePct >= 0;

                  return (
                    <button
                      key={holding.exchangeTicker}
                      type="button"
                      id={`holding-row-${sanitizedTicker}`}
                      className="holding-row"
                      aria-label={`Inspect ${holding.exchangeTicker} ${holding.name}`}
                      onClick={() => setSelectedTicker(holding.exchangeTicker)}
                    >
                      <div className="holding-left">
                        <div className="holding-ticker-line">
                          <span className="holding-symbol">{symbol}</span>
                          {exchange ? (
                            <span className="exchange-tag">{exchange}</span>
                          ) : null}
                        </div>
                        <div className="holding-name">{holding.name}</div>
                        <div className="holding-sub">
                          <span className="tabular-num">
                            {formatShares(holding.shares)} sh
                          </span>{' '}
                          • Avg{' '}
                          <span className="tabular-num stealth-value">
                            {formatCurrency(holding.avgCostNative, holding.currency)}
                          </span>
                        </div>
                      </div>

                      <div className="holding-spark" aria-hidden="true">
                        <Sparkline
                          data={holding.sparkline30d}
                          positive={rowPos}
                          width={72}
                          height={28}
                          id={`row-${sanitizedTicker}`}
                        />
                      </div>

                      <div className="holding-right">
                        <div className="holding-price">
                          <span className="tabular-num stealth-value">
                            {formatCurrency(holding.livePriceNative, holding.currency)}
                          </span>
                        </div>
                        <span
                          className={
                            rowPos
                              ? 'holding-change-pill is-pos tabular-num'
                              : 'holding-change-pill is-neg tabular-num'
                          }
                        >
                          {rowPos ? '+' : ''}
                          {holding.dayChangePct.toFixed(2)}%
                        </span>
                        <div className="holding-sgd-sub">
                          <span className="tabular-num stealth-value">
                            {formatCurrency(holding.marketValueSgd, 'SGD')}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          }

          return sortedLedger.length === 0 ? (
            <div key={cardId} className="card empty-state-card">
              <TrendingUp size={28} className="text-muted" aria-hidden="true" />
              <h2 className="empty-state-title">No investment trades recorded</h2>
              <p className="empty-state-desc">
                Every BUY, SELL, and DIVIDEND entry syncs directly to the Investment_Txns tab.
              </p>
            </div>
          ) : filteredLedger.length === 0 ? (
            <div key={cardId} className="card empty-state-card">
              <Search size={24} className="text-muted" aria-hidden="true" />
              <h2 className="empty-state-title">No matching trades</h2>
              <p className="empty-state-desc">
                No investment trades match "{searchQuery.trim()}".
              </p>
            </div>
          ) : (
            <div key={cardId} className="ledger-list">
              {filteredLedger.map((txn) => {
                const actionPillClass =
                  txn.action === 'BUY'
                    ? 'pill pill-pos'
                    : txn.action === 'SELL'
                      ? 'pill pill-neg'
                      : 'pill pill-warn';
                const totalNative =
                  txn.action === 'DIVIDEND'
                    ? txn.shares > 1
                      ? txn.shares * txn.pricePerShare
                      : txn.pricePerShare
                    : txn.shares * txn.pricePerShare;

                return (
                  <article key={txn.id} className="card ledger-card">
                    <div className="ledger-top">
                      <div className="ledger-title-group">
                        <span className={actionPillClass}>{txn.action}</span>
                        <span className="ledger-ticker">{txn.exchangeTicker}</span>
                        <span className="ledger-date mono-num">{txn.date}</span>
                      </div>
                      <div className="ledger-amount-col">
                        <span className="tabular-num stealth-value">
                          {formatCurrency(totalNative, txn.currency)}
                        </span>
                      </div>
                    </div>

                    <div className="ledger-details">
                      <span>
                        {txn.action === 'DIVIDEND' ? (
                          <>
                            Dividend payout (
                            <span className="tabular-num stealth-value">
                              {formatCurrency(txn.pricePerShare, txn.currency)}
                            </span>
                            )
                          </>
                        ) : (
                          <>
                            <span className="tabular-num">
                              {formatShares(txn.shares)}
                            </span>{' '}
                            sh ×{' '}
                            <span className="tabular-num stealth-value">
                              {formatCurrency(txn.pricePerShare, txn.currency)}
                            </span>
                          </>
                        )}
                        {txn.fee > 0 ? (
                          <>
                            {' '}
                            • Fee{' '}
                            <span className="tabular-num stealth-value">
                              {formatCurrency(txn.fee, txn.currency)}
                            </span>
                          </>
                        ) : null}
                      </span>
                      <span className="pill pill-neutral">{txn.currency}</span>
                    </div>

                    {txn.note ? (
                      <p className="recurring-note">{txn.note}</p>
                    ) : null}

                    <div className="ledger-actions">
                      <button
                        type="button"
                        id={`btn-edit-inv-${txn.id}`}
                        className="icon-btn"
                        aria-label={`Edit ${txn.action} ${txn.exchangeTicker} on ${txn.date}`}
                        title="Edit trade"
                        onClick={() => openEditModal(txn)}
                      >
                        <Pencil size={18} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        id={`btn-del-inv-${txn.id}`}
                        className="icon-btn text-neg"
                        aria-label={`Delete ${txn.action} ${txn.exchangeTicker} on ${txn.date}`}
                        title="Delete trade"
                        onClick={() => {
                          deleteInvestmentTxn(txn.id);
                          pushToast(
                            'info',
                            `Deleted ${txn.action} ${txn.exchangeTicker}.`,
                          );
                        }}
                      >
                        <Trash2 size={18} aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          );
        }

        return null;
      })}

      <TickerDetailModal
        priceHistory={data.priceHistory}
        holding={selectedHolding}
        transactions={data.investmentTxns}
        theme={resolvedTheme}
        onClose={() => setSelectedTicker(null)}
        onQuickLogTrade={(ticker, currency) => {
          setSelectedTicker(null);
          openAddModal(ticker, currency);
        }}
      />

      {modalOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setModalOpen(false);
            }
          }}
        >
          <div
            id="modal-investment"
            className="modal-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-investment-title"
          >
            <div className="modal-header">
              <h2 id="modal-investment-title" className="modal-title">
                {editingId ? 'Edit Investment Trade' : 'Log Investment Trade'}
              </h2>
              <button
                type="button"
                id="btn-close-investment-modal"
                className="icon-btn"
                aria-label="Close investment trade modal"
                onClick={() => setModalOpen(false)}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <form className="form-stack" onSubmit={handleSubmit}>
              <div className="form-row-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="select-inv-action">
                    Action
                  </label>
                  <select
                    id="select-inv-action"
                    className="field-select"
                    aria-label="Investment transaction action"
                    value={form.action}
                    onChange={(e) => {
                      const nextAction = e.target.value as InvestmentAction;
                      setForm((prev) => ({
                        ...prev,
                        action: nextAction,
                        shares:
                          nextAction === 'DIVIDEND' && prev.shares === ''
                            ? '0'
                            : prev.shares,
                      }));
                    }}
                  >
                    <option value="BUY">BUY</option>
                    <option value="SELL">SELL</option>
                    <option value="DIVIDEND">DIVIDEND</option>
                  </select>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="input-inv-date">
                    Date
                  </label>
                  <input
                    id="input-inv-date"
                    className="field-input mono-num"
                    type="date"
                    aria-label="Trade date"
                    value={form.date}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, date: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="input-inv-ticker">
                  Exchange:Ticker
                </label>
                <input
                  id="input-inv-ticker"
                  className="field-input mono-num"
                  type="text"
                  placeholder="NASDAQ:NVDA or SGX:D05"
                  aria-label="Exchange and ticker symbol"
                  value={form.exchangeTicker}
                  onChange={(e) => handleTickerChange(e.target.value)}
                />
                <div className="field-hint">
                  Required by <code className="mono-num">GOOGLEFINANCE</code>:
                  always include the exchange prefix (e.g.{' '}
                  <code className="mono-num">EXCHANGE:TICKER</code>).
                </div>
                {form.exchangeTicker.trim().length > 0 &&
                !tickerValidation.valid ? (
                  <div className="field-error">{tickerValidation.error}</div>
                ) : null}

                <div className="ticker-chips-row">
                  {EXAMPLE_TICKERS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      id={`btn-chip-ticker-${chip.replace(':', '-')}`}
                      className="ticker-chip mono-num"
                      aria-label={`Use example ticker ${chip}`}
                      onClick={() => handleTickerChange(chip)}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-row-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="input-inv-shares">
                    {form.action === 'DIVIDEND'
                      ? 'Shares (0 for total payout)'
                      : 'Shares'}
                  </label>
                  <input
                    id="input-inv-shares"
                    className="field-input tabular-num"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    placeholder={form.action === 'DIVIDEND' ? '0' : '10'}
                    aria-label="Number of shares"
                    value={form.shares}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, shares: e.target.value }))
                    }
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="input-inv-price">
                    {form.action === 'DIVIDEND'
                      ? 'Dividend Amount'
                      : 'Price Per Share'}
                  </label>
                  <input
                    id="input-inv-price"
                    className="field-input tabular-num"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    placeholder="0.00"
                    aria-label={
                      form.action === 'DIVIDEND'
                        ? 'Dividend amount'
                        : 'Price per share'
                    }
                    value={form.pricePerShare}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        pricePerShare: e.target.value,
                      }))
                    }
                  />
                </div>
              </div>

              <div className="form-row-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="input-inv-fee">
                    Fee
                  </label>
                  <input
                    id="input-inv-fee"
                    className="field-input tabular-num"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    placeholder="0.00"
                    aria-label="Brokerage fee"
                    value={form.fee}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, fee: e.target.value }))
                    }
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="select-inv-currency">
                    Currency
                  </label>
                  <select
                    id="select-inv-currency"
                    className="field-select"
                    aria-label="Trade currency"
                    value={form.currency}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        currency: e.target.value as CurrencyCode,
                      }))
                    }
                  >
                    <option value="USD">USD ($)</option>
                    <option value="SGD">SGD (S$)</option>
                    <option value="GBP">GBP (£)</option>
                    <option value="HKD">HKD (HK$)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="CNH">CNH (CN¥)</option>
                  </select>
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="input-inv-note">
                  Note (optional)
                </label>
                <input
                  id="input-inv-note"
                  className="field-input"
                  type="text"
                  placeholder="e.g. Monthly ETF DCA tranche"
                  aria-label="Investment trade note"
                  value={form.note}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, note: e.target.value }))
                  }
                />
              </div>

              {formError ? (
                <div className="field-error" role="alert">
                  {formError}
                </div>
              ) : null}

              <div className="modal-actions">
                <button
                  type="button"
                  id="btn-cancel-investment"
                  className="btn btn-secondary"
                  aria-label="Cancel investment trade"
                  onClick={() => setModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  id="btn-save-investment"
                  className="btn btn-primary"
                  aria-label="Save investment trade"
                >
                  {editingId ? 'Save Changes' : 'Save Trade'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {ibkrModalOpen ? (
        <Suspense fallback={null}>
          <IbkrImportModal
            isOpen={ibkrModalOpen}
            onClose={() => setIbkrModalOpen(false)}
          />
        </Suspense>
      ) : null}
    </section>
  );
}

export default InvestmentsTab;
