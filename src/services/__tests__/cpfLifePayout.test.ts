import { describe, expect, it } from 'vitest';
import {
  CPF_LIFE_PLAN_RULES_META,
  CPF_LIFE_STANDARD_PAYOUT_TABLE_2026,
  CPF_LIFE_STANDARD_PAYOUT_META,
  DEFAULT_CPF_LIFE_ASSUMPTIONS,
  computeCpfLifePayouts,
  lookupCpfLifeStandardPayout,
  type CpfLifePayoutInput,
} from '../cpfLifePayout';

function expectFiniteSchedule(yearly: Array<{ monthlyPayoutSgd: number; annualPayoutSgd: number }>) {
  expect(yearly.length).toBeGreaterThan(0);
  for (const row of yearly) {
    expect(Number.isFinite(row.monthlyPayoutSgd)).toBe(true);
    expect(Number.isFinite(row.annualPayoutSgd)).toBe(true);
    expect(row.monthlyPayoutSgd).toBeGreaterThan(0);
    expect(row.annualPayoutSgd).toBeCloseTo(row.monthlyPayoutSgd * 12, 2);
  }
}

describe('CPF LIFE reference metadata and defaults', () => {
  it('pins the six official 2026 Standard payout rows verbatim', () => {
    expect(CPF_LIFE_STANDARD_PAYOUT_TABLE_2026).toEqual([
      { raAt55Sgd: 50000, raAt65Sgd: 82400, monthlyPayoutFrom65Sgd: 490, monthlyPayoutFrom70Sgd: 670 },
      { raAt55Sgd: 110200, raAt65Sgd: 170100, monthlyPayoutFrom65Sgd: 950, monthlyPayoutFrom70Sgd: 1280 },
      { raAt55Sgd: 150000, raAt65Sgd: 227900, monthlyPayoutFrom65Sgd: 1250, monthlyPayoutFrom70Sgd: 1670 },
      { raAt55Sgd: 220400, raAt65Sgd: 330100, monthlyPayoutFrom65Sgd: 1780, monthlyPayoutFrom70Sgd: 2380 },
      { raAt55Sgd: 300000, raAt65Sgd: 445600, monthlyPayoutFrom65Sgd: 2380, monthlyPayoutFrom70Sgd: 3170 },
      { raAt55Sgd: 440800, raAt65Sgd: 650100, monthlyPayoutFrom65Sgd: 3440, monthlyPayoutFrom70Sgd: 4580 },
    ]);
  });

  it('pins primary-source metadata and illustrative plan defaults', () => {
    expect(CPF_LIFE_STANDARD_PAYOUT_META.sourceName).toContain('CPF Board');
    expect(CPF_LIFE_STANDARD_PAYOUT_META.sourceUrl.startsWith('https://www.cpf.gov.sg/')).toBe(true);
    expect(CPF_LIFE_PLAN_RULES_META.sourceUrl.startsWith('https://www.cpf.gov.sg/')).toBe(true);
    expect(CPF_LIFE_STANDARD_PAYOUT_META.verifiedOn).toBe('2026-12-26');
    expect(DEFAULT_CPF_LIFE_ASSUMPTIONS).toEqual({
      escalatingInitialPayoutPctOfStandard: 80,
      escalatingAnnualGrowthPct: 2,
      basicInitialPayoutPctOfStandard: 90,
      basicPost90PayoutPctOfInitial: 95,
      basicDropAge: 90,
      projectionEndAge: 100,
    });
  });
});

describe('lookupCpfLifeStandardPayout', () => {
  it('returns exact published payouts at BRS, FRS and ERS anchors', () => {
    const brs65 = lookupCpfLifeStandardPayout(110200, 65);
    expect(brs65?.monthlyPayoutSgd).toBe(950);
    expect(brs65?.interpolatedDeferral).toBe(false);
    expect(brs65?.clampedLow).toBe(false);
    expect(brs65?.clampedHigh).toBe(false);

    const frs65 = lookupCpfLifeStandardPayout(220400, 65);
    expect(frs65?.monthlyPayoutSgd).toBe(1780);
    expect(frs65?.monthlyPayoutFrom70Sgd).toBe(2380);

    const ers70 = lookupCpfLifeStandardPayout(440800, 70);
    expect(ers70?.monthlyPayoutSgd).toBe(4580);
  });

  it('interpolates linearly between published RA rows and between ages 65 and 70', () => {
    const midpointRa = (110200 + 150000) / 2;
    const mid = lookupCpfLifeStandardPayout(midpointRa, 65);
    expect(mid?.monthlyPayoutFrom65Sgd).toBe(1100);
    expect(mid?.monthlyPayoutFrom70Sgd).toBe(1475);
    expect(mid?.monthlyPayoutSgd).toBe(1100);

    const midAge = lookupCpfLifeStandardPayout(220400, 67.5);
    expect(midAge?.monthlyPayoutSgd).toBe(2080);
    expect(midAge?.interpolatedDeferral).toBe(true);

    const age67 = lookupCpfLifeStandardPayout(220400, 67);
    expect(age67?.monthlyPayoutSgd).toBeCloseTo(1780 + (2380 - 1780) * (2 / 5), 2);
  });

  it('interpolates below the lowest row from zero and clamps above the top row with flags', () => {
    const low = lookupCpfLifeStandardPayout(25000, 65);
    expect(low?.monthlyPayoutSgd).toBe(245);
    expect(low?.clampedLow).toBe(true);
    expect(low?.clampedHigh).toBe(false);

    const betweenLowRows = lookupCpfLifeStandardPayout(70000, 65);
    expect(betweenLowRows?.monthlyPayoutSgd).toBeCloseTo(
      490 + (950 - 490) * ((70000 - 50000) / (110200 - 50000)),
      2,
    );
    expect(betweenLowRows?.clampedLow).toBe(false);

    const high = lookupCpfLifeStandardPayout(500000, 65);
    expect(high?.monthlyPayoutSgd).toBe(3440);
    expect(high?.clampedHigh).toBe(true);
  });

  it('returns null for invalid RA or payout start age outside 65-70', () => {
    expect(lookupCpfLifeStandardPayout(-1, 65)).toBeNull();
    expect(lookupCpfLifeStandardPayout(Number.NaN, 65)).toBeNull();
    expect(lookupCpfLifeStandardPayout(110200, 64.99)).toBeNull();
    expect(lookupCpfLifeStandardPayout(110200, 70.01)).toBeNull();
    expect(lookupCpfLifeStandardPayout(110200, Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('computeCpfLifePayouts', () => {
  it('projects Standard, Escalating and Basic plans with explicit confidence labels', () => {
    const input: CpfLifePayoutInput = Object.freeze({
      raAt55Sgd: 220400,
      payoutStartAge: 65,
      plan: 'escalating',
    });
    const result = computeCpfLifePayouts(input);

    expect(result.beta).toBe(true);
    expect(result.status).toBe('ok');
    expect(result.selectedPlan).toBe('escalating');
    expect(result.standardMonthlyPayoutAtStartSgd).toBe(1780);
    expect(result.sources.length).toBeGreaterThanOrEqual(2);
    expect(result.sources.every((s) => s.sourceUrl.startsWith('https://www.cpf.gov.sg/'))).toBe(true);
    expect(result.disclaimer.toLowerCase()).toContain('not financial advice');
    expect(result.disclaimer.toLowerCase()).toContain('cpf');

    const standard = result.projections.standard;
    expect(standard.confidence).toBe('official_table');
    expect(standard.monthlyPayoutAtStartSgd).toBe(1780);
    expect(standard.yearly[0].age).toBe(65);
    expect(standard.yearly[standard.yearly.length - 1].age).toBe(100);
    expect(standard.yearly.every((p) => p.monthlyPayoutSgd === 1780)).toBe(true);
    expectFiniteSchedule(standard.yearly);

    const escalating = result.projections.escalating;
    expect(escalating.confidence).toBe('official_rule_estimate');
    expect(escalating.monthlyPayoutAtStartSgd).toBe(1424);
    expect(escalating.yearly[0].monthlyPayoutSgd).toBe(1424);
    expect(escalating.yearly[5].age).toBe(70);
    expect(escalating.yearly[5].monthlyPayoutSgd).toBeCloseTo(1424 * Math.pow(1.02, 5), 2);
    expect(escalating.yearly[5].monthlyPayoutSgd).toBeGreaterThan(escalating.yearly[0].monthlyPayoutSgd);
    expectFiniteSchedule(escalating.yearly);

    const basic = result.projections.basic;
    expect(basic.confidence).toBe('illustrative_model');
    expect(basic.monthlyPayoutAtStartSgd).toBe(1602);
    const at89 = basic.yearly.find((p) => p.age === 89);
    const at90 = basic.yearly.find((p) => p.age === 90);
    expect(at89?.monthlyPayoutSgd).toBe(1602);
    expect(at90?.monthlyPayoutSgd).toBe(1521.9);
    expectFiniteSchedule(basic.yearly);
  });

  it('applies deferral interpolation to all plan starting payouts', () => {
    const result = computeCpfLifePayouts({ raAt55Sgd: 220400, payoutStartAge: 70 });
    expect(result.projections.standard.monthlyPayoutAtStartSgd).toBe(2380);
    expect(result.projections.escalating.monthlyPayoutAtStartSgd).toBe(1904);
    expect(result.projections.basic.monthlyPayoutAtStartSgd).toBe(2142);
    expect(result.projections.standard.yearly[0].age).toBe(70);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.warnings.join(' ').toLowerCase()).toContain('estimate');
  });

  it('warns for RA below the auto-inclusion threshold, below the table floor and above ERS', () => {
    const belowThreshold = computeCpfLifePayouts({ raAt55Sgd: 40000 });
    expect(belowThreshold.status).toBe('ok');
    expect(belowThreshold.warnings.join(' ')).toMatch(/60,000|60000/);
    expect(belowThreshold.warnings.join(' ')).toMatch(/50,000|50000/);
    expect(Number.isFinite(belowThreshold.standardMonthlyPayoutAtStartSgd)).toBe(true);

    const aboveTop = computeCpfLifePayouts({ raAt55Sgd: 500000 });
    expect(aboveTop.status).toBe('ok');
    expect(aboveTop.warnings.join(' ')).toMatch(/440,800|440800/);
    expect(aboveTop.standardMonthlyPayoutAtStartSgd).toBe(3440);
  });

  it('handles mid-range deferral with a warning and flags Basic estimate assumptions', () => {
    const result = computeCpfLifePayouts({ raAt55Sgd: 220400, payoutStartAge: 67.5 });
    expect(result.warnings.join(' ')).toMatch(/interpolat/i);
    expect(result.warnings.join(' ')).toMatch(/Basic/);
    expect(result.projections.basic.notes.join(' ')).toMatch(/illustrative|not published/i);
    expect(result.standardMonthlyPayoutAtStartSgd).toBe(2080);
  });

  it('returns invalid_inputs with empty schedules for bad values', () => {
    const badRa = computeCpfLifePayouts({ raAt55Sgd: -1 });
    expect(badRa.status).toBe('invalid_inputs');
    expect(badRa.standardMonthlyPayoutAtStartSgd).toBeNull();
    expect(badRa.projections.standard.yearly).toEqual([]);
    expect(badRa.projections.escalating.yearly).toEqual([]);
    expect(badRa.projections.basic.yearly).toEqual([]);
    expect(badRa.warnings.length).toBeGreaterThan(0);

    const badAge = computeCpfLifePayouts({ raAt55Sgd: 220400, payoutStartAge: 71 });
    expect(badAge.status).toBe('invalid_inputs');
    expect(badAge.warnings.length).toBeGreaterThan(0);

    const badEnd = computeCpfLifePayouts({
      raAt55Sgd: 220400,
      assumptions: { projectionEndAge: 60 },
    });
    expect(badEnd.status).toBe('invalid_inputs');
    expect(badEnd.warnings.length).toBeGreaterThan(0);
  });
});
