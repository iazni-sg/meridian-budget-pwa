import { describe, expect, it } from 'vitest';
import {
  CATEGORY_ICON_OPTIONS,
  getBrandMonogram,
  getCategoryStyle,
  parseCategoryStyles,
  serializeCategoryStyles,
} from '../visualRegistry';

describe('visualRegistry — category styles & overrides', () => {
  it('returns distinct semantic styles for common SG categories', () => {
    const food = getCategoryStyle('Food & Dining');
    const transport = getCategoryStyle('Transport');
    const salary = getCategoryStyle('Salary');

    expect(food.icon).toBe('utensils');
    expect(transport.icon).toBe('car');
    expect(salary.icon).toBe('wallet');
    expect(food.color).not.toBe(transport.color);
    expect(food.bg).toMatch(/^rgba?\(|^#/);
  });

  it('matches case-insensitively and by keyword fallback', () => {
    expect(getCategoryStyle('kopitiam & hawker').icon).toBe('utensils');
    expect(getCategoryStyle('FairPrice Groceries').icon).toBe('shopping-bag');
    expect(getCategoryStyle('Monthly Subscriptions').icon).toBe('repeat');
    expect(getCategoryStyle('Mystery Category').icon).toBe('tag');
  });

  it('respects user overrides stored in Settings JSON', () => {
    const custom = {
      'Food & Dining': {
        icon: 'coffee' as const,
        color: '#ff9500',
        bg: 'rgba(255, 149, 0, 0.16)',
      },
    };
    const serialized = serializeCategoryStyles(custom);
    const parsed = parseCategoryStyles(serialized);

    expect(getCategoryStyle('Food & Dining', parsed)).toEqual(custom['Food & Dining']);
    expect(getCategoryStyle('food & dining', parsed).icon).toBe('coffee');
  });

  it('safely ignores invalid JSON or unknown icon keys in parseCategoryStyles', () => {
    expect(parseCategoryStyles(undefined)).toEqual({});
    expect(parseCategoryStyles('')).toEqual({});
    expect(parseCategoryStyles('{not-json')).toEqual({});
    expect(
      parseCategoryStyles(
        JSON.stringify({
          Bad: { icon: 'not-a-real-icon', color: 'javascript:alert(1)', bg: '#000' },
          Good: { icon: 'coffee', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.16)' },
        }),
      ),
    ).toEqual({
      Good: { icon: 'coffee', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.16)' },
    });
  });

  it('exposes a curated list of offline Lucide icon options', () => {
    expect(CATEGORY_ICON_OPTIONS.length).toBeGreaterThanOrEqual(16);
    expect(new Set(CATEGORY_ICON_OPTIONS.map((o) => o.key)).size).toBe(
      CATEGORY_ICON_OPTIONS.length,
    );
  });
});

describe('visualRegistry — offline SG bank & brand monograms', () => {
  it('recognizes major SG banks and finance institutions offline', () => {
    expect(getBrandMonogram('DBS Multiplier')).toMatchObject({
      initials: 'DB',
      brandKey: 'dbs',
    });
    expect(getBrandMonogram('UOB One Card')).toMatchObject({
      initials: 'UO',
      brandKey: 'uob',
    });
    expect(getBrandMonogram('OCBC 360')).toMatchObject({
      initials: 'OC',
      brandKey: 'ocbc',
    });
    expect(getBrandMonogram('CPF Ordinary Account')).toMatchObject({
      initials: 'CP',
      brandKey: 'cpf',
    });
    expect(getBrandMonogram('IBKR Margin USD')).toMatchObject({
      initials: 'IB',
      brandKey: 'ibkr',
    });
  });

  it('recognizes popular SG merchants and streaming brands offline', () => {
    expect(getBrandMonogram('GRAB*TRANSPORT SG').brandKey).toBe('grab');
    expect(getBrandMonogram('Spotify Premium').brandKey).toBe('spotify');
    expect(getBrandMonogram('NTUC FairPrice Finest').brandKey).toBe('fairprice');
    expect(getBrandMonogram('Singtel Mobile').brandKey).toBe('singtel');
  });

  it('falls back to deterministic 2-letter initials for unknown labels', () => {
    const a = getBrandMonogram('Corner Bakery');
    const b = getBrandMonogram('Corner Bakery');
    expect(a.initials).toBe('CB');
    expect(a.bg).toBe(b.bg);
    expect(a.brandKey).toBeUndefined();
    expect(getBrandMonogram('Solo').initials).toBe('SO');
    expect(getBrandMonogram('   ').initials).toBe('??');
  });
});
