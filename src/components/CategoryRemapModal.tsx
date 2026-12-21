import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, ShieldCheck, Wand2, X } from 'lucide-react';
import { unsanitizeDisplay } from '../security/sanitize';
import {
  detectCategoryDrift,
  normalizeCategoryKey,
  STANDARD_EXPENSE_CATEGORIES,
  STANDARD_SAVINGS_CATEGORIES,
  type CategoryDriftEntry,
} from '../services/categoryTaxonomy';
import { useFinance } from '../store/financeStore';
import '../styles/budget.css';

export interface CategoryRemapModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function formatCounts(entry: CategoryDriftEntry): string {
  const parts: string[] = [];
  if (entry.txnCount > 0) parts.push(`${entry.txnCount} txn${entry.txnCount === 1 ? '' : 's'}`);
  if (entry.recurringCount > 0) parts.push(`${entry.recurringCount} recurring`);
  if (entry.ruleCount > 0) parts.push(`${entry.ruleCount} rule${entry.ruleCount === 1 ? '' : 's'}`);
  if (entry.goalCount > 0) parts.push(`${entry.goalCount} goal${entry.goalCount === 1 ? '' : 's'}`);
  return parts.length > 0 ? parts.join(' · ') : 'Budget row only';
}

function CategoryRemapModalBody({ onClose }: { onClose: () => void }) {
  const { data, remapCategories } = useFinance();
  const drift = useMemo(() => detectCategoryDrift(data), [data]);

  const rows = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ entry: CategoryDriftEntry; badge: string; badgeClass: string }> = [];
    for (const item of drift.orphaned) {
      const k = normalizeCategoryKey(item.category);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ entry: item, badge: 'Orphaned', badgeClass: 'pill pill-warn' });
    }
    for (const grp of drift.duplicateBudgetGroups) {
      for (const item of grp.entries) {
        if (!item.suggestedTarget) continue;
        const k = normalizeCategoryKey(item.category);
        if (seen.has(k)) continue;
        seen.add(k);
        out.push({ entry: item, badge: 'Duplicate', badgeClass: 'pill pill-neg' });
      }
    }
    for (const item of drift.legacyBudgets) {
      const k = normalizeCategoryKey(item.category);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ entry: item, badge: 'Legacy', badgeClass: 'pill pill-neutral' });
    }
    return out;
  }, [drift]);

  const [mapping, setMapping] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const r of rows) {
      if (r.entry.suggestedTarget) {
        initial[r.entry.category] = r.entry.suggestedTarget;
      }
    }
    return initial;
  });
  const [customOpen, setCustomOpen] = useState(false);
  const [customSource, setCustomSource] = useState('');
  const [customTarget, setCustomTarget] = useState('');
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const targetOptions = useMemo(() => {
    const set = new Set<string>([
      ...data.budgets.map((b) => unsanitizeDisplay(b.category)),
      ...STANDARD_EXPENSE_CATEGORIES,
      ...STANDARD_SAVINGS_CATEGORIES,
    ]);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [data.budgets]);

  const allSourceOptions = useMemo(() => {
    const set = new Set<string>([
      ...data.budgets.map((b) => unsanitizeDisplay(b.category)),
      ...data.transactions
        .filter((t) => t.type !== 'Income' && t.entryStatus !== 'Transfer' && t.entryStatus !== 'Excluded')
        .map((t) => unsanitizeDisplay(t.category)),
    ]);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [data.budgets, data.transactions]);

  const applyOrphansPreset = () => {
    const next: Record<string, string> = {};
    for (const r of rows) {
      if ((r.badge === 'Orphaned' || r.badge === 'Duplicate') && r.entry.suggestedTarget) {
        next[r.entry.category] = r.entry.suggestedTarget;
      }
    }
    setMapping(next);
  };

  const applyStandardPreset = () => {
    const next: Record<string, string> = {};
    for (const r of rows) {
      if (r.entry.suggestedTarget) {
        next[r.entry.category] = r.entry.suggestedTarget;
      }
    }
    setMapping(next);
  };

  const activeMapping = useMemo(() => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(mapping)) {
      if (v && normalizeCategoryKey(k) !== normalizeCategoryKey(v)) {
        out[k] = v;
      }
    }
    if (
      customSource &&
      customTarget &&
      normalizeCategoryKey(customSource) !== normalizeCategoryKey(customTarget)
    ) {
      out[customSource] = customTarget;
    }
    return out;
  }, [mapping, customSource, customTarget]);

  const activeCount = Object.keys(activeMapping).length;

  const handleApply = async () => {
    if (activeCount === 0 || applying) return;
    setApplying(true);
    try {
      await remapCategories(activeMapping);
      onClose();
    } finally {
      setApplying(false);
    }
  };

  return (
    <div
      id="modal-category-remap"
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="category-remap-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet" style={{ maxWidth: 520 }}>
        <div className="modal-header">
          <h2
            id="category-remap-title"
            className="modal-title"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
          >
            <Wand2 size={18} className="text-sky" aria-hidden="true" />
            Clean &amp; Map Categories
          </h2>
          <button
            id="btn-close-category-remap"
            type="button"
            className="icon-btn"
            aria-label="Close category mapper"
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="form-stack">
          <p className="field-hint" style={{ margin: 0, display: 'flex', alignItems: 'flex-start', gap: 6 }}>
            <ShieldCheck size={15} className="text-pos" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
            <span>
              Zero Google Sheets schema changes — saves a <strong>Pre-Category Remap</strong> rollback snapshot before updating Budgets, Transactions, Recurring, Rules &amp; Goals.
            </span>
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              id="btn-remap-preset-orphans"
              type="button"
              className="btn btn-secondary btn-compact"
              onClick={applyOrphansPreset}
            >
              Fix Orphans &amp; Duplicates
            </button>
            <button
              id="btn-remap-preset-standard"
              type="button"
              className="btn btn-secondary btn-compact"
              onClick={applyStandardPreset}
            >
              Standard 15 Categories
            </button>
          </div>

          {rows.length === 0 ? (
            <div className="card-elevated" style={{ padding: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Check size={16} className="text-pos" aria-hidden="true" />
              <span style={{ fontSize: '0.88rem' }}>
                No drifted, orphaned, or duplicate categories detected.
              </span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 320, overflowY: 'auto' }}>
              {rows.map(({ entry, badge, badgeClass }) => {
                const selected = mapping[entry.category] ?? '';
                return (
                  <div
                    key={entry.category}
                    className="card-elevated"
                    style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                          {unsanitizeDisplay(entry.category)}
                        </div>
                        <div className="field-hint" style={{ margin: 0 }}>
                          {formatCounts(entry)}
                        </div>
                      </div>
                      <span className={badgeClass}>{badge}</span>
                    </div>
                    <select
                      className="field-input"
                      aria-label={`Map ${entry.category} to`}
                      value={selected}
                      onChange={(e) =>
                        setMapping((prev) => ({
                          ...prev,
                          [entry.category]: e.target.value,
                        }))
                      }
                    >
                      <option value="">Keep as-is</option>
                      {targetOptions
                        .filter((opt) => normalizeCategoryKey(opt) !== normalizeCategoryKey(entry.category))
                        .map((opt) => (
                          <option key={opt} value={opt}>
                            → {opt}
                          </option>
                        ))}
                    </select>
                  </div>
                );
              })}
            </div>
          )}

          <details
            open={customOpen}
            onToggle={(e) => setCustomOpen((e.currentTarget as HTMLDetailsElement).open)}
            className="card-elevated"
            style={{ padding: 10 }}
          >
            <summary style={{ cursor: 'pointer', fontSize: '0.84rem', fontWeight: 600 }}>
              Remap any other category
            </summary>
            <div className="form-row-2" style={{ marginTop: 8 }}>
              <select
                className="field-input"
                aria-label="Source category to remap"
                value={customSource}
                onChange={(e) => setCustomSource(e.target.value)}
              >
                <option value="">From…</option>
                {allSourceOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
              <select
                className="field-input"
                aria-label="Target category"
                value={customTarget}
                onChange={(e) => setCustomTarget(e.target.value)}
              >
                <option value="">To…</option>
                {targetOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </details>

          {activeCount > 0 ? (
            <div className="field-hint" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
              <AlertTriangle size={14} className="text-warn" aria-hidden="true" />
              <span>
                {activeCount} mapping{activeCount === 1 ? '' : 's'} ready. Duplicate budget caps will be combined automatically.
              </span>
            </div>
          ) : null}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary btn-compact"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              id="btn-apply-category-remap"
              type="button"
              className="btn btn-primary btn-compact"
              disabled={activeCount === 0 || applying}
              onClick={() => {
                void handleApply();
              }}
            >
              {applying ? 'Applying…' : `Apply (${activeCount})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CategoryRemapModal({ isOpen, onClose }: CategoryRemapModalProps) {
  if (!isOpen) return null;
  return <CategoryRemapModalBody onClose={onClose} />;
}

export default CategoryRemapModal;
