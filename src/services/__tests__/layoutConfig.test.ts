import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TAB_ORDER,
  TAB_CARD_DEFINITIONS,
  TAB_DISPLAY_LABELS,
  createDefaultLayoutConfig,
  sanitizeLayoutConfig,
} from '../layoutConfig';

describe('layoutConfig — Track U1 5-tab navigation & legacy migration', () => {
  it('uses the Spendee + Yahoo Finance 5-tab order by default', () => {
    expect(DEFAULT_TAB_ORDER).toEqual([
      'home',
      'accounts',
      'overview',
      'budgets',
      'vault',
    ]);
    expect(TAB_DISPLAY_LABELS.home).toBe('Home');
    expect(TAB_DISPLAY_LABELS.accounts).toBe('Accounts');
    expect(TAB_DISPLAY_LABELS.overview).toBe('Overview');
    expect(TAB_DISPLAY_LABELS.budgets).toBe('Budgets');
    expect(TAB_DISPLAY_LABELS.vault).toBe('Vault');
  });

  it('migrates legacy v1/v2 saved tab IDs transparently without losing order', () => {
    const migrated = sanitizeLayoutConfig({
      tabOrder: ['activity', 'investments', 'overview', 'recurring', 'sheets'],
      heroTab: 'activity',
      cardOrder: {
        overview: ['overview-sankey', 'overview-summary'],
      },
      hiddenCards: {
        overview: ['overview-pace'],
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
    expect(migrated.cardOrder.overview[0]).toBe('overview-sankey');
    expect(migrated.hiddenCards.overview).toEqual(['overview-pace']);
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

describe('layoutConfig card registration invariants', () => {
  it('includes overview-sankey, overview-pace, and budgets-recurring in defaults', () => {
    const cfg = createDefaultLayoutConfig();

    expect(cfg.cardOrder.overview).toContain('overview-sankey');
    expect(cfg.cardOrder.overview).toContain('overview-pace');
    expect(cfg.cardOrder.budgets).toContain('budgets-recurring');
    expect(cfg.hiddenCards.overview).not.toContain('overview-sankey');
    expect(cfg.hiddenCards.budgets).not.toContain('budgets-recurring');
  });

  it('appends new cards to a persisted pre-existing layout without dropping order', () => {
    const base = createDefaultLayoutConfig();
    const legacy = {
      ...base,
      cardOrder: {
        ...base.cardOrder,
        overview: ['overview-summary', 'overview-allocation', 'overview-categories'],
      },
    };

    const out = sanitizeLayoutConfig(JSON.parse(JSON.stringify(legacy)));

    expect(out.cardOrder.overview).toContain('overview-sankey');
    expect(out.cardOrder.overview.slice(0, 3)).toEqual([
      'overview-summary',
      'overview-allocation',
      'overview-categories',
    ]);
  });

  it('keeps overview-sankey and overview-pace after overview-categories', () => {
    const cfg = createDefaultLayoutConfig();

    expect(cfg.cardOrder.overview.slice(0, 3)).toEqual([
      'overview-summary',
      'overview-allocation',
      'overview-categories',
    ]);
    expect(cfg.cardOrder.overview.slice(3)).toEqual([
      'overview-sankey',
      'overview-pace',
    ]);
  });

  it('never allows hiding every card on a tab', () => {
    const cfg = createDefaultLayoutConfig();
    const allIds = TAB_CARD_DEFINITIONS.overview.map((c) => c.id);

    const out = sanitizeLayoutConfig({
      ...cfg,
      hiddenCards: { ...cfg.hiddenCards, overview: allIds },
    });

    expect(out.hiddenCards.overview.length).toBeLessThan(allIds.length);
  });
});
