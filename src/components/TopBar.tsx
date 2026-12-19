import { useEffect, useState } from 'react';
import {
  Expand,
  Eye,
  EyeOff,
  Lock,
  Maximize2,
  Minimize2,
  Monitor,
  Moon,
  Palette,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Smartphone,
  Sun,
} from 'lucide-react';
import { useFinance } from '../store/financeStore';
import '../styles/budget.css';

export interface TopBarProps {
  onOpenQuickAdd?: () => void;
}

export function TopBar({ onOpenQuickAdd }: TopBarProps) {
  const {
    mode,
    localOnlyMode,
    activeSheet,
    stealthMode,
    layoutMode,
    themeMode,
    isSyncing,
    pinMeta,
    setActiveTab,
    toggleStealthMode,
    cycleLayoutMode,
    cycleThemeMode,
    openLayoutEditor,
    openUiSwitcher,
    syncNow,
    lockNow,
  } = useFinance();

  const [isFullscreen, setIsFullscreen] = useState(false);
  const canBrowserFullscreen =
    typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, []);

  const handleToggleFullscreen = async () => {
    if (typeof document === 'undefined') return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Browser may block fullscreen if gesture policy restricts it
    }
  };

  const layoutTitle =
    layoutMode === 'wide'
      ? 'Layout: Fullscreen Wide (click to switch to Compact)'
      : layoutMode === 'compact'
        ? 'Layout: Compact iPhone (click to switch to Auto)'
        : 'Layout: Adaptive Auto (click to switch to Fullscreen Wide)';

  const themeTitle =
    themeMode === 'auto'
      ? 'Theme: System Auto (click for Dark)'
      : themeMode === 'dark'
        ? 'Theme: Dark Mode (click for Light)'
        : 'Theme: Light Mode (click for Auto)';

  const sheetLabel =
    mode === 'live'
      ? activeSheet?.title || 'Live Sheet'
      : activeSheet?.title
        ? `${localOnlyMode ? 'Local' : 'Demo'} · ${activeSheet.title}`
        : localOnlyMode
          ? 'Local Vault'
          : 'Demo Mode';

  const dotClass =
    mode === 'live'
      ? 'sheet-status-dot is-live'
      : activeSheet || localOnlyMode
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
              stroke="var(--accent-emerald)"
              strokeWidth="1.6"
              strokeDasharray="54 18"
              strokeLinecap="round"
            />
            <path
              d="M8.5 19V10L14 15.5L19.5 10V19"
              stroke="var(--accent-emerald)"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="14" cy="6.2" r="1.3" fill="var(--accent-sky)" />
          </svg>
          <span className="brand-wordmark">Meridian</span>
        </div>

        <button
          id="btn-sheet-pill"
          type="button"
          className="sheet-pill-btn"
          onClick={() => setActiveTab('vault')}
          aria-label={`Open Vault & Settings (${sheetLabel})`}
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
            className="icon-btn top-bar-icon-btn top-bar-wide-only"
            onClick={onOpenQuickAdd}
            aria-label="Quick add transaction"
            title="Quick add transaction"
          >
            <Plus size={19} aria-hidden="true" />
          </button>
        ) : null}

        <button
          id="btn-customize-layout-topbar"
          type="button"
          className="icon-btn top-bar-icon-btn top-bar-wide-only"
          onClick={openLayoutEditor}
          aria-label="Customize navigation and card layout"
          title="Customize Layout"
        >
          <SlidersHorizontal size={17} aria-hidden="true" />
        </button>

        <button
          id="btn-layout-toggle"
          type="button"
          className={`icon-btn top-bar-icon-btn top-bar-wide-only${layoutMode === 'wide' ? ' is-active' : ''}`}
          onClick={cycleLayoutMode}
          aria-label={layoutTitle}
          title={layoutTitle}
        >
          {layoutMode === 'wide' ? (
            <Maximize2 size={17} aria-hidden="true" />
          ) : layoutMode === 'compact' ? (
            <Smartphone size={17} aria-hidden="true" />
          ) : (
            <Monitor size={17} aria-hidden="true" />
          )}
        </button>

        {canBrowserFullscreen ? (
          <button
            id="btn-fullscreen-toggle"
            type="button"
            className={`icon-btn top-bar-icon-btn top-bar-wide-only${isFullscreen ? ' is-active' : ''}`}
            onClick={() => {
              void handleToggleFullscreen();
            }}
            aria-pressed={isFullscreen}
            aria-label={
              isFullscreen ? 'Exit browser fullscreen' : 'Enter browser fullscreen'
            }
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Browser Fullscreen'}
          >
            {isFullscreen ? (
              <Minimize2 size={17} aria-hidden="true" />
            ) : (
              <Expand size={17} aria-hidden="true" />
            )}
          </button>
        ) : null}

        <button
          id="btn-ui-switcher"
          type="button"
          className="icon-btn top-bar-icon-btn"
          onClick={openUiSwitcher}
          aria-label="Open quick UI switcher"
          title="Quick UI Switcher (Theme, Density, Budget View, Preset)"
        >
          <Palette size={17} aria-hidden="true" />
        </button>

        <button
          id="btn-theme-toggle"
          type="button"
          className="icon-btn top-bar-icon-btn top-bar-wide-only"
          onClick={cycleThemeMode}
          aria-label={themeTitle}
          title={themeTitle}
        >
          {themeMode === 'dark' ? (
            <Moon size={17} aria-hidden="true" />
          ) : themeMode === 'light' ? (
            <Sun size={17} aria-hidden="true" />
          ) : (
            <Monitor size={17} aria-hidden="true" />
          )}
        </button>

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
