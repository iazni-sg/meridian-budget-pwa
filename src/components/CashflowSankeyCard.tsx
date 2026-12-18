import { useMemo } from 'react';
import { buildCashflowSankeyData } from '../services/cashflowInsights';
import type { MonthlySummary } from '../types/finance';
import { formatCurrency } from '../utils/calculations';
import '../styles/budget.css';

export interface CashflowSankeyCardProps {
  monthlySummary: MonthlySummary;
}

const VIEW_W = 640;
const VIEW_H = 260;
const NODE_W = 16;
const LEFT_X = 40;
const MID_X = 300;
const RIGHT_X = VIEW_W - 40 - NODE_W;
const PAD_Y = 24;

export function CashflowSankeyCard({ monthlySummary }: CashflowSankeyCardProps) {
  const sankey = useMemo(
    () => buildCashflowSankeyData(monthlySummary),
    [monthlySummary],
  );

  if (!sankey.hasIncome) {
    return (
      <section
        id="card-overview-sankey"
        className="card sankey-card"
        aria-label="Cashflow Sankey"
      >
        <div className="sankey-header">
          <h3 className="card-title">Cashflow Sankey</h3>
        </div>
        <p className="sankey-empty">No income recorded for this month.</p>
      </section>
    );
  }

  const usableHeight = VIEW_H - PAD_Y * 2;
  const midY = PAD_Y + usableHeight / 2;

  const bands = sankey.bands.map((band, index) => {
    const share = Math.max(0, Math.min(1, band.shareOfIncome));
    const height = share * usableHeight;
    const slot = usableHeight / Math.max(1, sankey.bands.length);
    const y = PAD_Y + slot * index + (slot - height) / 2;
    return { ...band, height, y, tone: index };
  });

  const remainingShare = Math.min(
    1,
    Math.max(0, Math.abs(sankey.remainingSgd) / sankey.totalIncomeSgd),
  );
  const remainingHeight = remainingShare * usableHeight;

  return (
    <section
      id="card-overview-sankey"
      className="card sankey-card"
      aria-label="Cashflow Sankey"
    >
      <div className="sankey-header">
        <h3 className="card-title">Cashflow Sankey</h3>
        <span className="sankey-subtitle">{monthlySummary.yearMonth}</span>
      </div>

      <svg
        className="sankey-svg"
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        role="img"
        aria-label="Income flowing into Needs, Wants, Savings and Remaining"
        preserveAspectRatio="xMidYMid meet"
      >
        <rect
          className="sankey-node sankey-node-income"
          x={LEFT_X}
          y={PAD_Y}
          width={NODE_W}
          height={usableHeight}
          rx={3}
        />

        {bands.map((band) => {
          const ribbonTop = band.y;
          const ribbonBottom = band.y + band.height;
          const path = [
            `M ${LEFT_X + NODE_W} ${PAD_Y}`,
            `C ${MID_X - 120} ${PAD_Y}, ${MID_X - 120} ${ribbonTop}, ${MID_X} ${ribbonTop}`,
            `L ${MID_X} ${ribbonBottom}`,
            `C ${MID_X - 120} ${ribbonBottom}, ${MID_X - 120} ${PAD_Y + usableHeight}, ${LEFT_X + NODE_W} ${PAD_Y + usableHeight}`,
            'Z',
          ].join(' ');
          return (
            <path
              key={band.bucket}
              data-sankey-band={band.bucket}
              className={`sankey-ribbon sankey-ribbon-${band.tone}`}
              d={path}
            />
          );
        })}

        <rect
          className="sankey-node sankey-node-total"
          x={MID_X}
          y={PAD_Y}
          width={NODE_W}
          height={usableHeight}
          rx={3}
        />

        {bands.map((band) => (
          <g key={`${band.bucket}-node`}>
            <rect
              className={`sankey-node sankey-node-${band.tone}`}
              x={RIGHT_X}
              y={band.y}
              width={NODE_W}
              height={band.height}
              rx={3}
            />
            <text className="sankey-label" x={RIGHT_X + NODE_W + 8} y={band.y + band.height / 2 + 4}>
              {band.label}
            </text>
          </g>
        ))}

        <rect
          className={`sankey-node ${sankey.remainingIsOverspend ? 'sankey-node-over' : 'sankey-node-remaining'}`}
          data-sankey-overspend={sankey.remainingIsOverspend ? 'true' : 'false'}
          x={RIGHT_X}
          y={midY}
          width={NODE_W}
          height={Math.max(2, remainingHeight)}
          rx={3}
        />
      </svg>

      <div id="sankey-focus-readout" className="sankey-readout">
        <span className="stealth-value">
          Income {formatCurrency(sankey.totalIncomeSgd)}
        </span>
        <span
          className={`stealth-value sankey-remaining ${sankey.remainingIsOverspend ? 'text-neg' : 'text-pos'}`}
        >
          {sankey.remainingIsOverspend ? 'Overspent by ' : 'Remaining '}
          {formatCurrency(Math.abs(sankey.remainingSgd))}
        </span>
      </div>
    </section>
  );
}
