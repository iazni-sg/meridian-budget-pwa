import { describe, expect, it } from 'vitest';
import {
  annualizedPremiumSgd,
  buildPolicyRenewalReminders,
  computeProtectionSummary,
  parsePoliciesFromSettings,
  sanitizePolicyText,
  serializePoliciesForSettings,
  type InsurancePolicy,
} from '../insurancePolicies';

const AS_OF = '2026-12-20';

function makePolicy(overrides: Partial<InsurancePolicy> = {}): InsurancePolicy {
  return {
    id: 'pol-term-1',
    insurer: 'AIA',
    policyName: 'Term Life Cover',
    policyType: 'Term Life',
    status: 'Active',
    premiumAmountSgd: 100,
    premiumFrequency: 'Monthly',
    nextRenewalDate: '2027-01-15',
    sumAssuredSgd: 500000,
    isIlp: false,
    ...overrides,
  };
}

describe('insurancePolicies', () => {
  it('normalizes premiums to an annual figure per frequency', () => {
    expect(annualizedPremiumSgd(makePolicy({ premiumAmountSgd: 100, premiumFrequency: 'Monthly' }))).toBe(1200);
    expect(annualizedPremiumSgd(makePolicy({ premiumAmountSgd: 300, premiumFrequency: 'Quarterly' }))).toBe(1200);
    expect(annualizedPremiumSgd(makePolicy({ premiumAmountSgd: 600, premiumFrequency: 'Semi-Annual' }))).toBe(1200);
    expect(annualizedPremiumSgd(makePolicy({ premiumAmountSgd: 1200, premiumFrequency: 'Annual' }))).toBe(1200);
  });

  it('excludes Paid-Up and Lapsed from premiums, keeps CSV separate from cashflow', () => {
    const policies = [
      makePolicy({ id: 'active-ilp', policyType: 'ILP', isIlp: true, premiumAmountSgd: 200, sumAssuredSgd: 100000, cashSurrenderValueSgd: 50000 }),
      makePolicy({ id: 'paid-up-wl', policyType: 'Whole Life', status: 'Paid-Up', premiumAmountSgd: 500, premiumFrequency: 'Annual', sumAssuredSgd: 80000, cashSurrenderValueSgd: 20000 }),
      makePolicy({ id: 'lapsed-term', status: 'Lapsed', premiumAmountSgd: 999, sumAssuredSgd: 999999, cashSurrenderValueSgd: 99999 }),
    ];

    const summary = computeProtectionSummary(policies, AS_OF);
    expect(summary.totalAnnualizedPremiumSgd).toBe(2400);
    expect(summary.monthlyPremiumEquivalentSgd).toBe(200);
    expect(summary.totalCashSurrenderValueSgd).toBe(70000);
    expect(summary.totalSumAssuredSgd).toBe(180000);
    expect(summary.sumAssuredByPolicyType).toEqual({ ILP: 100000, 'Whole Life': 80000 });
    expect(summary).toMatchObject({ activeCount: 1, paidUpCount: 1, lapsedCount: 1 });
  });

  it('groups sum assured by policy type for active and paid-up policies', () => {
    const policies = [
      makePolicy({ id: 'a', policyType: 'Critical Illness', sumAssuredSgd: 150000 }),
      makePolicy({ id: 'b', policyType: 'Critical Illness', sumAssuredSgd: 50000 }),
      makePolicy({ id: 'c', policyType: 'Hospitalisation / Shield', sumAssuredSgd: 0 }),
    ];
    const summary = computeProtectionSummary(policies, AS_OF);
    expect(summary.sumAssuredByPolicyType).toEqual({
      'Critical Illness': 200000,
      'Hospitalisation / Shield': 0,
    });
    expect(summary.totalSumAssuredSgd).toBe(200000);
  });

  it('counts renewals within 30/60/90 days from the as-of date', () => {
    const policies = [
      makePolicy({ id: 'd10', nextRenewalDate: '2026-12-30' }),
      makePolicy({ id: 'd45', nextRenewalDate: '2027-02-03' }),
      makePolicy({ id: 'd80', nextRenewalDate: '2027-03-10' }),
      makePolicy({ id: 'd120', nextRenewalDate: '2027-04-19' }),
      makePolicy({ id: 'past', nextRenewalDate: '2026-12-01' }),
    ];
    const summary = computeProtectionSummary(policies, AS_OF);
    expect(summary.renewalCounts).toEqual({ within30Days: 1, within60Days: 2, within90Days: 3 });
  });

  it('builds sorted renewal reminders for active policies inside the horizon only', () => {
    const policies = [
      makePolicy({ id: 'late', nextRenewalDate: '2027-03-10', policyName: 'CI Cover' }),
      makePolicy({ id: 'early', nextRenewalDate: '2026-12-30', policyName: 'Term Cover', owner: 'Alex' }),
      makePolicy({ id: 'paid-up', status: 'Paid-Up', nextRenewalDate: '2026-12-25' }),
      makePolicy({ id: 'far', nextRenewalDate: '2027-12-01' }),
    ];

    const reminders = buildPolicyRenewalReminders(policies, 90, AS_OF);
    expect(reminders.map((r) => r.policyId)).toEqual(['early', 'late']);
    expect(reminders[0]).toMatchObject({
      policyName: 'Term Cover',
      daysUntil: 10,
      premiumAmountSgd: 100,
      premiumFrequency: 'Monthly',
      annualizedPremiumSgd: 1200,
      owner: 'Alex',
    });
    expect(reminders[1].daysUntil).toBe(80);
    expect(buildPolicyRenewalReminders(policies, 0, AS_OF)).toEqual([]);
    expect(buildPolicyRenewalReminders(policies, 90, 'not-a-date')).toEqual([]);
  });

  it('handles leap-year and month-end renewal dates exactly', () => {
    const leap = makePolicy({ id: 'leap', nextRenewalDate: '2028-02-29' });
    const reminders = buildPolicyRenewalReminders([leap], 365, '2028-02-01');
    expect(reminders[0].daysUntil).toBe(28);

    const monthEnd = makePolicy({ id: 'me', nextRenewalDate: '2027-03-31' });
    expect(buildPolicyRenewalReminders([monthEnd], 90, '2027-01-31')[0].daysUntil).toBe(59);

    // 2026-02-30 is not a real calendar date: dropped on parse.
    const parsed = parsePoliciesFromSettings(
      JSON.stringify([{ ...monthEnd, id: 'bad-date', nextRenewalDate: '2026-02-30' }]),
    );
    expect(parsed).toEqual([]);
  });

  it('round-trips through Settings JSON under the insurance_policies key', () => {
    const policies = [
      makePolicy({ cashSurrenderValueSgd: 1234.5, owner: 'Alex', note: 'Synthetic note' }),
      makePolicy({ id: 'pol-2', policyType: 'ILP', isIlp: true, premiumFrequency: 'Annual', premiumAmountSgd: 2400 }),
    ];
    const serialized = serializePoliciesForSettings(policies);
    expect(JSON.parse(serialized)).toHaveProperty('insurance_policies');
    expect(parsePoliciesFromSettings(serialized)).toEqual(policies);
    // Bare array and parsed-object shapes also parse.
    expect(parsePoliciesFromSettings(JSON.stringify(policies))).toHaveLength(2);
    expect(parsePoliciesFromSettings(JSON.parse(serialized))).toHaveLength(2);
  });

  it('is resilient to malformed Settings payloads and drops invalid entries', () => {
    expect(parsePoliciesFromSettings('not json')).toEqual([]);
    expect(parsePoliciesFromSettings('{"insurance_policies":"nope"}')).toEqual([]);
    expect(parsePoliciesFromSettings(null)).toEqual([]);
    expect(parsePoliciesFromSettings(undefined)).toEqual([]);
    expect(parsePoliciesFromSettings(42)).toEqual([]);

    const mixed = parsePoliciesFromSettings(
      JSON.stringify([
        makePolicy({ id: 'good' }),
        { id: 'bad-type', policyType: 'Rocket Insurance' },
        { ...makePolicy({}), id: 'neg-premium', premiumAmountSgd: -5 },
        'garbage',
      ]),
    );
    expect(mixed.map((p) => p.id)).toEqual(['good']);
  });

  it('redacts long and letter-prefixed digit runs, sanitizes id and reminder text, and neutralizes formula prefixes', () => {
    expect(sanitizePolicyText('AIA Policy 12345678')).toBe('AIA Policy [redacted]');
    expect(sanitizePolicyText('AIA G123456789')).toBe('AIA G[redacted]');
    expect(sanitizePolicyText('=CMD|evil')).toBe("'=CMD|evil");
    expect(sanitizePolicyText('Cover 123456')).toBe('Cover 123456');

    const rawPolicy = makePolicy({
      id: 'pol-123456789',
      insurer: '=AIA',
      policyName: 'Whole Life 87654321',
      note: '+1+1 injection 99999999',
      owner: 'Account G11112222',
      nextRenewalDate: '2026-12-30',
    });

    const serialized = serializePoliciesForSettings([rawPolicy]);
    expect(serialized).not.toContain('123456789');
    expect(serialized).not.toContain('87654321');
    expect(serialized).not.toContain('99999999');
    expect(serialized).not.toContain('11112222');
    const [parsed] = parsePoliciesFromSettings(serialized);
    expect(parsed.id).toBe('pol-[redacted]');
    expect(parsed.policyName).toContain('[redacted]');
    expect(parsed.note).toContain('[redacted]');
    expect(parsed.owner).toBe('Account G[redacted]');

    // Direct reminder calls with unsanitized policies also redact and neutralize.
    const [reminder] = buildPolicyRenewalReminders([rawPolicy], 30, AS_OF);
    expect(reminder.policyId).toBe('pol-[redacted]');
    expect(reminder.insurer).toBe("'=AIA");
    expect(reminder.policyName).toContain('[redacted]');
    expect(reminder.owner).toBe('Account G[redacted]');
  });
});
