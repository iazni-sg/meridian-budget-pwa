import { describe, expect, it } from 'vitest';
import { getCell, isBlankRow } from '../sheetRows';

describe('sheetRows getCell', () => {
  it('trims an in-range value and a cell with surrounding spaces', () => {
    expect(getCell(['  txn-trim-1  '], 0)).toBe('txn-trim-1');
    expect(getCell(['a', '  Groceries  ', '  Lunch note  '], 2)).toBe('Lunch note');
  });

  it('returns empty string for out-of-range and negative indexes', () => {
    expect(getCell(['a'], 3)).toBe('');
    expect(getCell(['a', 'b'], 5)).toBe('');
    expect(getCell(['a'], -1)).toBe('');
    expect(getCell([], 0)).toBe('');
  });

  it('returns empty string for whitespace-only cells', () => {
    expect(getCell(['    '], 0)).toBe('');
    expect(getCell(['   ', '  kept  '], 1)).toBe('kept');
  });
});

describe('sheetRows isBlankRow', () => {
  it('treats all-whitespace and [] rows as blank', () => {
    expect(isBlankRow(['   ', '', '\t', '  '])).toBe(true);
    expect(isBlankRow([])).toBe(true);
  });

  it('treats a row with one non-empty cell as not blank', () => {
    expect(isBlankRow(['txn-single-cell'])).toBe(false);
    expect(isBlankRow(['   ', '', '  kept  '])).toBe(false);
  });
});
