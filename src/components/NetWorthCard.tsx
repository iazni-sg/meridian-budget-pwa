import { SlidersHorizontal } from 'lucide-react';
import {
  computeNetWorthDeltas,
  computeNetWorthSegments,
} from '../services/netWorthHistory';
import { useFinance } from '../store/financeStore';
import type { NetWorthSummary } from '../types/finance';
import { formatCurrency } from '../utils/calculations';
import '../styles/budget.css';

export interface NetWorthCardProps {
  onManageAccounts: () => void;
  netWorthOverride?: NetWorthSummary;
  accountCountOverride?: number;
}

function getLocalIsoToday(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function NetWorthCard({
  onManageAccounts,
  netWorthOverride,
  accountCountOverride,
}: NetWorthCardProps) {
  const { netWorth: storeNetWorth, data, mode } = useFinance();
  const netWorth = netWorthOverride ?? storeNetWorth;
  const accountCount = accountCountOverride ?? data.accounts.length;
  const retirementSgd = Math.max(0, netWorth.retirementSgd ?? 0);
  const hasRetirement = retirementSgd > 0;
  const liquidNetWorthSgd =
    netWorth.liquidNetWorthSgd ??
    netWorth.cashAndSavingsSgd + netWorth.investmentsSgd - netWorth.liabilitiesSgd;

  const accountCountLabel =
    accountCount === 1
      ? '1 linked account'
      : `${accountCount} linked accounts`;

  const referenceDate = mode === 'demo' ? '2026-12-12' : getLocalIsoToday();
  const deltas = computeNetWorthDeltas(
    netWorth.netWorthSgd,
    netWorthOverride ? undefined : data.netWorthLog,
    referenceDate,
  );
  const segments = computeNetWorthSegments(netWorth);

  return (
    <section className="card networth-card" aria-label="Net Worth Summary">
      <div className="networth-top">
        <div className="networth-label-group">
          <h2 className="section-heading">Net Worth</h2>
          <span className="networth-subcaption">
            {accountCountLabel}
            {hasRetirement ? (
              <>
                {' · '}
                <span className="stealth-value tabular-num">
                  Liquid {formatCurrency(liquidNetWorthSgd)}
                </span>
              </>
            ) : null}
          </span>
        </div>

        <button
          id="btn-manage-accounts"
          type="button"
          className="btn btn-secondary btn-compact"
          onClick={onManageAccounts}
          aria-label="Manage cash, savings, CPF/SRS, and liability accounts"
        >
          <SlidersHorizontal size={14} aria-hidden="true" />
          <span>Manage Accounts</span>
        </button>
      </div>

      <div className="networth-hero-wrap">
        <span className="tabular-num stealth-value networth-hero-amount">
          {formatCurrency(netWorth.netWorthSgd)}
        </span>
      </div>

      {!netWorthOverride ? (
        <div className="networth-deltas" aria-label="Net worth change over time">
          {deltas.lastMonthDeltaSgd !== null ? (
            <span
              id="nw-delta-mom"
              className={`nw-delta-chip tabular-num ${
                deltas.lastMonthDeltaSgd >= 0 ? 'is-pos' : 'is-neg'
              }`}
            >
              <span className="stealth-value">
                {formatCurrency(deltas.lastMonthDeltaSgd, 'SGD', { signed: true })}
              </span>
              <span> last month</span>
            </span>
          ) : null}

          {deltas.ytdDeltaSgd !== null ? (
            <span
              id="nw-delta-ytd"
              className={`nw-delta-chip tabular-num ${
                deltas.ytdDeltaSgd >= 0 ? 'is-pos' : 'is-neg'
              }`}
            >
              <span className="stealth-value">
                {formatCurrency(deltas.ytdDeltaSgd, 'SGD', { signed: true })}
              </span>
              <span> YTD</span>
            </span>
          ) : null}

          {deltas.lastMonthDeltaSgd === null && deltas.ytdDeltaSgd === null ? (
            <span className="networth-subcaption">
              Checkpoints build automatically as balances update
            </span>
          ) : null}
        </div>
      ) : null}

      {segments.totalPoolSgd > 0 ? (
        <div className="networth-alloc-wrap">
          <div
            className="networth-alloc-bar"
            role="img"
            aria-label={`Allocation: Cash ${segments.cashPct.toFixed(0)}%, Investments ${segments.investmentsPct.toFixed(0)}%${hasRetirement ? `, CPF/SRS ${segments.retirementPct.toFixed(0)}%` : ''}, Liabilities ${segments.liabilitiesPct.toFixed(0)}%`}
          >
            {segments.cashPct > 0 ? (
              <div
                className="nw-seg nw-seg-cash"
                style={{ width: `${segments.cashPct.toFixed(2)}%` }}
              />
            ) : null}
            {segments.investmentsPct > 0 ? (
              <div
                className="nw-seg nw-seg-invest"
                style={{ width: `${segments.investmentsPct.toFixed(2)}%` }}
              />
            ) : null}
            {hasRetirement && segments.retirementPct > 0 ? (
              <div
                className="nw-seg nw-seg-cpf"
                style={{ width: `${segments.retirementPct.toFixed(2)}%` }}
              />
            ) : null}
            {segments.liabilitiesPct > 0 ? (
              <div
                className="nw-seg nw-seg-debt"
                style={{ width: `${segments.liabilitiesPct.toFixed(2)}%` }}
              />
            ) : null}
          </div>

          <div className="networth-alloc-legend">
            <span className="nw-legend-item tabular-num">
              <span className="nw-legend-dot nw-seg-cash" aria-hidden="true" />
              Cash {Math.round(segments.cashPct)}%
            </span>
            <span className="nw-legend-item tabular-num">
              <span className="nw-legend-dot nw-seg-invest" aria-hidden="true" />
              Invest {Math.round(segments.investmentsPct)}%
            </span>
            {hasRetirement ? (
              <span className="nw-legend-item tabular-num">
                <span className="nw-legend-dot nw-seg-cpf" aria-hidden="true" />
                CPF/SRS {Math.round(segments.retirementPct)}%
              </span>
            ) : null}
            {segments.liabilitiesPct > 0.4 ? (
              <span className="nw-legend-item tabular-num">
                <span className="nw-legend-dot nw-seg-debt" aria-hidden="true" />
                Debt {Math.round(segments.liabilitiesPct)}%
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      <div
        className={`networth-breakdown${hasRetirement ? ' has-retirement' : ''}`}
      >
        <div className="networth-metric">
          <span className="networth-metric-label">Cash &amp; Savings</span>
          <span className="tabular-num stealth-value networth-metric-value">
            {formatCurrency(netWorth.cashAndSavingsSgd)}
          </span>
        </div>

        <div className="networth-metric">
          <span className="networth-metric-label">Investments</span>
          <span className="tabular-num stealth-value networth-metric-value">
            {formatCurrency(netWorth.investmentsSgd)}
          </span>
        </div>

        {hasRetirement ? (
          <div className="networth-metric">
            <span className="networth-metric-label">CPF / SRS</span>
            <span className="tabular-num stealth-value networth-metric-value">
              {formatCurrency(retirementSgd)}
            </span>
          </div>
        ) : null}

        <div className="networth-metric">
          <span className="networth-metric-label">Liabilities</span>
          <span
            className={`tabular-num stealth-value networth-metric-value${
              netWorth.liabilitiesSgd > 0 ? ' text-neg' : ''
            }`}
          >
            {netWorth.liabilitiesSgd > 0
              ? formatCurrency(-netWorth.liabilitiesSgd)
              : formatCurrency(0)}
          </span>
        </div>
      </div>
    </section>
  );
}

export default NetWorthCard;
