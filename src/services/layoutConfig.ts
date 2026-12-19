import type { NavTab, UserLayoutConfig } from '../types/finance';

export interface CardDefinition {
  id: string;
  label: string;
}

export const ALL_NAV_TABS: ReadonlyArray<NavTab> = [
  'home',
  'accounts',
  'overview',
  'budgets',
  'vault',
];

export const DEFAULT_TAB_ORDER: NavTab[] = [
  'home',
  'accounts',
  'overview',
  'budgets',
  'vault',
];

export const TAB_DISPLAY_LABELS: Record<NavTab, string> = {
  home: 'Home',
  accounts: 'Accounts',
  overview: 'Overview',
  budgets: 'Budgets',
  vault: 'Vault',
};

export const TAB_CARD_DEFINITIONS: Record<
  NavTab,
  ReadonlyArray<CardDefinition>
> = {
  home: [
    { id: 'home-hero', label: 'Cashflow Hero & 6-Month Bars' },
    { id: 'home-scheduled', label: 'Upcoming Scheduled Bills' },
    { id: 'home-feed', label: 'Grouped Transactions Feed' },
  ],
  accounts: [
    { id: 'accounts-hero', label: 'Total Portfolio Wealth & KPIs' },
    { id: 'accounts-chart', label: 'Performance & Benchmarks Chart' },
    { id: 'accounts-drivers', label: "What's Driving It Today" },
    { id: 'accounts-dividends', label: 'Dividend Payouts & YoC' },
    { id: 'accounts-allocation', label: 'Asset & Currency Allocation' },
    { id: 'accounts-wallets', label: 'Wallets, CPF & SRS' },
  ],
  overview: [
    { id: 'overview-summary', label: 'Expenses Donut & Cashflow' },
    { id: 'overview-allocation', label: 'Safe-to-Spend & Pace' },
    { id: 'overview-categories', label: 'Income Trend & Categories' },
    { id: 'overview-sankey', label: 'Cashflow Sankey' },
    { id: 'overview-pace', label: 'Spending Pace & Age of Money' },
  ],
  budgets: [
    { id: 'budgets-allocation', label: '50/30/20 & Flex Envelopes' },
    { id: 'budgets-goals', label: 'Goals, Sinking Funds & Debt' },
    { id: 'budgets-recurring', label: 'Recurring & 30/60/90-Day Calendar' },
  ],
  vault: [
    { id: 'vault-google', label: '1. Google Connection & Auth' },
    { id: 'vault-sheet', label: '2. Paste & Switch Sheet' },
    { id: 'vault-drive', label: 'Google Drive Statement Folder' },
    { id: 'vault-doctor', label: '3. Sheet Doctor & Recovery' },
    { id: 'vault-snapshots', label: '4. Snapshots & Portability' },
    { id: 'vault-security', label: '5. OWASP Security & PIN Lock' },
    { id: 'vault-display', label: '6. Display, Theme & Layout' },
  ],
};

function createDefaultCardOrder(): Record<NavTab, string[]> {
  return {
    home: TAB_CARD_DEFINITIONS.home.map((c) => c.id),
    accounts: TAB_CARD_DEFINITIONS.accounts.map((c) => c.id),
    overview: TAB_CARD_DEFINITIONS.overview.map((c) => c.id),
    budgets: TAB_CARD_DEFINITIONS.budgets.map((c) => c.id),
    vault: TAB_CARD_DEFINITIONS.vault.map((c) => c.id),
  };
}

export function createDefaultLayoutConfig(): UserLayoutConfig {
  return {
    tabOrder: [...DEFAULT_TAB_ORDER],
    heroTab: 'home',
    cardOrder: createDefaultCardOrder(),
    hiddenCards: {
      home: [],
      accounts: [],
      overview: [],
      budgets: [],
      vault: [],
    },
  };
}

export const DEFAULT_LAYOUT_CONFIG: UserLayoutConfig = createDefaultLayoutConfig();

export function normalizeTabId(raw: unknown): NavTab | null {
  switch (raw) {
    case 'home':
    case 'activity':
      return 'home';
    case 'accounts':
    case 'investments':
      return 'accounts';
    case 'overview':
      return 'overview';
    case 'budgets':
    case 'recurring':
      return 'budgets';
    case 'vault':
    case 'sheets':
      return 'vault';
    default:
      return null;
  }
}

export function sanitizeLayoutConfig(raw: unknown): UserLayoutConfig {
  const defaults = createDefaultLayoutConfig();
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  const record = raw as Partial<UserLayoutConfig> & {
    cardOrder?: Record<string, unknown>;
    hiddenCards?: Record<string, unknown>;
  };

  // Sanitize 5-tab order (preserving legacy v1/v2 ID migrations)
  const seenTabs = new Set<NavTab>();
  const rawTabs = Array.isArray(record.tabOrder) ? record.tabOrder : [];
  const nextTabOrder: NavTab[] = [];
  for (const item of rawTabs) {
    const tab = normalizeTabId(item);
    if (tab && !seenTabs.has(tab)) {
      seenTabs.add(tab);
      nextTabOrder.push(tab);
    }
  }
  for (const fallback of DEFAULT_TAB_ORDER) {
    if (!seenTabs.has(fallback)) {
      seenTabs.add(fallback);
      nextTabOrder.push(fallback);
    }
  }

  const explicitHero = normalizeTabId(record.heroTab);
  const heroTab = explicitHero ?? nextTabOrder[0] ?? 'home';

  const cardOrder = createDefaultCardOrder();
  const hiddenCards: Record<NavTab, string[]> = {
    home: [],
    accounts: [],
    overview: [],
    budgets: [],
    vault: [],
  };

  for (const tab of ALL_NAV_TABS) {
    const validIds = TAB_CARD_DEFINITIONS[tab].map((c) => c.id);
    const validSet = new Set(validIds);

    const candidateOrder =
      record.cardOrder && Array.isArray(record.cardOrder[tab])
        ? (record.cardOrder[tab] as unknown[])
        : [];
    const seenCards = new Set<string>();
    const ordered: string[] = [];
    for (const id of candidateOrder) {
      if (typeof id === 'string' && validSet.has(id) && !seenCards.has(id)) {
        seenCards.add(id);
        ordered.push(id);
      }
    }
    for (const id of validIds) {
      if (!seenCards.has(id)) {
        seenCards.add(id);
        ordered.push(id);
      }
    }
    cardOrder[tab] = ordered;

    const candidateHidden =
      record.hiddenCards && Array.isArray(record.hiddenCards[tab])
        ? (record.hiddenCards[tab] as unknown[])
        : [];
    const hiddenSet = new Set<string>();
    for (const id of candidateHidden) {
      if (typeof id === 'string' && validSet.has(id)) {
        hiddenSet.add(id);
      }
    }
    if (hiddenSet.size >= validIds.length && validIds.length > 0) {
      hiddenSet.delete(ordered[0] ?? validIds[0]);
    }
    hiddenCards[tab] = Array.from(hiddenSet);
  }

  return {
    tabOrder: nextTabOrder,
    heroTab,
    cardOrder,
    hiddenCards,
  };
}

export function parseLayoutConfigJson(raw: string): UserLayoutConfig | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    return sanitizeLayoutConfig(parsed);
  } catch {
    return null;
  }
}

export function serializeLayoutConfig(config: UserLayoutConfig): string {
  return JSON.stringify(sanitizeLayoutConfig(config));
}

export function moveArrayItem<T>(list: ReadonlyArray<T>, fromIndex: number, toIndex: number): T[] {
  const copy = list.slice();
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= copy.length ||
    toIndex >= copy.length ||
    fromIndex === toIndex
  ) {
    return copy;
  }
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}

export function getOrderedVisibleCards(
  config: UserLayoutConfig,
  tab: NavTab,
): string[] {
  const hidden = new Set(config.hiddenCards[tab] ?? []);
  return (config.cardOrder[tab] ?? []).filter((id) => !hidden.has(id));
}

export function isCardVisible(
  config: UserLayoutConfig,
  tab: NavTab,
  cardId: string,
): boolean {
  return !(config.hiddenCards[tab] ?? []).includes(cardId);
}
