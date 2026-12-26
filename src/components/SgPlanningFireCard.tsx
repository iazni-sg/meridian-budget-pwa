import { useMemo, useState } from 'react';
import type { AccountItem, MonthlySummary, NetWorthSummary } from '../types/finance';
import type { InsurancePolicy } from '../services/insurancePolicies';
import { annualizedPremiumSgd } from '../services/insurancePolicies';
import {
  buildFireInputFromAggregates,
  computeFirePlan,
  type FireHouseholdMode,
} from '../services/firePlanner';
import {
  buildCpfProjectionInputFromAccounts,
  projectCpfToAge55,
} from '../services/cpfProjector';
import {
  analyseIlpFeeDrag,
  computeInsuranceNeedsGap,
} from '../services/ilpAnalyser';
import { computeRetirementDrawdown } from '../services/retirementDecumulation';
import { computeCpfLifePayouts } from '../services/cpfLifePayout';
import {
  SG_SRS_STATUTORY_RETIREMENT_AGE_FROM_JUL_2026,
  projectSrsDecumulation,
} from '../services/srsDecumulation';
import { computePropertyEquityBucket } from '../services/propertyEquity';
import { useFinance } from '../store/financeStore';
import { formatCurrency } from '../utils/calculations';
import '../styles/revamp.css';

export interface SgPlanningFireCardProps {
  accounts?: ReadonlyArray<AccountItem>;
  policies?: ReadonlyArray<InsurancePolicy>;
  monthlySummary?: MonthlySummary;
  netWorth?: NetWorthSummary;
}

type PlanningTab = 'fire' | 'cpf' | 'ilp' | 'later';
type IlpScenarioKey = 'low' | 'mid' | 'high';

const TABS: ReadonlyArray<{ id: PlanningTab; label: string }> = [
  { id: 'fire', label: 'FIRE' },
  { id: 'cpf', label: 'CPF' },
  { id: 'ilp', label: 'ILP' },
  { id: 'later', label: 'Later' },
];

const CPF_PROJ_KINDS = new Set(['CPF_OA', 'CPF_SA', 'CPF_MA']);
const CPF_OA_SA_KINDS = new Set(['CPF_OA', 'CPF_SA']);

function toNumber(raw: string, fallback = 0): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function pct(value: number): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`;
}

export function SgPlanningFireCard({
  accounts: accountsProp,
  policies: policiesProp,
  monthlySummary: summaryProp,
  netWorth: netWorthProp,
}: SgPlanningFireCardProps = {}) {
  const finance = useFinance();
  const accounts = accountsProp ?? finance.data.accounts;
  const policies = policiesProp ?? finance.insurancePolicies;
  const summary = summaryProp ?? finance.monthlySummary;
  const netWorth = netWorthProp ?? finance.netWorth;
  const baseYearMonth = /^\d{4}-\d{2}$/.test(finance.activeMonth)
    ? finance.activeMonth
    : '2026-12';
  const baseYear = Number(baseYearMonth.slice(0, 4));
  const asOfDate = `${baseYearMonth}-01`;

  const [activeTab, setActiveTab] = useState<PlanningTab>('fire');
  const [household, setHousehold] = useState<FireHouseholdMode>('individual');
  const [currentAgeInput, setCurrentAgeInput] = useState('35');
  const [targetAgeInput, setTargetAgeInput] = useState('55');
  const [cpfAgeInput, setCpfAgeInput] = useState('35');
  const [ilpScenario, setIlpScenario] = useState<IlpScenarioKey>('mid');
  const [includeProperty, setIncludeProperty] = useState(false);
  const [propertyValueInput, setPropertyValueInput] = useState('0');
  const [propertyMortgageInput, setPropertyMortgageInput] = useState('0');

  const currentAge = Math.min(90, Math.max(18, Math.round(toNumber(currentAgeInput, 35))));
  const targetAge = Math.min(100, Math.max(currentAge + 1, Math.round(toNumber(targetAgeInput, 55))));
  const cpfAge = Math.min(90, Math.max(18, Math.round(toNumber(cpfAgeInput, 35))));
  const propertyValue = toNumber(propertyValueInput, 0);
  const propertyMortgage = toNumber(propertyMortgageInput, 0);
  const liquidNetWorthSgd =
    netWorth.liquidNetWorthSgd ??
    netWorth.cashAndSavingsSgd + netWorth.investmentsSgd - netWorth.liabilitiesSgd;

  const cpfRaBalance = useMemo(
    () =>
      accounts
        .filter((a) => a.kind === 'CPF_RA')
        .reduce((sum, a) => sum + (Number.isFinite(a.balanceSgd) ? a.balanceSgd : 0), 0),
    [accounts],
  );
  const cpfOaSaTotal = useMemo(
    () =>
      accounts
        .filter((a) => CPF_OA_SA_KINDS.has(a.kind))
        .reduce((sum, a) => sum + (Number.isFinite(a.balanceSgd) ? a.balanceSgd : 0), 0),
    [accounts],
  );
  const cpfOaSaMaTotal = useMemo(
    () =>
      accounts
        .filter((a) => CPF_PROJ_KINDS.has(a.kind))
        .reduce((sum, a) => sum + (Number.isFinite(a.balanceSgd) ? a.balanceSgd : 0), 0),
    [accounts],
  );
  const srsBalance = useMemo(
    () =>
      accounts
        .filter((a) => a.kind === 'SRS')
        .reduce((sum, a) => sum + (Number.isFinite(a.balanceSgd) ? a.balanceSgd : 0), 0),
    [accounts],
  );

  const firePlan = useMemo(() => {
    const income = Number.isFinite(summary.totalIncomeSgd) ? summary.totalIncomeSgd : 0;
    const expenses = Number.isFinite(summary.totalExpensesSgd) ? summary.totalExpensesSgd : 0;
    if ((income <= 0 && expenses <= 0) || liquidNetWorthSgd < 0) return null;
    const input = buildFireInputFromAggregates(summary, netWorth, {
      mode: household,
      currentAge,
      targetRetirementAge: targetAge,
    });
    return computeFirePlan(input);
  }, [summary, netWorth, household, currentAge, targetAge, liquidNetWorthSgd]);

  const cpfProjection = useMemo(() => {
    if (cpfOaSaMaTotal <= 0) return null;
    const input = buildCpfProjectionInputFromAccounts(accounts, {
      currentAge: cpfAge,
      currentYear: baseYear,
      grossMonthlyWageSgd: 0,
      includeContributions: false,
    });
    return projectCpfToAge55(input);
  }, [accounts, cpfOaSaMaTotal, cpfAge, baseYear]);

  const ilpPolicy = useMemo(
    () => policies.find((p) => p.isIlp || p.policyType === 'ILP'),
    [policies],
  );
  const ilpAnalysis = useMemo(() => {
    if (!ilpPolicy) return null;
    const annual = annualizedPremiumSgd(ilpPolicy);
    return analyseIlpFeeDrag({
      policyLabel: ilpPolicy.policyName,
      monthlyPremiumSgd: annual / 12,
      monthsPaid: 24,
      currentAccountValueSgd: ilpPolicy.cashSurrenderValueSgd ?? 0,
      projectionYears: 15,
      annualPolicyFeePct: 1.5,
      annualFundOcfPct: 1.2,
    });
  }, [ilpPolicy]);
  const needsGap = useMemo(() => {
    if (policies.length === 0) return null;
    return computeInsuranceNeedsGap({
      policies: [...policies],
      annualIncomeSgd: Math.max(0, summary.totalIncomeSgd || 0) * 12,
      asOfDate,
      outstandingDebtSgd: Math.max(0, netWorth.liabilitiesSgd || 0),
    });
  }, [policies, summary.totalIncomeSgd, netWorth.liabilitiesSgd, asOfDate]);

  // Exclude MediSave (CPF_MA): CPF LIFE is funded only from RA (or OA+SA transferred at 55).
  const cpfLifeBasis = useMemo(() => {
    if (cpfRaBalance > 0) {
      return { raSgd: cpfRaBalance, basisLabel: 'RA balance' };
    }
    if (cpfOaSaTotal <= 0) {
      return null;
    }
    if (cpfProjection && cpfProjection.projectedAt55.combinedOaSaSgd > 0) {
      return {
        raSgd: cpfProjection.projectedAt55.combinedOaSaSgd,
        basisLabel: 'projected OA+SA at 55',
      };
    }
    return { raSgd: cpfOaSaTotal, basisLabel: 'current OA+SA' };
  }, [cpfRaBalance, cpfProjection, cpfOaSaTotal]);

  const cpfLife = useMemo(() => {
    if (!cpfLifeBasis) return null;
    return computeCpfLifePayouts({ raAt55Sgd: cpfLifeBasis.raSgd, payoutStartAge: 65 });
  }, [cpfLifeBasis]);

  const srsPlan = useMemo(() => {
    if (srsBalance <= 0) return null;
    return projectSrsDecumulation({
      srsBalanceSgd: srsBalance,
      withdrawalStartAge: 65,
      prescribedRetirementAge: SG_SRS_STATUTORY_RETIREMENT_AGE_FROM_JUL_2026,
      otherChargeableIncomeSgd: 0,
      withdrawalWindowYears: 10,
    });
  }, [srsBalance]);

  const propertyBucket = useMemo(
    () =>
      computePropertyEquityBucket({
        estimatedPropertyValueSgd: propertyValue,
        outstandingMortgageSgd: propertyMortgage,
        includeInRetirementPlan: includeProperty,
      }),
    [propertyValue, propertyMortgage, includeProperty],
  );

  const drawdown = useMemo(
    () =>
      computeRetirementDrawdown({
        liquidPortfolioSgd: Math.max(0, liquidNetWorthSgd),
        annualSpendingSgd: Math.max(0, (summary.totalExpensesSgd || 0) * 12),
        includePropertyEquity: includeProperty,
        propertyEquity: {
          estimatedPropertyValueSgd: propertyValue,
          outstandingMortgageSgd: propertyMortgage,
        },
        assumptions: { retirementStartAge: 65, horizonYears: 30 },
      }),
    [liquidNetWorthSgd, summary.totalExpensesSgd, includeProperty, propertyValue, propertyMortgage],
  );
  const baselineDrawdown = drawdown.scenarios.find((s) => s.id === 'baseline');
  const earlyBearDrawdown = drawdown.scenarios.find((s) => s.id === 'early_bear');

  return (
    <section
      id="card-sg-planning-fire"
      className="card f10-card"
      aria-label="SG Planning and FIRE estimates"
    >
      <div className="f10-header">
        <div>
          <h2 className="section-heading" style={{ marginBottom: 2 }}>
            SG Planning &amp; FIRE
          </h2>
          <p className="field-hint" style={{ margin: 0 }}>
            Read-only illustrations from your accounts, budgets and policies. Not financial advice.
          </p>
        </div>
        <span className="pill pill-sky">Educational</span>
      </div>

      <div className="f10-tabs" role="tablist" aria-label="SG Planning and FIRE sections">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            id={`btn-f10-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-controls={`f10-panel-${tab.id}`}
            className={`f10-tab-btn${activeTab === tab.id ? ' is-active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'fire' ? (
        <div id="f10-panel-fire" role="tabpanel" aria-labelledby="btn-f10-tab-fire" className="f10-panel">
          <div className="f10-controls">
            <label className="f10-field">
              <span>Household</span>
              <select
                id="select-f10-household"
                className="field-select"
                value={household}
                onChange={(e) => setHousehold(e.target.value === 'couple' ? 'couple' : 'individual')}
              >
                <option value="individual">Individual</option>
                <option value="couple">Couple</option>
              </select>
            </label>
            <label className="f10-field">
              <span>Current age</span>
              <input
                id="input-f10-current-age"
                className="field-input"
                type="number"
                min={18}
                max={90}
                value={currentAgeInput}
                onChange={(e) => setCurrentAgeInput(e.target.value)}
              />
            </label>
            <label className="f10-field">
              <span>Target retirement age</span>
              <input
                id="input-f10-target-age"
                className="field-input"
                type="number"
                min={19}
                max={100}
                value={targetAgeInput}
                onChange={(e) => setTargetAgeInput(e.target.value)}
              />
            </label>
          </div>

          {!firePlan || firePlan.status === 'invalid_inputs' ? (
            <p className="f10-empty">
              Insufficient FIRE inputs: add income/expenses and a net-worth balance first.
            </p>
          ) : (
            <>
              <div className="f10-metrics">
                <div className="f10-metric">
                  <span>FIRE number</span>
                  <strong className="tabular-num stealth-value">
                    {firePlan.fireNumberSgd !== null ? formatCurrency(firePlan.fireNumberSgd) : '—'}
                  </strong>
                </div>
                <div className="f10-metric">
                  <span>FI progress</span>
                  <strong className="tabular-num">{firePlan.fiProgressPct.toFixed(1)}%</strong>
                </div>
                <div className="f10-metric">
                  <span>Years to FI</span>
                  <strong className="tabular-num">{firePlan.yearsToFi !== null ? `${firePlan.yearsToFi.toFixed(1)} yrs` : '—'}</strong>
                </div>
                <div className="f10-metric">
                  <span>Monthly savings</span>
                  <strong className="tabular-num stealth-value">{formatCurrency(firePlan.monthlySavingsSgd)}</strong>
                </div>
              </div>
              <p className="f10-note">
                {firePlan.mode === 'couple' ? 'Couple' : 'Individual'} · Real return{' '}
                {firePlan.realReturnPct !== null ? pct(firePlan.realReturnPct) : '—'} · Withdrawal{' '}
                {firePlan.assumptions.withdrawalRatePct}% · Target age {targetAge}
                {firePlan.targetSolve ? (
                  <>
                    {' '}· Required monthly savings{' '}
                    <span className="tabular-num stealth-value">
                      {firePlan.targetSolve.requiredMonthlySavingsSgd !== null
                        ? formatCurrency(firePlan.targetSolve.requiredMonthlySavingsSgd)
                        : '—'}
                    </span>
                  </>
                ) : null}
              </p>
              {firePlan.warnings.length > 0 ? (
                <p className="f10-warning">{firePlan.warnings[0]}</p>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {activeTab === 'cpf' ? (
        <div id="f10-panel-cpf" role="tabpanel" aria-labelledby="btn-f10-tab-cpf" className="f10-panel">
          <div className="f10-tab-head">
            <span className="pill pill-sky">Beta</span>
            <span className="field-hint">CPF OA/SA/MA projection to age 55 — verify with CPF Board.</span>
          </div>
          <div className="f10-controls">
            <label className="f10-field">
              <span>Current age</span>
              <input
                id="input-f10-cpf-age"
                className="field-input"
                type="number"
                min={18}
                max={90}
                value={cpfAgeInput}
                onChange={(e) => setCpfAgeInput(e.target.value)}
              />
            </label>
          </div>
          {!cpfProjection ? (
            <p className="f10-empty">No CPF OA/SA/MA balances to project yet.</p>
          ) : (
            <>
              <div className="f10-metrics">
                <div className="f10-metric">
                  <span>Projected OA+SA at 55 ({cpfProjection.turn55Year})</span>
                  <strong className="tabular-num stealth-value">
                    {formatCurrency(cpfProjection.projectedAt55.combinedOaSaSgd)}
                  </strong>
                </div>
                <div className="f10-metric">
                  <span>FRS gap / surplus</span>
                  <strong className="tabular-num stealth-value">
                    {cpfProjection.gapsAt55.frs.shortfallSgd > 0
                      ? `Gap ${formatCurrency(cpfProjection.gapsAt55.frs.shortfallSgd)}`
                      : `Surplus ${formatCurrency(cpfProjection.gapsAt55.frs.surplusSgd)}`}
                  </strong>
                </div>
              </div>
              <div className="f10-rows">
                {[cpfProjection.gapsAt55.brs, cpfProjection.gapsAt55.frs, cpfProjection.gapsAt55.ers].map(
                  (gap) => (
                    <div key={gap.tier} className="f10-row">
                      <span>
                        {gap.tier} target{' '}
                        <span className="tabular-num stealth-value">{formatCurrency(gap.targetSgd)}</span>
                      </span>
                      <strong className="tabular-num stealth-value">
                        {gap.met
                          ? `Met (+${formatCurrency(gap.surplusSgd)})`
                          : `Short ${formatCurrency(gap.shortfallSgd)}`}
                      </strong>
                    </div>
                  ),
                )}
              </div>
              <p className="f10-note">{cpfProjection.disclaimer}</p>
            </>
          )}
        </div>
      ) : null}

      {activeTab === 'ilp' ? (
        <div id="f10-panel-ilp" role="tabpanel" aria-labelledby="btn-f10-tab-ilp" className="f10-panel">
          <div className="f10-tab-head">
            <span className="pill pill-warn">Educational</span>
            <span className="field-hint">Illustration only, not advice.</span>
          </div>
          {policies.length === 0 ? (
            <p className="f10-empty">
              No insurance policies recorded — add policies in Insurance &amp; Protection above to see fee drag and coverage gaps.
            </p>
          ) : (
            <>
              {!ilpAnalysis || ilpAnalysis.status === 'invalid_inputs' ? (
                <p className="f10-empty">No ILP policy recorded for fee-drag analysis.</p>
              ) : (
                <>
                  <div className="f10-controls">
                    <label className="f10-field">
                      <span>Gross return scenario</span>
                      <select
                        id="select-f10-ilp-scenario"
                        className="field-select"
                        value={ilpScenario}
                        onChange={(e) =>
                          setIlpScenario(e.target.value === 'low' ? 'low' : e.target.value === 'high' ? 'high' : 'mid')
                        }
                      >
                        <option value="low">Low</option>
                        <option value="mid">Mid</option>
                        <option value="high">High</option>
                      </select>
                    </label>
                  </div>
                  <div className="f10-metrics">
                    <div className="f10-metric">
                      <span>15-yr surrender ({ilpAnalysis.scenarios[ilpScenario].grossReturnPct}% gross)</span>
                      <strong className="tabular-num stealth-value">
                        {formatCurrency(ilpAnalysis.scenarios[ilpScenario].finalSurrenderValueSgd)}
                      </strong>
                    </div>
                    <div className="f10-metric">
                      <span>DIY advantage</span>
                      <strong className="tabular-num stealth-value">
                        {formatCurrency(ilpAnalysis.scenarios[ilpScenario].finalDiyAdvantageSgd)}
                      </strong>
                    </div>
                  </div>
                </>
              )}
              {needsGap ? (
                <div className="f10-rows">
                  <div className="f10-row">
                    <span>Life cover gap (target {needsGap.targets.lifeIncomeMultiple}× income)</span>
                    <strong className="tabular-num stealth-value">
                      {needsGap.life.gapSgd > 0
                        ? formatCurrency(needsGap.life.gapSgd)
                        : `Covered (${needsGap.life.coveragePct.toFixed(0)}%)`}
                    </strong>
                  </div>
                  <div className="f10-row">
                    <span>Critical illness gap (target {needsGap.targets.ciIncomeMultiple}× income)</span>
                    <strong className="tabular-num stealth-value">
                      {needsGap.criticalIllness.gapSgd > 0
                        ? formatCurrency(needsGap.criticalIllness.gapSgd)
                        : `Covered (${needsGap.criticalIllness.coveragePct.toFixed(0)}%)`}
                    </strong>
                  </div>
                  <div className="f10-row">
                    <span>Annual premium / income</span>
                    <strong className="tabular-num">{needsGap.annualPremiumToIncomePct.toFixed(1)}%</strong>
                  </div>
                </div>
              ) : null}
              {ilpAnalysis ? <p className="f10-note">{ilpAnalysis.disclaimer}</p> : null}
              {needsGap ? <p className="f10-note">{needsGap.disclaimer}</p> : null}
            </>
          )}
        </div>
      ) : null}

      {activeTab === 'later' ? (
        <div id="f10-panel-later" role="tabpanel" aria-labelledby="btn-f10-tab-later" className="f10-panel">
          <div className="f10-tab-head">
            <span className="pill pill-sky">Beta</span>
            <span className="field-hint">
              Retirement payouts, drawdown stress bands, SRS tax and optional property equity. Not financial advice.
            </span>
          </div>

          <h3 className="f10-subhead">CPF LIFE monthly payout (from 65)</h3>
          {!cpfLife || !cpfLifeBasis ? (
            <p className="f10-empty">No CPF OA/SA/RA balances for a CPF LIFE payout illustration.</p>
          ) : (
            <>
              <p className="f10-note">
                Basis: {cpfLifeBasis.basisLabel}{' '}
                <span className="tabular-num stealth-value">{formatCurrency(cpfLifeBasis.raSgd)}</span>{' '}
                (excludes MediSave).
              </p>
              <div className="f10-rows">
                {(['standard', 'escalating', 'basic'] as const).map((plan) => {
                  const p = cpfLife.projections[plan];
                  const label =
                    p.confidence === 'official_table'
                      ? 'Official 2026 table'
                      : p.confidence === 'official_rule_estimate'
                        ? 'Estimate (CPF rule)'
                        : 'Illustrative model';
                  return (
                    <div key={plan} className="f10-row">
                      <span>
                        {p.label} <em className="f10-conf">{label}</em>
                      </span>
                      <strong className="tabular-num stealth-value">
                        {formatCurrency(p.monthlyPayoutAtStartSgd)}/mo
                      </strong>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          <h3 className="f10-subhead">Retirement drawdown stress bands</h3>
          <p className="f10-note">Liquid portfolio only — excludes CPF LIFE &amp; SRS payouts.</p>
          {!baselineDrawdown || drawdown.status === 'invalid_inputs' ? (
            <p className="f10-empty">Insufficient drawdown inputs.</p>
          ) : (
            <div className="f10-rows">
              <div className="f10-row">
                <span>Baseline 30-yr ending balance</span>
                <strong className="tabular-num stealth-value">
                  {formatCurrency(baselineDrawdown.finalBalanceSgd)}
                </strong>
              </div>
              <div className="f10-row">
                <span>Early bear ending balance</span>
                <strong className="tabular-num stealth-value">
                  {earlyBearDrawdown ? formatCurrency(earlyBearDrawdown.finalBalanceSgd) : '—'}
                </strong>
              </div>
            </div>
          )}

          <h3 className="f10-subhead">SRS withdrawals</h3>
          {!srsPlan ? (
            <p className="f10-empty">No SRS account recorded yet.</p>
          ) : (
            <div className="f10-rows">
              <div className="f10-row">
                <span>Level annual withdrawal (10-yr window)</span>
                <strong className="tabular-num stealth-value">
                  {srsPlan.assumptions.plannedAnnualWithdrawalSgd !== null
                    ? formatCurrency(srsPlan.assumptions.plannedAnnualWithdrawalSgd)
                    : '—'}
                </strong>
              </div>
              <div className="f10-row">
                <span>Estimated tax over window (50% taxable after age {SG_SRS_STATUTORY_RETIREMENT_AGE_FROM_JUL_2026})</span>
                <strong className="tabular-num stealth-value">
                  {formatCurrency(srsPlan.summary.totalEstimatedTaxSgd)}
                </strong>
              </div>
            </div>
          )}

          <h3 className="f10-subhead">Property equity</h3>
          <label className="f10-check">
            <input
              id="chk-f10-include-property"
              type="checkbox"
              checked={includeProperty}
              onChange={(e) => setIncludeProperty(e.target.checked)}
            />
            <span>Include property equity in drawdown illustration</span>
          </label>
          <div className="f10-controls">
            <label className="f10-field">
              <span>Property value (S$)</span>
              <input
                id="input-f10-property-value"
                className="field-input"
                type="number"
                min={0}
                value={propertyValueInput}
                onChange={(e) => setPropertyValueInput(e.target.value)}
              />
            </label>
            <label className="f10-field">
              <span>Outstanding mortgage (S$)</span>
              <input
                id="input-f10-property-mortgage"
                className="field-input"
                type="number"
                min={0}
                value={propertyMortgageInput}
                onChange={(e) => setPropertyMortgageInput(e.target.value)}
              />
            </label>
          </div>
          <p className="f10-note">
            Non-liquid property equity:{' '}
            <span className="tabular-num stealth-value">{formatCurrency(propertyBucket.netEquitySgd)}</span>{' '}
            — excluded from liquid totals
            {includeProperty ? ' (shown only in the drawdown illustration behind this toggle)' : ' (toggle off by default)'}.
          </p>
          {drawdown.propertyEquityIncluded ? (
            <p className="f10-note">
              Drawdown starting portfolio includes{' '}
              <span className="tabular-num stealth-value">{formatCurrency(drawdown.propertyEquitySgd)}</span>{' '}
              non-liquid equity; this is optimistic.
            </p>
          ) : null}
          {propertyBucket.warnings.length > 0 ? (
            <p className="f10-warning">{propertyBucket.warnings[0]}</p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

export default SgPlanningFireCard;
