import { useMemo } from 'react';
import {
  computeAgeOfMoney,
  computeSpendingPaceSeries,
} from '../services/budgetModes';
import type { AccountItem, Transaction } from '../types/finance';
import { formatCurrency, formatMonthLabel } from '../utils/calculations';

export interface SpendingPaceCardProps {
  yearMonth: string;
  transactions: ReadonlyArray<Transaction>;
  accounts: ReadonlyArray<AccountItem>;
  monthlyBudgetLimitSgd: number;
  referenceDate?: string;
}

const SVG_W = 320;
const SVG_H = 128;
const PAD_L = 8;
const PAD_R = 8;
const PAD_T = 12;
const PAD_B = 22;

export function SpendingPaceCard({
  yearMonth,
  transactions,
  accounts,
  monthlyBudgetLimitSgd,
  referenceDate,
}: SpendingPaceCardProps) {
  const pace = useMemo(
    () =>
      computeSpendingPaceSeries({
        yearMonth,
        transactions,
        monthlyBudgetLimitSgd,
        referenceDate,
      }),
    [yearMonth, transactions, monthlyBudgetLimitSgd, referenceDate],
  );

  const ageOfMoney = useMemo(
    () => computeAgeOfMoney(transactions, accounts, referenceDate),
    [transactions, accounts, referenceDate],
  );

  const plotW = SVG_W - PAD_L - PAD_R;
  const plotH = SVG_H - PAD_T - PAD_B;
  const maxVal = Math.max(
    1,
    pace.monthlyBudgetLimitSgd,
    pace.spentToDateSgd,
    ...pace.points.map((p) => p.actualCumulativeSgd ?? 0),
  );

  const toX = (day: number): number => {
    const denom = Math.max(1, pace.daysInMonth - 1);
    return Number((PAD_L + ((day - 1) / denom) * plotW).toFixed(2));
  };
  const toY = (val: number): number => {
    const clamped = Math.max(0, Number.isFinite(val) ? val : 0);
    return Number((PAD_T + plotH - (clamped / maxVal) * plotH).toFixed(2));
  };

  const ceilingPolyline = pace.points
    .map((p) => `${toX(p.day)},${toY(p.ceilingSgd)}`)
    .join(' ');
  const actualPoints = pace.points.filter(
    (p): p is typeof p & { actualCumulativeSgd: number } =>
      p.actualCumulativeSgd !== null,
  );
  const actualPolyline = actualPoints
    .map((p) => `${toX(p.day)},${toY(p.actualCumulativeSgd)}`)
    .join(' ');
  const lastActual = actualPoints[actualPoints.length - 1] ?? null;

  return (
    <section
      id="card-overview-pace"
      className="card pace-card"
      aria-label="Spending Pace and Age of Money"
    >
      <div className="cashflow-header" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 className="section-heading" style={{ marginBottom: 2 }}>
            Spending Pace
          </h2>
          <span className="networth-subcaption">
            {formatMonthLabel(yearMonth)} cumulative expenses vs pro-rata cap
          </span>
        </div>
        <span
          id="age-of-money-pill"
          className={`pill ${
            ageOfMoney.hasEnoughHistory && (ageOfMoney.days ?? 0) >= 30
              ? 'pill-pos'
              : ageOfMoney.hasEnoughHistory
                ? 'pill-sky'
                : 'pill-neutral'
          }`}
        >
          {ageOfMoney.hasEnoughHistory && ageOfMoney.days !== null
            ? `Age of Money: ${ageOfMoney.days}d`
            : 'Age of Money: —'}
        </span>
      </div>

      <div className="cashflow-grid">
        <div className="cashflow-cell">
          <span className="cashflow-cell-label">Spent to Date</span>
          <span className="tabular-num stealth-value cashflow-cell-value">
            {formatCurrency(pace.spentToDateSgd)}
          </span>
        </div>
        <div className="cashflow-cell">
          <span className="cashflow-cell-label">Projected EOM</span>
          <span
            className={`tabular-num stealth-value cashflow-cell-value ${
              pace.monthlyBudgetLimitSgd > 0 &&
              pace.projectedEndOfMonthSgd > pace.monthlyBudgetLimitSgd
                ? 'text-neg'
                : 'text-pos'
            }`}
          >
            {formatCurrency(pace.projectedEndOfMonthSgd)}
          </span>
        </div>
        <div className="cashflow-cell">
          <span className="cashflow-cell-label">Monthly Cap</span>
          <span className="tabular-num stealth-value cashflow-cell-value text-sky">
            {formatCurrency(pace.monthlyBudgetLimitSgd)}
          </span>
        </div>
      </div>

      <svg
        id="spending-pace-svg"
        className="pace-svg"
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        role="img"
        aria-label="Daily cumulative spending pace versus linear budget ceiling"
      >
        <line
          x1={PAD_L}
          y1={PAD_T + plotH}
          x2={SVG_W - PAD_R}
          y2={PAD_T + plotH}
          stroke="var(--border-subtle)"
          strokeWidth="1"
        />
        <polyline
          className="pace-ceiling-line"
          points={ceilingPolyline}
        />
        {actualPolyline ? (
          <polyline
            className={`pace-actual-line${pace.onPace ? '' : ' is-over'}`}
            points={actualPolyline}
          />
        ) : null}
        {lastActual ? (
          <circle
            cx={toX(lastActual.day)}
            cy={toY(lastActual.actualCumulativeSgd)}
            r="3.5"
            fill={pace.onPace ? 'var(--accent-emerald)' : 'var(--accent-coral)'}
          />
        ) : null}
        <text
          x={PAD_L}
          y={SVG_H - 6}
          fontSize="9"
          fill="var(--text-muted)"
        >
          Day 1
        </text>
        <text
          x={SVG_W / 2}
          y={SVG_H - 6}
          fontSize="9"
          textAnchor="middle"
          fill="var(--text-muted)"
        >
          {pace.onPace ? 'On pace' : 'Above pace'}
        </text>
        <text
          x={SVG_W - PAD_R}
          y={SVG_H - 6}
          fontSize="9"
          textAnchor="end"
          fill="var(--text-muted)"
        >
          Day {pace.daysInMonth}
        </text>
      </svg>
    </section>
  );
}

export default SpendingPaceCard;
