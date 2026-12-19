import { useMemo, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { computeDividendInsights } from '../services/dividendInsights';
import type { Holding, InvestmentTxn, PriceHistoryMap } from '../types/finance';
import { formatCurrency } from '../utils/calculations';
import '../styles/wealth.css';

export interface DividendCalendarCardProps {
  investmentTxns: ReadonlyArray<InvestmentTxn>;
  holdings: ReadonlyArray<Holding>;
  priceHistory?: PriceHistoryMap;
  asOfDate?: string;
}

export function DividendCalendarCard({
  investmentTxns,
  holdings,
  priceHistory,
  asOfDate,
}: DividendCalendarCardProps) {
  const [selectedYearOverride, setSelectedYearOverride] = useState<number | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);

  const insights = useMemo(
    () =>
      computeDividendInsights({
        investmentTxns,
        holdings,
        priceHistory,
        year: selectedYearOverride ?? undefined,
        asOfDate,
      }),
    [investmentTxns, holdings, priceHistory, selectedYearOverride, asOfDate],
  );

  const activeMonthCell =
    selectedMonth !== null ? insights.months[selectedMonth - 1] ?? null : null;

  return (
    <section
      id="card-dividend-calendar"
      className="card div-cal-card"
      aria-label="Dividend calendar and yield on cost"
    >
      <div className="sg-wealth-header">
        <div>
          <h2 className="section-heading" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <CalendarDays size={16} aria-hidden="true" />
            <span>Dividend Calendar &amp; YoC</span>
          </h2>
          <p className="field-hint" style={{ marginTop: 2 }}>
            Net payouts converted to SGD from Investment_Txns.
          </p>
        </div>

        <select
          id="select-dividend-year"
          className="field-select div-year-select"
          aria-label="Dividend calendar year"
          value={insights.selectedYear}
          onChange={(e) => {
            setSelectedYearOverride(Number(e.target.value));
            setSelectedMonth(null);
          }}
        >
          {insights.availableYears.map((yr) => (
            <option key={yr} value={yr}>
              {yr}
            </option>
          ))}
        </select>
      </div>

      <div className="sg-estimate-row tabular-num">
        <span>
          {insights.selectedYear} Total:{' '}
          <strong id="div-annual-total" className="text-pos stealth-value">
            {formatCurrency(insights.annualTotalSgd)}
          </strong>
        </span>
        <span>
          TTM:{' '}
          <strong className="stealth-value">
            {formatCurrency(insights.ttmTotalSgd)}
          </strong>
        </span>
        <span>
          Avg/mo:{' '}
          <strong className="stealth-value">
            {formatCurrency(insights.monthlyAvgSgd)}
          </strong>
        </span>
      </div>

      <div className="dividend-heatmap-grid" role="group" aria-label="Monthly dividend heatmap">
        {insights.months.map((cell) => {
          const isSelected = selectedMonth === cell.month;
          return (
            <button
              key={cell.month}
              id={`btn-div-month-${cell.month}`}
              type="button"
              className={`dividend-cell lvl-${cell.intensity}${isSelected ? ' is-selected' : ''}`}
              aria-pressed={isSelected}
              onClick={() =>
                setSelectedMonth((prev) => (prev === cell.month ? null : cell.month))
              }
            >
              <span className="dividend-cell-month">{cell.shortLabel}</span>
              <span className="dividend-cell-amt tabular-num stealth-value">
                {cell.amountSgd > 0
                  ? formatCurrency(cell.amountSgd, 'SGD', { compact: true, decimals: 0 })
                  : '—'}
              </span>
            </button>
          );
        })}
      </div>

      {activeMonthCell ? (
        <div id="dividend-month-detail" className="sg-subpanel">
          <div className="sg-wealth-header">
            <strong className="sg-subpanel-title">
              {activeMonthCell.shortLabel} {insights.selectedYear} Payouts
            </strong>
            <span className="pill pill-pos tabular-num stealth-value">
              {formatCurrency(activeMonthCell.amountSgd)}
            </span>
          </div>
          {activeMonthCell.payouts.length === 0 ? (
            <p className="field-hint">No dividends recorded in {activeMonthCell.shortLabel}.</p>
          ) : (
            <div className="div-payout-list">
              {activeMonthCell.payouts.map((p) => (
                <div key={p.id} className="div-holding-row">
                  <div style={{ minWidth: 0 }}>
                    <div className="div-holding-ticker">{p.exchangeTicker}</div>
                    <div className="field-hint">{p.date}{p.note ? ` · ${p.note}` : ''}</div>
                  </div>
                  <span className="tabular-num stealth-value text-pos" style={{ fontWeight: 600 }}>
                    {formatCurrency(p.amountSgd)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {insights.byHolding.length > 0 ? (
        <div className="div-holding-list" aria-label="Yield on cost by holding">
          <div className="sg-subpanel-title" style={{ marginBottom: 4 }}>
            Yield-on-Cost ({insights.selectedYear})
          </div>
          {insights.byHolding.map((row) => (
            <div key={row.exchangeTicker} className="div-holding-row">
              <div style={{ minWidth: 0 }}>
                <div className="div-holding-ticker">{row.exchangeTicker}</div>
                <div className="field-hint" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {row.name}
                </div>
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div className="tabular-num stealth-value" style={{ fontWeight: 600, fontSize: '0.875rem' }}>
                  {formatCurrency(row.annualDividendsSgd)}
                </div>
                <div className="field-hint tabular-num">
                  YoC {row.yieldOnCostPct.toFixed(2)}% · Yield {row.currentYieldPct.toFixed(2)}%
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="field-hint">
          Log <strong>DIVIDEND</strong> entries under Ledger or import IBKR statements to populate Yield-on-Cost.
        </p>
      )}
    </section>
  );
}

export default DividendCalendarCard;
