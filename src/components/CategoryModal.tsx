import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Trash2, X } from 'lucide-react';
import { unsanitizeDisplay } from '../security/sanitize';
import { validateNonNegativeNumber } from '../security/validation';
import { useFinance } from '../store/financeStore';
import type { BudgetBucket, BudgetCategory } from '../types/finance';
import '../styles/budget.css';

export interface CategoryModalProps {
  isOpen: boolean;
  initialCategory?: BudgetCategory | null;
  onClose: () => void;
}

interface CategoryModalBodyProps {
  initialCategory?: BudgetCategory | null;
  onClose: () => void;
}

function CategoryModalBody({
  initialCategory,
  onClose,
}: CategoryModalBodyProps) {
  const { data, addCategory, updateCategory, deleteCategory, pushToast } =
    useFinance();

  const isEdit = Boolean(initialCategory);

  const [name, setName] = useState(() =>
    initialCategory ? unsanitizeDisplay(initialCategory.category) : '',
  );
  const [bucket, setBucket] = useState<BudgetBucket>(
    () => initialCategory?.bucket ?? 'Wants',
  );
  const [limitInput, setLimitInput] = useState(() =>
    initialCategory ? String(initialCategory.monthlyLimitSgd) : '',
  );
  const [rollover, setRollover] = useState<boolean>(() =>
    Boolean(initialCategory?.rollover),
  );
  const [flexGroup, setFlexGroup] = useState<
    '' | 'fixed' | 'non_monthly' | 'flexible'
  >(() => initialCategory?.flexGroup ?? '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Enter a category name.');
      return;
    }

    const duplicate = data.budgets.some(
      (b) =>
        b.id !== initialCategory?.id &&
        unsanitizeDisplay(b.category).trim().toLowerCase() ===
          cleanName.toLowerCase(),
    );
    if (duplicate) {
      setError(`Category "${cleanName}" already exists.`);
      return;
    }

    const parsedLimit = Number(limitInput);
    if (limitInput.trim() === '' || !validateNonNegativeNumber(parsedLimit)) {
      setError('Enter a valid non-negative monthly cap in SGD.');
      return;
    }

    const optionalFields = {
      rollover: rollover || undefined,
      flexGroup: flexGroup || undefined,
    };

    if (initialCategory) {
      updateCategory(initialCategory.id, {
        category: cleanName,
        bucket,
        monthlyLimitSgd: Number(parsedLimit.toFixed(2)),
        ...optionalFields,
      });
      pushToast('success', `Updated category "${cleanName}".`);
    } else {
      addCategory({
        category: cleanName,
        bucket,
        monthlyLimitSgd: Number(parsedLimit.toFixed(2)),
        ...optionalFields,
      });
      pushToast('success', `Added category "${cleanName}".`);
    }
    onClose();
  };

  const handleDelete = () => {
    if (!initialCategory) return;
    deleteCategory(initialCategory.id);
    pushToast(
      'info',
      `Deleted category "${unsanitizeDisplay(initialCategory.category)}".`,
    );
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="category-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet">
        <div className="modal-header">
          <h2 id="category-modal-title" className="modal-title">
            {isEdit ? 'Edit Budget Category' : 'New Budget Category'}
          </h2>
          <button
            id="btn-close-category-modal"
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close category modal"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="tab-stack" noValidate>
          {error ? (
            <div className="form-error-banner" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="field-group">
            <label htmlFor="input-cat-name" className="field-label">
              Category Name
            </label>
            <input
              id="input-cat-name"
              type="text"
              className="field-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Transport, Dining, Travel, Health"
              aria-label="Category name"
              autoFocus
            />
            {isEdit &&
            initialCategory &&
            name.trim().length > 0 &&
            name.trim().toLowerCase() !==
              unsanitizeDisplay(initialCategory.category).trim().toLowerCase() ? (
              <span className="field-hint">
                Renaming also updates matching Transactions, Recurring bills, Merchant Rules &amp; Goals.
              </span>
            ) : null}
          </div>

          <div className="form-row-2">
            <div className="field-group">
              <label htmlFor="select-cat-bucket" className="field-label">
                50 / 30 / 20 Bucket
              </label>
              <select
                id="select-cat-bucket"
                className="field-select"
                value={bucket}
                onChange={(e) => setBucket(e.target.value as BudgetBucket)}
                aria-label="Budget bucket"
              >
                <option value="Needs">Needs (50%)</option>
                <option value="Wants">Wants (30%)</option>
                <option value="Savings">Savings (20%)</option>
              </select>
            </div>

            <div className="field-group">
              <label htmlFor="input-cat-limit" className="field-label">
                Monthly Limit (SGD)
              </label>
              <input
                id="input-cat-limit"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                className="field-input tabular-num"
                value={limitInput}
                onChange={(e) => setLimitInput(e.target.value)}
                placeholder="300"
                aria-label="Monthly budget limit in SGD"
              />
            </div>
          </div>

          <div className="form-row-2">
            <div className="field-group">
              <label htmlFor="select-cat-flex-group" className="field-label">
                Flex Mode Group
              </label>
              <select
                id="select-cat-flex-group"
                className="field-select"
                value={flexGroup}
                onChange={(e) =>
                  setFlexGroup(
                    e.target.value as '' | 'fixed' | 'non_monthly' | 'flexible',
                  )
                }
                aria-label="Flex mode group"
              >
                <option value="">Auto-detect</option>
                <option value="fixed">Fixed</option>
                <option value="non_monthly">Non-Monthly (Sinking)</option>
                <option value="flexible">Flexible</option>
              </select>
            </div>

            <label
              className="ibkr-checkbox-row"
              htmlFor="chk-category-rollover"
              style={{ alignSelf: 'end', paddingBottom: 10 }}
            >
              <input
                id="chk-category-rollover"
                type="checkbox"
                checked={rollover}
                onChange={(e) => setRollover(e.target.checked)}
              />
              <span>Rollover unused cap</span>
            </label>
          </div>

          <div
            className={`modal-actions-row${isEdit ? ' is-split-between' : ''}`}
          >
            {isEdit ? (
              <button
                id="btn-delete-category"
                type="button"
                className="btn btn-danger"
                onClick={handleDelete}
                aria-label="Delete budget category"
              >
                <Trash2 size={16} aria-hidden="true" />
                <span>Delete</span>
              </button>
            ) : null}

            <div className="modal-actions-row">
              <button
                id="btn-cancel-category"
                type="button"
                className="btn btn-secondary"
                onClick={onClose}
                aria-label="Cancel category changes"
              >
                Cancel
              </button>
              <button
                id="btn-save-category"
                type="submit"
                className="btn btn-primary"
                aria-label={isEdit ? 'Save category changes' : 'Save new category'}
              >
                {isEdit ? 'Save Changes' : 'Add Category'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export function CategoryModal({
  isOpen,
  initialCategory,
  onClose,
}: CategoryModalProps) {
  if (!isOpen) return null;
  return (
    <CategoryModalBody
      key={initialCategory?.id ?? 'new-category'}
      initialCategory={initialCategory}
      onClose={onClose}
    />
  );
}

export default CategoryModal;
