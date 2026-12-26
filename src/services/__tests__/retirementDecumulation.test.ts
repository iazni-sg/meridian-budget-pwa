import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RETIREMENT_DECUMULATION_ASSUMPTIONS,
  buildDefaultDrawdownScenarios,
  computeRetirementDrawdown,
  type RetirementDrawdownInput,
} from '../retirementDecumulation';

function baselineOf(input: RetirementDrawdownInput) {
  const result = computeRetirementDrawdown(input);
  const baseline = result.scenarios.find((s) => s.id === 'baseline');
  if (!baseline) throw new Error('missing baseline scenario');
  return { result, baseline };
}

describe('retirement decumulation defaults and scenarios', () => {
  it('pins documented default assumptions', () => {
    expect(DEFAULT_RETIREMENT_DECUMULATION_ASSUMPTIONS).toEqual({
      expectedNominalReturnPct: 6.5,
      inflationRatePct: 2.5,
      inflationAdjustedSpending: true,
      incomeFloorInflationAdjusted: true,
      incomeFloorGrowthPct: 0,
      retirementStartAge: 65,
      horizonYears: 30,
    });
  });

  it('builds deterministic baseline, early bear, late bear and sustained-low paths', () => {
    const scenarios = buildDefaultDrawdownScenarios(6, 6);
    expect(scenarios.map((s) => s.id)).toEqual([
      'baseline',
      'early_bear',
      'late_bear',
      'sustained_low',
    ]);
    expect(scenarios[0].returnsPct).toEqual([6, 6, 6, 6, 6, 6]);
    expect(scenarios[1].returnsPct).toEqual([-20, -10, 6, 6, 6, 6]);
    expect(scenarios[2].returnsPct).toEqual([6, 6, 6, 6, -10, -20]);
    expect(scenarios[3].returnsPct).toEqual([4, 4, 4, 4, 4, 4]);
  });
});

describe('computeRetirementDrawdown — baseline simulation', () => {
  it('compounds zero-return withdrawals correctly and survives the horizon', () => {
    const input: RetirementDrawdownInput = Object.freeze({
      liquidPortfolioSgd: 1000000,
      annualSpendingSgd: 40000,
      assumptions: {
        expectedNominalReturnPct: 0,
        inflationRatePct: 0,
        horizonYears: 3,
      },
    });
    const { result, baseline } = baselineOf(input);

    expect(result.beta).toBe(true);
    expect(result.educationalOnly).toBe(true);
    expect(result.status).toBe('ok');
    expect(result.disclaimer.toLowerCase()).toContain('not financial advice');
    expect(result.startingDrawdownPortfolioSgd).toBe(1000000);
    expect(result.propertyEquityIncluded).toBe(false);
    expect(result.propertyEquitySgd).toBe(0);
    expect(baseline.yearly).toHaveLength(3);
    expect(baseline.yearly.map((p) => p.age)).toEqual([65, 66, 67]);
    expect(baseline.yearly.map((p) => p.endingBalanceSgd)).toEqual([960000, 920000, 880000]);
    expect(baseline.totalWithdrawalsSgd).toBe(120000);
    expect(baseline.totalShortfallSgd).toBe(0);
    expect(baseline.maxAnnualShortfallSgd).toBe(0);
    expect(baseline.depletedAtAge).toBeNull();
    expect(baseline.survivesHorizon).toBe(true);
    expect(result.stressBands).toHaveLength(3);
  });

  it('inflates spending and income floor, and floor income offsets the portfolio withdrawal', () => {
    const { baseline } = baselineOf({
      liquidPortfolioSgd: 100000,
      annualSpendingSgd: 30000,
      incomeFloorSgd: 20000,
      assumptions: {
        expectedNominalReturnPct: 0,
        inflationRatePct: 10,
        horizonYears: 2,
      },
    });
    expect(baseline.yearly[0].spendingNeedSgd).toBe(30000);
    expect(baseline.yearly[0].incomeFloorSgd).toBe(20000);
    expect(baseline.yearly[0].portfolioWithdrawalSgd).toBe(10000);
    expect(baseline.yearly[0].endingBalanceSgd).toBe(90000);
    expect(baseline.yearly[1].spendingNeedSgd).toBe(33000);
    expect(baseline.yearly[1].incomeFloorSgd).toBe(22000);
    expect(baseline.yearly[1].portfolioWithdrawalSgd).toBe(11000);
    expect(baseline.yearly[1].endingBalanceSgd).toBe(79000);
    expect(baseline.totalWithdrawalsSgd).toBe(21000);
  });

  it('does not inflate a fixed nominal income floor when incomeFloorInflationAdjusted is false', () => {
    const { baseline } = baselineOf({
      liquidPortfolioSgd: 100000,
      annualSpendingSgd: 30000,
      incomeFloorSgd: 20000,
      assumptions: {
        expectedNominalReturnPct: 0,
        inflationRatePct: 10,
        horizonYears: 2,
        incomeFloorInflationAdjusted: false,
      },
    });
    expect(baseline.yearly[1].spendingNeedSgd).toBe(33000);
    expect(baseline.yearly[1].incomeFloorSgd).toBe(20000);
    expect(baseline.yearly[1].portfolioWithdrawalSgd).toBe(13000);
  });

  it('warns and does not reinvest excess income floor over spending', () => {
    const { result, baseline } = baselineOf({
      liquidPortfolioSgd: 50000,
      annualSpendingSgd: 20000,
      incomeFloorSgd: 25000,
      assumptions: { expectedNominalReturnPct: 0, inflationRatePct: 0, horizonYears: 2 },
    });
    expect(baseline.yearly.every((p) => p.portfolioWithdrawalSgd === 0)).toBe(true);
    expect(baseline.yearly.every((p) => p.endingBalanceSgd === 50000)).toBe(true);
    expect(baseline.totalShortfallSgd).toBe(0);
    expect(result.warnings.join(' ').toLowerCase()).toMatch(/exceed|not reinvested/);
  });
});

describe('computeRetirementDrawdown — depletion and stress bands', () => {
  it('marks an empty portfolio as depleted immediately with accumulated shortfall', () => {
    const { result, baseline } = baselineOf({
      liquidPortfolioSgd: 0,
      annualSpendingSgd: 20000,
      assumptions: { expectedNominalReturnPct: 0, inflationRatePct: 0, horizonYears: 3 },
    });
    expect(baseline.yearly).toHaveLength(3);
    for (const point of baseline.yearly) {
      expect(point.portfolioWithdrawalSgd).toBe(0);
      expect(point.shortfallSgd).toBe(20000);
      expect(point.endingBalanceSgd).toBe(0);
    }
    expect(baseline.totalShortfallSgd).toBe(60000);
    expect(baseline.maxAnnualShortfallSgd).toBe(20000);
    expect(baseline.depletedAtAge).toBe(65);
    expect(baseline.survivesHorizon).toBe(false);
    expect(result.status).toBe('ok');
  });

  it('runs out of money under a linear zero-return drawdown and reports depletion age', () => {
    const { baseline } = baselineOf({
      liquidPortfolioSgd: 100000,
      annualSpendingSgd: 10000,
      assumptions: { expectedNominalReturnPct: 0, inflationRatePct: 0, horizonYears: 15 },
    });
    expect(baseline.yearly[9].age).toBe(74);
    expect(baseline.yearly[9].endingBalanceSgd).toBe(0);
    expect(baseline.yearly[10].shortfallSgd).toBe(10000);
    expect(baseline.depletedAtAge).toBe(74);
    expect(baseline.totalWithdrawalsSgd).toBe(100000);
    expect(baseline.totalShortfallSgd).toBe(50000);
    expect(baseline.survivesHorizon).toBe(false);
  });

  it('orders early sequence risk worse than late for the same shock magnitudes', () => {
    const { result } = baselineOf({
      liquidPortfolioSgd: 1000000,
      annualSpendingSgd: 40000,
      assumptions: { expectedNominalReturnPct: 0, inflationRatePct: 0, horizonYears: 3 },
    });
    const early = result.scenarios.find((s) => s.id === 'early_bear')!;
    const late = result.scenarios.find((s) => s.id === 'late_bear')!;
    expect(early.returnsPct).toEqual([-20, -10, 0]);
    expect(late.returnsPct).toEqual([0, -10, -20]);
    expect(early.finalBalanceSgd).toBe(615200);
    expect(late.finalBalanceSgd).toBe(630400);
    expect(early.finalBalanceSgd).toBeLessThan(late.finalBalanceSgd);
  });

  it('computes min, median and max stress bands across all scenarios per year', () => {
    const { result } = baselineOf({
      liquidPortfolioSgd: 1000000,
      annualSpendingSgd: 40000,
      assumptions: { expectedNominalReturnPct: 0, inflationRatePct: 0, horizonYears: 3 },
    });
    const year0 = result.stressBands[0];
    expect(year0.yearOffset).toBe(0);
    expect(year0.age).toBe(65);
    expect(year0.minEndingBalanceSgd).toBe(768000);
    expect(year0.medianEndingBalanceSgd).toBe(950400);
    expect(year0.maxEndingBalanceSgd).toBe(960000);
    expect(result.stressBands).toHaveLength(3);
  });

  it('accepts custom scenarios and repeats the last return for remaining years', () => {
    const result = computeRetirementDrawdown({
      liquidPortfolioSgd: 100000,
      annualSpendingSgd: 10000,
      assumptions: { horizonYears: 3, expectedNominalReturnPct: 6.5, inflationRatePct: 0 },
      stressScenarios: [
        { id: 'flat', label: 'Flat', description: 'Zero return every year.', returnsPct: [0] },
      ],
    });
    expect(result.status).toBe('ok');
    expect(result.scenarios).toHaveLength(1);
    expect(result.scenarios[0].id).toBe('flat');
    expect(result.scenarios[0].returnsPct).toEqual([0, 0, 0]);
    expect(result.scenarios[0].finalBalanceSgd).toBe(70000);
    expect(result.stressBands).toHaveLength(3);
  });
});

describe('computeRetirementDrawdown — optional property equity toggle', () => {
  it('excludes supplied property from the drawdown portfolio unless the explicit toggle is on', () => {
    const { result, baseline } = baselineOf({
      liquidPortfolioSgd: 500000,
      annualSpendingSgd: 30000,
      includePropertyEquity: false,
      propertyEquity: { estimatedPropertyValueSgd: 800000, outstandingMortgageSgd: 200000 },
      assumptions: { expectedNominalReturnPct: 0, inflationRatePct: 0, horizonYears: 1 },
    });
    expect(result.propertyEquityIncluded).toBe(false);
    expect(result.propertyEquitySgd).toBe(0);
    expect(result.startingDrawdownPortfolioSgd).toBe(500000);
    expect(baseline.yearly[0].endingBalanceSgd).toBe(470000);
    expect(result.warnings.join(' ').toLowerCase()).toMatch(/property/);
  });

  it('includes net property equity behind the explicit toggle and warns it is illiquid', () => {
    const { result, baseline } = baselineOf({
      liquidPortfolioSgd: 500000,
      annualSpendingSgd: 30000,
      includePropertyEquity: true,
      propertyEquity: { estimatedPropertyValueSgd: 800000, outstandingMortgageSgd: 200000 },
      assumptions: { expectedNominalReturnPct: 0, inflationRatePct: 0, horizonYears: 1 },
    });
    expect(result.propertyEquityIncluded).toBe(true);
    expect(result.propertyEquitySgd).toBe(600000);
    expect(result.startingDrawdownPortfolioSgd).toBe(1100000);
    expect(baseline.yearly[0].endingBalanceSgd).toBe(1070000);
    expect(result.warnings.join(' ').toLowerCase()).toMatch(/illiquid|drawable|optimistic/);
  });
});

describe('computeRetirementDrawdown — invalid inputs', () => {
  it('returns invalid_inputs with empty scenarios and bands for bad values', () => {
    const badPortfolio = computeRetirementDrawdown({
      liquidPortfolioSgd: -1,
      annualSpendingSgd: 10000,
    });
    expect(badPortfolio.status).toBe('invalid_inputs');
    expect(badPortfolio.scenarios).toEqual([]);
    expect(badPortfolio.stressBands).toEqual([]);
    expect(badPortfolio.warnings.length).toBeGreaterThan(0);

    const badHorizon = computeRetirementDrawdown({
      liquidPortfolioSgd: 100000,
      annualSpendingSgd: 10000,
      assumptions: { horizonYears: 0 },
    });
    expect(badHorizon.status).toBe('invalid_inputs');

    const badReturn = computeRetirementDrawdown({
      liquidPortfolioSgd: 100000,
      annualSpendingSgd: 10000,
      assumptions: { expectedNominalReturnPct: -100 },
    });
    expect(badReturn.status).toBe('invalid_inputs');

    const badScenario = computeRetirementDrawdown({
      liquidPortfolioSgd: 100000,
      annualSpendingSgd: 10000,
      stressScenarios: [{ id: 'bad', label: 'Bad', description: 'Empty', returnsPct: [] }],
    });
    expect(badScenario.status).toBe('invalid_inputs');
    expect(badScenario.warnings.length).toBeGreaterThan(0);
  });
});
