import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { RecurringItem } from '../../types/finance';
import { RecurringCalendarCard } from '../RecurringCalendarCard';

const recurring: RecurringItem[] = [
  {
    id: 'r1',
    name: 'Rent',
    category: 'Housing',
    amountSgd: 2000,
    frequency: 'Monthly',
    nextDueDate: '2026-12-25',
    active: true,
    type: 'Expense',
  },
];

describe('RecurringCalendarCard', () => {
  it('renders the forecast svg and defaults the threshold to 0', () => {
    render(
      <RecurringCalendarCard
        openingBalanceSgd={3000}
        recurring={recurring}
        referenceDate="2026-12-18"
      />,
    );

    expect(document.querySelector('#forecast-balance-svg')).toBeInTheDocument();
    expect(
      (document.querySelector('#input-forecast-threshold') as HTMLInputElement).value,
    ).toBe('0');
  });

  it('switches horizon between 30d, 60d, and 90d', () => {
    render(
      <RecurringCalendarCard
        openingBalanceSgd={3000}
        recurring={recurring}
        referenceDate="2026-12-18"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '90d' }));

    expect(screen.getByRole('button', { name: '90d' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: '30d' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('offers an .ics download whose body is a VCALENDAR', async () => {
    const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:mock');
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL,
      revokeObjectURL: vi.fn(),
    });

    render(
      <RecurringCalendarCard
        openingBalanceSgd={3000}
        recurring={recurring}
        referenceDate="2026-12-18"
      />,
    );

    fireEvent.click(document.querySelector('#btn-export-recurring-ics') as HTMLElement);

    const blob = createObjectURL.mock.calls[0][0] as Blob;
    expect(await blob.text()).toMatch(/^BEGIN:VCALENDAR/);
    vi.unstubAllGlobals();
  });

  it('blurs the breach threshold with Stealth Mode', () => {
    render(
      <RecurringCalendarCard
        openingBalanceSgd={3000}
        recurring={recurring}
        referenceDate="2026-12-18"
      />,
    );

    fireEvent.change(document.querySelector('#input-forecast-threshold') as HTMLElement, {
      target: { value: '1500' },
    });

    const breach = document.querySelector('.forecast-breach');
    expect(breach).toBeInTheDocument();
    expect(breach?.querySelector('.stealth-value')?.textContent).toContain('S$1,500.00');
  });

  it('lets the user clear the threshold and enter a negative value', () => {
    render(
      <RecurringCalendarCard
        openingBalanceSgd={0}
        recurring={recurring}
        referenceDate="2026-12-18"
      />,
    );

    const input = document.querySelector('#input-forecast-threshold') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');
    fireEvent.change(input, { target: { value: '-1500' } });
    expect(input.value).toBe('-1500');
    expect(document.querySelector('.forecast-breach')?.textContent).toContain('2026-12-25');
    expect(document.querySelector('.forecast-breach')?.textContent).toContain('-S$1,500.00');
  });

  it('renders unsanitized bill names in the timeline and a threshold line in the SVG', () => {
    render(
      <RecurringCalendarCard
        openingBalanceSgd={3000}
        recurring={[{ ...recurring[0], name: "'=Rent Bill" }]}
        referenceDate="2026-12-18"
      />,
    );

    fireEvent.change(document.querySelector('#input-forecast-threshold') as HTMLElement, {
      target: { value: '1500' },
    });

    expect(document.querySelector('.forecast-event-names')?.textContent).toBe('=Rent Bill');
    expect(document.querySelector('#forecast-balance-svg .forecast-threshold-line')).toBeInTheDocument();
  });

  it('shows a helpful empty-state message when no active recurring items are scheduled', () => {
    render(
      <RecurringCalendarCard
        openingBalanceSgd={3000}
        recurring={[{ ...recurring[0], active: false }]}
        referenceDate="2026-12-18"
      />,
    );

    expect(
      screen.getByText(/No active recurring items scheduled in the next 30 days/i),
    ).toBeInTheDocument();
  });
});
