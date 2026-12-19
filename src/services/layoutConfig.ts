import type { NavTab, UserLayoutConfig } from '../types/finance';

export interface CardDefinition {
  id: string;
  label: string;
}

export const ALL_NAV_TABS: ReadonlyArray<NavTab> = [
  'activity',
  'recurring',
  'overview',
  'investments',
  'sheets',
];

export const DEFAULT_TAB_ORDER: NavTab[] = [
  'activity',
  'recurring',
  'overview',
  'investments',
  'sheets',
];

export const TAB_DISPLAY_LABELS: Record<NavTab, string> = {
  overview: 'Overview',
  activity: 'Activity',
  recurring: 'Recurring',
  investments: 'Invest',
  sheets: 'Sheets',
};

export const TAB_CARD_DEFINITIONS: Record<
  NavTab,
  ReadonlyArray<CardDefinition>
> = {
  overview: [
    { id: 'overview-summary', label: 'Net Worth & Monthly Cashflow' },
    { id: 'overview-allocation', label: '50 / 30 / 20 Allocation' },
    { id: 'overview-categories', label: 'Category Caps & Search' },
    // Placed last on purpose: the sticky date/Quick-Add bar can only overlap
    // content scrolled past it, so a card inserted earlier pushes
    // #overview-safe-to-spend up under the bar at <=480px.
    { id: 'overview-sankey', label: 'Cashflow Sankey' },
    { id: 'overview-pace', label: 'Spending Pace & Age of Money' },
  ],
  activity: [
    { id: 'activity-filters', label: 'Search & Filters' },
    { id: 'activity-summary', label: 'Transactions Count & Net Flow' },
    { id: 'activity-ledger', label: 'Transactions List' },
  ],
  recurring: [
    { id: 'recurring-summary', label: 'Monthly Committed Summary' },
    { id: 'recurring-calendar', label: '30/60/90-Day Bill Calendar' },
    { id: 'recurring-search', label: 'Search Bar' },
    { id: 'recurring-list', label: 'Scheduled Payments' },
  ],
  investments: [
    { id: 'invest-hero', label: 'Portfolio Summary' },
    { id: 'invest-chart', label: 'Performance & Benchmarks Chart' },
    { id: 'invest-dividends', label: 'Dividend Calendar & Yield-on-Cost' },
    { id: 'invest-toolbar', label: 'Holdings & Ledger Switcher' },
    { id: 'invest-search', label: 'Search Bar' },
    { id: 'invest-list', label: 'Holdings & Trade Ledger' },
  ],
  sheets: [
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
    overview: TAB_CARD_DEFINITIONS.overview.map((c) => c.id),
    activity: TAB_CARD_DEFINITIONS.activity.map((c) => c.id),
    recurring: TAB_CARD_DEFINITIONS.recurring.map((c) => c.id),
    investments: TAB_CARD_DEFINITIONS.investments.map((c) => c.id),
    sheets: TAB_CARD_DEFINITIONS.sheets.map((c) => c.id),
  };
}

export function createDefaultLayoutConfig(): UserLayoutConfig {
  return {
    tabOrder: [...DEFAULT_TAB_ORDER],
    heroTab: 'overview',
    cardOrder: createDefaultCardOrder(),
    hiddenCards: {
      overview: [],
      activity: [],
      recurring: [],
      investments: [],
      sheets: [],
    },
  };
}

export const DEFAULT_LAYOUT_CONFIG: UserLayoutConfig = createDefaultLayoutConfig();

function normalizeTabId(raw: unknown): NavTab | null {
  if (
    raw === 'overview' ||
    raw === 'activity' ||
    raw === 'recurring' ||
    raw === 'investments' ||
    raw === 'sheets'
  ) {
    return raw;
  }
  return null;
}

export function sanitizeLayoutConfig(raw: unknown): UserLayoutConfig {
  const defaults = createDefaultLayoutConfig();
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  const record = raw as Partial<UserLayoutConfig>;

  // Sanitize 5-tab order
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

  // Centre button (slot index 2) serves as hero slot unless explicit valid tab given
  const explicitHero = normalizeTabId(record.heroTab);
  const heroTab = explicitHero ?? nextTabOrder[2] ?? 'overview';

  const cardOrder = createDefaultCardOrder();
  const hiddenCards: Record<NavTab, string[]> = {
    overview: [],
    activity: [],
    recurring: [],
    investments: [],
    sheets: [],
  };

  for (const tab of ALL_NAV_TABS) {
    const validIds = TAB_CARD_DEFINITIONS[tab].map((c) => c.id);
    const validSet = new Set(validIds);

    const candidateOrder =
      record.cardOrder && Array.isArray(record.cardOrder[tab])
        ? record.cardOrder[tab]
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
        ? record.hiddenCards[tab]
        : [];
    const hiddenSet = new Set<string>();
    for (const id of candidateHidden) {
      if (typeof id === 'string' && validSet.has(id)) {
        hiddenSet.add(id);
      }
    }
    // Never allow all cards on a tab to be hidden simultaneously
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
