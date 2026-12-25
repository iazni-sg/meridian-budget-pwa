import { describe, expect, it, vi } from 'vitest';
import { formatDriveFileSize, formatTimestamp } from '../displayFormat';

const DISPLAY_TIMESTAMP_OPTIONS = {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
} as const;

function timestampOracle(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function expectLocaleSpyCall(spy: {
  mock: { calls: unknown[][] };
}): void {
  expect(spy.mock.calls.length).toBeGreaterThan(0);
  for (const call of spy.mock.calls) {
    expect(call[0]).toBeUndefined();
    expect(call[1]).toStrictEqual(DISPLAY_TIMESTAMP_OPTIONS);
    expect(Object.keys(call[1] as Record<string, unknown>).sort()).toEqual([
      'day',
      'hour',
      'minute',
      'month',
    ]);
  }
}

describe('formatTimestamp', () => {
  it.each([
    '2026-06-15T04:30:00Z',
    '2026-06-15T04:35:00Z',
    '2026-06-15T04:45:00Z',
    '2026-12-11T09:15:00Z',
    '2026-12-11T09:20:00Z',
  ])('matches the same-process oracle for %s (Layer 1)', (iso) => {
    expect(formatTimestamp(iso)).toBe(timestampOracle(iso));
  });

  it('calls toLocaleString with undefined locale and exact options (Layer 2)', () => {
    const spy = vi.spyOn(Date.prototype, 'toLocaleString');
    try {
      formatTimestamp('2026-06-15T04:30:00Z');
      expect(spy).toHaveBeenCalledWith(undefined, DISPLAY_TIMESTAMP_OPTIONS);
      expectLocaleSpyCall(spy);
    } finally {
      spy.mockRestore();
    }
  });

  it.each(['', 'not-a-date', '2026-13-45'])(
    'passes through invalid input %j unchanged without calling toLocaleString',
    (input) => {
      const spy = vi.spyOn(Date.prototype, 'toLocaleString');
      try {
        expect(formatTimestamp(input)).toBe(input);
        expect(spy).not.toHaveBeenCalled();
      } finally {
        spy.mockRestore();
      }
    },
  );
});

describe('formatDriveFileSize', () => {
  it.each([
    [0, '—'],
    [-1, '—'],
    [Number.NaN, '—'],
    [Number.POSITIVE_INFINITY, '—'],
    [Number.NEGATIVE_INFINITY, '—'],
    [1, '1 B'],
    [512.5, '512.5 B'],
    [1023, '1023 B'],
    [1024, '1.0 KB'],
    [1536, '1.5 KB'],
    [1048575, '1024.0 KB'],
    [1048576, '1.0 MB'],
    [1024 * 1024 * 1024, '1024.0 MB'],
    [1024 * 1024 * 1024 * 2.5, '2560.0 MB'],
  ])('formats %s bytes as %s', (input, expected) => {
    expect(formatDriveFileSize(input)).toBe(expected);
  });
});
