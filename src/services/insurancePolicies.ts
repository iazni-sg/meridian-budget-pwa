import { sanitizeForSheetCell } from '../security/sanitize';
import { validateISODate } from '../security/validation';

/**
 * Pure AIA+/SG protection & ILP insurance policy engine.
 *
 * Policies are protection/wealth metadata only: premiums, sum assured and
 * cash surrender value are kept strictly separate from liquid cashflow and
 * the Emergency Fund runway (same separation philosophy as CPF/SRS in
 * singaporeWealth.ts). Metadata persists as compact JSON inside the
 * existing Settings tab (key `insurance_policies`) so Schema v3 needs no
 * new mandatory Sheet tab. Real policy numbers must never be stored: all
 * free text passes through sanitizePolicyText, which also redacts long
 * digit runs.
 */
export type InsurancePolicyType =
  | 'Term Life'
  | 'Whole Life'
  | 'Hospitalisation / Shield'
  | 'Critical Illness'
  | 'ILP'
  | 'Endowment'
  | 'Accident';

export type InsurancePolicyStatus = 'Active' | 'Paid-Up' | 'Lapsed';

export type PremiumFrequency = 'Monthly' | 'Quarterly' | 'Semi-Annual' | 'Annual';

export interface InsurancePolicy {
  id: string;
  insurer: string; // e.g. 'AIA'
  policyName: string;
  policyType: InsurancePolicyType;
  status: InsurancePolicyStatus;
  premiumAmountSgd: number;
  premiumFrequency: PremiumFrequency;
  nextRenewalDate: string; // YYYY-MM-DD
  sumAssuredSgd: number;
  cashSurrenderValueSgd?: number;
  isIlp: boolean;
  owner?: string;
  note?: string;
}

export interface ProtectionSummary {
  /** Active policies only. */
  totalAnnualizedPremiumSgd: number;
  monthlyPremiumEquivalentSgd: number;
  /** Active + Paid-Up (in-force) policies, grouped by policy type (only types present). */
  sumAssuredByPolicyType: Partial<Record<InsurancePolicyType, number>>;
  totalSumAssuredSgd: number;
  /** Active + Paid-Up (excludes Lapsed): non-liquid wealth add-on, never cashflow. */
  totalCashSurrenderValueSgd: number;
  activeCount: number;
  paidUpCount: number;
  lapsedCount: number;
  renewalCounts: { within30Days: number; within60Days: number; within90Days: number };
}

export interface PolicyRenewalReminder {
  policyId: string;
  policyName: string;
  policyType: InsurancePolicyType;
  insurer: string;
  nextRenewalDate: string;
  daysUntil: number;
  premiumAmountSgd: number;
  premiumFrequency: PremiumFrequency;
  annualizedPremiumSgd: number;
  owner?: string;
}

export const INSURANCE_POLICIES_SETTINGS_KEY = 'insurance_policies';

const POLICY_TYPES: ReadonlySet<string> = new Set([
  'Term Life',
  'Whole Life',
  'Hospitalisation / Shield',
  'Critical Illness',
  'ILP',
  'Endowment',
  'Accident',
]);
const POLICY_STATUSES: ReadonlySet<string> = new Set(['Active', 'Paid-Up', 'Lapsed']);
const PREMIUM_FREQUENCIES: ReadonlySet<string> = new Set(['Monthly', 'Quarterly', 'Semi-Annual', 'Annual']);
const PERIODS_PER_YEAR: Record<PremiumFrequency, number> = {
  Monthly: 12,
  Quarterly: 4,
  'Semi-Annual': 2,
  Annual: 1,
};
// Match 7+ consecutive digits even when letter-prefixed (e.g. G123456789).
const LONG_DIGIT_RUN_RE = /(?<!\d)\d{7,}(?!\d)/g;
const DAY_MS = 86_400_000;

function round2(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
}

/**
 * Redacts likely policy/account numbers (7+ digit runs) and neutralizes
 * spreadsheet formula prefixes on any free-text policy field.
 */
export function sanitizePolicyText(value: string): string {
  return sanitizeForSheetCell(value.replace(LONG_DIGIT_RUN_RE, '[redacted]'));
}

function sanitizePolicy(policy: InsurancePolicy): InsurancePolicy {
  const clean: InsurancePolicy = {
    ...policy,
    id: sanitizePolicyText(policy.id),
    insurer: sanitizePolicyText(policy.insurer),
    policyName: sanitizePolicyText(policy.policyName),
  };
  if (policy.owner !== undefined) clean.owner = sanitizePolicyText(policy.owner);
  if (policy.note !== undefined) clean.note = sanitizePolicyText(policy.note);
  if (policy.cashSurrenderValueSgd !== undefined) {
    clean.cashSurrenderValueSgd = round2(policy.cashSurrenderValueSgd);
  }
  return clean;
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function parsePolicyEntry(entry: unknown): InsurancePolicy | null {
  if (typeof entry !== 'object' || entry === null) return null;
  const raw = entry as Record<string, unknown>;
  if (typeof raw.id !== 'string' || raw.id.trim() === '') return null;
  if (typeof raw.policyType !== 'string' || !POLICY_TYPES.has(raw.policyType)) return null;
  if (typeof raw.status !== 'string' || !POLICY_STATUSES.has(raw.status)) return null;
  if (typeof raw.premiumFrequency !== 'string' || !PREMIUM_FREQUENCIES.has(raw.premiumFrequency)) return null;
  if (!isNonNegativeFinite(raw.premiumAmountSgd)) return null;
  if (typeof raw.nextRenewalDate !== 'string' || !validateISODate(raw.nextRenewalDate)) return null;

  const policy: InsurancePolicy = {
    id: raw.id,
    insurer: typeof raw.insurer === 'string' && raw.insurer.trim() !== '' ? raw.insurer : 'AIA',
    policyName: typeof raw.policyName === 'string' ? raw.policyName : '',
    policyType: raw.policyType as InsurancePolicyType,
    status: raw.status as InsurancePolicyStatus,
    premiumAmountSgd: round2(raw.premiumAmountSgd),
    premiumFrequency: raw.premiumFrequency as PremiumFrequency,
    nextRenewalDate: raw.nextRenewalDate,
    sumAssuredSgd: isNonNegativeFinite(raw.sumAssuredSgd) ? round2(raw.sumAssuredSgd) : 0,
    isIlp: raw.isIlp === true,
  };
  if (isNonNegativeFinite(raw.cashSurrenderValueSgd)) {
    policy.cashSurrenderValueSgd = round2(raw.cashSurrenderValueSgd);
  }
  if (typeof raw.owner === 'string' && raw.owner.trim() !== '') policy.owner = raw.owner;
  if (typeof raw.note === 'string' && raw.note.trim() !== '') policy.note = raw.note;
  return sanitizePolicy(policy);
}

/**
 * Serialize policies to the compact JSON stored under Settings key
 * `insurance_policies`. Output never contains long digit runs (likely
 * policy numbers) or unsanitized formula-leading text.
 */
export function serializePoliciesForSettings(policies: InsurancePolicy[]): string {
  const clean = policies.map(sanitizePolicy);
  return JSON.stringify({ [INSURANCE_POLICIES_SETTINGS_KEY]: clean });
}

/**
 * Parse Settings JSON back into validated policies. Accepts the serialized
 * `{ insurance_policies: [...] }` object, a bare JSON array string, or a
 * parsed object with that key. Malformed input yields [] (never throws);
 * invalid entries are dropped individually.
 */
export function parsePoliciesFromSettings(raw: unknown): InsurancePolicy[] {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  let list: unknown;
  if (Array.isArray(value)) {
    list = value;
  } else if (typeof value === 'object' && value !== null) {
    list = (value as Record<string, unknown>)[INSURANCE_POLICIES_SETTINGS_KEY];
  }
  if (!Array.isArray(list)) return [];
  const policies: InsurancePolicy[] = [];
  for (const entry of list) {
    const parsed = parsePolicyEntry(entry);
    if (parsed) policies.push(parsed);
  }
  return policies;
}

export function annualizedPremiumSgd(policy: InsurancePolicy): number {
  return round2(policy.premiumAmountSgd * PERIODS_PER_YEAR[policy.premiumFrequency]);
}

function utcDayMs(isoDate: string): number | null {
  if (!validateISODate(isoDate)) return null;
  const [year, month, day] = isoDate.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

function daysUntil(asOfDate: string, targetDate: string): number | null {
  const from = utcDayMs(asOfDate);
  const to = utcDayMs(targetDate);
  if (from === null || to === null) return null;
  return Math.round((to - from) / DAY_MS);
}

export function computeProtectionSummary(
  policies: InsurancePolicy[],
  asOfDate: string,
): ProtectionSummary {
  let totalAnnualized = 0;
  let totalSumAssured = 0;
  let totalCsv = 0;
  let activeCount = 0;
  let paidUpCount = 0;
  let lapsedCount = 0;
  const byType: Partial<Record<InsurancePolicyType, number>> = {};
  const renewalCounts = { within30Days: 0, within60Days: 0, within90Days: 0 };

  for (const policy of policies) {
    if (policy.status === 'Lapsed') {
      lapsedCount += 1;
      continue;
    }
    if (policy.status === 'Paid-Up') {
      paidUpCount += 1;
      totalSumAssured += policy.sumAssuredSgd;
      byType[policy.policyType] = round2((byType[policy.policyType] ?? 0) + policy.sumAssuredSgd);
      totalCsv += policy.cashSurrenderValueSgd ?? 0;
      continue;
    }
    activeCount += 1;
    totalAnnualized += annualizedPremiumSgd(policy);
    totalSumAssured += policy.sumAssuredSgd;
    byType[policy.policyType] = round2((byType[policy.policyType] ?? 0) + policy.sumAssuredSgd);
    totalCsv += policy.cashSurrenderValueSgd ?? 0;

    const days = daysUntil(asOfDate, policy.nextRenewalDate);
    if (days !== null && days >= 0) {
      if (days <= 30) renewalCounts.within30Days += 1;
      if (days <= 60) renewalCounts.within60Days += 1;
      if (days <= 90) renewalCounts.within90Days += 1;
    }
  }

  return {
    totalAnnualizedPremiumSgd: round2(totalAnnualized),
    monthlyPremiumEquivalentSgd: round2(totalAnnualized / 12),
    sumAssuredByPolicyType: byType,
    totalSumAssuredSgd: round2(totalSumAssured),
    totalCashSurrenderValueSgd: round2(totalCsv),
    activeCount,
    paidUpCount,
    lapsedCount,
    renewalCounts,
  };
}

export function buildPolicyRenewalReminders(
  policies: InsurancePolicy[],
  horizonDays: number,
  asOfDate: string,
): PolicyRenewalReminder[] {
  const horizon = Number.isFinite(horizonDays) && horizonDays > 0 ? Math.floor(horizonDays) : 0;
  const reminders: PolicyRenewalReminder[] = [];

  for (const policy of policies) {
    if (policy.status !== 'Active') continue;
    const days = daysUntil(asOfDate, policy.nextRenewalDate);
    if (days === null || days < 0 || days > horizon) continue;
    const reminder: PolicyRenewalReminder = {
      policyId: sanitizePolicyText(policy.id),
      policyName: sanitizePolicyText(policy.policyName),
      policyType: policy.policyType,
      insurer: sanitizePolicyText(policy.insurer),
      nextRenewalDate: policy.nextRenewalDate,
      daysUntil: days,
      premiumAmountSgd: round2(policy.premiumAmountSgd),
      premiumFrequency: policy.premiumFrequency,
      annualizedPremiumSgd: annualizedPremiumSgd(policy),
    };
    if (policy.owner !== undefined) reminder.owner = sanitizePolicyText(policy.owner);
    reminders.push(reminder);
  }

  reminders.sort((a, b) => {
    if (a.nextRenewalDate !== b.nextRenewalDate) return a.nextRenewalDate.localeCompare(b.nextRenewalDate);
    return a.policyId.localeCompare(b.policyId);
  });
  return reminders;
}
