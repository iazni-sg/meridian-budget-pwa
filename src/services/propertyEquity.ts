/**
 * Pure beta optional non-liquid property equity bucket.
 *
 * Property equity is kept strictly separate from liquid net worth and is only
 * eligible for retirement drawdown illustrations behind the explicit
 * `includeInRetirementPlan` toggle. Educational illustration only — not advice.
 */

export type PropertyType = 'HDB' | 'Private' | 'Other';

export interface PropertyEquityInput {
  estimatedPropertyValueSgd: number;
  outstandingMortgageSgd?: number;
  propertyType?: PropertyType;
  leaseStartYear?: number;
  leaseTermYears?: number;
  currentYear?: number;
  cpfMoniesUsedSgd?: number;
  includeInRetirementPlan?: boolean;
}

export interface PropertyEquityResult {
  beta: true;
  educationalOnly: true;
  status: 'ok' | 'invalid_inputs';
  disclaimer: string;
  includedInRetirementPlan: boolean;
  isLiquid: false;
  estimatedPropertyValueSgd: number;
  outstandingMortgageSgd: number;
  netEquitySgd: number;
  equityRatioPct: number;
  propertyType: PropertyType | null;
  leaseRemainingYears: number | null;
  cpfMoniesUsedSgd: number;
  notes: string[];
  warnings: string[];
}

const PROPERTY_EQUITY_DISCLAIMER =
  'Beta educational illustration only — not financial advice. Property value, mortgage and lease ' +
  'details are user-entered estimates; verify valuation, CPF Board and HDB rules before relying on ' +
  'property equity for retirement.';

const LEASE_REVIEW_THRESHOLD_YEARS = 60;

function round2(value: number): number {
  const rounded = Number(value.toFixed(2));
  return rounded === 0 ? 0 : rounded;
}

function isFiniteNonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

function isValidPropertyType(value: unknown): value is PropertyType {
  return value === 'HDB' || value === 'Private' || value === 'Other';
}

export function computePropertyEquityBucket(input: PropertyEquityInput): PropertyEquityResult {
  const warnings: string[] = [];
  const notes: string[] = [];

  const value = input.estimatedPropertyValueSgd;
  const mortgage = input.outstandingMortgageSgd ?? 0;
  const cpfUsed = input.cpfMoniesUsedSgd ?? 0;
  const include = input.includeInRetirementPlan === true;

  if (!isFiniteNonNegative(value)) {
    warnings.push('Estimated property value must be a finite non-negative number.');
  }
  if (!isFiniteNonNegative(mortgage)) {
    warnings.push('Outstanding mortgage must be a finite non-negative number.');
  }
  if (!isFiniteNonNegative(cpfUsed)) {
    warnings.push('CPF monies used for the property must be a finite non-negative number.');
  }
  if (input.propertyType !== undefined && !isValidPropertyType(input.propertyType)) {
    warnings.push('Property type must be HDB, Private or Other.');
  }

  const hasAnyLeaseField =
    input.leaseStartYear !== undefined ||
    input.leaseTermYears !== undefined ||
    input.currentYear !== undefined;
  const hasAllLeaseFields =
    input.leaseStartYear !== undefined &&
    input.leaseTermYears !== undefined &&
    input.currentYear !== undefined;

  if (hasAnyLeaseField) {
    if (!hasAllLeaseFields) {
      warnings.push('Lease start year, lease term years and current year are required together.');
    } else if (
      !Number.isFinite(input.leaseStartYear) ||
      !Number.isFinite(input.leaseTermYears) ||
      !Number.isFinite(input.currentYear) ||
      input.leaseStartYear! < 1800 ||
      input.leaseTermYears! <= 0 ||
      input.currentYear! < 1900
    ) {
      warnings.push('Lease details must be finite valid years and a positive lease term.');
    }
  }

  notes.push(
    'Non-liquid bucket: excluded from liquid net worth and retirement drawdown unless the explicit includeInRetirementPlan toggle is on.',
  );
  if (include) {
    notes.push(
      'Explicit includeInRetirementPlan toggle is on: this illiquid net equity may be shown in a drawdown illustration, but it cannot be spent like cash.',
    );
  }
  notes.push(
    'CPF monies used for the property are reported informationally and are not deducted from net equity; CPF Board rules on property and retirement payouts are not modelled.',
  );

  if (warnings.length > 0) {
    return {
      beta: true,
      educationalOnly: true,
      status: 'invalid_inputs',
      disclaimer: PROPERTY_EQUITY_DISCLAIMER,
      includedInRetirementPlan: include,
      isLiquid: false,
      estimatedPropertyValueSgd: Number.isFinite(value) ? Math.max(0, round2(value)) : 0,
      outstandingMortgageSgd: Number.isFinite(mortgage) ? Math.max(0, round2(mortgage)) : 0,
      netEquitySgd: 0,
      equityRatioPct: 0,
      propertyType: isValidPropertyType(input.propertyType) ? input.propertyType : null,
      leaseRemainingYears: null,
      cpfMoniesUsedSgd: Number.isFinite(cpfUsed) ? Math.max(0, round2(cpfUsed)) : 0,
      notes,
      warnings,
    };
  }

  const safeValue = round2(value);
  const safeMortgage = round2(mortgage);
  const rawNetEquity = safeValue - safeMortgage;
  if (rawNetEquity < 0) {
    warnings.push(
      'Outstanding mortgage exceeds the estimated property value (underwater); net equity is floored at zero for this bucket.',
    );
  }
  const netEquity = Math.max(0, round2(rawNetEquity));
  const equityRatioPct = safeValue > 0 ? round2((netEquity / safeValue) * 100) : 0;

  let leaseRemainingYears: number | null = null;
  if (hasAllLeaseFields) {
    const leaseEndYear = input.leaseStartYear! + input.leaseTermYears!;
    leaseRemainingYears = Math.max(0, round2(leaseEndYear - input.currentYear!));
    if (leaseRemainingYears === 0) {
      warnings.push(
        'Lease has expired (0 years remaining); review property value and HDB/CPF rules before counting any equity.',
      );
    } else if (leaseRemainingYears <= LEASE_REVIEW_THRESHOLD_YEARS) {
      const suffix =
        leaseRemainingYears <= 30 ? ' — at or below 30 years remaining' : ' — below 60 years remaining';
      warnings.push(
        `Remaining lease is ${leaseRemainingYears} years${suffix}; lease decay reduces value over time and HDB/CPF rules may limit retirement use.`,
      );
    }
  } else {
    notes.push('Lease term not supplied; lease-decay not assessed.');
  }

  return {
    beta: true,
    educationalOnly: true,
    status: 'ok',
    disclaimer: PROPERTY_EQUITY_DISCLAIMER,
    includedInRetirementPlan: include,
    isLiquid: false,
    estimatedPropertyValueSgd: safeValue,
    outstandingMortgageSgd: safeMortgage,
    netEquitySgd: netEquity,
    equityRatioPct,
    propertyType: isValidPropertyType(input.propertyType) ? input.propertyType : null,
    leaseRemainingYears,
    cpfMoniesUsedSgd: round2(cpfUsed),
    notes,
    warnings,
  };
}
