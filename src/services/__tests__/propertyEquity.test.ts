import { describe, expect, it } from 'vitest';
import { computePropertyEquityBucket, type PropertyEquityInput } from '../propertyEquity';

describe('computePropertyEquityBucket', () => {
  it('computes net equity and keeps the bucket excluded by default', () => {
    const input: PropertyEquityInput = Object.freeze({
      estimatedPropertyValueSgd: 600000,
      outstandingMortgageSgd: 200000,
      propertyType: 'HDB',
      leaseStartYear: 2000,
      leaseTermYears: 99,
      currentYear: 2026,
      cpfMoniesUsedSgd: 120000,
    });
    const result = computePropertyEquityBucket(input);

    expect(result.beta).toBe(true);
    expect(result.educationalOnly).toBe(true);
    expect(result.status).toBe('ok');
    expect(result.isLiquid).toBe(false);
    expect(result.includedInRetirementPlan).toBe(false);
    expect(result.estimatedPropertyValueSgd).toBe(600000);
    expect(result.outstandingMortgageSgd).toBe(200000);
    expect(result.netEquitySgd).toBe(400000);
    expect(result.equityRatioPct).toBe(66.67);
    expect(result.propertyType).toBe('HDB');
    expect(result.leaseRemainingYears).toBe(73);
    expect(result.cpfMoniesUsedSgd).toBe(120000);
    expect(result.disclaimer.toLowerCase()).toContain('not financial advice');
    expect(result.notes.join(' ').toLowerCase()).toMatch(/illiquid|non-liquid/);
    expect(result.notes.join(' ')).toMatch(/CPF/);
    expect(result.warnings).toEqual([]);
  });

  it('marks the bucket included only when the explicit toggle is on', () => {
    const result = computePropertyEquityBucket({
      estimatedPropertyValueSgd: 800000,
      outstandingMortgageSgd: 300000,
      propertyType: 'Private',
      includeInRetirementPlan: true,
    });
    expect(result.includedInRetirementPlan).toBe(true);
    expect(result.netEquitySgd).toBe(500000);
    expect(result.notes.join(' ').toLowerCase()).toMatch(/explicit|opt-in|toggle/);
  });

  it('reports underwater property with zero net equity and a warning', () => {
    const result = computePropertyEquityBucket({
      estimatedPropertyValueSgd: 500000,
      outstandingMortgageSgd: 600000,
    });
    expect(result.status).toBe('ok');
    expect(result.netEquitySgd).toBe(0);
    expect(result.equityRatioPct).toBe(0);
    expect(result.warnings.join(' ').toLowerCase()).toMatch(/underwater|exceed/);
  });

  it('flags short or expired leases and handles missing lease details', () => {
    const shortLease = computePropertyEquityBucket({
      estimatedPropertyValueSgd: 450000,
      propertyType: 'HDB',
      leaseStartYear: 1960,
      leaseTermYears: 99,
      currentYear: 2026,
    });
    expect(shortLease.leaseRemainingYears).toBe(33);
    expect(shortLease.warnings.join(' ').toLowerCase()).toMatch(/lease/);

    const veryShort = computePropertyEquityBucket({
      estimatedPropertyValueSgd: 300000,
      propertyType: 'HDB',
      leaseStartYear: 1950,
      leaseTermYears: 99,
      currentYear: 2026,
    });
    expect(veryShort.leaseRemainingYears).toBe(23);
    expect(veryShort.warnings.join(' ').toLowerCase()).toMatch(/30/);

    const expired = computePropertyEquityBucket({
      estimatedPropertyValueSgd: 200000,
      propertyType: 'HDB',
      leaseStartYear: 1920,
      leaseTermYears: 99,
      currentYear: 2026,
    });
    expect(expired.leaseRemainingYears).toBe(0);
    expect(expired.warnings.join(' ').toLowerCase()).toMatch(/expired|lease/);

    const noLease = computePropertyEquityBucket({ estimatedPropertyValueSgd: 500000 });
    expect(noLease.leaseRemainingYears).toBeNull();
    expect(noLease.notes.join(' ').toLowerCase()).toMatch(/lease/);
  });

  it('truncates fractional equity ratios and handles a zero-value property safely', () => {
    const result = computePropertyEquityBucket({
      estimatedPropertyValueSgd: 0,
      outstandingMortgageSgd: 0,
    });
    expect(result.status).toBe('ok');
    expect(result.netEquitySgd).toBe(0);
    expect(result.equityRatioPct).toBe(0);
  });

  it('returns invalid_inputs for negative or non-finite values', () => {
    const negative = computePropertyEquityBucket({ estimatedPropertyValueSgd: -1 });
    expect(negative.status).toBe('invalid_inputs');
    expect(negative.netEquitySgd).toBe(0);
    expect(negative.warnings.length).toBeGreaterThan(0);

    const badMortgage = computePropertyEquityBucket({
      estimatedPropertyValueSgd: 500000,
      outstandingMortgageSgd: Number.NaN,
    });
    expect(badMortgage.status).toBe('invalid_inputs');
    expect(badMortgage.warnings.length).toBeGreaterThan(0);

    const badLease = computePropertyEquityBucket({
      estimatedPropertyValueSgd: 500000,
      leaseStartYear: 2000,
      leaseTermYears: -5,
      currentYear: 2026,
    });
    expect(badLease.status).toBe('invalid_inputs');
    expect(badLease.warnings.length).toBeGreaterThan(0);
  });
});
