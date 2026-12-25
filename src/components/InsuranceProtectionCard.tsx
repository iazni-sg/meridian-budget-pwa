import { useMemo, useState, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  Shield,
  Trash2,
} from 'lucide-react';
import {
  buildPolicyRenewalReminders,
  computeProtectionSummary,
  sanitizePolicyText,
  type InsurancePolicy,
  type InsurancePolicyStatus,
  type InsurancePolicyType,
  type PremiumFrequency,
} from '../services/insurancePolicies';
import { formatCurrency } from '../utils/calculations';
import '../styles/wealth.css';

export interface InsuranceProtectionCardProps {
  policies: InsurancePolicy[];
  onSavePolicies: (next: InsurancePolicy[]) => void;
  asOfDate?: string;
}

const POLICY_TYPE_OPTIONS: ReadonlyArray<InsurancePolicyType> = [
  'Term Life',
  'Whole Life',
  'Hospitalisation / Shield',
  'Critical Illness',
  'ILP',
  'Endowment',
  'Accident',
];

const POLICY_STATUS_OPTIONS: ReadonlyArray<InsurancePolicyStatus> = [
  'Active',
  'Paid-Up',
  'Lapsed',
];

const FREQUENCY_OPTIONS: ReadonlyArray<PremiumFrequency> = [
  'Monthly',
  'Quarterly',
  'Semi-Annual',
  'Annual',
];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function makePolicyId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `pol-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `pol-${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 6)}`;
}

interface PolicyFormState {
  editingId: string | null;
  insurer: string;
  policyName: string;
  policyType: InsurancePolicyType;
  status: InsurancePolicyStatus;
  premiumAmountSgd: string;
  premiumFrequency: PremiumFrequency;
  nextRenewalDate: string;
  sumAssuredSgd: string;
  cashSurrenderValueSgd: string;
  isIlp: boolean;
  note: string;
}

function makeEmptyForm(defaultDate: string): PolicyFormState {
  return {
    editingId: null,
    insurer: 'AIA',
    policyName: '',
    policyType: 'Term Life',
    status: 'Active',
    premiumAmountSgd: '',
    premiumFrequency: 'Annual',
    nextRenewalDate: defaultDate,
    sumAssuredSgd: '',
    cashSurrenderValueSgd: '',
    isIlp: false,
    note: '',
  };
}

function statusPillClass(status: InsurancePolicyStatus): string {
  if (status === 'Active') return 'pill pill-pos';
  if (status === 'Paid-Up') return 'pill pill-sky';
  return 'pill pill-neutral';
}

export function InsuranceProtectionCard({
  policies,
  onSavePolicies,
  asOfDate,
}: InsuranceProtectionCardProps) {
  const effectiveDate = asOfDate ?? getTodayIso();
  const [expanded, setExpanded] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState<PolicyFormState>(() => makeEmptyForm(effectiveDate));

  const summary = useMemo(
    () => computeProtectionSummary(policies, effectiveDate),
    [policies, effectiveDate],
  );

  const reminders = useMemo(
    () => buildPolicyRenewalReminders(policies, 90, effectiveDate),
    [policies, effectiveDate],
  );

  const openAddForm = () => {
    setForm(makeEmptyForm(effectiveDate));
    setFormError(null);
    setFormOpen(true);
    setExpanded(true);
  };

  const openEditForm = (policy: InsurancePolicy) => {
    setForm({
      editingId: policy.id,
      insurer: policy.insurer,
      policyName: policy.policyName,
      policyType: policy.policyType,
      status: policy.status,
      premiumAmountSgd: String(policy.premiumAmountSgd),
      premiumFrequency: policy.premiumFrequency,
      nextRenewalDate: policy.nextRenewalDate,
      sumAssuredSgd: String(policy.sumAssuredSgd),
      cashSurrenderValueSgd:
        policy.cashSurrenderValueSgd !== undefined
          ? String(policy.cashSurrenderValueSgd)
          : '',
      isIlp: policy.isIlp,
      note: policy.note ?? '',
    });
    setFormError(null);
    setFormOpen(true);
  };

  const handleDelete = (id: string) => {
    onSavePolicies(policies.filter((p) => p.id !== id));
    if (form.editingId === id) {
      setFormOpen(false);
      setForm(makeEmptyForm(effectiveDate));
    }
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleanName = sanitizePolicyText(form.policyName.trim());
    const cleanInsurer = sanitizePolicyText(form.insurer.trim() || 'AIA');
    if (!cleanName) {
      setFormError('Enter a policy label (no real policy numbers).');
      return;
    }
    const premium = Number(form.premiumAmountSgd || 0);
    const sumAssured = Number(form.sumAssuredSgd || 0);
    const csv = form.cashSurrenderValueSgd.trim()
      ? Number(form.cashSurrenderValueSgd)
      : undefined;

    if (!Number.isFinite(premium) || premium < 0) {
      setFormError('Premium must be a non-negative number.');
      return;
    }
    if (!Number.isFinite(sumAssured) || sumAssured < 0) {
      setFormError('Sum assured must be a non-negative number.');
      return;
    }
    if (csv !== undefined && (!Number.isFinite(csv) || csv < 0)) {
      setFormError('Cash surrender value must be a non-negative number.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.nextRenewalDate)) {
      setFormError('Enter a valid renewal date (YYYY-MM-DD).');
      return;
    }

    const nextPolicy: InsurancePolicy = {
      id: form.editingId ?? makePolicyId(),
      insurer: cleanInsurer,
      policyName: cleanName,
      policyType: form.policyType,
      status: form.status,
      premiumAmountSgd: Number(premium.toFixed(2)),
      premiumFrequency: form.premiumFrequency,
      nextRenewalDate: form.nextRenewalDate,
      sumAssuredSgd: Number(sumAssured.toFixed(2)),
      isIlp: form.policyType === 'ILP' || form.isIlp,
    };
    if (csv !== undefined) {
      nextPolicy.cashSurrenderValueSgd = Number(csv.toFixed(2));
    }
    if (form.note.trim()) {
      nextPolicy.note = sanitizePolicyText(form.note.trim());
    }

    const nextList = form.editingId
      ? policies.map((p) => (p.id === form.editingId ? nextPolicy : p))
      : [...policies, nextPolicy];

    onSavePolicies(nextList);
    setFormError(null);
    setFormOpen(false);
    setForm(makeEmptyForm(effectiveDate));
  };

  return (
    <section
      id="card-insurance-protection"
      className="card sg-wealth-card"
      aria-label="Insurance and Protection metadata"
    >
      <div className="sg-wealth-header" style={{ alignItems: 'flex-start', gap: 8 }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <h2 className="section-heading" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Shield size={16} aria-hidden="true" />
            <span>Insurance &amp; Protection</span>
          </h2>
          <p className="field-hint" style={{ marginTop: 2 }}>
            Metadata only — cash surrender value kept separate from liquid net worth.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <span className="pill pill-sky tabular-num stealth-value">
            {formatCurrency(summary.totalSumAssuredSgd)}
          </span>
          <button
            type="button"
            id="btn-toggle-insurance-card"
            className="icon-btn"
            aria-expanded={expanded}
            aria-label={expanded ? 'Collapse insurance policies' : 'Expand insurance policies'}
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
          </button>
        </div>
      </div>

      <div className="sg-cpf-grid">
        <div className="sg-cpf-tile">
          <span className="sg-cpf-tile-label">Active</span>
          <span className="sg-cpf-tile-val tabular-num">
            {summary.activeCount}
          </span>
        </div>
        <div className="sg-cpf-tile">
          <span className="sg-cpf-tile-label">Annual Prem.</span>
          <span className="sg-cpf-tile-val tabular-num stealth-value">
            {formatCurrency(summary.totalAnnualizedPremiumSgd)}
          </span>
        </div>
        <div className="sg-cpf-tile">
          <span className="sg-cpf-tile-label">Non-Liquid CSV</span>
          <span className="sg-cpf-tile-val tabular-num stealth-value">
            {formatCurrency(summary.totalCashSurrenderValueSgd)}
          </span>
        </div>
        <div className="sg-cpf-tile">
          <span className="sg-cpf-tile-label">Renew ≤90d</span>
          <span className="sg-cpf-tile-val tabular-num">
            {summary.renewalCounts.within90Days}
          </span>
        </div>
      </div>

      {expanded ? (
        <div className="sg-subpanel" style={{ display: 'grid', gap: 10 }}>
          {reminders.length > 0 ? (
            <div className="ibkr-banner is-caution" role="status">
              <div style={{ display: 'grid', gap: 2 }}>
                <strong style={{ fontSize: '0.82rem' }}>
                  Upcoming renewals ({summary.renewalCounts.within30Days} in 30d · {summary.renewalCounts.within60Days} in 60d · {summary.renewalCounts.within90Days} in 90d)
                </strong>
                {reminders.map((r) => (
                  <span key={r.policyId} className="field-hint" style={{ margin: 0 }}>
                    {r.insurer} {r.policyName} — renews in {r.daysUntil}d ({r.nextRenewalDate}) ·{' '}
                    <span className="stealth-value">{formatCurrency(r.premiumAmountSgd)}</span>/{r.premiumFrequency}
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <h3 className="sg-subpanel-title" style={{ margin: 0 }}>
              Policies ({policies.length})
            </h3>
            <button
              type="button"
              id="btn-add-insurance-policy"
              className="btn btn-secondary btn-compact"
              onClick={openAddForm}
            >
              <Plus size={14} aria-hidden="true" />
              <span>Add Policy</span>
            </button>
          </div>

          {policies.length === 0 ? (
            <p className="field-hint" style={{ margin: 0 }}>
              No policies recorded yet. Add metadata only — never enter real policy numbers.
            </p>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {policies.map((pol) => (
                <div
                  key={pol.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 8,
                    padding: '8px 10px',
                    borderRadius: 12,
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.86rem' }}>
                        {pol.insurer} · {pol.policyName}
                      </strong>
                      <span className={statusPillClass(pol.status)}>{pol.status}</span>
                      <span className="pill pill-neutral">{pol.policyType}</span>
                    </div>
                    <div className="field-hint tabular-num" style={{ margin: '3px 0 0' }}>
                      Cover <span className="stealth-value">{formatCurrency(pol.sumAssuredSgd)}</span>
                      {' · '}Prem. <span className="stealth-value">{formatCurrency(pol.premiumAmountSgd)}</span>/{pol.premiumFrequency}
                      {pol.cashSurrenderValueSgd !== undefined && pol.cashSurrenderValueSgd > 0 ? (
                        <>
                          {' · '}CSV <span className="stealth-value">{formatCurrency(pol.cashSurrenderValueSgd)}</span>
                        </>
                      ) : null}
                      {' · '}Renews {pol.nextRenewalDate}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Edit ${pol.policyName}`}
                      onClick={() => openEditForm(pol)}
                    >
                      <Pencil size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Delete ${pol.policyName}`}
                      onClick={() => handleDelete(pol.id)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {formOpen ? (
            <form
              id="form-insurance-policy"
              onSubmit={handleSubmit}
              style={{
                display: 'grid',
                gap: 8,
                paddingTop: 8,
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              <p className="field-hint" style={{ margin: 0 }}>
                Do not enter real policy numbers — 7+ digit sequences are automatically redacted.
              </p>
              <div className="form-row-2">
                <div className="field-group">
                  <label htmlFor="input-pol-insurer" className="field-label">Insurer</label>
                  <input
                    id="input-pol-insurer"
                    className="field-input"
                    value={form.insurer}
                    onChange={(e) => setForm((f) => ({ ...f, insurer: e.target.value }))}
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="input-pol-name" className="field-label">Policy Label</label>
                  <input
                    id="input-pol-name"
                    className="field-input"
                    placeholder="e.g. Core Term Cover"
                    value={form.policyName}
                    onChange={(e) => setForm((f) => ({ ...f, policyName: e.target.value }))}
                  />
                </div>
              </div>
              <div className="form-row-2">
                <div className="field-group">
                  <label htmlFor="select-pol-type" className="field-label">Type</label>
                  <select
                    id="select-pol-type"
                    className="field-select"
                    value={form.policyType}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        policyType: e.target.value as InsurancePolicyType,
                        isIlp: e.target.value === 'ILP' ? true : f.isIlp,
                      }))
                    }
                  >
                    {POLICY_TYPE_OPTIONS.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div className="field-group">
                  <label htmlFor="select-pol-status" className="field-label">Status</label>
                  <select
                    id="select-pol-status"
                    className="field-select"
                    value={form.status}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, status: e.target.value as InsurancePolicyStatus }))
                    }
                  >
                    {POLICY_STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="form-row-2">
                <div className="field-group">
                  <label htmlFor="input-pol-premium" className="field-label">Premium (SGD)</label>
                  <input
                    id="input-pol-premium"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    className="field-input tabular-num"
                    value={form.premiumAmountSgd}
                    onChange={(e) => setForm((f) => ({ ...f, premiumAmountSgd: e.target.value }))}
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="select-pol-freq" className="field-label">Frequency</label>
                  <select
                    id="select-pol-freq"
                    className="field-select"
                    value={form.premiumFrequency}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, premiumFrequency: e.target.value as PremiumFrequency }))
                    }
                  >
                    {FREQUENCY_OPTIONS.map((freq) => (
                      <option key={freq} value={freq}>{freq}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="form-row-2">
                <div className="field-group">
                  <label htmlFor="input-pol-sum-assured" className="field-label">Sum Assured (SGD)</label>
                  <input
                    id="input-pol-sum-assured"
                    type="number"
                    min="0"
                    step="1"
                    inputMode="decimal"
                    className="field-input tabular-num"
                    value={form.sumAssuredSgd}
                    onChange={(e) => setForm((f) => ({ ...f, sumAssuredSgd: e.target.value }))}
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="input-pol-csv" className="field-label">Non-Liquid CSV</label>
                  <input
                    id="input-pol-csv"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    placeholder="Optional"
                    className="field-input tabular-num"
                    value={form.cashSurrenderValueSgd}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, cashSurrenderValueSgd: e.target.value }))
                    }
                  />
                </div>
              </div>
              <div className="field-group">
                <label htmlFor="input-pol-renewal" className="field-label">Next Renewal Date</label>
                <input
                  id="input-pol-renewal"
                  type="date"
                  className="field-input"
                  value={form.nextRenewalDate}
                  onChange={(e) => setForm((f) => ({ ...f, nextRenewalDate: e.target.value }))}
                />
              </div>
              {formError ? (
                <div className="field-error" role="alert">{formError}</div>
              ) : null}
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-compact"
                  onClick={() => {
                    setFormOpen(false);
                    setFormError(null);
                  }}
                >
                  Cancel
                </button>
                <button type="submit" id="btn-save-insurance-policy" className="btn btn-primary btn-compact">
                  {form.editingId ? 'Update Policy' : 'Save Policy'}
                </button>
              </div>
            </form>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
