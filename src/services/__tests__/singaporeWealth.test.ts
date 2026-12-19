import { describe, expect, it } from 'vitest';
import type { AccountItem, PriceHistoryMap, Transaction } from '../../types/finance';
import {
  collectHouseholdOwners,
  computeSgTaxReliefSummary,
  estimateMonthlyCpfContribution,
  filterAccountsByOwner,
  filterTransactionsByOwner,
  isLiquidCashAccountKind,
  isRetirementAccountKind,
  resolveAccountBalanceSgd,
  resolveLiveFxRates,
  summarizeRetirementAccounts,
} from '../singaporeWealth';

describe('singaporeWealth account classification and live FX', () => {
  it('separates CPF/SRS retirement accounts from liquid Cash/Savings accounts', () => {
    expect(isRetirementAccountKind('CPF_OA')).toBe(true);
    expect(isRetirementAccountKind('CPF_SA')).toBe(true);
    expect(isRetirementAccountKind('CPF_MA')).toBe(true);
    expect(isRetirementAccountKind('CPF_RA')).toBe(true);
    expect(isRetirementAccountKind('SRS')).toBe(true);
    expect(isRetirementAccountKind('Cash')).toBe(false);
    expect(isRetirementAccountKind('Savings')).toBe(false);
    expect(isRetirementAccountKind('Debt')).toBe(false);

    expect(isLiquidCashAccountKind('Cash')).toBe(true);
    expect(isLiquidCashAccountKind('Savings')).toBe(true);
    expect(isLiquidCashAccountKind('CPF_OA')).toBe(false);
    expect(isLiquidCashAccountKind('SRS')).toBe(false);
  });

  it('resolves USD/GBP/EUR FX rates from Price_History with safe fallback', () => {
    const priceHistory: PriceHistoryMap = {
      'CURRENCY:USDSGD': {
        exchangeTicker: 'CURRENCY:USDSGD',
        currency: 'SGD',
        points: [
          { date: '2026-12-01', close: 1.32 },
          { date: '2026-12-10', close: 1.35 },
        ],
      },
      'CURRENCY:EURSGD': {
        exchangeTicker: 'CURRENCY:EURSGD',
        currency: 'SGD',
        points: [{ date: '2026-12-10', close: 1.48 }],
      },
    };
    const res = resolveLiveFxRates(priceHistory);
    expect(res.rates.USD).toBeCloseTo(1.35, 4);
    expect(res.sources.USD).toBe('live');
    expect(res.rates.EUR).toBeCloseTo(1.48, 4);
    expect(res.sources.EUR).toBe('live');
    expect(res.sources.GBP).toBe('fallback');
    expect(res.rates.GBP).toBeGreaterThan(1.5);
    expect(res.rates.SGD).toBe(1);
  });

  it('converts foreign-currency account nativeBalance to SGD and preserves SGD balance otherwise', () => {
    const usdAcc: AccountItem = {
      id: 'a-usd',
      name: 'Wise USD',
      kind: 'Cash',
      currency: 'USD',
      nativeBalance: 1000,
      balanceSgd: 1300,
      institution: 'Wise',
      updatedAt: '2026-12-10',
    };
    const sgdAcc: AccountItem = {
      id: 'a-sgd',
      name: 'DBS',
      kind: 'Cash',
      balanceSgd: 5000,
      institution: 'DBS',
      updatedAt: '2026-12-10',
    };
    const fx = resolveLiveFxRates({
      'CURRENCY:USDSGD': {
        exchangeTicker: 'CURRENCY:USDSGD',
        currency: 'SGD',
        points: [{ date: '2026-12-10', close: 1.35 }],
      },
    });
    expect(resolveAccountBalanceSgd(usdAcc, fx.rates)).toBeCloseTo(1350, 2);
    expect(resolveAccountBalanceSgd(sgdAcc, fx.rates)).toBe(5000);
  });

  it('summarizes CPF OA/SA/MA/RA and SRS balances accurately', () => {
    const accounts: AccountItem[] = [
      { id: '1', name: 'OA', kind: 'CPF_OA', balanceSgd: 42000, institution: 'CPF', updatedAt: '2026-12-10' },
      { id: '2', name: 'SA', kind: 'CPF_SA', balanceSgd: 18500, institution: 'CPF', updatedAt: '2026-12-10' },
      { id: '3', name: 'MA', kind: 'CPF_MA', balanceSgd: 14200, institution: 'CPF', updatedAt: '2026-12-10' },
      { id: '4', name: 'RA', kind: 'CPF_RA', balanceSgd: 0, institution: 'CPF', updatedAt: '2026-12-10' },
      { id: '5', name: 'SRS', kind: 'SRS', balanceSgd: 12000, institution: 'DBS', updatedAt: '2026-12-10' },
      { id: '6', name: 'DBS', kind: 'Cash', balanceSgd: 8000, institution: 'DBS', updatedAt: '2026-12-10' },
    ];
    const sum = summarizeRetirementAccounts(accounts);
    expect(sum.oaSgd).toBe(42000);
    expect(sum.saSgd).toBe(18500);
    expect(sum.maSgd).toBe(14200);
    expect(sum.raSgd).toBe(0);
    expect(sum.srsSgd).toBe(12000);
    expect(sum.totalCpfSgd).toBe(74700);
    expect(sum.totalSrsSgd).toBe(12000);
    expect(sum.totalRetirementSgd).toBe(86700);
  });
});

describe('estimateMonthlyCpfContribution and SG tax relief', () => {
  it('applies the 2026 S$8,000 OW monthly ceiling and age <=35 allocation split', () => {
    const res = estimateMonthlyCpfContribution({
      grossMonthlyWageSgd: 10000,
      ageBracket: '<=35',
    });
    expect(res.cappedWageSgd).toBe(8000);
    expect(res.employeeSgd).toBe(1600);
    expect(res.employerSgd).toBe(1360);
    expect(res.totalSgd).toBe(2960);
    expect(res.totalRatePct).toBe(37);
    expect(res.oaSgd + res.saSgd + res.maSgd).toBeCloseTo(2960, 0);
  });

  it('computes SRS and CPF RSTU remaining headroom and overall S$80,000 relief cap', () => {
    const citizen = computeSgTaxReliefSummary({
      srsYtdSgd: 10000,
      cpfCashTopUpSelfSgd: 5000,
      cpfCashTopUpFamilySgd: 2000,
      residencyStatus: 'citizen_pr',
      marginalTaxRatePct: 11.5,
    });
    expect(citizen.srsCapSgd).toBe(15300);
    expect(citizen.srsRemainingSgd).toBe(5300);
    expect(citizen.rstuSelfRemainingSgd).toBe(3000);
    expect(citizen.rstuFamilyRemainingSgd).toBe(6000);
    expect(citizen.totalEligibleReliefSgd).toBe(17000);
    expect(citizen.estimatedTaxSavedSgd).toBeCloseTo(1955, 2);

    const foreigner = computeSgTaxReliefSummary({
      srsYtdSgd: 20000,
      cpfCashTopUpSelfSgd: 0,
      cpfCashTopUpFamilySgd: 0,
      residencyStatus: 'foreigner',
      marginalTaxRatePct: 15,
    });
    expect(foreigner.srsCapSgd).toBe(35700);
    expect(foreigner.srsRemainingSgd).toBe(15700);
  });

  it('collects sorted household owners and filters transactions/accounts cleanly', () => {
    const txns: Transaction[] = [
      { id: 't1', date: '2026-12-01', type: 'Expense', category: 'Food', amountSgd: 10, note: '', owner: 'Partner' },
      { id: 't2', date: '2026-12-02', type: 'Expense', category: 'Food', amountSgd: 20, note: '', owner: 'Self' },
      { id: 't3', date: '2026-12-03', type: 'Expense', category: 'Food', amountSgd: 30, note: '' },
    ];
    const accounts: AccountItem[] = [
      { id: 'a1', name: 'Joint', kind: 'Savings', balanceSgd: 1000, institution: 'DBS', updatedAt: '2026-12-01', owner: 'Joint' },
      { id: 'a2', name: 'Mine', kind: 'Cash', balanceSgd: 500, institution: 'DBS', updatedAt: '2026-12-01', owner: 'self' },
    ];
    expect(collectHouseholdOwners(txns, accounts)).toEqual(['Joint', 'Partner', 'Self']);
    expect(filterTransactionsByOwner(txns, 'ALL')).toHaveLength(3);
    expect(filterTransactionsByOwner(txns, 'Self').map((t) => t.id)).toEqual(['t2']);
    expect(filterAccountsByOwner(accounts, 'SELF').map((a) => a.id)).toEqual(['a2']);
  });
});
