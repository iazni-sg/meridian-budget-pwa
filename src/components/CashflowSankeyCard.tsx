import { useMemo, useState, type KeyboardEvent } from 'react';
import { buildCashflowSankeyData } from '../services/cashflowInsights';
import type { MonthlySummary } from '../types/finance';
import { formatCurrency } from '../utils/calculations';
import '../styles/wealth.css';

export interface CashflowSankeyCardProps {
  monthlySummary: MonthlySummary;
}

const VIEW_W = 640;
const VIEW_H = 260;
const NODE_W = 14;
const LEFT_X = 24;
const MID_X = 300;
// Leave room to the right of the nodes for the band labels, which otherwise get
// clipped at the card edge on a 390px viewport.
const LABEL_GUTTER = 150;
const RIGHT_X = VIEW_W - LABEL_GUTTER - NODE_W;
const PAD_Y = 24;

export function CashflowSankeyCard({ monthlySummary }: CashflowSankeyCardProps) {
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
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
          <h2 className="section-heading">Cashflow Sankey</h2>
        </div>
        <p className="sankey-empty">No income recorded for this month.</p>
      </section>
    );
  }

  const usableHeight = VIEW_H - PAD_Y * 2;

  // Row model: EVERY outflow gets its own row (three bands + a Remaining row),
  // so right-hand nodes never collide and each label sits beside its own node.
  const rows = [
    ...sankey.bands.map((band, index) => ({
      key: band.bucket,
      label: band.label,
      sgd: band.actualSgd,
      tone: index,
      isRemaining: false,
    })),
    {
      key: 'remaining',
      label: sankey.remainingIsOverspend ? 'Overspent' : 'Remaining',
      sgd: Math.abs(sankey.remainingSgd),
      tone: 3,
      isRemaining: true,
    },
  ];

  const rowGap = 10;
  const totalGap = rowGap * (rows.length - 1);
  const rowHeight = Math.max(20, (usableHeight - totalGap) / rows.length);
  const maxSgd = Math.max(1, ...rows.map((r) => r.sgd));

  // Ribbon thickness ENCODES actual spend: a Sankey whose bands are all equal
  // height shows nothing about where money went. Zero-spend rows draw a subtle
  // 2px hairline so empty buckets stay distinguishable from positive flows.
  const laidOut = rows.map((row, index) => {
    const rowY = PAD_Y + index * (rowHeight + rowGap);
    const share = Math.max(0, Math.min(1, row.sgd / maxSgd));
    const height = row.sgd > 0 ? Math.max(6, share * rowHeight) : 2;
    return {
      ...row,
      y: rowY + (rowHeight - height) / 2,
      height,
      share,
    };
  });

  const focusedRow = laidOut.find((row) => row.key === focusedKey) ?? null;
  const focusedPct =
    focusedRow && sankey.totalIncomeSgd > 0
      ? ((focusedRow.sgd / sankey.totalIncomeSgd) * 100).toFixed(1)
      : '0.0';

  const toggleFocus = (key: string) => {
    setFocusedKey((prev) => (prev === key ? null : key));
  };

  const handleRowKeyDown = (event: KeyboardEvent<SVGGElement>, key: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      toggleFocus(key);
    }
  };

  return (
    <section
      id="card-overview-sankey"
      className="card sankey-card"
      aria-label="Cashflow Sankey"
    >
      <div className="sankey-header">
        <h2 className="section-heading">Cashflow Sankey</h2>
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

        <path
          className="sankey-ribbon sankey-ribbon-total"
          data-sankey-flow="income-total"
          d={[
            `M ${LEFT_X + NODE_W} ${PAD_Y}`,
            `C ${MID_X - 120} ${PAD_Y}, ${MID_X - 120} ${PAD_Y}, ${MID_X} ${PAD_Y}`,
            `L ${MID_X} ${PAD_Y + usableHeight}`,
            `C ${MID_X - 120} ${PAD_Y + usableHeight}, ${MID_X - 120} ${PAD_Y + usableHeight}, ${LEFT_X + NODE_W} ${PAD_Y + usableHeight}`,
            'Z',
          ].join(' ')}
        />

        <rect
          className="sankey-node sankey-node-total"
          x={MID_X}
          y={PAD_Y}
          width={NODE_W}
          height={usableHeight}
          rx={3}
        />

        {laidOut.map((row) => {
          const sourceX = MID_X + NODE_W;
          const targetX = RIGHT_X;
          const path = [
            `M ${sourceX} ${row.y}`,
            `C ${sourceX + 60} ${row.y}, ${targetX - 60} ${row.y}, ${targetX} ${row.y}`,
            `L ${targetX} ${row.y + row.height}`,
            `C ${targetX - 60} ${row.y + row.height}, ${sourceX + 60} ${row.y + row.height}, ${sourceX} ${row.y + row.height}`,
            'Z',
          ].join(' ');
          const isOver = row.isRemaining && sankey.remainingIsOverspend;
          const isFocused = focusedKey === row.key;

          return (
            <g
              key={`row-${row.key}`}
              className={`sankey-row-group${isFocused ? ' is-focused' : ''}`}
              role="button"
              tabIndex={0}
              aria-pressed={isFocused}
              aria-label={`Inspect ${row.label}: ${formatCurrency(row.sgd)}`}
              onClick={() => toggleFocus(row.key)}
              onKeyDown={(e) => handleRowKeyDown(e, row.key)}
            >
              <path
                {...(row.isRemaining
                  ? {}
                  : {
                      'data-sankey-band': row.key,
                      'data-band-height': row.height.toFixed(2),
                    })}
                className={`sankey-ribbon sankey-ribbon-${row.tone}${
                  isOver ? ' is-over' : ''
                }`}
                d={path}
              />
              <rect
                className={`sankey-node sankey-node-${row.tone}${
                  isOver ? ' is-over' : ''
                }`}
                {...(row.isRemaining
                  ? { 'data-sankey-overspend': isOver ? 'true' : 'false' }
                  : {})}
                x={RIGHT_X}
                y={row.y}
                width={NODE_W}
                height={row.height}
                rx={3}
              />
              <text
                className={`sankey-label${row.isRemaining ? ' sankey-label-muted' : ''}`}
                x={RIGHT_X + NODE_W + 8}
                y={row.y + row.height / 2 - 1}
              >
                {row.label}
              </text>
              <text
                className="sankey-label-amount stealth-value"
                x={RIGHT_X + NODE_W + 8}
                y={row.y + row.height / 2 + 15}
              >
                {formatCurrency(row.sgd)}
              </text>
            </g>
          );
        })}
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
        {focusedRow ? (
          <span className="sankey-focused-detail stealth-value">
            {focusedRow.label}: {formatCurrency(focusedRow.sgd)} ({focusedPct}% of income)
          </span>
        ) : null}
      </div>
    </section>
  );
}
