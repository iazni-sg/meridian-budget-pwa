import { describe, expect, it } from 'vitest';
import {
  buildApplePayShortcutUrlTemplate,
  buildQuickAddQuery,
  parseQuickAddUrl,
} from '../quickAddUrl';

describe('quickAddUrl (Track F5)', () => {
  it('parses a full iOS Shortcuts query into a typed prefill', () => {
    const result = parseQuickAddUrl(
      '?quickAdd=1&amount=12.50&category=Dining&note=Lunch%20with%20sam&type=Expense&account=Cash&date=2026-12-19',
    );
    expect(result).toEqual({
      amountSgd: 12.5,
      category: 'Dining',
      note: 'Lunch with sam',
      type: 'Expense',
      account: 'Cash',
      date: '2026-12-19',
    });
  });

  it('accepts a full URL and URLSearchParams, defaults type to Expense', () => {
    expect(parseQuickAddUrl('https://example.invalid/?quickAdd=1&amount=5')?.type).toBe('Expense');
    expect(parseQuickAddUrl(new URLSearchParams('quickAdd=1&amount=7&type=income'))?.type).toBe('Income');
    expect(parseQuickAddUrl(new URL('https://example.invalid/?quickAdd=1&amount=9&type=Savings'))?.amountSgd).toBe(9);
  });

  it('returns null without quickAdd=1 or with a bad amount', () => {
    expect(parseQuickAddUrl('?amount=5')).toBeNull();
    expect(parseQuickAddUrl('?quickAdd=0&amount=5')).toBeNull();
    expect(parseQuickAddUrl('?quickAdd=1')).toBeNull();
    expect(parseQuickAddUrl('?quickAdd=1&amount=abc')).toBeNull();
    expect(parseQuickAddUrl('?quickAdd=1&amount=-5')).toBeNull();
    expect(parseQuickAddUrl('?quickAdd=1&amount=0')).toBeNull();
    expect(parseQuickAddUrl('?quickAdd=1&amount=999999999')).toBeNull();
  });

  it('neutralizes formula injection and truncates oversized strings', () => {
    const longNote = `=${'x'.repeat(300)}`;
    const result = parseQuickAddUrl(`?quickAdd=1&amount=3&note=${encodeURIComponent(longNote)}`);
    expect(result?.note?.startsWith("'=")).toBe(true);
    expect((result?.note ?? '').length).toBeLessThanOrEqual(121);
  });

  it('drops an invalid calendar date but keeps the rest, and falls back on a bad type', () => {
    const result = parseQuickAddUrl('?quickAdd=1&amount=4&type=Whatever&date=2026-02-31');
    expect(result?.type).toBe('Expense');
    expect(result?.date).toBeUndefined();
  });

  it('rejects amounts that round to zero', () => {
    expect(parseQuickAddUrl('?quickAdd=1&amount=0.004')).toBeNull();
  });

  it('buildQuickAddQuery sanitizes notes, drops invalid dates, and throws on invalid amounts', () => {
    const query = buildQuickAddQuery({ amountSgd: 5, note: '=SUM(A1:A9)', type: 'Expense', date: '2026-02-31' });
    const parsed = parseQuickAddUrl(query);
    expect(parsed?.note?.startsWith("'=")).toBe(true);
    expect(parsed?.date).toBeUndefined();
    expect(() => buildQuickAddQuery({ amountSgd: -5, type: 'Expense' })).toThrow();
  });

  it('builds a query string that round-trips through the parser', () => {
    const query = buildQuickAddQuery({ amountSgd: 8.25, category: 'Transport', note: 'Bus', type: 'Expense', date: '2026-12-19' });
    expect(query.startsWith('?quickAdd=1')).toBe(true);
    expect(parseQuickAddUrl(query)?.amountSgd).toBe(8.25);
  });
});

describe('quickAddUrl — Apple Pay aliases & shortcut template (Track F11a)', () => {
  it('accepts merchant, card, and source aliases', () => {
    const result = parseQuickAddUrl(
      '?quickAdd=1&amount=4.50&merchant=Kopitiam%20Synthetic&card=Apple%20Pay%20Card&source=Apple%20Pay&date=2027-01-10',
    );
    expect(result).toEqual({
      amountSgd: 4.5,
      type: 'Expense',
      note: 'Kopitiam Synthetic',
      account: 'Apple Pay Card',
      source: 'Apple Pay',
      date: '2027-01-10',
    });
  });

  it('prefers canonical note/account params over aliases and sanitizes alias values', () => {
    const canonical = parseQuickAddUrl(
      '?quickAdd=1&amount=5&note=Explicit%20Note&merchant=Alias%20Merchant&account=Explicit%20Account&card=Alias%20Card',
    );
    expect(canonical?.note).toBe('Explicit Note');
    expect(canonical?.account).toBe('Explicit Account');

    const injection = parseQuickAddUrl(
      `?quickAdd=1&amount=5&merchant=${encodeURIComponent('=HYPERLINK("x")')}&card=${encodeURIComponent('+Card')}&source=${encodeURIComponent('-Source')}`,
    );
    expect(injection?.note?.startsWith("'=")).toBe(true);
    expect(injection?.account?.startsWith("'+")).toBe(true);
    expect(injection?.source?.startsWith("'-")).toBe(true);
  });

  it('round-trips source through buildQuickAddQuery', () => {
    const query = buildQuickAddQuery({
      amountSgd: 9.9,
      type: 'Expense',
      note: 'Apple Pay Merchant',
      account: 'Card Label',
      source: 'Apple Pay',
    });
    expect(query).toContain('source=Apple+Pay');
    const parsed = parseQuickAddUrl(query);
    expect(parsed?.source).toBe('Apple Pay');
    expect(parsed?.note).toBe('Apple Pay Merchant');
    expect(parsed?.account).toBe('Card Label');
  });

  it('parses real iOS Apple Pay currency strings (SGD 7.80, S$ 7.80, $ 7.80)', () => {
    expect(parseQuickAddUrl('?quickAdd=1&amount=SGD%207.80')?.amountSgd).toBe(7.8);
    expect(parseQuickAddUrl('?quickAdd=1&amount=S%24%207.80')?.amountSgd).toBe(7.8);
    expect(parseQuickAddUrl('?quickAdd=1&amount=%24%2012.50')?.amountSgd).toBe(12.5);
  });

  it('builds a zero-PII Apple Pay shortcut URL template with placeholders', () => {
    const template = buildApplePayShortcutUrlTemplate({
      baseUrl: 'https://example.invalid/app/',
    });
    expect(template).toBe(
      'https://example.invalid/app/?quickAdd=1&amount=[Amount]&merchant=[Merchant]&card=[Card]&source=Apple%20Pay&date=[Date]',
    );
    expect(template).not.toMatch(/@|[0-9]{12,}/);
    expect(parseQuickAddUrl(template)).toBeNull();

    const instantiated = template
      .replace('[Amount]', '4.50')
      .replace('[Merchant]', encodeURIComponent('Synthetic Cafe'))
      .replace('[Card]', encodeURIComponent('Synthetic Card'))
      .replace('[Date]', '2027-01-10');
    expect(parseQuickAddUrl(instantiated)).toEqual({
      amountSgd: 4.5,
      type: 'Expense',
      note: 'Synthetic Cafe',
      account: 'Synthetic Card',
      source: 'Apple Pay',
      date: '2027-01-10',
    });
  });

  it('validates http(s) base URLs and still sanitizes source against formula injection', () => {
    const template = buildApplePayShortcutUrlTemplate({
      baseUrl: 'https://example.invalid',
      source: '+Apple Pay',
    });
    expect(template.startsWith('https://example.invalid/?quickAdd=1')).toBe(true);
    expect(template).toContain("source=%27%2BApple%20Pay");
    expect(
      buildApplePayShortcutUrlTemplate({ baseUrl: 'http://localhost:4173/' }),
    ).toContain('http://localhost:4173/?quickAdd=1');

    for (const bad of [
      '=HYPERLINK("https://example.invalid")',
      'javascript:alert(1)',
      'data:text/html,hi',
      'https://user:pass@example.invalid',
      'https://example.invalid?x=1',
      'https://example.invalid#frag',
      'not a url',
    ]) {
      expect(() => buildApplePayShortcutUrlTemplate({ baseUrl: bad })).toThrow(
        /http|URL|base/i,
      );
    }
  });
});
