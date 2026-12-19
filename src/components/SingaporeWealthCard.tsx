import { useMemo, useState } from 'react';
import { Landmark, ShieldCheck } from 'lucide-react';
import {
  computeSgTaxReliefSummary,
  estimateMonthlyCpfContribution,
  summarizeRetirementAccounts,
  type CpfAgeBracket,
  type SgResidencyStatus,
} from '../services/singaporeWealth';
import type { AccountItem } from '../types/finance';
import { formatCurrency } from '../utils/calculations';
import '../styles/wealth.css';

export interface SingaporeWealthCardProps {
  accounts: ReadonlyArray<AccountItem>;
}

const AGE_BRACKETS: ReadonlyArray<{ value: CpfAgeBracket; label: string }> = [
  { value: '<=35', label: '35 & below (37%)' },
  { value: '36-45', label: '36–45 (37%)' },
  { value: '46-50', label: '46–50 (37%)' },
  { value: '51-55', label: '51–55 (34%)' },
  { value: '56-60', label: '56–60 (32.5%)' },
  { value: '61-65', label: '61–65 (23.5%)' },
  { value: '66-70', label: '66–70 (16.5%)' },
  { value: '>70', label: 'Above 70 (12.5%)' },
];

export function SingaporeWealthCard({ accounts }: SingaporeWealthCardProps) {
  const [grossSalaryInput, setGrossSalaryInput] = useState('6500');
  const [ageBracket, setAgeBracket] = useState<CpfAgeBracket>('<=35');
  const [residency, setResidency] = useState<SgResidencyStatus>('citizen_pr');
  const [srsYtdInput, setSrsYtdInput] = useState('4000');
  const [rstuSelfInput, setRstuSelfInput] = useState('2000');
  const [rstuFamilyInput, setRstuFamilyInput] = useState('0');
  const [taxRateInput, setTaxRateInput] = useState('7');

  const summary = useMemo(
    () => summarizeRetirementAccounts(accounts),
    [accounts],
  );

  const cpfEstimate = useMemo(
    () =>
      estimateMonthlyCpfContribution({
        grossMonthlyWageSgd: Math.max(0, Number(grossSalaryInput) || 0),
        ageBracket,
      }),
    [grossSalaryInput, ageBracket],
  );

  const taxRelief = useMemo(
    () =>
      computeSgTaxReliefSummary({
        srsYtdSgd: Math.max(0, Number(srsYtdInput) || 0),
        cpfCashTopUpSelfSgd: Math.max(0, Number(rstuSelfInput) || 0),
        cpfCashTopUpFamilySgd: Math.max(0, Number(rstuFamilyInput) || 0),
        residencyStatus: residency,
        marginalTaxRatePct: Math.max(0, Number(taxRateInput) || 0),
      }),
    [srsYtdInput, rstuSelfInput, rstuFamilyInput, residency, taxRateInput],
  );

  return (
    <section
      id="card-sg-wealth"
      className="card sg-wealth-card"
      aria-label="Singapore CPF, SRS and Tax Relief"
    >
      <div className="sg-wealth-header">
        <div>
          <h2 className="section-heading" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Landmark size={16} aria-hidden="true" />
            <span>CPF, SRS &amp; Tax Relief</span>
          </h2>
          <p className="field-hint" style={{ marginTop: 2 }}>
            Tracked separately from liquid cashflow &amp; emergency runway.
          </p>
        </div>
        <span className="pill pill-violet tabular-num stealth-value">
          {formatCurrency(summary.totalRetirementSgd)}
        </span>
      </div>

      <div className="sg-cpf-grid">
        <div className="sg-cpf-tile">
          <span className="sg-cpf-tile-label">CPF OA</span>
          <span className="sg-cpf-tile-val tabular-num stealth-value">
            {formatCurrency(summary.oaSgd)}
          </span>
        </div>
        <div className="sg-cpf-tile">
          <span className="sg-cpf-tile-label">CPF SA</span>
          <span className="sg-cpf-tile-val tabular-num stealth-value">
            {formatCurrency(summary.saSgd)}
          </span>
        </div>
        <div className="sg-cpf-tile">
          <span className="sg-cpf-tile-label">CPF MA</span>
          <span className="sg-cpf-tile-val tabular-num stealth-value">
            {formatCurrency(summary.maSgd)}
          </span>
        </div>
        {summary.raSgd > 0 ? (
          <div className="sg-cpf-tile">
            <span className="sg-cpf-tile-label">CPF RA</span>
            <span className="sg-cpf-tile-val tabular-num stealth-value">
              {formatCurrency(summary.raSgd)}
            </span>
          </div>
        ) : null}
        <div className="sg-cpf-tile">
          <span className="sg-cpf-tile-label">SRS</span>
          <span className="sg-cpf-tile-val tabular-num stealth-value">
            {formatCurrency(summary.srsSgd)}
          </span>
        </div>
      </div>

      <div className="sg-subpanel">
        <h3 className="sg-subpanel-title">Monthly CPF Estimator (2026 OW Cap: S$8,000)</h3>
        <div className="form-row-2">
          <div className="field-group">
            <label htmlFor="input-cpf-gross-salary" className="field-label">
              Gross Monthly Wage (SGD)
            </label>
            <input
              id="input-cpf-gross-salary"
              type="number"
              inputMode="decimal"
              min="0"
              className="field-input tabular-num"
              value={grossSalaryInput}
              onChange={(e) => setGrossSalaryInput(e.target.value)}
            />
          </div>
          <div className="field-group">
            <label htmlFor="select-cpf-age-bracket" className="field-label">
              Age Bracket
            </label>
            <select
              id="select-cpf-age-bracket"
              className="field-select"
              value={ageBracket}
              onChange={(e) => setAgeBracket(e.target.value as CpfAgeBracket)}
            >
              {AGE_BRACKETS.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="sg-estimate-row tabular-num">
          <span>
            Employee: <strong className="stealth-value">{formatCurrency(cpfEstimate.employeeSgd)}</strong>
          </span>
          <span>
            Employer: <strong className="stealth-value">{formatCurrency(cpfEstimate.employerSgd)}</strong>
          </span>
          <span>
            Total: <strong className="text-pos stealth-value">{formatCurrency(cpfEstimate.totalSgd)}</strong>
          </span>
        </div>
        <div className="field-hint tabular-num">
          Allocation split — OA <span className="stealth-value">{formatCurrency(cpfEstimate.oaSgd)}</span> · SA/RA <span className="stealth-value">{formatCurrency(cpfEstimate.saSgd)}</span> · MA <span className="stealth-value">{formatCurrency(cpfEstimate.maSgd)}</span>
        </div>
      </div>

      <div className="sg-subpanel">
        <h3 className="sg-subpanel-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <ShieldCheck size={14} aria-hidden="true" />
          <span>SG Tax-Relief Headroom (Cap: S$80,000)</span>
        </h3>
        <div className="form-row-2">
          <div className="field-group">
            <label htmlFor="select-sg-residency" className="field-label">
              Residency
            </label>
            <select
              id="select-sg-residency"
              className="field-select"
              value={residency}
              onChange={(e) => setResidency(e.target.value as SgResidencyStatus)}
            >
              <option value="citizen_pr">SC / PR (SRS S$15.3k)</option>
              <option value="foreigner">Foreigner (SRS S$35.7k)</option>
            </select>
          </div>
          <div className="field-group">
            <label htmlFor="input-sg-tax-rate" className="field-label">
              Marginal Tax %
            </label>
            <input
              id="input-sg-tax-rate"
              type="number"
              inputMode="decimal"
              min="0"
              max="24"
              step="0.5"
              className="field-input tabular-num"
              value={taxRateInput}
              onChange={(e) => setTaxRateInput(e.target.value)}
            />
          </div>
        </div>
        <div className="form-row-2">
          <div className="field-group">
            <label htmlFor="input-srs-ytd" className="field-label">
              SRS YTD (SGD)
            </label>
            <input
              id="input-srs-ytd"
              type="number"
              inputMode="decimal"
              min="0"
              className="field-input tabular-num"
              value={srsYtdInput}
              onChange={(e) => setSrsYtdInput(e.target.value)}
            />
          </div>
          <div className="field-group">
            <label htmlFor="input-cpf-topup-self" className="field-label">
              RSTU Self YTD (SGD)
            </label>
            <input
              id="input-cpf-topup-self"
              type="number"
              inputMode="decimal"
              min="0"
              className="field-input tabular-num"
              value={rstuSelfInput}
              onChange={(e) => setRstuSelfInput(e.target.value)}
            />
          </div>
        </div>
        <div className="field-group">
          <label htmlFor="input-cpf-topup-family" className="field-label">
            RSTU Loved Ones YTD (SGD)
          </label>
          <input
            id="input-cpf-topup-family"
            type="number"
            inputMode="decimal"
            min="0"
            className="field-input tabular-num"
            value={rstuFamilyInput}
            onChange={(e) => setRstuFamilyInput(e.target.value)}
          />
        </div>

        <div className="sg-estimate-row tabular-num">
          <span>
            SRS left: <strong className="stealth-value">{formatCurrency(taxRelief.srsRemainingSgd)}</strong>
          </span>
          <span>
            RSTU left: <strong className="stealth-value">{formatCurrency(taxRelief.rstuSelfRemainingSgd + taxRelief.rstuFamilyRemainingSgd)}</strong>
          </span>
          <span>
            Est. tax saved:{' '}
            <strong id="sg-est-tax-saved" className="text-pos stealth-value">
              {formatCurrency(taxRelief.estimatedTaxSavedSgd)}
            </strong>
          </span>
        </div>
      </div>
    </section>
  );
}

export default SingaporeWealthCard;
