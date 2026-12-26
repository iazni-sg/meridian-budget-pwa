import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { FinanceProvider } from '../../store/financeStore';
import { BankImportModal } from '../BankImportModal';
import { IbkrImportModal } from '../IbkrImportModal';

function makeCsvFile(name: string, content: string): File {
  return new File([content], name, { type: 'text/csv' });
}

describe('Track F7a — Spendee CSV & multi-broker CSV UI wiring', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('switches BankImportModal to Spendee CSV mode, parses SGD + non-SGD rows with FX review warning', async () => {
    render(
      <FinanceProvider>
        <BankImportModal isOpen onClose={() => {}} />
      </FinanceProvider>,
    );

    const sourceToggle = document.getElementById('bank-import-source-toggle');
    expect(sourceToggle).not.toBeNull();

    const spendeeBtn = document.getElementById('btn-source-spendee')!;
    fireEvent.click(spendeeBtn);
    expect(spendeeBtn.getAttribute('aria-pressed')).toBe('true');

    const spendeeCsv = [
      'Date,Wallet,Type,Category name,Amount,Currency,Note,Labels,Author',
      '2026-12-10,Cash Wallet,Expense,Groceries,-45.50,SGD,FairPrice Weekly,home,Alex',
      '2026-12-11,Travel Wallet,Expense,Dining,-12.00,USD,Airport Cafe,trip,Alex',
      '2026-12-12,Travel Wallet,Expense,Shopping,-3500,JPY,Stationery Shop,trip,Alex',
    ].join('\n');

    const input = document.getElementById('input-bank-files') as HTMLInputElement;
    expect(input.accept).toBe('.csv,text/csv');
    fireEvent.change(input, {
      target: { files: [makeCsvFile('spendee-sample.csv', spendeeCsv)] },
    });

    await waitFor(() => {
      expect(screen.getByText(/FairPrice Weekly/i)).toBeTruthy();
    });
    const jpyRow = screen.getByText(/Stationery Shop/i);
    expect(screen.getByText(/2 non-SGD row\(s\) detected/i)).toBeTruthy();
    fireEvent.click(jpyRow);
    expect(screen.getByText(/FX review needed: JPY 3500\.00/i)).toBeTruthy();
  });

  it('shows Broker / IBKR Import title and parses beta Moomoo SG CSV with beta warning', async () => {
    render(
      <FinanceProvider>
        <IbkrImportModal isOpen onClose={() => {}} />
      </FinanceProvider>,
    );

    expect(screen.getByRole('heading', { name: /Broker \/ IBKR Import/i })).toBeTruthy();
    expect(document.getElementById('broker-source-selector')).not.toBeNull();

    const moomooBtn = document.getElementById('btn-broker-source-moomoo')!;
    fireEvent.click(moomooBtn);
    expect(screen.getByText(/synthetic-first beta parser/i)).toBeTruthy();

    const moomooCsv = [
      'Order Time,Side,Symbol,Stock Name,Executed Quantity,Executed Price,Fee,Currency,Exchange',
      '2026-12-05,BUY,VOO,Vanguard S&P 500,2,500.00,1.99,USD,NYSE',
    ].join('\n');

    const input = document.getElementById('input-ibkr-csv') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [makeCsvFile('moomoo-sample.csv', moomooCsv)] },
    });

    await waitFor(() => {
      expect(screen.getByText(/Moomoo CSV \(Beta\)/i)).toBeTruthy();
    });
    expect(screen.getByDisplayValue('NYSE:VOO')).toBeTruthy();
    expect(screen.getByText(/1 trade/i)).toBeTruthy();
  });

  it('parses beta StashAway CSV and surfaces skipped cash-movement warning', async () => {
    render(
      <FinanceProvider>
        <IbkrImportModal isOpen onClose={() => {}} />
      </FinanceProvider>,
    );

    fireEvent.click(document.getElementById('btn-broker-source-stashaway')!);

    const stashawayCsv = [
      'Date,Type,Ticker,Name,Quantity,Price,Fee,Amount,Currency',
      '2026-12-02,DEPOSIT,,,0,0,0,500,SGD',
      '2026-12-03,BUY,CSPX,iShares Core S&P 500,0.5,600.00,0,300,USD',
      '2026-12-04,FEE,,,0,0,1.50,1.50,SGD',
    ].join('\n');

    const input = document.getElementById('input-ibkr-csv') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [makeCsvFile('stashaway-sample.csv', stashawayCsv)] },
    });

    await waitFor(() => {
      expect(screen.getByText(/StashAway CSV \(Beta\)/i)).toBeTruthy();
    });
    expect(screen.getByText(/non-trade cash movement/i)).toBeTruthy();
    expect(screen.getByText(/CSPX/i)).toBeTruthy();
  });
});
