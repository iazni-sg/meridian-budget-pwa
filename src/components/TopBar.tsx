import { Eye, EyeOff, Lock, Plus, RefreshCw } from 'lucide-react';
import { useFinance } from '../store/financeStore';
import '../styles/budget.css';

export interface TopBarProps {
  onOpenQuickAdd?: () => void;
}

export function TopBar({ onOpenQuickAdd }: TopBarProps) {
  const {
    mode,
    activeSheet,
    stealthMode,
    isSyncing,
    pinMeta,
    setActiveTab,
    toggleStealthMode,
    syncNow,
    lockNow,
  } = useFinance();

  const sheetLabel =
    mode === 'live'
      ? activeSheet?.title || 'Live Sheet'
      : activeSheet?.title
        ? `Demo · ${activeSheet.title}`
        : 'Demo Mode';

  const dotClass =
    mode === 'live'
      ? 'sheet-status-dot is-live'
      : activeSheet
        ? 'sheet-status-dot is-linked'
        : 'sheet-status-dot';

  return (
    <header className="top-bar">
      <div className="top-bar-left">
        <div className="brand-mark">
          <svg
            className="brand-svg"
            viewBox="0 0 28 28"
            fill="none"
            aria-hidden="true"
          >
            <circle
              cx="14"
              cy="14"
              r="11.5"
              stroke="#00C896"
              strokeWidth="1.6"
              strokeDasharray="54 18"
              strokeLinecap="round"
            />
            <path
              d="M8.5 19V10L14 15.5L19.5 10V19"
              stroke="#00C896"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="14" cy="6.2" r="1.3" fill="#38BDF8" />
          </svg>
          <span className="brand-wordmark">Meridian</span>
        </div>

        <button
          id="btn-sheet-pill"
          type="button"
          className="sheet-pill-btn"
          onClick={() => setActiveTab('sheets')}
          aria-label={`Open Sheets Vault (${sheetLabel})`}
          title={sheetLabel}
        >
          <span className="sheet-pill-inner">
            <span className={dotClass} aria-hidden="true" />
            <span className="sheet-pill-text">{sheetLabel}</span>
          </span>
        </button>
      </div>

      <div className="top-bar-actions">
        {onOpenQuickAdd ? (
          <button
            id="btn-topbar-quick-add"
            type="button"
            className="icon-btn top-bar-icon-btn"
            onClick={onOpenQuickAdd}
            aria-label="Quick add transaction"
            title="Quick add transaction"
          >
            <Plus size={19} aria-hidden="true" />
          </button>
        ) : null}

        <button
          id="btn-stealth-toggle"
          type="button"
          className={`icon-btn top-bar-icon-btn${stealthMode ? ' is-active' : ''}`}
          onClick={toggleStealthMode}
          aria-pressed={stealthMode}
          aria-label={stealthMode ? 'Disable stealth mode' : 'Enable stealth mode'}
          title={stealthMode ? 'Stealth Mode On' : 'Stealth Mode Off'}
        >
          {stealthMode ? (
            <EyeOff size={18} aria-hidden="true" />
          ) : (
            <Eye size={18} aria-hidden="true" />
          )}
        </button>

        <button
          id="btn-sync-now"
          type="button"
          className="icon-btn top-bar-icon-btn"
          onClick={() => {
            void syncNow();
          }}
          disabled={isSyncing}
          aria-label={
            mode === 'live'
              ? 'Sync changes to Google Sheets'
              : 'Save local demo state'
          }
          title={mode === 'live' ? 'Sync to Google Sheets' : 'Save local changes'}
        >
          <RefreshCw
            size={18}
            className={isSyncing ? 'icon-spinning' : undefined}
            aria-hidden="true"
          />
        </button>

        {pinMeta.enabled ? (
          <button
            id="btn-lock-now"
            type="button"
            className="icon-btn top-bar-icon-btn"
            onClick={lockNow}
            aria-label="Lock vault now"
            title="Lock vault"
          >
            <Lock size={18} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </header>
  );
}

export default TopBar;
