import { SlidersHorizontal } from 'lucide-react';
import { useFinance } from '../store/financeStore';
import { formatCurrency } from '../utils/calculations';
import '../styles/budget.css';

export interface NetWorthCardProps {
  onManageAccounts: () => void;
}

export function NetWorthCard({ onManageAccounts }: NetWorthCardProps) {
  const { netWorth, data } = useFinance();

  const accountCountLabel =
    data.accounts.length === 1
      ? '1 linked account'
      : `${data.accounts.length} linked accounts`;

  return (
    <section className="card networth-card" aria-label="Net Worth Summary">
      <div className="networth-top">
        <div className="networth-label-group">
          <h2 className="section-heading">Net Worth</h2>
          <span className="networth-subcaption">{accountCountLabel}</span>
        </div>

        <button
          id="btn-manage-accounts"
          type="button"
          className="btn btn-secondary btn-compact"
          onClick={onManageAccounts}
          aria-label="Manage cash, savings, and liability accounts"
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

      <div className="networth-breakdown">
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
