import type { ComponentType } from 'react';
import {
  Home,
  Plus,
  ReceiptText,
  ShieldCheck,
  Target,
  Wallet,
} from 'lucide-react';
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
  home: {
    id: 'nav-home',
    tab: 'home',
    label: 'Home',
    ariaLabel: 'Home dashboard tab',
    Icon: Home,
  },
  accounts: {
    id: 'nav-accounts',
    tab: 'accounts',
    label: 'Accounts',
    ariaLabel: 'Accounts and investments tab',
    Icon: Wallet,
  },
  overview: {
    id: 'nav-overview',
    tab: 'overview',
    label: 'Activity',
    ariaLabel: 'Activity transactions tab',
    Icon: ReceiptText,
  },
  budgets: {
    id: 'nav-budgets',
    tab: 'budgets',
    label: 'Budgets',
    ariaLabel: 'Budgets, goals and recurring tab',
    Icon: Target,
  },
  vault: {
    id: 'nav-vault',
    tab: 'vault',
    label: 'Vault',
    ariaLabel: 'Vault and settings tab',
    Icon: ShieldCheck,
  },
};

export interface BottomNavProps {
  onOpenQuickAdd?: () => void;
}

export function BottomNav({ onOpenQuickAdd }: BottomNavProps) {
  const { activeTab, setActiveTab, userLayoutConfig } = useFinance();

  return (
    <div className="bottom-dock">
      <nav className="bottom-nav is-floating-pill" aria-label="Primary navigation">
        {userLayoutConfig.tabOrder.map((tabKey) => {
          const item = NAV_ITEM_BY_TAB[tabKey];
          if (!item) return null;
          const { id, tab, label, ariaLabel, Icon } = item;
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
                <Icon size={20} aria-hidden />
              </span>
              <span className="bottom-nav-label">{label}</span>
            </button>
          );
        })}
      </nav>

      {onOpenQuickAdd ? (
        <button
          id="fab-quick-add"
          type="button"
          className="dock-add-fab"
          onClick={onOpenQuickAdd}
          aria-label="Quick add transaction"
          title="Quick add transaction"
        >
          <Plus size={24} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

export default BottomNav;
