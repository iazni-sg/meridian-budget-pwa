import { useEffect } from 'react';
import {
  BookOpen,
  Eye,
  EyeOff,
  LayoutGrid,
  Moon,
  SlidersHorizontal,
  Sparkles,
  Sun,
  SunMoon,
  X,
} from 'lucide-react';
import { useFinance } from '../store/financeStore';
import type { BudgetMode, DensityMode, ThemeMode, UiPreset } from '../types/finance';
import '../styles/budget.css';

export function QuickUiSwitcher() {
  const {
    uiSwitcherOpen,
    closeUiSwitcher,
    themeMode,
    resolvedTheme,
    densityMode,
    budgetMode,
    uiPreset,
    stealthMode,
    setThemeMode,
    setDensityMode,
    setBudgetMode,
    setUiPreset,
    toggleStealthMode,
    openLayoutEditor,
    openNoApiGuide,
    pushToast,
  } = useFinance();

  useEffect(() => {
    if (!uiSwitcherOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeUiSwitcher();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [uiSwitcherOpen, closeUiSwitcher]);

  if (!uiSwitcherOpen) return null;

  return (
    <div
      id="modal-ui-switcher"
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ui-switcher-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeUiSwitcher();
      }}
    >
      <div className="modal-sheet" style={{ maxWidth: 460 }}>
        <div className="modal-header">
          <h2
            id="ui-switcher-title"
            className="modal-title"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
          >
            <SlidersHorizontal size={18} className="text-sky" aria-hidden="true" />
            Quick UI Switcher
          </h2>
          <button
            id="btn-close-ui-switcher"
            type="button"
            className="icon-btn"
            aria-label="Close quick UI switcher"
            onClick={closeUiSwitcher}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="form-stack">
          <div className="field-group">
            <span className="field-label">Appearance</span>
            <div
              className="layout-mode-grid"
              role="radiogroup"
              aria-label="Quick color theme"
            >
              {(
                [
                  { id: 'auto', label: 'Auto', hint: resolvedTheme === 'light' ? 'Light' : 'Dark', Icon: SunMoon },
                  { id: 'dark', label: 'Dark', hint: 'Obsidian', Icon: Moon },
                  { id: 'light', label: 'Light', hint: 'Daylight', Icon: Sun },
                ] as const
              ).map(({ id, label, hint, Icon }) => {
                const active = themeMode === id;
                return (
                  <button
                    key={id}
                    id={`btn-switcher-theme-${id}`}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={active ? 'layout-option-btn is-active' : 'layout-option-btn'}
                    onClick={() => {
                      setThemeMode(id as ThemeMode);
                      pushToast('info', `Theme: ${label}`);
                    }}
                  >
                    <Icon size={16} aria-hidden="true" />
                    <span className="layout-option-label">{label}</span>
                    <span className="layout-option-hint">{hint}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field-group">
            <span className="field-label">Density</span>
            <div className="form-row-2" role="radiogroup" aria-label="Quick UI density">
              {(
                [
                  { id: 'standard', label: 'Standard', hint: '44px comfortable' },
                  { id: 'compact', label: 'Compact', hint: 'More rows' },
                ] as const
              ).map(({ id, label, hint }) => {
                const active = densityMode === id;
                return (
                  <button
                    key={id}
                    id={`btn-switcher-density-${id}`}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={active ? 'layout-option-btn is-active' : 'layout-option-btn'}
                    onClick={() => {
                      setDensityMode(id as DensityMode);
                      pushToast('info', `Density: ${label}`);
                    }}
                  >
                    <span className="layout-option-label">{label}</span>
                    <span className="layout-option-hint">{hint}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field-group">
            <span className="field-label">Budget View</span>
            <div className="form-row-2" role="radiogroup" aria-label="Budget allocation mode">
              {(
                [
                  { id: '50-30-20', label: '50 / 30 / 20', hint: 'Needs, Wants, Savings' },
                  { id: 'flex', label: 'Flex Mode', hint: 'Fixed, Sinking, Flex' },
                ] as const
              ).map(({ id, label, hint }) => {
                const active = budgetMode === id;
                return (
                  <button
                    key={id}
                    id={id === '50-30-20' ? 'btn-switcher-budget-503020' : 'btn-switcher-budget-flex'}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={active ? 'layout-option-btn is-active' : 'layout-option-btn'}
                    onClick={() => {
                      setBudgetMode(id as BudgetMode);
                      pushToast('info', `Budget view: ${label}`);
                    }}
                  >
                    <span className="layout-option-label">{label}</span>
                    <span className="layout-option-hint">{hint}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field-group">
            <span className="field-label">UI Complexity Preset</span>
            <div className="form-row-2" role="radiogroup" aria-label="UI complexity preset">
              {(
                [
                  { id: 'full', label: 'Full', hint: 'All charts & analytics' },
                  { id: 'simple', label: 'Simple', hint: 'Essentials only' },
                ] as const
              ).map(({ id, label, hint }) => {
                const active = uiPreset === id;
                return (
                  <button
                    key={id}
                    id={`btn-switcher-preset-${id}`}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={active ? 'layout-option-btn is-active' : 'layout-option-btn'}
                    onClick={() => {
                      setUiPreset(id as UiPreset);
                      pushToast('info', `UI preset: ${label}`);
                    }}
                  >
                    <Sparkles size={15} aria-hidden="true" />
                    <span className="layout-option-label">{label}</span>
                    <span className="layout-option-hint">{hint}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="form-row-2">
            <button
              id="btn-switcher-stealth"
              type="button"
              className={`btn btn-compact ${stealthMode ? 'btn-primary' : 'btn-secondary'}`}
              aria-pressed={stealthMode}
              onClick={toggleStealthMode}
            >
              {stealthMode ? (
                <EyeOff size={15} aria-hidden="true" />
              ) : (
                <Eye size={15} aria-hidden="true" />
              )}
              <span>{stealthMode ? 'Stealth On' : 'Stealth Off'}</span>
            </button>
            <button
              id="btn-switcher-customize-layout"
              type="button"
              className="btn btn-secondary btn-compact"
              onClick={() => {
                closeUiSwitcher();
                openLayoutEditor();
              }}
            >
              <LayoutGrid size={15} aria-hidden="true" />
              <span>Reorder Cards</span>
            </button>
          </div>

          <button
            id="btn-switcher-no-api-guide"
            type="button"
            className="btn btn-secondary btn-full"
            onClick={() => {
              closeUiSwitcher();
              openNoApiGuide();
            }}
          >
            <BookOpen size={15} aria-hidden="true" />
            <span>No Google Sheets API? View Guide</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default QuickUiSwitcher;
