import { lazy, Suspense, useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  FileSpreadsheet,
  Plus,
  Settings2,
} from 'lucide-react';
import { unsanitizeDisplay } from '../security/sanitize';
import {
  computeAssetClassAllocation,
  computeCurrencyAllocation,
  computeRealizedGainSgd,
  computeTodayDrivers,
} from '../services/portfolioInsights';
import {
  formatAccountKindLabel,
  isLiquidCashAccountKind,
  isRetirementAccountKind,
  resolveAccountBalanceSgd,
  resolveLiveFxRates,
} from '../services/singaporeWealth';
import { resolveAnchorEndDate } from '../services/portfolioPerformance';
import {
  buildInvestmentXirrCashflows,
  computeXirr,
  formatXirrDisplay,
} from '../services/xirr';
import { useFinance } from '../store/financeStore';
import type { CurrencyCode, Holding } from '../types/finance';
import { formatCurrency } from '../utils/calculations';
import { AccountsModal } from './AccountsModal';
import { BrandMonogramBadge } from './BrandMonogramBadge';
import { DividendCalendarCard } from './DividendCalendarCard';
import { InvestmentsTab } from './InvestmentsTab';
import { InsuranceProtectionCard } from './InsuranceProtectionCard';
import { PerformanceChart } from './PerformanceChart';
import { SgPlanningFireCard } from './SgPlanningFireCard';
import { SingaporeWealthCard } from './SingaporeWealthCard';
import { TickerDetailModal } from './TickerDetailModal';
import '../styles/revamp.css';

const IbkrImportModal = lazy(() => import('./IbkrImportModal'));

type AccountsSubTab = 'portfolio' | 'wallets' | 'trades';

export function AccountsInvestTab() {
  const {
    data,
    mode,
    signedIn,
    bridgeConnected,
    activeSheet,
    resolvedTheme,
    portfolio,
    monthlySummary,
    netWorth,
    stealthMode,
    toggleStealthMode,
    customBenchmarks,
    addCustomBenchmark,
    removeCustomBenchmark,
    insurancePolicies,
    setInsurancePolicies,
    syncPriceHistoryToSheet,
    backfillPriceHistoryWithApi,
  } = useFinance();

  const [subTab, setSubTab] = useState<AccountsSubTab>('portfolio');
  const [selectedHolding, setSelectedHolding] = useState<Holding | null>(null);
  const [accountsModalOpen, setAccountsModalOpen] = useState(false);
  const [ibkrOpen, setIbkrOpen] = useState(false);

  const fxRates = useMemo(() => resolveLiveFxRates(data.priceHistory), [data.priceHistory]);

  const drivers = useMemo(
    () => computeTodayDrivers(portfolio.holdings),
    [portfolio.holdings],
  );

  const assetAlloc = useMemo(
    () => computeAssetClassAllocation(portfolio.holdings, data.accounts),
    [portfolio.holdings, data.accounts],
  );

  const currencyAlloc = useMemo(
    () => computeCurrencyAllocation(portfolio.holdings, data.accounts),
    [portfolio.holdings, data.accounts],
  );

  const realizedGainSgd = useMemo(
    () => computeRealizedGainSgd(data.investmentTxns, fxRates.rates),
    [data.investmentTxns, fxRates],
  );

  const portfolioXirr = useMemo(() => {
    const endDate = resolveAnchorEndDate(data.investmentTxns, data.priceHistory);
    const flows = buildInvestmentXirrCashflows({
      txns: data.investmentTxns,
      terminalValue: portfolio.totalValueSgd,
      endDate,
      currency: 'SGD',
      priceHistory: data.priceHistory,
      holdings: portfolio.holdings,
    });
    return computeXirr(flows);
  }, [
    data.investmentTxns,
    data.priceHistory,
    portfolio.totalValueSgd,
    portfolio.holdings,
  ]);

  const liquidAccounts = useMemo(
    () => data.accounts.filter((a) => isLiquidCashAccountKind(a.kind)),
    [data.accounts],
  );
  const debtAccounts = useMemo(
    () => data.accounts.filter((a) => a.kind === 'Debt' || a.kind === 'CreditCard'),
    [data.accounts],
  );
  const retirementAccounts = useMemo(
    () => data.accounts.filter((a) => isRetirementAccountKind(a.kind)),
    [data.accounts],
  );

  const cashHoldingsSgd = useMemo(
    () =>
      liquidAccounts.reduce(
        (sum, a) => sum + resolveAccountBalanceSgd(a, fxRates.rates),
        0,
      ),
    [liquidAccounts, fxRates],
  );

  const totalDayImpact = useMemo(
    () => portfolio.holdings.reduce((sum, h) => sum + h.dayChangeSgd, 0),
    [portfolio.holdings],
  );
  const dayPct =
    portfolio.totalValueSgd > 0
      ? (totalDayImpact / Math.max(1, portfolio.totalValueSgd - totalDayImpact)) * 100
      : 0;
  const totalPortfolioWealth = portfolio.totalValueSgd + cashHoldingsSgd;

  const isLiveConnected = Boolean(
    mode === 'live' && activeSheet && (signedIn || bridgeConnected),
  );

  return (
    <div className="tab-stack">
      <div className="revamp-subtabs" role="tablist" aria-label="Accounts and portfolio sections">
        <button
          id="btn-accounts-subtab-portfolio"
          type="button"
          role="tab"
          aria-selected={subTab === 'portfolio'}
          className={`revamp-subtab-btn${subTab === 'portfolio' ? ' is-active' : ''}`}
          onClick={() => setSubTab('portfolio')}
        >
          Portfolio
        </button>
        <button
          id="btn-accounts-subtab-wallets"
          type="button"
          role="tab"
          aria-selected={subTab === 'wallets'}
          className={`revamp-subtab-btn${subTab === 'wallets' ? ' is-active' : ''}`}
          onClick={() => setSubTab('wallets')}
        >
          Accounts &amp; CPF
        </button>
        <button
          id="btn-accounts-subtab-trades"
          type="button"
          role="tab"
          aria-selected={subTab === 'trades'}
          className={`revamp-subtab-btn${subTab === 'trades' ? ' is-active' : ''}`}
          onClick={() => setSubTab('trades')}
        >
          Trades
        </button>
      </div>

      {subTab === 'portfolio' ? (
        <>
          {/* Yahoo Finance Hero Card */}
          <section className="card yf-hero-card" aria-label="Total portfolio wealth">
            <div className="yf-hero-eyebrow">
              <span>Total Portfolio Wealth</span>
              <button
                type="button"
                className="icon-btn"
                style={{ minWidth: 32, minHeight: 32 }}
                onClick={toggleStealthMode}
                aria-label="Toggle privacy blur"
              >
                {stealthMode ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
              </button>
            </div>
            <div className="yf-hero-value tabular-num stealth-value">
              {formatCurrency(totalPortfolioWealth, 'SGD')}
            </div>

            <div className="yf-kpi-grid">
              <div>
                <div className="yf-kpi-label">Day Change</div>
                <div className={`yf-kpi-val tabular-num stealth-value ${totalDayImpact >= 0 ? 'text-pos' : 'text-neg'}`}>
                  {totalDayImpact >= 0 ? '+' : ''}
                  {formatCurrency(totalDayImpact, 'SGD')} ({dayPct >= 0 ? '+' : ''}
                  {dayPct.toFixed(2)}%)
                </div>
              </div>
              <div>
                <div className="yf-kpi-label">Net Worth (Incl. CPF)</div>
                <div className="yf-kpi-val tabular-num stealth-value">
                  {formatCurrency(netWorth.netWorthSgd, 'SGD')}
                </div>
              </div>
              <div>
                <div className="yf-kpi-label">Unrealized G/L</div>
                <div className={`yf-kpi-val tabular-num stealth-value ${portfolio.totalGainSgd >= 0 ? 'text-pos' : 'text-neg'}`}>
                  {portfolio.totalGainSgd >= 0 ? '+' : ''}
                  {formatCurrency(portfolio.totalGainSgd, 'SGD')} ({portfolio.totalGainPct >= 0 ? '+' : ''}
                  {portfolio.totalGainPct.toFixed(2)}%)
                </div>
              </div>
              <div>
                <div className="yf-kpi-label">Realized G/L</div>
                <div className={`yf-kpi-val tabular-num stealth-value ${realizedGainSgd >= 0 ? 'text-pos' : 'text-neg'}`}>
                  {realizedGainSgd >= 0 ? '+' : ''}
                  {formatCurrency(realizedGainSgd, 'SGD')}
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                paddingTop: 8,
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              <span
                className="yf-kpi-label"
                title="Extended Internal Rate of Return (annualized, since inception, SGD, >=90 days)"
              >
                Annualized Return (XIRR)
              </span>
              <span
                id="kpi-portfolio-xirr"
                className={`yf-kpi-val tabular-num ${
                  portfolioXirr.status === 'ok' && portfolioXirr.ratePct !== null
                    ? portfolioXirr.ratePct >= 0
                      ? 'text-pos'
                      : 'text-neg'
                    : 'text-muted'
                }`}
                style={{ marginTop: 0 }}
              >
                {formatXirrDisplay(portfolioXirr)}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 6 }}>
              <span className="text-muted" style={{ fontSize: '0.78rem' }}>
                Cash Holdings: <strong className="tabular-num stealth-value">{formatCurrency(cashHoldingsSgd, 'SGD')}</strong>
              </span>
              <button
                type="button"
                id="btn-open-ibkr-from-portfolio"
                className="btn btn-secondary btn-compact"
                onClick={() => setIbkrOpen(true)}
              >
                <FileSpreadsheet size={14} aria-hidden="true" /> IBKR
              </button>
            </div>
          </section>

          {/* Performance & Benchmarks Chart */}
          <PerformanceChart
            txns={data.investmentTxns}
            holdings={portfolio.holdings}
            priceHistory={data.priceHistory}
            idPrefix="portfolio"
            onSyncPriceHistory={syncPriceHistoryToSheet}
            onBackfillApi={backfillPriceHistoryWithApi}
            isLiveConnected={isLiveConnected}
            theme={resolvedTheme}
            customBenchmarks={customBenchmarks}
            onAddCustomBenchmark={addCustomBenchmark}
            onRemoveCustomBenchmark={removeCustomBenchmark}
          />

          {/* Yahoo Finance "What's Driving It Today" */}
          {drivers.length > 0 ? (
            <section className="card yf-hero-card" aria-label="What is driving portfolio today">
              <div className="ov-card-title">What&apos;s Driving It Today</div>
              <div className="yf-driver-chips">
                {drivers.slice(0, 5).map((d) => (
                  <div key={d.exchangeTicker} className="yf-driver-chip">
                    <span className="yf-driver-ticker">{d.exchangeTicker.split(':').pop()}</span>
                    <span className={`yf-driver-val tabular-num stealth-value ${d.dayChangeSgd >= 0 ? 'text-pos' : 'text-neg'}`}>
                      {d.dayChangeSgd >= 0 ? '+' : ''}
                      {formatCurrency(d.dayChangeSgd, 'SGD')}
                    </span>
                  </div>
                ))}
              </div>
              <div className="yf-impact-bar" aria-hidden="true">
                {drivers.slice(0, 6).map((d) => (
                  <span
                    key={d.exchangeTicker}
                    style={{
                      flex: `${Math.max(4, d.impactSharePct)} 1 0`,
                      backgroundColor: d.dayChangeSgd >= 0 ? 'var(--accent-emerald)' : 'var(--accent-coral)',
                    }}
                  />
                ))}
              </div>

              <div className="feed-day-rows">
                {drivers.map((d) => {
                  const fullHolding = portfolio.holdings.find(
                    (h) => h.exchangeTicker === d.exchangeTicker,
                  );
                  return (
                    <button
                      key={d.exchangeTicker}
                      type="button"
                      className="wallet-row"
                      style={{ width: '100%', textAlign: 'left' }}
                      onClick={() => {
                        if (fullHolding) setSelectedHolding(fullHolding);
                      }}
                    >
                      <BrandMonogramBadge label={d.name || d.exchangeTicker} size={34} />
                      <div className="wallet-row-main">
                        <div className="wallet-row-name">{d.exchangeTicker}</div>
                        <div className="wallet-row-sub">
                          {d.weightPct.toFixed(0)}% exp. · {unsanitizeDisplay(d.name)}
                        </div>
                      </div>
                      <div className="wallet-row-amt tabular-num stealth-value">
                        <div>{formatCurrency(d.livePriceNative, d.currency as CurrencyCode)}</div>
                        <div className={`wallet-row-sub ${d.dayChangePct >= 0 ? 'text-pos' : 'text-neg'}`}>
                          {d.dayChangePct >= 0 ? '+' : ''}
                          {d.dayChangePct.toFixed(2)}%
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          {/* Dividend Payouts Calendar */}
          <DividendCalendarCard
            investmentTxns={data.investmentTxns}
            holdings={portfolio.holdings}
            priceHistory={data.priceHistory}
          />

          {/* Asset Class Allocation */}
          {assetAlloc.length > 0 ? (
            <section className="card yf-hero-card" aria-label="Asset allocation">
              <div className="ov-card-title">Asset Allocation</div>
              <div className="yf-stacked-bar">
                {assetAlloc.map((seg) => (
                  <span key={seg.key} style={{ width: `${seg.pct}%`, backgroundColor: seg.color }} />
                ))}
              </div>
              {assetAlloc.map((seg) => (
                <div key={seg.key} className="yf-legend-row">
                  <span className="yf-legend-left">
                    <span className="yf-legend-dot" style={{ backgroundColor: seg.color }} />
                    <span>{seg.label}</span>
                  </span>
                  <span className="tabular-num stealth-value">
                    {formatCurrency(seg.valueSgd, 'SGD')} ({seg.pct.toFixed(1)}%)
                  </span>
                </div>
              ))}
            </section>
          ) : null}

          {/* Currency Exposure */}
          {currencyAlloc.length > 0 ? (
            <section className="card yf-hero-card" aria-label="Currency exposure">
              <div className="ov-card-title">Currency Exposure</div>
              <div className="yf-stacked-bar">
                {currencyAlloc.map((seg) => (
                  <span key={seg.currency} style={{ width: `${seg.pct}%`, backgroundColor: seg.color }} />
                ))}
              </div>
              {currencyAlloc.map((seg) => (
                <div key={seg.currency} className="yf-legend-row">
                  <span className="yf-legend-left">
                    <span className="yf-legend-dot" style={{ backgroundColor: seg.color }} />
                    <span>{seg.currency}</span>
                  </span>
                  <span className="tabular-num stealth-value">
                    {formatCurrency(seg.valueSgd, 'SGD')} ({seg.pct.toFixed(1)}%)
                  </span>
                </div>
              ))}
            </section>
          ) : null}
        </>
      ) : null}

      {subTab === 'wallets' ? (
        <>
          <section className="card yf-hero-card">
            <div className="ov-card-head">
              <div>
                <div className="ov-card-sub">Liquid + CPF &amp; SRS Net Worth</div>
                <div className="yf-hero-value tabular-num stealth-value">
                  {formatCurrency(netWorth.netWorthSgd, 'SGD')}
                </div>
              </div>
              <button
                id="btn-manage-accounts"
                type="button"
                className="btn btn-primary btn-compact"
                onClick={() => setAccountsModalOpen(true)}
              >
                <Plus size={14} aria-hidden="true" /> Manage
              </button>
            </div>
          </section>

          <section className="card wallet-group-card">
            <div className="ov-card-head">
              <span className="ov-card-title">Cash &amp; Savings</span>
              <span className="text-pos tabular-num stealth-value" style={{ fontWeight: 700, fontSize: '0.84rem' }}>
                {formatCurrency(cashHoldingsSgd, 'SGD')}
              </span>
            </div>
            {liquidAccounts.map((acc) => {
              const sgd = resolveAccountBalanceSgd(acc, fxRates.rates);
              const isFx = acc.currency && acc.currency !== 'SGD' && acc.nativeBalance !== undefined;
              return (
                <div key={acc.id} className="wallet-row">
                  <BrandMonogramBadge label={acc.institution || acc.name} size={36} />
                  <div className="wallet-row-main">
                    <div className="wallet-row-name account-item-name">{unsanitizeDisplay(acc.name)}</div>
                    <div className="wallet-row-sub">
                      {formatAccountKindLabel(acc.kind)}
                      {acc.institution ? ` · ${unsanitizeDisplay(acc.institution)}` : ''}
                      {acc.owner ? ` · ${unsanitizeDisplay(acc.owner)}` : ''}
                    </div>
                  </div>
                  <div className="wallet-row-amt tabular-num stealth-value">
                    <div>{formatCurrency(sgd, 'SGD')}</div>
                    {isFx ? (
                      <div className="wallet-row-sub">
                        {formatCurrency(acc.nativeBalance ?? 0, acc.currency!)}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </section>

          {debtAccounts.length > 0 ? (
            <section className="card wallet-group-card">
              <div className="ov-card-head">
                <span className="ov-card-title">Credit Cards &amp; Debt</span>
                <span className="text-neg tabular-num stealth-value" style={{ fontWeight: 700, fontSize: '0.84rem' }}>
                  -{formatCurrency(netWorth.liabilitiesSgd, 'SGD')}
                </span>
              </div>
              {debtAccounts.map((acc) => (
                <div key={acc.id} className="wallet-row">
                  <BrandMonogramBadge label={acc.institution || acc.name} size={36} />
                  <div className="wallet-row-main">
                    <div className="wallet-row-name account-item-name">{unsanitizeDisplay(acc.name)}</div>
                    <div className="wallet-row-sub">{formatAccountKindLabel(acc.kind)}</div>
                  </div>
                  <div className="wallet-row-amt text-neg tabular-num stealth-value">
                    -{formatCurrency(resolveAccountBalanceSgd(acc, fxRates.rates), 'SGD')}
                  </div>
                </div>
              ))}
            </section>
          ) : null}

          {retirementAccounts.length > 0 ? (
            <section className="card wallet-group-card">
              <div className="ov-card-title">CPF &amp; SRS Accounts</div>
              {retirementAccounts.map((acc) => (
                <div key={acc.id} className="wallet-row">
                  <BrandMonogramBadge label={acc.name || acc.kind} size={36} />
                  <div className="wallet-row-main">
                    <div className="wallet-row-name account-item-name">{unsanitizeDisplay(acc.name)}</div>
                    <div className="wallet-row-sub">{formatAccountKindLabel(acc.kind)}</div>
                  </div>
                  <div className="wallet-row-amt tabular-num stealth-value" style={{ color: 'var(--accent-violet)' }}>
                    {formatCurrency(resolveAccountBalanceSgd(acc, fxRates.rates), 'SGD')}
                  </div>
                </div>
              ))}
            </section>
          ) : null}

          <SingaporeWealthCard accounts={data.accounts} />

          <InsuranceProtectionCard
            policies={insurancePolicies}
            onSavePolicies={setInsurancePolicies}
          />

          <SgPlanningFireCard
            accounts={data.accounts}
            policies={insurancePolicies}
            monthlySummary={monthlySummary}
            netWorth={netWorth}
          />

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setAccountsModalOpen(true)}
          >
            <Settings2 size={15} aria-hidden="true" /> Edit or Add Accounts
          </button>
        </>
      ) : null}

      {subTab === 'trades' ? <InvestmentsTab /> : null}

      <AccountsModal
        isOpen={accountsModalOpen}
        onClose={() => setAccountsModalOpen(false)}
      />

      {ibkrOpen ? (
        <Suspense fallback={null}>
          <IbkrImportModal
            isOpen={ibkrOpen}
            onClose={() => setIbkrOpen(false)}
          />
        </Suspense>
      ) : null}

      <TickerDetailModal
        holding={selectedHolding}
        transactions={data.investmentTxns}
        priceHistory={data.priceHistory}
        theme={resolvedTheme}
        onClose={() => setSelectedHolding(null)}
        onQuickLogTrade={() => {
          setSelectedHolding(null);
          setSubTab('trades');
        }}
      />
    </div>
  );
}

export default AccountsInvestTab;
