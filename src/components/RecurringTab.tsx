import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Calendar, Check, Pause, Pencil, Play, Plus, Search, Trash2, X } from 'lucide-react';
import { validateISODate, validatePositiveNumber } from '../security/validation';
import { getOrderedVisibleCards } from '../services/layoutConfig';
import { useFinance } from '../store/financeStore';
import type { RecurringFrequency, RecurringItem } from '../types/finance';
import { formatCurrency } from '../utils/calculations';
import '../styles/wealth.css';

const FREQUENCIES: readonly RecurringFrequency[] = [
  'Weekly',
  'Biweekly',
  'Monthly',
  'Quarterly',
  'Yearly',
];

const FALLBACK_CATEGORIES = [
  'HDB / Rent',
  'Utilities & Telco',
  'Subscriptions',
  'Groceries',
  'MRT & Transport',
  'ETF Investing',
  'Insurance',
  'Other',
];

const CUSTOM_CATEGORY_VALUE = '__CUSTOM__';

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function diffDaysFromToday(isoDate: string, todayIso: string): number | null {
  if (!validateISODate(isoDate) || !validateISODate(todayIso)) {
    return null;
  }
  const [y1, m1, d1] = todayIso.split('-').map(Number);
  const [y2, m2, d2] = isoDate.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86_400_000);
}

interface RecurringFormState {
  name: string;
  categoryChoice: string;
  customCategory: string;
  amount: string;
  frequency: RecurringFrequency;
  nextDueDate: string;
  active: boolean;
  note: string;
}

export function RecurringTab() {
  const {
    data,
    monthlyRecurringTotalSgd,
    userLayoutConfig,
    addRecurring,
    updateRecurring,
    deleteRecurring,
    logAndAdvanceRecurring,
    pushToast,
  } = useFinance();

  const orderedCards = getOrderedVisibleCards(userLayoutConfig, 'recurring');

  const todayIso = getTodayIso();

  const categoryOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const b of data.budgets) {
      const cat = b.category.trim();
      if (cat && !seen.has(cat)) {
        seen.add(cat);
        list.push(cat);
      }
    }
    for (const fallback of FALLBACK_CATEGORIES) {
      if (!seen.has(fallback)) {
        seen.add(fallback);
        list.push(fallback);
      }
    }
    return list;
  }, [data.budgets]);

  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState<RecurringFormState>(() => ({
    name: '',
    categoryChoice: categoryOptions[0] ?? 'Subscriptions',
    customCategory: '',
    amount: '',
    frequency: 'Monthly',
    nextDueDate: todayIso,
    active: true,
    note: '',
  }));

  useEffect(() => {
    if (!modalOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [modalOpen]);

  const sortedRecurring = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.recurring
      .filter((item) => {
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          (item.note ?? '').toLowerCase().includes(q) ||
          item.frequency.toLowerCase().includes(q)
        );
      })
      .slice()
      .sort((a, b) => {
        if (a.active !== b.active) {
          return a.active ? -1 : 1;
        }
        const dateCmp = a.nextDueDate.localeCompare(b.nextDueDate);
        if (dateCmp !== 0) return dateCmp;
        return a.name.localeCompare(b.name);
      });
  }, [data.recurring, searchQuery]);

  const { upcomingCount, overdueCount, activeCount } = useMemo(() => {
    let upcoming = 0;
    let overdue = 0;
    let active = 0;
    for (const item of data.recurring) {
      if (!item.active) continue;
      active += 1;
      const diff = diffDaysFromToday(item.nextDueDate, todayIso);
      if (diff === null) continue;
      if (diff < 0) {
        overdue += 1;
      } else if (diff <= 7) {
        upcoming += 1;
      }
    }
    return { upcomingCount: upcoming, overdueCount: overdue, activeCount: active };
  }, [data.recurring, todayIso]);

  const openAddModal = () => {
    setEditingId(null);
    setFormError(null);
    setForm({
      name: '',
      categoryChoice: categoryOptions[0] ?? 'Subscriptions',
      customCategory: '',
      amount: '',
      frequency: 'Monthly',
      nextDueDate: todayIso,
      active: true,
      note: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (item: RecurringItem) => {
    const inList = categoryOptions.includes(item.category);
    setEditingId(item.id);
    setFormError(null);
    setForm({
      name: item.name,
      categoryChoice: inList ? item.category : CUSTOM_CATEGORY_VALUE,
      customCategory: inList ? '' : item.category,
      amount: String(item.amountSgd),
      frequency: item.frequency,
      nextDueDate: item.nextDueDate,
      active: item.active,
      note: item.note ?? '',
    });
    setModalOpen(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = form.name.trim();
    const cleanCategory =
      form.categoryChoice === CUSTOM_CATEGORY_VALUE
        ? form.customCategory.trim()
        : form.categoryChoice.trim();
    const parsedAmount = Number(form.amount);

    if (!cleanName) {
      setFormError('Enter a name for this recurring payment.');
      return;
    }
    if (!cleanCategory) {
      setFormError('Select or enter a category.');
      return;
    }
    if (!validatePositiveNumber(parsedAmount)) {
      setFormError('Enter a valid SGD amount greater than 0.');
      return;
    }
    if (!validateISODate(form.nextDueDate)) {
      setFormError('Enter a valid next due date (YYYY-MM-DD).');
      return;
    }

    const payload: Omit<RecurringItem, 'id'> = {
      name: cleanName,
      category: cleanCategory,
      amountSgd: Number(parsedAmount.toFixed(2)),
      frequency: form.frequency,
      nextDueDate: form.nextDueDate,
      active: form.active,
      ...(form.note.trim() ? { note: form.note.trim() } : {}),
    };

    if (editingId) {
      updateRecurring(editingId, payload);
      pushToast('success', `Updated "${cleanName}".`);
    } else {
      addRecurring(payload);
      pushToast('success', `Added "${cleanName}".`);
    }
    setModalOpen(false);
  };

  const handleDelete = (item: RecurringItem) => {
    deleteRecurring(item.id);
    pushToast('info', `Deleted "${item.name}".`);
  };

  return (
    <section className="wealth-page" aria-label="Recurring Payments">
      <header className="wealth-page-header">
        <div>
          <h1 className="wealth-page-title">Recurring Payments</h1>
          <p className="wealth-page-subtitle">
            Automated bills, subscriptions &amp; DCA commitments
          </p>
        </div>
        <button
          type="button"
          id="btn-add-recurring"
          className="btn btn-primary btn-compact"
          aria-label="Add recurring payment"
          onClick={openAddModal}
        >
          <Plus size={18} aria-hidden="true" />
          <span>Add Recurring</span>
        </button>
      </header>

      {orderedCards.map((cardId) => {
        if (cardId === 'recurring-summary') {
          return (
            <div key={cardId} className="card recurring-summary-card">
              <div className="recurring-summary-top">
                <div>
                  <div className="recurring-total-label">Monthly Committed Total</div>
                  <div className="recurring-total-value">
                    <span className="tabular-num stealth-value">
                      {formatCurrency(monthlyRecurringTotalSgd, 'SGD')}
                    </span>
                  </div>
                </div>
                <span className="pill pill-neutral tabular-num">
                  {activeCount} active
                </span>
              </div>

              <div className="recurring-summary-meta">
                <div className="summary-mini-stat">
                  <span className="summary-mini-label">Upcoming Within 7 Days</span>
                  <span className="summary-mini-value tabular-num">
                    {upcomingCount}
                    {overdueCount > 0 ? (
                      <span className="text-neg" style={{ marginLeft: 8, fontSize: '0.8125rem' }}>
                        ({overdueCount} overdue)
                      </span>
                    ) : null}
                  </span>
                </div>
                <div className="summary-mini-stat">
                  <span className="summary-mini-label">Annualized Commitment</span>
                  <span className="summary-mini-value">
                    <span className="tabular-num stealth-value">
                      {formatCurrency(monthlyRecurringTotalSgd * 12, 'SGD')}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          );
        }

        if (cardId === 'recurring-search') {
          return (
            <div key={cardId} className="tab-search-bar">
              <Search size={16} className="search-input-icon" aria-hidden="true" />
              <input
                id="input-recurring-search"
                type="search"
                className="field-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search recurring bills, categories, or notes..."
                aria-label="Search recurring schedules"
              />
            </div>
          );
        }

        if (cardId === 'recurring-list') {
          return sortedRecurring.length === 0 ? (
            <div key={cardId} className="card empty-state-card">
              <Calendar size={28} className="text-muted" aria-hidden="true" />
              <h2 className="empty-state-title">No recurring schedules yet</h2>
              <p className="empty-state-desc">
                Track rent, telco plans, insurance, and recurring ETF transfers in one place.
              </p>
              <button
                type="button"
                id="btn-empty-add-recurring"
                className="btn btn-primary"
                aria-label="Add your first recurring payment"
                onClick={openAddModal}
              >
                <Plus size={18} aria-hidden="true" />
                <span>Add Recurring</span>
              </button>
            </div>
          ) : (
            <div key={cardId} className="recurring-list">
              {sortedRecurring.map((item) => {
                const diffDays = diffDaysFromToday(item.nextDueDate, todayIso);
                const isOverdue = item.active && diffDays !== null && diffDays < 0;
                const isDueSoon =
                  item.active && diffDays !== null && diffDays >= 0 && diffDays <= 7;

                const duePillClass = !item.active
                  ? 'pill pill-neutral'
                  : isOverdue
                    ? 'pill pill-neg'
                    : isDueSoon
                      ? 'pill pill-warn'
                      : 'pill pill-neutral';

                const dueSuffix = !item.active
                  ? ' (Paused)'
                  : isOverdue
                    ? ' • Overdue'
                    : isDueSoon && diffDays === 0
                      ? ' • Today'
                      : isDueSoon
                        ? ` • ${diffDays}d`
                        : '';

                return (
                  <article
                    key={item.id}
                    className={
                      item.active
                        ? 'card recurring-card'
                        : 'card recurring-card is-paused'
                    }
                  >
                    <div className="recurring-card-top">
                      <div className="recurring-item-info">
                        <h2 className="recurring-item-name">{item.name}</h2>
                        <div className="recurring-badges-row">
                          <span className="pill pill-sky">{item.category}</span>
                          <span className="pill pill-neutral">{item.frequency}</span>
                          <span className={duePillClass}>
                            Next due: {item.nextDueDate}
                            {dueSuffix}
                          </span>
                        </div>
                      </div>
                      <div className="recurring-amount-col">
                        <div className="recurring-amount-main">
                          <span className="tabular-num stealth-value">
                            {formatCurrency(item.amountSgd, 'SGD')}
                          </span>
                        </div>
                      </div>
                    </div>

                    {item.note ? (
                      <p className="recurring-note">{item.note}</p>
                    ) : null}

                    <div className="recurring-actions-row">
                      <button
                        type="button"
                        id={`btn-log-recurring-${item.id}`}
                        className="btn btn-primary btn-compact recurring-log-btn"
                        aria-label={`Log and advance ${item.name}`}
                        onClick={() => logAndAdvanceRecurring(item.id)}
                      >
                        <Check size={16} aria-hidden="true" />
                        <span>Log &amp; Advance</span>
                      </button>
                      <button
                        type="button"
                        id={`btn-toggle-recurring-${item.id}`}
                        className="icon-btn"
                        aria-label={
                          item.active
                            ? `Pause ${item.name}`
                            : `Resume ${item.name}`
                        }
                        title={item.active ? 'Pause schedule' : 'Resume schedule'}
                        onClick={() => {
                          updateRecurring(item.id, { active: !item.active });
                          pushToast(
                            'info',
                            item.active
                              ? `Paused "${item.name}".`
                              : `Resumed "${item.name}".`,
                          );
                        }}
                      >
                        {item.active ? (
                          <Pause size={18} aria-hidden="true" />
                        ) : (
                          <Play size={18} aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        id={`btn-edit-recurring-${item.id}`}
                        className="icon-btn"
                        aria-label={`Edit ${item.name}`}
                        title="Edit"
                        onClick={() => openEditModal(item)}
                      >
                        <Pencil size={18} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        id={`btn-del-recurring-${item.id}`}
                        className="icon-btn text-neg"
                        aria-label={`Delete ${item.name}`}
                        title="Delete"
                        onClick={() => handleDelete(item)}
                      >
                        <Trash2 size={18} aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          );
        }

        return null;
      })}

      {modalOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setModalOpen(false);
            }
          }}
        >
          <div
            id="modal-recurring"
            className="modal-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-recurring-title"
          >
            <div className="modal-header">
              <h2 id="modal-recurring-title" className="modal-title">
                {editingId ? 'Edit Recurring Payment' : 'Add Recurring Payment'}
              </h2>
              <button
                type="button"
                id="btn-close-recurring-modal"
                className="icon-btn"
                aria-label="Close recurring modal"
                onClick={() => setModalOpen(false)}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <form className="form-stack" onSubmit={handleSubmit}>
              <div className="field-group">
                <label className="field-label" htmlFor="input-rec-name">
                  Name
                </label>
                <input
                  id="input-rec-name"
                  className="field-input"
                  type="text"
                  placeholder="e.g. Circles.Life Mobile"
                  aria-label="Recurring payment name"
                  value={form.name}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="select-rec-category">
                  Category
                </label>
                <select
                  id="select-rec-category"
                  className="field-select"
                  aria-label="Recurring payment category"
                  value={form.categoryChoice}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      categoryChoice: e.target.value,
                    }))
                  }
                >
                  {categoryOptions.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                  <option value={CUSTOM_CATEGORY_VALUE}>
                    Custom category…
                  </option>
                </select>
              </div>

              {form.categoryChoice === CUSTOM_CATEGORY_VALUE && (
                <div className="field-group">
                  <label
                    className="field-label"
                    htmlFor="input-rec-custom-category"
                  >
                    Custom Category
                  </label>
                  <input
                    id="input-rec-custom-category"
                    className="field-input"
                    type="text"
                    placeholder="Enter category name"
                    aria-label="Custom recurring category name"
                    value={form.customCategory}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        customCategory: e.target.value,
                      }))
                    }
                  />
                </div>
              )}

              <div className="form-row-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="input-rec-amount">
                    Amount (SGD)
                  </label>
                  <input
                    id="input-rec-amount"
                    className="field-input tabular-num"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.01"
                    placeholder="0.00"
                    aria-label="Recurring amount in SGD"
                    value={form.amount}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, amount: e.target.value }))
                    }
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="select-rec-freq">
                    Frequency
                  </label>
                  <select
                    id="select-rec-freq"
                    className="field-select"
                    aria-label="Recurring payment frequency"
                    value={form.frequency}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        frequency: e.target.value as RecurringFrequency,
                      }))
                    }
                  >
                    {FREQUENCIES.map((freq) => (
                      <option key={freq} value={freq}>
                        {freq}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="input-rec-date">
                  Next Due Date
                </label>
                <input
                  id="input-rec-date"
                  className="field-input mono-num"
                  type="date"
                  aria-label="Next due date"
                  value={form.nextDueDate}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      nextDueDate: e.target.value,
                    }))
                  }
                />
              </div>

              <label className="checkbox-row" htmlFor="input-rec-active">
                <input
                  id="input-rec-active"
                  className="checkbox-input"
                  type="checkbox"
                  aria-label="Active recurring schedule"
                  checked={form.active}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, active: e.target.checked }))
                  }
                />
                <span>Active schedule (include in monthly commitment)</span>
              </label>

              <div className="field-group">
                <label className="field-label" htmlFor="input-rec-note">
                  Note (optional)
                </label>
                <input
                  id="input-rec-note"
                  className="field-input"
                  type="text"
                  placeholder="e.g. PayNow to landlord on 1st"
                  aria-label="Recurring payment note"
                  value={form.note}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, note: e.target.value }))
                  }
                />
              </div>

              {formError ? (
                <div className="field-error" role="alert">
                  {formError}
                </div>
              ) : null}

              <div className="modal-actions">
                <button
                  type="button"
                  id="btn-cancel-recurring"
                  className="btn btn-secondary"
                  aria-label="Cancel recurring edit"
                  onClick={() => setModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  id="btn-save-recurring"
                  className="btn btn-primary"
                  aria-label="Save recurring payment"
                >
                  {editingId ? 'Save Changes' : 'Save Recurring'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

export default RecurringTab;
