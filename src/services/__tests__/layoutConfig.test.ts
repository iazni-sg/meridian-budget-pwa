import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TAB_ORDER,
  TAB_CARD_DEFINITIONS,
  TAB_DISPLAY_LABELS,
  createDefaultLayoutConfig,
  sanitizeLayoutConfig,
} from '../layoutConfig';

describe('layoutConfig — Track U2 Home/Activity 5-tab navigation & legacy migration', () => {
  it('keeps internal NavTab keys stable while labelling Tab 3 as Activity', () => {
    expect(DEFAULT_TAB_ORDER).toEqual([
      'home',
      'accounts',
      'overview',
      'budgets',
      'vault',
    ]);
    expect(TAB_DISPLAY_LABELS.home).toBe('Home');
    expect(TAB_DISPLAY_LABELS.accounts).toBe('Accounts');
    expect(TAB_DISPLAY_LABELS.overview).toBe('Activity');
    expect(TAB_DISPLAY_LABELS.budgets).toBe('Budgets');
    expect(TAB_DISPLAY_LABELS.vault).toBe('Vault');
  });

  it('migrates legacy v1/v2 saved tab IDs transparently and preserves valid Track U2 card ordering', () => {
    const migrated = sanitizeLayoutConfig({
      tabOrder: ['activity', 'investments', 'overview', 'recurring', 'sheets'],
      heroTab: 'activity',
      cardOrder: {
        home: ['home-recent-activity', 'home-net-worth'],
        overview: ['activity-feed', 'activity-summary'],
      },
      hiddenCards: {
        home: ['home-insights'],
        overview: ['activity-scheduled'],
      },
    });

    expect(migrated.tabOrder).toEqual([
      'home',
      'accounts',
      'overview',
      'budgets',
      'vault',
    ]);
    expect(migrated.heroTab).toBe('home');
    expect(migrated.cardOrder.home.slice(0, 2)).toEqual([
      'home-recent-activity',
      'home-net-worth',
    ]);
    expect(migrated.hiddenCards.home).toEqual(['home-insights']);
    expect(migrated.cardOrder.overview.slice(0, 2)).toEqual([
      'activity-feed',
      'activity-summary',
    ]);
    expect(migrated.hiddenCards.overview).toEqual(['activity-scheduled']);
  });

  it('deduplicates and fills missing tabs safely on invalid config', () => {
    const migrated = sanitizeLayoutConfig({
      tabOrder: ['activity', 'home', 'bogus'],
      heroTab: 'sheets',
    });

    expect(migrated.tabOrder).toEqual([
      'home',
      'accounts',
      'overview',
      'budgets',
      'vault',
    ]);
    expect(migrated.heroTab).toBe('vault');
  });
});

describe('layoutConfig Track U2 card registration invariants', () => {
  it('registers the 5 Home dashboard cards and 3 Activity cards in locked default order', () => {
    const cfg = createDefaultLayoutConfig();

    expect(cfg.cardOrder.home).toEqual([
      'home-safe-to-spend',
      'home-expenses-cashflow',
      'home-net-worth',
      'home-insights',
      'home-recent-activity',
    ]);
    expect(cfg.cardOrder.overview).toEqual([
      'activity-summary',
      'activity-scheduled',
      'activity-feed',
    ]);
    expect(cfg.cardOrder.budgets).toContain('budgets-recurring');
    expect(cfg.hiddenCards.home).toEqual([]);
    expect(cfg.hiddenCards.overview).toEqual([]);
  });

  it('safely upgrades legacy pre-U2 card IDs to the new defaults without crashing', () => {
    const base = createDefaultLayoutConfig();
    const legacy = {
      ...base,
      cardOrder: {
        ...base.cardOrder,
        home: ['home-hero', 'home-scheduled', 'home-feed'],
        overview: [
          'overview-summary',
          'overview-allocation',
          'overview-categories',
          'overview-sankey',
          'overview-pace',
        ],
      },
      hiddenCards: {
        ...base.hiddenCards,
        overview: ['overview-pace'],
      },
    };

    const out = sanitizeLayoutConfig(JSON.parse(JSON.stringify(legacy)));

    expect(out.cardOrder.home).toEqual([
      'home-safe-to-spend',
      'home-expenses-cashflow',
      'home-net-worth',
      'home-insights',
      'home-recent-activity',
    ]);
    expect(out.cardOrder.overview).toEqual([
      'activity-summary',
      'activity-scheduled',
      'activity-feed',
    ]);
    expect(out.hiddenCards.overview).toEqual([]);
  });

  it('never allows hiding every card on a tab', () => {
    const cfg = createDefaultLayoutConfig();
    const allHomeIds = TAB_CARD_DEFINITIONS.home.map((c) => c.id);
    const allActivityIds = TAB_CARD_DEFINITIONS.overview.map((c) => c.id);

    const out = sanitizeLayoutConfig({
      ...cfg,
      hiddenCards: {
        ...cfg.hiddenCards,
        home: allHomeIds,
        overview: allActivityIds,
      },
    });

    expect(out.hiddenCards.home.length).toBeLessThan(allHomeIds.length);
    expect(out.hiddenCards.overview.length).toBeLessThan(allActivityIds.length);
  });
});
