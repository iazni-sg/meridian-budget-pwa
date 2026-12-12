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

const NAV_ITEM_BY_TAB: Record<NavTab, NavItemConfig> = {
  overview: {
    id: 'nav-overview',
    tab: 'overview',
    label: 'Overview',
    ariaLabel: 'Overview tab',
    Icon: PieChart,
  },
  activity: {
    id: 'nav-activity',
    tab: 'activity',
    label: 'Activity',
    ariaLabel: 'Activity tab',
    Icon: ReceiptText,
  },
  recurring: {
    id: 'nav-recurring',
    tab: 'recurring',
    label: 'Recurring',
    ariaLabel: 'Recurring bills tab',
    Icon: Repeat,
  },
  investments: {
    id: 'nav-investments',
    tab: 'investments',
    label: 'Invest',
    ariaLabel: 'Investments tab',
    Icon: TrendingUp,
  },
  sheets: {
    id: 'nav-sheets',
    tab: 'sheets',
    label: 'Sheets',
    ariaLabel: 'Sheets vault tab',
    Icon: Sheet,
  },
};

export function BottomNav() {
  const { activeTab, setActiveTab, userLayoutConfig } = useFinance();

  return (
    <nav className="bottom-nav" aria-label="Primary navigation">
      {userLayoutConfig.tabOrder.map((tabKey, idx) => {
        const item = NAV_ITEM_BY_TAB[tabKey];
        if (!item) return null;
        const { id, tab, label, ariaLabel, Icon } = item;
        const isActive = activeTab === tab;
        const isHero = idx === 2;
        return (
          <button
            key={tab}
            id={id}
            type="button"
            className={`bottom-nav-btn${isActive ? ' is-active' : ''}${isHero ? ' is-hero' : ''}`}
            onClick={() => setActiveTab(tab)}
            aria-label={ariaLabel}
            aria-current={isActive ? 'page' : undefined}
          >
            <span className="bottom-nav-icon-wrap">
              <Icon size={isHero ? 22 : 19} aria-hidden />
            </span>
            <span className="bottom-nav-label">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}

export default BottomNav;
