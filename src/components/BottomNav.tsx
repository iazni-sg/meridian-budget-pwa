import type { ComponentType } from 'react';
import { PieChart, ReceiptText, Repeat, Sheet, TrendingUp } from 'lucide-react';
import { useFinance } from '../store/financeStore';
import type { NavTab } from '../types/finance';
import '../styles/budget.css';

interface NavItemConfig {
  id: string;
  tab: NavTab;
  label: string;
  ariaLabel: string;
  Icon: ComponentType<{ size?: number; 'aria-hidden'?: boolean }>;
}

const NAV_ITEMS: ReadonlyArray<NavItemConfig> = [
  {
    id: 'nav-overview',
    tab: 'overview',
    label: 'Overview',
    ariaLabel: 'Overview tab',
    Icon: PieChart,
  },
  {
    id: 'nav-activity',
    tab: 'activity',
    label: 'Activity',
    ariaLabel: 'Activity tab',
    Icon: ReceiptText,
  },
  {
    id: 'nav-recurring',
    tab: 'recurring',
    label: 'Recurring',
    ariaLabel: 'Recurring bills tab',
    Icon: Repeat,
  },
  {
    id: 'nav-investments',
    tab: 'investments',
    label: 'Invest',
    ariaLabel: 'Investments tab',
    Icon: TrendingUp,
  },
  {
    id: 'nav-sheets',
    tab: 'sheets',
    label: 'Sheets',
    ariaLabel: 'Sheets vault tab',
    Icon: Sheet,
  },
];

export function BottomNav() {
  const { activeTab, setActiveTab } = useFinance();

  return (
    <nav className="bottom-nav" aria-label="Primary navigation">
      {NAV_ITEMS.map(({ id, tab, label, ariaLabel, Icon }) => {
        const isActive = activeTab === tab;
        return (
          <button
            key={tab}
            id={id}
            type="button"
            className={`bottom-nav-btn${isActive ? ' is-active' : ''}`}
            onClick={() => setActiveTab(tab)}
            aria-label={ariaLabel}
            aria-current={isActive ? 'page' : undefined}
          >
            <span className="bottom-nav-icon-wrap">
              <Icon size={19} aria-hidden />
            </span>
            <span className="bottom-nav-label">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}

export default BottomNav;
