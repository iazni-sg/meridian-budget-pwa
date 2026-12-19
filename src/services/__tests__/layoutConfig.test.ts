import { describe, expect, it } from 'vitest';
import {
  TAB_CARD_DEFINITIONS,
  createDefaultLayoutConfig,
  sanitizeLayoutConfig,
} from '../layoutConfig';

describe('layoutConfig new card registration', () => {
  it('includes the new cards in default layout', () => {
    const cfg = createDefaultLayoutConfig();

    expect(cfg.cardOrder.overview).toContain('overview-sankey');
    expect(cfg.cardOrder.recurring).toContain('recurring-calendar');
    expect(cfg.hiddenCards.overview).not.toContain('overview-sankey');
    expect(cfg.hiddenCards.recurring).not.toContain('recurring-calendar');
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

  it('keeps overview-sankey and overview-pace after overview-categories so the sticky mobile bar cannot cover Safe-to-Spend', () => {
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
