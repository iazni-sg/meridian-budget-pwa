import type {
  AccountItem,
  AccountKind,
  CurrencyCode,
  Holding,
  PriceHistoryMap,
  Transaction,
} from '../types/finance';

export const SG_CPF_OW_MONTHLY_CEILING_SGD = 8000;
export const SG_SRS_CAP_CITIZEN_PR_SGD = 15300;
export const SG_SRS_CAP_FOREIGNER_SGD = 35700;
export const SG_RSTU_SELF_CAP_SGD = 8000;
export const SG_RSTU_FAMILY_CAP_SGD = 8000;
export const SG_OVERALL_RELIEF_CAP_SGD = 80000;

export const FX_FALLBACK_TO_SGD: Record<CurrencyCode, number> = {
  SGD: 1,
  USD: 1.34,
  GBP: 1.7,
  HKD: 0.172,
  EUR: 1.45,
  CNH: 0.185,
};

export type CpfAgeBracket =
  | '<=35'
  | '36-45'
  | '46-50'
  | '51-55'
  | '56-60'
  | '61-65'
  | '66-70'
  | '>70';

export type SgResidencyStatus = 'citizen_pr' | 'foreigner';

export interface CpfBracketRates {
  employerPct: number;
  employeePct: number;
  oaShareOfTotal: number;
  saShareOfTotal: number;
  maShareOfTotal: number;
}

// Singapore CPF rates effective 1 Jan 2026 (private sector >= S$750/mo wage band)
const CPF_2026_RATES: Record<CpfAgeBracket, CpfBracketRates> = {
  '<=35': {
    employerPct: 17,
    employeePct: 20,
    oaShareOfTotal: 0.6217,
    saShareOfTotal: 0.1621,
    maShareOfTotal: 0.2162,
  },
  '36-45': {
    employerPct: 17,
    employeePct: 20,
    oaShareOfTotal: 0.5677,
    saShareOfTotal: 0.1891,
    maShareOfTotal: 0.2432,
  },
  '46-50': {
    employerPct: 17,
    employeePct: 20,
    oaShareOfTotal: 0.5136,
    saShareOfTotal: 0.2162,
    maShareOfTotal: 0.2702,
  },
  '51-55': {
    employerPct: 16,
    employeePct: 18,
    oaShareOfTotal: 0.4411,
    saShareOfTotal: 0.25,
    maShareOfTotal: 0.3089,
  },
  '56-60': {
    employerPct: 15.5,
    employeePct: 17,
    oaShareOfTotal: 0.3846,
    saShareOfTotal: 0.2923,
    maShareOfTotal: 0.3231,
  },
  '61-65': {
    employerPct: 12,
    employeePct: 11.5,
    oaShareOfTotal: 0.1489,
    saShareOfTotal: 0.4043,
    maShareOfTotal: 0.4468,
  },
  '66-70': {
    employerPct: 9,
    employeePct: 7.5,
    oaShareOfTotal: 0.0606,
    saShareOfTotal: 0.303,
    maShareOfTotal: 0.6364,
  },
  '>70': {
    employerPct: 7.5,
    employeePct: 5,
    oaShareOfTotal: 0.08,
    saShareOfTotal: 0.08,
    maShareOfTotal: 0.84,
  },
};

export interface LiveFxRatesResult {
  rates: Record<CurrencyCode, number>;
  sources: Record<CurrencyCode, 'live' | 'fallback'>;
}

export interface RetirementSummary {
  oaSgd: number;
  saSgd: number;
  maSgd: number;
  raSgd: number;
  srsSgd: number;
  totalCpfSgd: number;
  totalSrsSgd: number;
  totalRetirementSgd: number;
}

export interface CpfContributionEstimate {
  cappedWageSgd: number;
  employeeSgd: number;
  employerSgd: number;
  totalSgd: number;
  oaSgd: number;
  saSgd: number;
  maSgd: number;
  totalRatePct: number;
}

export interface SgTaxReliefSummary {
  srsCapSgd: number;
  srsEligibleSgd: number;
  srsRemainingSgd: number;
  rstuSelfCapSgd: number;
  rstuSelfEligibleSgd: number;
  rstuSelfRemainingSgd: number;
  rstuFamilyCapSgd: number;
  rstuFamilyEligibleSgd: number;
  rstuFamilyRemainingSgd: number;
  overallCapSgd: number;
  totalEligibleReliefSgd: number;
  overallRemainingSgd: number;
  estimatedTaxSavedSgd: number;
}

export function isRetirementAccountKind(kind: AccountKind): boolean {
  return (
    kind === 'CPF_OA' ||
    kind === 'CPF_SA' ||
    kind === 'CPF_MA' ||
    kind === 'CPF_RA' ||
    kind === 'SRS'
  );
}

export function isLiquidCashAccountKind(kind: AccountKind): boolean {
  return kind === 'Cash' || kind === 'Savings';
}

export function formatAccountKindLabel(kind: AccountKind): string {
  switch (kind) {
    case 'CPF_OA':
      return 'CPF OA';
    case 'CPF_SA':
      return 'CPF SA';
    case 'CPF_MA':
      return 'CPF MA';
    case 'CPF_RA':
      return 'CPF RA';
    case 'SRS':
      return 'SRS';
    case 'CreditCard':
      return 'Credit Card';
    default:
      return kind;
  }
}

function getLatestClose(
  priceHistory: PriceHistoryMap | undefined,
  ticker: string,
): number | null {
  const pts = priceHistory?.[ticker]?.points;
  if (!pts || pts.length === 0) return null;
  for (let i = pts.length - 1; i >= 0; i -= 1) {
    const close = pts[i]?.close;
    if (Number.isFinite(close) && close > 0) {
      return close;
    }
  }
  return null;
}

export function resolveLiveFxRates(
  priceHistory?: PriceHistoryMap,
  holdings?: ReadonlyArray<Holding>,
): LiveFxRatesResult {
  const rates: Record<CurrencyCode, number> = { ...FX_FALLBACK_TO_SGD };
  const sources: Record<CurrencyCode, 'live' | 'fallback'> = {
    SGD: 'live',
    USD: 'fallback',
    GBP: 'fallback',
    EUR: 'fallback',
    HKD: 'fallback',
    CNH: 'fallback',
  };

  const pairs: ReadonlyArray<{ ccy: CurrencyCode; ticker: string }> = [
    { ccy: 'USD', ticker: 'CURRENCY:USDSGD' },
    { ccy: 'GBP', ticker: 'CURRENCY:GBPSGD' },
    { ccy: 'EUR', ticker: 'CURRENCY:EURSGD' },
    { ccy: 'HKD', ticker: 'CURRENCY:HKDSGD' },
    { ccy: 'CNH', ticker: 'CURRENCY:CNYSGD' },
  ];

  for (const { ccy, ticker } of pairs) {
    const fromHistory = getLatestClose(priceHistory, ticker);
    if (fromHistory !== null) {
      rates[ccy] = fromHistory;
      sources[ccy] = 'live';
      continue;
    }
    const fromHolding = holdings?.find(
      (h) => h.currency === ccy && Number.isFinite(h.fxToSgd) && h.fxToSgd > 0,
    );
    if (fromHolding) {
      rates[ccy] = fromHolding.fxToSgd;
      sources[ccy] = fromHolding.fromLiveFormula ? 'live' : 'fallback';
    }
  }

  return { rates, sources };
}

export function resolveAccountBalanceSgd(
  account: AccountItem,
  fxRates: Record<CurrencyCode, number> = FX_FALLBACK_TO_SGD,
): number {
  const ccy = account.currency;
  if (
    ccy &&
    ccy !== 'SGD' &&
    typeof account.nativeBalance === 'number' &&
    Number.isFinite(account.nativeBalance)
  ) {
    const rate = fxRates[ccy];
    if (Number.isFinite(rate) && rate > 0) {
      return Number((account.nativeBalance * rate).toFixed(2));
    }
  }
  return Number.isFinite(account.balanceSgd) ? account.balanceSgd : 0;
}

export function summarizeRetirementAccounts(
  accounts: ReadonlyArray<AccountItem>,
): RetirementSummary {
  let oaSgd = 0;
  let saSgd = 0;
  let maSgd = 0;
  let raSgd = 0;
  let srsSgd = 0;

  for (const acct of accounts) {
    const bal = Math.max(0, Number.isFinite(acct.balanceSgd) ? acct.balanceSgd : 0);
    switch (acct.kind) {
      case 'CPF_OA':
        oaSgd += bal;
        break;
      case 'CPF_SA':
        saSgd += bal;
        break;
      case 'CPF_MA':
        maSgd += bal;
        break;
      case 'CPF_RA':
        raSgd += bal;
        break;
      case 'SRS':
        srsSgd += bal;
        break;
      default:
        break;
    }
  }

  const totalCpfSgd = oaSgd + saSgd + maSgd + raSgd;
  const totalSrsSgd = srsSgd;
  return {
    oaSgd: Number(oaSgd.toFixed(2)),
    saSgd: Number(saSgd.toFixed(2)),
    maSgd: Number(maSgd.toFixed(2)),
    raSgd: Number(raSgd.toFixed(2)),
    srsSgd: Number(srsSgd.toFixed(2)),
    totalCpfSgd: Number(totalCpfSgd.toFixed(2)),
    totalSrsSgd: Number(totalSrsSgd.toFixed(2)),
    totalRetirementSgd: Number((totalCpfSgd + totalSrsSgd).toFixed(2)),
  };
}

export function estimateMonthlyCpfContribution(params: {
  grossMonthlyWageSgd: number;
  ageBracket: CpfAgeBracket;
}): CpfContributionEstimate {
  const safeGross = Math.max(
    0,
    Number.isFinite(params.grossMonthlyWageSgd) ? params.grossMonthlyWageSgd : 0,
  );
  const cappedWageSgd = Math.min(safeGross, SG_CPF_OW_MONTHLY_CEILING_SGD);
  const rate = CPF_2026_RATES[params.ageBracket] ?? CPF_2026_RATES['<=35'];
  const employeeSgd = Math.floor(cappedWageSgd * (rate.employeePct / 100));
  const employerRaw = Math.round(cappedWageSgd * (rate.employerPct / 100));
  const totalSgd = Math.round(
    cappedWageSgd * ((rate.employeePct + rate.employerPct) / 100),
  );
  const employerSgd = Math.max(employerRaw, totalSgd - employeeSgd);

  const maSgd = Number((totalSgd * rate.maShareOfTotal).toFixed(2));
  const saSgd = Number((totalSgd * rate.saShareOfTotal).toFixed(2));
  const oaSgd = Number(Math.max(0, totalSgd - maSgd - saSgd).toFixed(2));

  return {
    cappedWageSgd: Number(cappedWageSgd.toFixed(2)),
    employeeSgd,
    employerSgd,
    totalSgd,
    oaSgd,
    saSgd,
    maSgd,
    totalRatePct: Number((rate.employerPct + rate.employeePct).toFixed(1)),
  };
}

export function computeSgTaxReliefSummary(params: {
  srsYtdSgd: number;
  cpfCashTopUpSelfSgd: number;
  cpfCashTopUpFamilySgd: number;
  residencyStatus: SgResidencyStatus;
  marginalTaxRatePct: number;
}): SgTaxReliefSummary {
  const srsCapSgd =
    params.residencyStatus === 'foreigner'
      ? SG_SRS_CAP_FOREIGNER_SGD
      : SG_SRS_CAP_CITIZEN_PR_SGD;
  const safeSrs = Math.max(0, Number.isFinite(params.srsYtdSgd) ? params.srsYtdSgd : 0);
  const safeSelf = Math.max(
    0,
    Number.isFinite(params.cpfCashTopUpSelfSgd) ? params.cpfCashTopUpSelfSgd : 0,
  );
  const safeFamily = Math.max(
    0,
    Number.isFinite(params.cpfCashTopUpFamilySgd) ? params.cpfCashTopUpFamilySgd : 0,
  );
  const safeRate = Math.max(
    0,
    Math.min(24, Number.isFinite(params.marginalTaxRatePct) ? params.marginalTaxRatePct : 0),
  );

  const srsEligibleSgd = Math.min(safeSrs, srsCapSgd);
  const rstuSelfEligibleSgd = Math.min(safeSelf, SG_RSTU_SELF_CAP_SGD);
  const rstuFamilyEligibleSgd = Math.min(safeFamily, SG_RSTU_FAMILY_CAP_SGD);

  const uncappedTotal = srsEligibleSgd + rstuSelfEligibleSgd + rstuFamilyEligibleSgd;
  const totalEligibleReliefSgd = Math.min(uncappedTotal, SG_OVERALL_RELIEF_CAP_SGD);
  const overallRemainingSgd = Math.max(0, SG_OVERALL_RELIEF_CAP_SGD - totalEligibleReliefSgd);
  const estimatedTaxSavedSgd = Number(
    (totalEligibleReliefSgd * (safeRate / 100)).toFixed(2),
  );

  return {
    srsCapSgd,
    srsEligibleSgd: Number(srsEligibleSgd.toFixed(2)),
    srsRemainingSgd: Number(Math.max(0, srsCapSgd - srsEligibleSgd).toFixed(2)),
    rstuSelfCapSgd: SG_RSTU_SELF_CAP_SGD,
    rstuSelfEligibleSgd: Number(rstuSelfEligibleSgd.toFixed(2)),
    rstuSelfRemainingSgd: Number(
      Math.max(0, SG_RSTU_SELF_CAP_SGD - rstuSelfEligibleSgd).toFixed(2),
    ),
    rstuFamilyCapSgd: SG_RSTU_FAMILY_CAP_SGD,
    rstuFamilyEligibleSgd: Number(rstuFamilyEligibleSgd.toFixed(2)),
    rstuFamilyRemainingSgd: Number(
      Math.max(0, SG_RSTU_FAMILY_CAP_SGD - rstuFamilyEligibleSgd).toFixed(2),
    ),
    overallCapSgd: SG_OVERALL_RELIEF_CAP_SGD,
    totalEligibleReliefSgd: Number(totalEligibleReliefSgd.toFixed(2)),
    overallRemainingSgd: Number(overallRemainingSgd.toFixed(2)),
    estimatedTaxSavedSgd,
  };
}

export function collectHouseholdOwners(
  transactions: ReadonlyArray<Transaction>,
  accounts: ReadonlyArray<AccountItem>,
): string[] {
  const byLower = new Map<string, string>();
  const record = (raw: string | undefined) => {
    const clean = (raw ?? '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    const existing = byLower.get(key);
    if (!existing) {
      byLower.set(key, clean);
      return;
    }
    const existingStartsUpper = existing[0] === existing[0].toUpperCase();
    const cleanStartsUpper = clean[0] === clean[0].toUpperCase();
    if (!existingStartsUpper && cleanStartsUpper) {
      byLower.set(key, clean);
    }
  };
  for (const acct of accounts) record(acct.owner);
  for (const txn of transactions) record(txn.owner);
  return Array.from(byLower.values()).sort((a, b) => a.localeCompare(b));
}

export function filterTransactionsByOwner(
  transactions: ReadonlyArray<Transaction>,
  ownerFilter: string,
): Transaction[] {
  const key = ownerFilter.trim().toLowerCase();
  if (!key || key === 'all') return transactions.slice();
  return transactions.filter((t) => (t.owner ?? '').trim().toLowerCase() === key);
}

export function filterAccountsByOwner(
  accounts: ReadonlyArray<AccountItem>,
  ownerFilter: string,
): AccountItem[] {
  const key = ownerFilter.trim().toLowerCase();
  if (!key || key === 'all') return accounts.slice();
  return accounts.filter((a) => (a.owner ?? '').trim().toLowerCase() === key);
}
