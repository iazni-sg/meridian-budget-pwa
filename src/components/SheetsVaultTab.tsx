import { lazy, Suspense, useEffect, useState, type ChangeEvent } from 'react';
import {
  Ban,
  BookOpen,
  CheckCircle2,
  Copy,
  Download,
  Expand,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Fingerprint,
  FolderSync,
  History,
  KeyRound,
  Landmark,
  Lock,
  Maximize2,
  Minimize2,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Stethoscope,
  Sun,
  SunMoon,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { isPlatformAuthenticatorAvailable } from '../security/passkey';
import { FIXED_PIN_LENGTH } from '../security/pinLock';
import { generateBridgeSecret } from '../security/vaultSecrets';
import { buildQuickAddShortcutJsonTemplate } from '../services/appsScriptBridge';
import { MERIDIAN_APPS_SCRIPT_TEMPLATE } from '../services/appsScriptBridgeTemplate';
import { buildApplePayShortcutUrlTemplate } from '../services/quickAddUrl';
import {
  buildAiSnapshotJson,
  buildAiSnapshotMarkdown,
} from '../services/aiSnapshotExport';
import { getOrderedVisibleCards } from '../services/layoutConfig';
import { useFinance, type VaultSubtab } from '../store/financeStore';
import { computeMonthlySummary } from '../utils/calculations';
import { formatDriveFileSize, formatTimestamp } from '../utils/displayFormat';
import type {
  BudgetMode,
  DensityMode,
  DriveScanItem,
  DriveStatementFile,
  LayoutMode,
  ThemeMode,
  UiPreset,
} from '../types/finance';
import { SyncConflictBanner } from './SyncConflictBanner';
import '../styles/wealth.css';

const BankImportModal = lazy(() => import('./BankImportModal'));
const IbkrImportModal = lazy(() => import('./IbkrImportModal'));
const SheetDoctorModal = lazy(() => import('./SheetDoctorModal'));

export function SheetsVaultTab() {
  const {
    data,
    activeMonth,
    mode,
    localOnlyMode,
    activeVaultSubtab,
    layoutMode,
    themeMode,
    resolvedTheme,
    densityMode,
    budgetMode,
    uiPreset,
    userLayoutConfig,
    autoSyncOnImport,
    clientId,
    signedIn,
    bridgeConfig,
    bridgeConnected,
    bridgePersistedInVault,
    hasDriveScope,
    driveFolder,
    driveScanItems,
    driveScanning,
    activeSheet,
    savedSheets,
    snapshots,
    healthReport,
    pinMeta,
    pendingRecoveryKey,
    clearPendingRecoveryKey,
    isSyncing,
    syncStatus,
    setActiveVaultSubtab,
    setLayoutMode,
    setThemeMode,
    setDensityMode,
    setBudgetMode,
    setUiPreset,
    openLayoutEditor,
    openNoApiGuide,
    startLocalOnlyMode,
    simulateSyncConflict,
    setAutoSyncOnImport,
    setClientId,
    configureAppsScriptBridge,
    disconnectAppsScriptBridge,
    signInGoogle,
    signOutGoogle,
    connectSheetByUrl,
    switchSavedSheet,
    createFreshSheet,
    syncNow,
    upgradeSheetSchemaV2,
    runSheetDoctor,
    openTemplateCleanup,
    linkDriveFolder,
    unlinkDriveFolder,
    updateDriveFolderOptions,
    authorizeDriveReadOnly,
    scanDriveFolder,
    markDriveFilesSeen,
    downloadDriveItemsForReview,
    saveSnapshot,
    restoreSnapshot,
    deleteSnapshot,
    importBackupJson,
    exportBackupJson,
    exportAllCsv,
    setupPin,
    changePin,
    regenerateRecoveryKey,
    setupPasskey,
    removePasskey,
    setPasskeyAutoPrompt,
    lockNow,
    removePin,
    wipeVault,
    pushToast,
  } = useFinance();

  const [clientIdDraft, setClientIdDraft] = useState<string | null>(null);
  const clientIdInput = clientIdDraft ?? clientId;
  const [bridgeUrlDraft, setBridgeUrlDraft] = useState<string | null>(null);
  const [bridgeSecretDraft, setBridgeSecretDraft] = useState<string | null>(null);
  const bridgeUrlInput = bridgeUrlDraft ?? bridgeConfig?.webAppUrl ?? '';
  const bridgeSecretInput = bridgeSecretDraft ?? bridgeConfig?.secret ?? '';
  const [showBridgeSecret, setShowBridgeSecret] = useState(false);
  const [bridgeConnecting, setBridgeConnecting] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [copiedShortcutUrl, setCopiedShortcutUrl] = useState(false);
  const [copiedShortcutJson, setCopiedShortcutJson] = useState(false);
  const [copiedRecoveryKey, setCopiedRecoveryKey] = useState(false);
  const [sheetUrlInput, setSheetUrlInput] = useState('');
  const [driveUrlInput, setDriveUrlInput] = useState('');
  const [driveDownloading, setDriveDownloading] = useState(false);
  const [driveBankPreload, setDriveBankPreload] = useState<{
    files: File[];
    driveFiles: DriveStatementFile[];
  } | null>(null);
  const [driveIbkrPreload, setDriveIbkrPreload] = useState<{
    files: File[];
    driveFiles: DriveStatementFile[];
  } | null>(null);
  const [newSheetTitle, setNewSheetTitle] = useState('Meridian Personal Finance');
  const [newSheetTemplate, setNewSheetTemplate] = useState<'starter' | 'blank'>(
    'starter',
  );
  const [doctorModalOpen, setDoctorModalOpen] = useState(false);
  const [ibkrModalOpen, setIbkrModalOpen] = useState(false);
  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [aiIncludeExactAmounts, setAiIncludeExactAmounts] = useState(false);
  const [copiedAiMd, setCopiedAiMd] = useState(false);
  const [setupPinInput, setSetupPinInput] = useState('');
  const [autoLockMins, setAutoLockMins] = useState(5);
  const [changePinCurrent, setChangePinCurrent] = useState('');
  const [changePinNext, setChangePinNext] = useState('');
  const [changingPin, setChangingPin] = useState(false);
  const [disablePinInput, setDisablePinInput] = useState('');
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [vaultSearch, setVaultSearch] = useState('');
  const [passkeySupported, setPasskeySupported] = useState(false);
  const [enrollingPasskey, setEnrollingPasskey] = useState(false);
  const currentOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://iazni-sg.github.io';
  const shortcutBaseUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}${(window.location.pathname || '/').replace(/index\.html$/i, '').replace(/\/+$/, '')}`
      : 'https://iazni-sg.github.io/meridian-budget-pwa';
  const shortcutUrlTemplate = buildApplePayShortcutUrlTemplate({
    baseUrl: shortcutBaseUrl,
  });
  const shortcutJsonTemplate = buildQuickAddShortcutJsonTemplate();

  useEffect(() => {
    let active = true;
    void isPlatformAuthenticatorAvailable().then((supported) => {
      if (active) setPasskeySupported(supported);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!confirmWipe) return;
    const timer = setTimeout(() => setConfirmWipe(false), 6000);
    return () => clearTimeout(timer);
  }, [confirmWipe]);

  const handleCopySheetLink = async () => {
    if (!activeSheet) {
      pushToast('info', 'Connect or create a Google Sheet first.');
      return;
    }
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === 'function'
      ) {
        await navigator.clipboard.writeText(activeSheet.url);
        pushToast('success', 'Copied Google Sheet link to clipboard.');
      } else {
        pushToast('info', activeSheet.url);
      }
    } catch {
      pushToast('error', 'Clipboard unavailable. Open the link directly.');
    }
  };

  const handleLinkDrive = async () => {
    const ok = await linkDriveFolder(driveUrlInput);
    if (ok) {
      setDriveUrlInput('');
    }
  };

  const handleReviewDriveItems = async (items: DriveScanItem[]) => {
    if (items.length === 0 || driveDownloading) return;
    setDriveDownloading(true);
    try {
      const batch = await downloadDriveItemsForReview(items);
      if (batch.bankFiles.length > 0) {
        setDriveBankPreload({
          files: batch.bankFiles,
          driveFiles: batch.bankDriveFiles,
        });
        setBankModalOpen(true);
      } else if (batch.ibkrFiles.length > 0) {
        setDriveIbkrPreload({
          files: batch.ibkrFiles,
          driveFiles: batch.ibkrDriveFiles,
        });
        setIbkrModalOpen(true);
      } else {
        pushToast('info', 'No readable statement files in selection.');
      }
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : 'Failed to prepare Drive statement(s) for review.',
      );
    } finally {
      setDriveDownloading(false);
    }
  };

  const handleImportJsonFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      importBackupJson(text);
    } catch {
      pushToast('error', 'Unable to read selected JSON file.');
    }
  };

  const handleEnablePin = async () => {
    if (setupPinInput.length !== FIXED_PIN_LENGTH || !/^\d{6}$/.test(setupPinInput)) {
      pushToast('error', `Enter a ${FIXED_PIN_LENGTH}-digit numeric PIN.`);
      return;
    }
    const res = await setupPin(setupPinInput, autoLockMins);
    if (res.ok) {
      setSetupPinInput('');
    }
  };

  const handleEnrollPasskey = async () => {
    setEnrollingPasskey(true);
    try {
      await setupPasskey();
    } finally {
      setEnrollingPasskey(false);
    }
  };

  const handleChangePin = async () => {
    if (!/^\d{4,8}$/.test(changePinCurrent)) {
      pushToast('error', 'Enter your current PIN first.');
      return;
    }
    if (
      changePinNext.length !== FIXED_PIN_LENGTH ||
      !/^\d{6}$/.test(changePinNext)
    ) {
      pushToast('error', `New PIN must be ${FIXED_PIN_LENGTH} numeric digits.`);
      return;
    }
    setChangingPin(true);
    try {
      const res = await changePin(changePinCurrent, changePinNext);
      if (res.ok) {
        setChangePinCurrent('');
        setChangePinNext('');
      } else if (res.error) {
        pushToast('error', res.error);
      }
    } finally {
      setChangingPin(false);
    }
  };

  const handleCopyRecoveryKey = async () => {
    if (!pendingRecoveryKey) return;
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === 'function'
      ) {
        await navigator.clipboard.writeText(pendingRecoveryKey);
        setCopiedRecoveryKey(true);
        setTimeout(() => setCopiedRecoveryKey(false), 2000);
        pushToast('success', 'Copied Recovery Key. Store it safely offline.');
      } else {
        pushToast('info', 'Copy the Recovery Key text manually.');
      }
    } catch {
      pushToast('info', 'Copy the Recovery Key text manually.');
    }
  };

  const handleDisablePin = async () => {
    if (!/^\d{4,8}$/.test(disablePinInput)) {
      pushToast('error', 'Enter your current PIN to disable lock.');
      return;
    }
    const res = await removePin(disablePinInput);
    if (res.ok) {
      setDisablePinInput('');
    } else if (res.error) {
      pushToast('error', res.error);
    }
  };

  const handleWipeClick = () => {
    if (!confirmWipe) {
      setConfirmWipe(true);
      return;
    }
    setConfirmWipe(false);
    setClientIdDraft(null);
    wipeVault();
  };

  const healthBadgeClass = !healthReport
    ? 'pill pill-neutral'
    : healthReport.status === 'healthy'
      ? 'pill pill-pos'
      : healthReport.status === 'degraded'
        ? 'pill pill-warn'
        : 'pill pill-neg';

  const normalizedVaultQuery = vaultSearch.trim().toLowerCase();
  const isSearchingVault = normalizedVaultQuery.length > 0;
  const matchesVaultCard = (...keywords: string[]): boolean => {
    if (!normalizedVaultQuery) return true;
    return keywords.some((kw) => kw.toLowerCase().includes(normalizedVaultQuery));
  };
  const inSubtab = (subtab: VaultSubtab): boolean =>
    isSearchingVault || activeVaultSubtab === subtab;

  const filteredSavedSheets = normalizedVaultQuery
    ? savedSheets.filter(
        (s) =>
          s.title.toLowerCase().includes(normalizedVaultQuery) ||
          s.spreadsheetId.toLowerCase().includes(normalizedVaultQuery),
      )
    : savedSheets;

  const filteredSnapshots = normalizedVaultQuery
    ? snapshots.filter(
        (s) =>
          s.label.toLowerCase().includes(normalizedVaultQuery) ||
          s.source.toLowerCase().includes(normalizedVaultQuery),
      )
    : snapshots;

  const pendingDriveItems = driveScanItems.filter(
    (item) => item.status === 'new' || item.status === 'updated',
  );
  const pendingBankItems = pendingDriveItems.filter(
    (item) => item.category === 'bank',
  );
  const pendingIbkrItems = pendingDriveItems.filter(
    (item) => item.category === 'ibkr',
  );

  const orderedVaultCards = getOrderedVisibleCards(userLayoutConfig, 'vault');
  const vaultOrderOf = (cardId: string) => orderedVaultCards.indexOf(cardId);
  const showCard1 =
    inSubtab('sync') &&
    orderedVaultCards.includes('vault-google') &&
    matchesVaultCard(
      '1. google connection auth oauth client id setup sync sign in bridge apps script no api local apple pay ios shortcuts shortcut quickadd quick add appendquickadd merchant card',
      clientIdInput,
      syncStatus.message ?? '',
    );
  const showCard2 =
    inSubtab('sync') &&
    orderedVaultCards.includes('vault-sheet') &&
    (matchesVaultCard(
      '2. paste switch google sheet link copy drive version history saved switcher fresh template starter blank create reset',
      activeSheet?.title ?? '',
      activeSheet?.spreadsheetId ?? '',
    ) ||
      filteredSavedSheets.length > 0);
  const showCardDrive =
    inSubtab('sync') &&
    orderedVaultCards.includes('vault-drive') &&
    matchesVaultCard(
      'google drive statement folder watch auto scan pdf csv icloud subfolder immutable id',
      driveFolder?.folderName ?? '',
      driveFolder?.folderId ?? '',
    );
  const showCard3 =
    inSubtab('backup') &&
    orderedVaultCards.includes('vault-doctor') &&
    matchesVaultCard(
      '3. sheet doctor recovery schema v2 v3 corruption repair health scan',
    );
  const showCard4 =
    inSubtab('backup') &&
    orderedVaultCards.includes('vault-snapshots') &&
    (matchesVaultCard(
      '4. snapshots portability json csv backup export import ibkr bank pdf auto-sync',
    ) ||
      filteredSnapshots.length > 0);
  const showCardAiSnapshot =
    inSubtab('backup') &&
    matchesVaultCard(
      'ai snapshot export anonymized markdown json llm review ratios budget privacy',
    );

  const buildAiSummaries = () => {
    const months = Array.from(
      new Set(
        data.transactions
          .map((t) => (typeof t.date === 'string' ? t.date.slice(0, 7) : ''))
          .filter((ym) => /^\d{4}-\d{2}$/.test(ym)),
      ),
    )
      .sort()
      .slice(-3);
    const targetMonths = months.length > 0 ? months : [activeMonth];
    return targetMonths.map((ym) =>
      computeMonthlySummary(data.transactions, data.budgets, ym),
    );
  };

  const triggerDownloadText = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleCopyAiMarkdown = async () => {
    const md = buildAiSnapshotMarkdown(buildAiSummaries(), {
      includeExactAmounts: aiIncludeExactAmounts,
    });
    try {
      await navigator.clipboard.writeText(md);
      setCopiedAiMd(true);
      setTimeout(() => setCopiedAiMd(false), 1800);
      pushToast(
        'success',
        aiIncludeExactAmounts
          ? 'Copied AI snapshot Markdown (with SGD amounts).'
          : 'Copied anonymized AI snapshot Markdown (ratios only).',
      );
    } catch {
      pushToast('info', 'Clipboard unavailable — use Download .md instead.');
    }
  };

  const handleDownloadAiMarkdown = () => {
    const md = buildAiSnapshotMarkdown(buildAiSummaries(), {
      includeExactAmounts: aiIncludeExactAmounts,
    });
    triggerDownloadText(md, 'meridian-ai-snapshot.md', 'text/markdown;charset=utf-8');
    pushToast('success', 'Downloaded meridian-ai-snapshot.md.');
  };

  const handleDownloadAiJson = () => {
    const json = buildAiSnapshotJson(buildAiSummaries(), {
      includeExactAmounts: aiIncludeExactAmounts,
    });
    triggerDownloadText(json, 'meridian-ai-snapshot.json', 'application/json;charset=utf-8');
    pushToast('success', 'Downloaded meridian-ai-snapshot.json.');
  };
  const showCard5 =
    inSubtab('security') &&
    orderedVaultCards.includes('vault-security') &&
    matchesVaultCard(
      '5. owasp security encryption aes-256-gcm pbkdf2 pin lock change reset recovery key 6-digit passkey face id touch id biometric wipe',
    );
  const showCard6 =
    inSubtab('display') &&
    orderedVaultCards.includes('vault-display') &&
    matchesVaultCard(
      '6. display theme appearance dark light system auto density compact standard budget mode 50/30/20 flex preset simple full screen size layout fullscreen iphone ipad mac',
    );
  const showCardNoApi =
    inSubtab('display') &&
    matchesVaultCard(
      'no google api sheets local only private mode offline demo guide apps script bridge json csv backup',
    );

  return (
    <section className="wealth-page" aria-label="Sheets and Security Vault">
      <header className="wealth-page-header">
        <div>
          <h1 className="wealth-page-title">Sheets &amp; Security Vault</h1>
          <p className="wealth-page-subtitle">
            Google Sheets live sync, Sheet Doctor recovery &amp; AES-GCM PIN lock
          </p>
        </div>
        <button
          id="btn-customize-layout-vault-header"
          type="button"
          className="btn btn-secondary btn-compact"
          onClick={openLayoutEditor}
          aria-label="Customize navigation and card layout"
        >
          <SlidersHorizontal size={15} aria-hidden="true" />
          <span>Layout</span>
        </button>
      </header>

      <div className="tab-search-bar">
        <Search size={16} className="search-input-icon" aria-hidden="true" />
        <input
          id="input-vault-search"
          type="search"
          className="field-input"
          value={vaultSearch}
          onChange={(e) => setVaultSearch(e.target.value)}
          placeholder="Search vault settings or snapshots..."
          aria-label="Search Sheets and Security Vault"
        />
      </div>

      <div
        id="vault-subtabs"
        className="vault-subtabs"
        role="tablist"
        aria-label="Sheets and Security Vault sections"
      >
        {(
          [
            { id: 'sync', label: 'Sync' },
            { id: 'backup', label: 'Backup' },
            { id: 'security', label: 'Security' },
            { id: 'display', label: 'Display' },
          ] as const
        ).map(({ id, label }) => {
          const active = !isSearchingVault && activeVaultSubtab === id;
          return (
            <button
              key={id}
              id={`btn-vault-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={active}
              className={`vault-subtab-btn${active ? ' is-active' : ''}`}
              onClick={() => {
                setVaultSearch('');
                setActiveVaultSubtab(id);
              }}
            >
              {label}
            </button>
          );
        })}
      </div>

      <div className="vault-stack">
        <SyncConflictBanner />
        {/* 1. Google Connection & Auth Card */}
        {showCard1 && (
        <article
          className="card vault-card"
          style={{ order: vaultOrderOf('vault-google') }}
        >
          <div className="vault-card-header">
            <h2 className="vault-card-title">
              <KeyRound size={18} className="text-sky" aria-hidden="true" />
              <span>1. Google Connection &amp; Auth</span>
            </h2>
            <span
              className={
                mode === 'live' && (signedIn || bridgeConnected)
                  ? 'pill pill-pos'
                  : localOnlyMode
                    ? 'pill pill-sky'
                    : 'pill pill-neutral'
              }
            >
              {mode === 'live' && bridgeConnected
                ? 'Seamless Bridge Active'
                : mode === 'live' && signedIn
                  ? 'Connected to Google Sheets'
                  : localOnlyMode
                    ? 'Local-Only Private Mode'
                    : 'Demo Mode'}
            </span>
          </div>

          {syncStatus.message ? (
            <div className="field-hint">{syncStatus.message}</div>
          ) : null}

          <div id="bridge-sync-section" className="card-elevated">
            <div className="vault-card-header" style={{ marginBottom: 8 }}>
              <div className="section-heading" style={{ marginBottom: 0 }}>
                Seamless Zero-Tap Sync (Google Apps Script Bridge)
              </div>
              <span
                className={
                  bridgePersistedInVault
                    ? 'pill pill-pos'
                    : bridgeConnected
                      ? 'pill pill-warn'
                      : 'pill pill-neutral'
                }
              >
                {bridgePersistedInVault
                  ? 'AES-256-GCM Encrypted'
                  : bridgeConnected
                    ? 'Session Only — Set PIN'
                    : 'No 1h OAuth Expiry'}
              </span>
            </div>

            <div className="field-hint" style={{ marginBottom: 10 }}>
              Syncs both Google Sheets and your linked Drive statement folder
              automatically right after PIN / Face ID unlock — zero button
              taps, $0/month, completely inside your own Google account.
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="input-bridge-url">
                Apps Script Web App URL
              </label>
              <input
                id="input-bridge-url"
                className="field-input mono-num"
                type="url"
                placeholder="https://script.google.com/macros/s/.../exec"
                aria-label="Apps Script Bridge Web App URL"
                value={bridgeUrlInput}
                onChange={(e) => setBridgeUrlDraft(e.target.value)}
              />
            </div>

            <div className="field-group" style={{ marginTop: 10 }}>
              <label className="field-label" htmlFor="input-bridge-secret">
                256-bit Bridge Secret (MERIDIAN_BRIDGE_SECRET)
              </label>
              <div className="vault-inline-row">
                <input
                  id="input-bridge-secret"
                  className="field-input mono-num"
                  type={showBridgeSecret ? 'text' : 'password'}
                  placeholder="Tap Generate Secret or paste 32+ char key"
                  aria-label="Apps Script Bridge Shared Secret"
                  value={bridgeSecretInput}
                  onChange={(e) => setBridgeSecretDraft(e.target.value)}
                />
                <button
                  type="button"
                  id="btn-toggle-bridge-secret"
                  className="btn btn-secondary btn-compact"
                  aria-label={
                    showBridgeSecret
                      ? 'Hide bridge secret'
                      : 'Show bridge secret'
                  }
                  onClick={() => setShowBridgeSecret((v) => !v)}
                >
                  {showBridgeSecret ? (
                    <EyeOff size={15} aria-hidden="true" />
                  ) : (
                    <Eye size={15} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div className="vault-actions-wrap" style={{ marginTop: 10 }}>
              <button
                type="button"
                id="btn-generate-bridge-secret"
                className="btn btn-secondary btn-compact"
                onClick={() => {
                  const next = generateBridgeSecret();
                  setBridgeSecretDraft(next);
                  setShowBridgeSecret(true);
                  pushToast(
                    'info',
                    'Generated 256-bit bridge secret. Copy it to Apps Script Script Properties.',
                  );
                }}
              >
                <KeyRound size={14} aria-hidden="true" />
                <span>Generate Secret</span>
              </button>

              <button
                type="button"
                id="btn-copy-bridge-secret"
                className="btn btn-secondary btn-compact"
                disabled={!bridgeSecretInput.trim()}
                onClick={() => {
                  if (!bridgeSecretInput.trim()) return;
                  void navigator.clipboard
                    ?.writeText(bridgeSecretInput.trim())
                    .then(() => {
                      setCopiedSecret(true);
                      setTimeout(() => setCopiedSecret(false), 2000);
                      pushToast('success', 'Copied bridge secret.');
                    })
                    .catch(() => {
                      pushToast(
                        'info',
                        'Reveal secret and copy manually from the input field.',
                      );
                    });
                }}
              >
                <Copy size={14} aria-hidden="true" />
                <span>{copiedSecret ? 'Copied Secret' : 'Copy Secret'}</span>
              </button>

              <button
                type="button"
                id="btn-copy-apps-script"
                className="btn btn-secondary btn-compact"
                onClick={() => {
                  void navigator.clipboard
                    ?.writeText(MERIDIAN_APPS_SCRIPT_TEMPLATE)
                    .then(() => {
                      setCopiedScript(true);
                      setTimeout(() => setCopiedScript(false), 2500);
                      pushToast(
                        'success',
                        'Copied Apps Script code. Paste into Extensions → Apps Script.',
                      );
                    })
                    .catch(() => {
                      pushToast(
                        'error',
                        'Clipboard blocked — copy scripts/meridian-apps-script-bridge.gs from GitHub.',
                      );
                    });
                }}
              >
                <Copy size={14} aria-hidden="true" />
                <span>
                  {copiedScript ? 'Copied Script!' : 'Copy Apps Script Code'}
                </span>
              </button>
            </div>

            <div className="vault-actions-wrap" style={{ marginTop: 10 }}>
              <button
                type="button"
                id="btn-connect-bridge"
                className="btn btn-primary"
                disabled={bridgeConnecting || isSyncing}
                onClick={() => {
                  void (async () => {
                    setBridgeConnecting(true);
                    try {
                      const ok = await configureAppsScriptBridge(
                        bridgeUrlInput,
                        bridgeSecretInput,
                      );
                      if (ok) {
                        setBridgeUrlDraft(null);
                        setBridgeSecretDraft(null);
                      }
                    } finally {
                      setBridgeConnecting(false);
                    }
                  })();
                }}
              >
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>
                  {bridgeConnecting
                    ? 'Verifying Bridge…'
                    : bridgeConnected
                      ? 'Update & Test Bridge'
                      : 'Test & Enable Seamless Sync'}
                </span>
              </button>

              {bridgeConnected ? (
                <>
                  <button
                    type="button"
                    id="btn-vault-sync-now"
                    className="btn btn-secondary"
                    aria-label="Sync workbook with Google Sheets now"
                    disabled={isSyncing}
                    onClick={() => {
                      void syncNow();
                    }}
                  >
                    <RefreshCw size={16} aria-hidden="true" />
                    <span>{isSyncing ? 'Syncing…' : 'Sync Now'}</span>
                  </button>
                  <button
                    type="button"
                    id="btn-disconnect-bridge"
                    className="btn btn-secondary btn-compact"
                    onClick={() => {
                      disconnectAppsScriptBridge();
                      setBridgeUrlDraft('');
                      setBridgeSecretDraft('');
                    }}
                  >
                    <span>Disconnect Bridge</span>
                  </button>
                </>
              ) : null}
            </div>

            <details id="bridge-setup-guide" style={{ marginTop: 10 }}>
              <summary className="field-label" style={{ cursor: 'pointer' }}>
                2-minute private setup guide (recommended for iPhone PWA)
              </summary>
              <ol className="vault-steps" style={{ marginTop: 8 }}>
                <li>
                  Create a blank spreadsheet at{' '}
                  <code className="mono-num">sheets.new</code> (or open an
                  existing Meridian sheet), then go to{' '}
                  <strong>Extensions → Apps Script</strong>, delete starter
                  code in <code className="mono-num">Code.gs</code>, paste the
                  copied script, and save. Meridian automatically creates all 8
                  tabs and live formulas on first connect.
                </li>
                <li>
                  Tap <strong>Generate Secret</strong> above, copy it, and in
                  Apps Script open{' '}
                  <strong>Project Settings → Script properties</strong> → add{' '}
                  <code className="mono-num">MERIDIAN_BRIDGE_SECRET</code>{' '}
                  (optional:{' '}
                  <code className="mono-num">MERIDIAN_ALLOWED_FOLDER_ID</code>{' '}
                  for read-only Drive sync without OAuth).
                </li>
                <li>
                  Click <strong>Deploy → New deployment → Web app</strong>:
                  set <em>Execute as</em> = <strong>Me</strong>,{' '}
                  <em>Who has access</em> = <strong>Anyone</strong> (protected
                  by your 256-bit secret), approve consent, and copy the{' '}
                  <code className="mono-num">/exec</code> URL.
                </li>
                <li>
                  Paste URL + secret above and tap{' '}
                  <strong>Test &amp; Enable Seamless Sync</strong>. Keep a
                  6-digit PIN / Face ID enabled below so it stays encrypted
                  across app restarts.
                </li>
              </ol>
            </details>

            <details id="apple-pay-shortcuts-guide" style={{ marginTop: 10 }}>
              <summary className="field-label" style={{ cursor: 'pointer' }}>
                Apple Pay &amp; iOS Shortcuts (foreground URL or silent append-only webhook)
              </summary>
              <div style={{ marginTop: 8 }}>
                <div className="field-hint" style={{ marginBottom: 6 }}>
                  <strong>Foreground one-tap:</strong> Create an iOS Shortcut or
                  Home Screen link using the URL template below. Replace{' '}
                  <code className="mono-num">[Amount]</code>,{' '}
                  <code className="mono-num">[Merchant]</code>,{' '}
                  <code className="mono-num">[Card]</code>, and{' '}
                  <code className="mono-num">[Date]</code> with Shortcut
                  variables. Opening it prefills Quick Add (merchant, card,
                  source) and auto-guesses the category from your merchant
                  rules and budgets.
                </div>
                <pre
                  id="shortcut-url-template"
                  className="mono-num"
                  style={{
                    margin: '0 0 6px',
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(127, 127, 127, 0.12)',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-all',
                    fontSize: '0.72rem',
                  }}
                >
                  {shortcutUrlTemplate}
                </pre>
                <button
                  type="button"
                  id="btn-copy-shortcut-url"
                  className="btn btn-secondary btn-compact"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(shortcutUrlTemplate)
                      .then(() => {
                        setCopiedShortcutUrl(true);
                        setTimeout(() => setCopiedShortcutUrl(false), 2000);
                        pushToast('success', 'Copied Apple Pay shortcut URL template.');
                      })
                      .catch(() => {
                        pushToast('info', 'Copy the URL template manually.');
                      });
                  }}
                >
                  <Copy size={14} aria-hidden="true" />
                  <span>
                    {copiedShortcutUrl ? 'Copied URL Template' : 'Copy URL Template'}
                  </span>
                </button>

                <div className="field-hint" style={{ margin: '10px 0 6px' }}>
                  <strong>Background silent append (optional):</strong> In Apps
                  Script Script properties add{' '}
                  <code className="mono-num">MERIDIAN_SHORTCUT_TOKEN</code>{' '}
                  (32+ chars, generated in a password manager). This token is
                  strictly append-only: it permits only{' '}
                  <code className="mono-num">appendQuickAdd</code> into{' '}
                  <code className="mono-num">Transactions</code>, with no
                  read/fetch/sync/repair/Drive access. Recent{' '}
                  <code className="mono-num">externalRef</code> retries are
                  ignored. Never reuse a static idempotency key per purchase —
                  leave <code className="mono-num">externalRef</code> out and
                  let the script generate a unique{' '}
                  <code className="mono-num">shortcut-…</code> ref per row (or
                  send a fresh UUID every time). Never commit tokens or store
                  them in localStorage outside the encrypted vault. In
                  Shortcuts, POST the JSON template below to your deployed Web
                  App <code>/exec</code> URL as <code>text/plain</code>.
                </div>
                <pre
                  id="shortcut-json-template"
                  className="mono-num"
                  style={{
                    margin: '0 0 6px',
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(127, 127, 127, 0.12)',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-all',
                    fontSize: '0.72rem',
                  }}
                >
                  {shortcutJsonTemplate}
                </pre>
                <button
                  type="button"
                  id="btn-copy-shortcut-json"
                  className="btn btn-secondary btn-compact"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(shortcutJsonTemplate)
                      .then(() => {
                        setCopiedShortcutJson(true);
                        setTimeout(() => setCopiedShortcutJson(false), 2000);
                        pushToast('success', 'Copied iOS Shortcuts JSON template.');
                      })
                      .catch(() => {
                        pushToast('info', 'Copy the JSON template manually.');
                      });
                  }}
                >
                  <Copy size={14} aria-hidden="true" />
                  <span>
                    {copiedShortcutJson ? 'Copied JSON Template' : 'Copy JSON Template'}
                  </span>
                </button>
              </div>
            </details>
          </div>

          <div className="field-group" style={{ marginTop: 12 }}>
            <label className="field-label" htmlFor="input-google-client-id">
              Optional Standard OAuth 2.0 Web Client ID
            </label>
            <div className="vault-inline-row">
              <input
                id="input-google-client-id"
                className="field-input mono-num"
                type="text"
                placeholder="123456-abc.apps.googleusercontent.com"
                aria-label="Google OAuth Client ID"
                value={clientIdInput}
                onChange={(e) => setClientIdDraft(e.target.value)}
              />
              <button
                type="button"
                id="btn-save-client-id"
                className="btn btn-secondary btn-compact"
                aria-label="Save Google OAuth Client ID"
                onClick={() => {
                  if (setClientId(clientIdInput)) {
                    setClientIdDraft(null);
                  }
                }}
              >
                Save Client ID
              </button>
            </div>
          </div>

          <div className="vault-actions-wrap">
            {!signedIn ? (
              <button
                type="button"
                id="btn-google-signin"
                className="btn btn-secondary"
                aria-label="Sign in with Google"
                disabled={isSyncing}
                onClick={() => {
                  void signInGoogle();
                }}
              >
                <span>Sign in with Google (OAuth)</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  id="btn-google-signout"
                  className="btn btn-secondary"
                  aria-label="Sign out of Google"
                  onClick={signOutGoogle}
                >
                  <span>Sign out OAuth</span>
                </button>
                {!bridgeConnected ? (
                  <button
                    type="button"
                    id="btn-vault-sync-now"
                    className="btn btn-primary"
                    aria-label="Sync workbook with Google Sheets now"
                    disabled={isSyncing}
                    onClick={() => {
                      void syncNow();
                    }}
                  >
                    <RefreshCw size={16} aria-hidden="true" />
                    <span>{isSyncing ? 'Syncing…' : 'Sync Now'}</span>
                  </button>
                ) : null}
              </>
            )}
          </div>

          <div className="card-elevated">
            <div className="vault-card-header" style={{ marginBottom: 6 }}>
              <div className="section-heading" style={{ marginBottom: 0 }}>
                Quick OAuth Setup (See SETUP.md)
              </div>
              <button
                type="button"
                id="btn-card1-no-api-guide"
                className="btn btn-secondary btn-compact"
                onClick={openNoApiGuide}
              >
                <BookOpen size={14} aria-hidden="true" />
                <span>No Google API access?</span>
              </button>
            </div>
            <ol className="vault-steps">
              <li>
                Create a free Web OAuth Client ID in Google Cloud Console with the Google Sheets API enabled.
              </li>
              <li>
                Add{' '}
                <code className="mono-num">{currentOrigin}</code>{' '}
                under Authorized JavaScript Origins.
              </li>
              <li>
                Add your Gmail address as a Test User on the OAuth consent screen.
              </li>
            </ol>
          </div>
        </article>
        )}

        {/* 2. Paste & Switch Google Sheet Card */}
        {showCard2 && (
        <article
          className="card vault-card"
          style={{ order: vaultOrderOf('vault-sheet') }}
        >
          <div className="vault-card-header">
            <h2 className="vault-card-title">
              <FileSpreadsheet size={18} className="text-pos" aria-hidden="true" />
              <span>2. Paste &amp; Switch Google Sheet</span>
            </h2>
            {activeSheet ? (
              <span className="pill pill-pos">Linked</span>
            ) : null}
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="input-sheet-url">
              Paste Google Sheet URL or ID
            </label>
            <div className="vault-inline-row">
              <input
                id="input-sheet-url"
                className="field-input"
                type="url"
                placeholder="https://docs.google.com/spreadsheets/d/..."
                aria-label="Google Sheet URL or Spreadsheet ID"
                value={sheetUrlInput}
                onChange={(e) => setSheetUrlInput(e.target.value)}
              />
              <button
                type="button"
                id="btn-connect-sheet"
                className="btn btn-primary btn-compact"
                aria-label="Connect Google Sheet"
                disabled={isSyncing}
                onClick={async () => {
                  const ok = await connectSheetByUrl(sheetUrlInput);
                  if (ok) {
                    setSheetUrlInput('');
                  }
                }}
              >
                Connect
              </button>
            </div>
          </div>

          <div className="vault-actions-wrap">
            <button
              type="button"
              id="btn-copy-sheet-link"
              className="btn btn-secondary btn-compact"
              aria-label="Copy Google Sheet link"
              onClick={() => {
                void handleCopySheetLink();
              }}
            >
              <Copy size={16} aria-hidden="true" />
              <span>Copy Sheet Link</span>
            </button>

            {activeSheet ? (
              <a
                id="link-drive-version-history"
                className="btn btn-secondary btn-compact"
                href={`https://docs.google.com/spreadsheets/d/${activeSheet.spreadsheetId}/edit`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open Google Sheets Drive Version History"
              >
                <ExternalLink size={16} aria-hidden="true" />
                <span>Drive Version History</span>
              </a>
            ) : null}
          </div>

          {filteredSavedSheets.length > 0 && (
            <div className="field-group">
              <span className="field-label">Saved Sheet Switcher</span>
              <div className="saved-sheets-list">
                {filteredSavedSheets.map((sheet) => {
                  const isCurrent =
                    activeSheet?.spreadsheetId === sheet.spreadsheetId;
                  return (
                    <button
                      key={sheet.spreadsheetId}
                      type="button"
                      id={`btn-switch-sheet-${sheet.spreadsheetId}`}
                      className={
                        isCurrent
                          ? 'saved-sheet-btn is-current'
                          : 'saved-sheet-btn'
                      }
                      aria-label={`Switch to spreadsheet ${sheet.title}`}
                      onClick={() => {
                        void switchSavedSheet(sheet.spreadsheetId);
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div className="saved-sheet-title">{sheet.title}</div>
                        <div className="saved-sheet-meta mono-num">
                          Synced {formatTimestamp(sheet.lastSyncedAt)}
                        </div>
                      </div>
                      <span
                        className={
                          isCurrent ? 'pill pill-pos' : 'pill pill-neutral'
                        }
                      >
                        {isCurrent ? 'Active' : 'Switch'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <hr className="vault-divider" />

          <div className="form-stack">
            <div className="section-heading">Start Fresh Sheet</div>
            <div className="form-row-2">
              <div className="field-group">
                <label className="field-label" htmlFor="input-new-sheet-title">
                  Sheet Title
                </label>
                <input
                  id="input-new-sheet-title"
                  className="field-input"
                  type="text"
                  placeholder="Meridian Personal Finance"
                  aria-label="New spreadsheet title"
                  value={newSheetTitle}
                  onChange={(e) => setNewSheetTitle(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label
                  className="field-label"
                  htmlFor="select-new-sheet-template"
                >
                  Template
                </label>
                <select
                  id="select-new-sheet-template"
                  className="field-select"
                  aria-label="New spreadsheet template"
                  value={newSheetTemplate}
                  onChange={(e) =>
                    setNewSheetTemplate(
                      e.target.value === 'blank' ? 'blank' : 'starter',
                    )
                  }
                >
                  <option value="starter">Singapore Template</option>
                  <option value="blank">Blank Template</option>
                </select>
              </div>
            </div>

            <button
              type="button"
              id="btn-create-fresh-sheet"
              className="btn btn-secondary btn-full"
              aria-label="Create or reset spreadsheet"
              disabled={isSyncing}
              onClick={() => {
                void createFreshSheet(newSheetTitle, newSheetTemplate);
              }}
            >
              {bridgeConnected && !signedIn
                ? 'Reset Connected Sheet via Bridge'
                : 'Create / Reset Sheet'}
            </button>
          </div>
        </article>
        )}

        {/* Google Drive Statement Folder (Track B) */}
        {showCardDrive && (
        <article
          id="card-vault-drive"
          className="card vault-card"
          style={{ order: vaultOrderOf('vault-drive') }}
        >
          <div className="vault-card-header">
            <h2 className="vault-card-title">
              <FolderSync size={18} className="text-pos" aria-hidden="true" />
              <span>Google Drive Statement Folder</span>
            </h2>
            <div className="drive-scan-badges">
              <span
                className={
                  driveFolder ? 'pill pill-pos' : 'pill pill-neutral'
                }
              >
                {driveFolder ? 'Linked' : 'Not linked'}
              </span>
              {pendingDriveItems.length > 0 ? (
                <span className="pill pill-sky tabular-num">
                  {pendingDriveItems.length} new
                </span>
              ) : null}
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="input-drive-folder-url">
              Paste Google Drive Folder URL or ID
            </label>
            <div className="vault-inline-row">
              <input
                id="input-drive-folder-url"
                className="field-input"
                type="url"
                placeholder="https://drive.google.com/drive/folders/..."
                aria-label="Google Drive statement folder URL or ID"
                value={driveUrlInput}
                onChange={(e) => setDriveUrlInput(e.target.value)}
              />
              <button
                type="button"
                id="btn-link-drive-folder"
                className="btn btn-primary btn-compact"
                disabled={driveScanning || driveDownloading}
                onClick={() => {
                  void handleLinkDrive();
                }}
              >
                Link Folder
              </button>
            </div>
            <p className="field-hint">
              Links by immutable Google Drive Folder ID — renaming or moving the folder in Drive never breaks the connection.
            </p>
          </div>

          {driveFolder ? (
            <div className="drive-folder-meta card-elevated">
              <div className="drive-folder-meta-top">
                <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                  <div className="saved-sheet-title">{driveFolder.folderName}</div>
                  <div className="drive-id-chip mono-num">
                    ID: {driveFolder.folderId}
                    {driveFolder.lastScannedAt
                      ? ` • Scanned ${formatTimestamp(driveFolder.lastScannedAt)}`
                      : ''}
                  </div>
                </div>
                <div className="drive-scan-badges">
                  <a
                    href={driveFolder.folderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-secondary btn-compact"
                    aria-label="Open linked Drive folder"
                  >
                    <ExternalLink size={14} aria-hidden="true" />
                    <span>Open</span>
                  </a>
                  <button
                    type="button"
                    id="btn-unlink-drive-folder"
                    className="btn btn-danger btn-compact"
                    aria-label="Unlink Drive folder"
                    onClick={unlinkDriveFolder}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>Unlink</span>
                  </button>
                </div>
              </div>

              <div className="ibkr-options-box">
                <label className="ibkr-checkbox-row" htmlFor="chk-drive-subfolders">
                  <input
                    id="chk-drive-subfolders"
                    type="checkbox"
                    checked={driveFolder.includeSubfolders}
                    onChange={(e) =>
                      updateDriveFolderOptions({
                        includeSubfolders: e.target.checked,
                      })
                    }
                  />
                  <span>Include subfolders (up to 2 levels deep)</span>
                </label>
                <label className="ibkr-checkbox-row" htmlFor="chk-drive-autoscan">
                  <input
                    id="chk-drive-autoscan"
                    type="checkbox"
                    checked={driveFolder.autoScanOnOpen}
                    onChange={(e) =>
                      updateDriveFolderOptions({
                        autoScanOnOpen: e.target.checked,
                      })
                    }
                  />
                  <span>
                    Auto-check folder for new statements when opening or resuming app
                  </span>
                </label>
              </div>

              {mode === 'live' && bridgeConnected ? (
                <div className="field-hint">
                  Drive read-only scanning is active through your Seamless Apps
                  Script Bridge (no OAuth prompt needed).
                </div>
              ) : null}

              <div className="vault-actions-wrap">
                {mode === 'live' && !hasDriveScope && !bridgeConnected ? (
                  <button
                    type="button"
                    id="btn-auth-drive"
                    className="btn btn-secondary btn-compact"
                    disabled={driveScanning || driveDownloading}
                    onClick={() => {
                      void authorizeDriveReadOnly();
                    }}
                  >
                    <KeyRound size={15} aria-hidden="true" />
                    <span>Grant Drive Read-Only</span>
                  </button>
                ) : null}

                <button
                  type="button"
                  id="btn-scan-drive-folder"
                  className="btn btn-primary btn-compact"
                  disabled={driveScanning || driveDownloading}
                  onClick={() => {
                    void scanDriveFolder();
                  }}
                >
                  <RefreshCw size={15} aria-hidden="true" />
                  <span>
                    {driveScanning
                      ? 'Scanning Drive…'
                      : mode === 'demo'
                        ? 'Scan Demo Folder'
                        : 'Scan Folder Now'}
                  </span>
                </button>
              </div>

              {driveScanItems.length > 0 ? (
                <div
                  id="drive-scan-results"
                  style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
                >
                  {pendingBankItems.length > 0 || pendingIbkrItems.length > 0 ? (
                    <div className="vault-actions-wrap">
                      {pendingBankItems.length > 0 ? (
                        <button
                          type="button"
                          id="btn-drive-review-bank"
                          className="btn btn-secondary btn-compact"
                          disabled={driveDownloading}
                          onClick={() => {
                            void handleReviewDriveItems(pendingBankItems);
                          }}
                        >
                          <CheckCircle2 size={15} className="text-pos" aria-hidden="true" />
                          <span>
                            Review New Bank ({pendingBankItems.length})
                          </span>
                        </button>
                      ) : null}
                      {pendingIbkrItems.length > 0 ? (
                        <button
                          type="button"
                          id="btn-drive-review-ibkr"
                          className="btn btn-secondary btn-compact"
                          disabled={driveDownloading}
                          onClick={() => {
                            void handleReviewDriveItems(pendingIbkrItems);
                          }}
                        >
                          <Upload size={15} className="text-sky" aria-hidden="true" />
                          <span>
                            Review New IBKR ({pendingIbkrItems.length})
                          </span>
                        </button>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="drive-scan-list">
                    {driveScanItems.map((item, idx) => {
                      const statusPillClass =
                        item.status === 'new' || item.status === 'updated'
                          ? 'pill pill-pos'
                          : item.status === 'imported'
                            ? 'pill pill-sky'
                            : 'pill pill-neutral';
                      return (
                        <div
                          key={item.file.id}
                          id={`drive-file-row-${idx}`}
                          className="drive-scan-row"
                        >
                          <div className="drive-scan-row-main">
                            <span className="drive-scan-name">
                              {item.file.name}
                            </span>
                            <div className="drive-scan-badges">
                              <span className="pill pill-neutral">
                                {item.category === 'ibkr' ? 'IBKR' : 'Bank'}
                              </span>
                              <span className={statusPillClass}>
                                {item.status.toUpperCase()}
                              </span>
                            </div>
                          </div>
                          <div className="drive-scan-meta">
                            {formatTimestamp(item.file.modifiedTime)} •{' '}
                            {formatDriveFileSize(item.file.sizeBytes)}
                            {item.file.parentFolderName
                              ? ` • ${item.file.parentFolderName}`
                              : ''}
                          </div>
                          <div className="drive-scan-row-actions">
                            <button
                              type="button"
                              id={`btn-drive-review-item-${idx}`}
                              className="btn btn-secondary btn-compact"
                              disabled={driveDownloading}
                              onClick={() => {
                                void handleReviewDriveItems([item]);
                              }}
                            >
                              {driveDownloading ? 'Loading…' : 'Review'}
                            </button>
                            {item.status !== 'ignored' &&
                            item.status !== 'imported' ? (
                              <button
                                type="button"
                                id={`btn-drive-ignore-${idx}`}
                                className="btn btn-secondary btn-compact"
                                disabled={driveDownloading}
                                onClick={() =>
                                  markDriveFilesSeen([item.file], 'ignored')
                                }
                              >
                                <Ban size={13} aria-hidden="true" />
                                <span>Ignore</span>
                              </button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          <details id="drive-setup-guide" className="invest-yahoo-disclosure">
            <summary>
              <span>How Google Drive statement sync works (Setup &amp; iOS note)</span>
              <span className="pill pill-neutral">Read-Only</span>
            </summary>
            <p>
              1. <strong>One-time Google Cloud step:</strong> In Google Cloud Console, enable <strong>Google Drive API</strong> and add{' '}
              <code>https://www.googleapis.com/auth/drive.readonly</code> under Testing OAuth scopes (free \$0/month; read-only so Meridian can never edit or delete your Drive files).
            </p>
            <p>
              2. <strong>Move &amp; rename safe:</strong> Meridian stores the immutable Google Drive Folder ID inside your Sheet&apos;s <code>Settings</code> tab and skips previously imported/ignored file checksums.
            </p>
            <p>
              3. <strong>iOS Home-Screen behavior:</strong> iOS suspends web apps in the background, so Meridian checks the folder automatically when opened or resumed and opens the <strong>4-Bucket Diff</strong> for your review before changing your Sheet.
            </p>
          </details>
        </article>
        )}

        {/* 3. Sheet Doctor & Recovery Card */}
        {showCard3 && (
        <article
          className="card vault-card"
          style={{ order: vaultOrderOf('vault-doctor') }}
        >
          <div className="vault-card-header">
            <h2 className="vault-card-title">
              <Stethoscope size={18} className="text-sky" aria-hidden="true" />
              <span>3. Sheet Doctor &amp; Recovery</span>
            </h2>
            <span className={healthBadgeClass}>
              {healthReport ? `${healthReport.score}/100` : 'Not scanned'}
            </span>
          </div>

          <p className="field-hint" style={{ margin: 0 }}>
            Scans all 6 required tabs plus Schema v2 automation tabs for missing headers, broken{' '}
            <code className="mono-num">#REF!</code>/<code className="mono-num">#N/A</code>{' '}
            formulas, duplicate IDs, and malformed tickers. Creates a snapshot before any repair.
          </p>

          <div className="vault-actions-wrap">
            <button
              type="button"
              id="btn-run-doctor"
              className="btn btn-primary"
              aria-label="Run Sheet Doctor scan"
              disabled={isSyncing}
              onClick={async () => {
                const report = await runSheetDoctor(false);
                if (report) {
                  setDoctorModalOpen(true);
                }
              }}
            >
              <Stethoscope size={16} aria-hidden="true" />
              <span>Run Sheet Doctor</span>
            </button>

            <button
              type="button"
              id="btn-simulate-corruption"
              className="btn btn-secondary"
              aria-label="Simulate workbook corruption test"
              disabled={isSyncing}
              onClick={async () => {
                const report = await runSheetDoctor(true);
                if (report) {
                  setDoctorModalOpen(true);
                }
              }}
            >
              <span>Simulate Corruption Test</span>
            </button>

            <button
              type="button"
              id="btn-simulate-conflict"
              className="btn btn-secondary"
              aria-label="Simulate offline sync conflict test"
              disabled={isSyncing}
              onClick={() => {
                simulateSyncConflict();
              }}
            >
              <span>Simulate Conflict Test</span>
            </button>

            <button
              type="button"
              id="btn-upgrade-schema-v2"
              className="btn btn-secondary btn-compact"
              aria-label="Upgrade connected sheet to Schema v2 (8 tabs)"
              disabled={isSyncing}
              onClick={() => {
                void upgradeSheetSchemaV2();
              }}
            >
              <RefreshCw size={15} aria-hidden="true" />
              <span>
                {activeSheet && activeSheet.tabCount >= 8
                  ? 'Verify Schema v2 (8 Tabs)'
                  : 'Upgrade Sheet to Schema v2'}
              </span>
            </button>

            {healthReport ? (
              <button
                type="button"
                id="btn-view-doctor-report"
                className="btn btn-ghost btn-compact"
                aria-label="View last Sheet Doctor report"
                onClick={() => setDoctorModalOpen(true)}
              >
                View Report
              </button>
            ) : null}
          </div>
        </article>
        )}

        {/* 4. Snapshots & Portability Card */}
        {showCard4 && (
        <article
          className="card vault-card"
          style={{ order: vaultOrderOf('vault-snapshots') }}
        >
          <div className="vault-card-header">
            <h2 className="vault-card-title">
              <History size={18} className="text-warn" aria-hidden="true" />
              <span>4. Snapshots &amp; Portability</span>
            </h2>
            <span className="pill pill-neutral tabular-num">
              {snapshots.length} saved
            </span>
          </div>

          <div className="vault-inline-row">
            <input
              id="input-snapshot-label"
              className="field-input"
              type="text"
              placeholder="Snapshot label (e.g. Pre-Sync)"
              aria-label="Snapshot label"
              value={snapshotLabel}
              onChange={(e) => setSnapshotLabel(e.target.value)}
            />
            <button
              type="button"
              id="btn-save-snapshot"
              className="btn btn-primary btn-compact"
              aria-label="Save local snapshot"
              onClick={async () => {
                await saveSnapshot(snapshotLabel.trim() || 'Manual Snapshot', 'manual');
                setSnapshotLabel('');
              }}
            >
              Save Snapshot
            </button>
          </div>

          {filteredSnapshots.length > 0 && (
            <div className="snapshots-list">
              {filteredSnapshots.map((snap) => (
                <div key={snap.id} className="snapshot-row">
                  <div className="snapshot-top">
                    <div>
                      <div className="snapshot-label">{snap.label}</div>
                      <div className="snapshot-meta">
                        {formatTimestamp(snap.createdAt)} •{' '}
                        {snap.counts.transactions} txns, {snap.counts.budgets}{' '}
                        budgets, {snap.counts.investmentTxns} trades
                      </div>
                    </div>
                    <span className="pill pill-neutral">{snap.source}</span>
                  </div>
                  <div className="snapshot-actions">
                    <button
                      type="button"
                      id={`btn-restore-snap-${snap.id}`}
                      className="btn btn-secondary btn-compact"
                      aria-label={`Restore snapshot ${snap.label}`}
                      onClick={() => restoreSnapshot(snap.id)}
                    >
                      <RotateCcw size={14} aria-hidden="true" />
                      <span>Restore</span>
                    </button>
                    <button
                      type="button"
                      id={`btn-del-snap-${snap.id}`}
                      className="icon-btn text-neg"
                      aria-label={`Delete snapshot ${snap.label}`}
                      onClick={() => deleteSnapshot(snap.id)}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <hr className="vault-divider" />

          <div className="vault-actions-wrap">
            <button
              type="button"
              id="btn-export-json"
              className="btn btn-secondary btn-compact"
              aria-label="Export workbook backup as JSON"
              onClick={() => {
                exportBackupJson();
              }}
            >
              <Download size={16} aria-hidden="true" />
              <span>Export JSON</span>
            </button>

            <button
              type="button"
              id="btn-export-csv"
              className="btn btn-secondary btn-compact"
              aria-label="Export all worksheet tabs as CSV"
              onClick={() => {
                exportAllCsv();
              }}
            >
              <Download size={16} aria-hidden="true" />
              <span>Export All CSVs</span>
            </button>
            <button
              type="button"
              id="btn-vault-import-ibkr"
              className="btn btn-secondary btn-compact"
              aria-label="Import Interactive Brokers CSV statement"
              onClick={() => setIbkrModalOpen(true)}
            >
              <Upload size={16} aria-hidden="true" />
              <span>Import IBKR CSV</span>
            </button>
            <button
              type="button"
              id="btn-vault-import-bank"
              className="btn btn-secondary btn-compact"
              aria-label="Import Singapore Bank PDF or CSV statements"
              onClick={() => setBankModalOpen(true)}
            >
              <Landmark size={16} aria-hidden="true" />
              <span>Import Bank PDF / CSV</span>
            </button>
            <button
              type="button"
              id="btn-open-template-cleanup"
              className="btn btn-secondary btn-compact"
              aria-label="Clean starter template sample entries"
              onClick={openTemplateCleanup}
            >
              <Trash2 size={16} aria-hidden="true" />
              <span>Clean Starter Template</span>
            </button>
          </div>

          <div className="ibkr-options-box">
            <label
              className="ibkr-checkbox-row"
              htmlFor="chk-vault-autosync-imports"
            >
              <input
                id="chk-vault-autosync-imports"
                type="checkbox"
                checked={autoSyncOnImport}
                onChange={(e) => setAutoSyncOnImport(e.target.checked)}
              />
              <span>
                Auto-sync Bank &amp; IBKR imports directly to Google Sheets when connected (Schema v2)
              </span>
            </label>
          </div>

          <div className="file-import-row">
            <label className="field-label" htmlFor="input-import-json">
              Import JSON Backup
            </label>
            <input
              id="input-import-json"
              className="file-input-control"
              type="file"
              accept=".json,application/json"
              aria-label="Import JSON workbook backup"
              onChange={(e) => {
                void handleImportJsonFile(e);
              }}
            />
          </div>
        </article>
        )}

        {/* Anonymized AI Snapshot Export Card */}
        {showCardAiSnapshot && (
        <article
          id="card-ai-snapshot"
          className="card vault-card"
          style={{ order: vaultOrderOf('vault-snapshots') + 1 }}
        >
          <div className="vault-card-header">
            <h2 className="vault-card-title">
              <Copy size={18} className="text-sky" aria-hidden="true" />
              <span>AI Snapshot Export</span>
            </h2>
            <span className="pill pill-pos">
              {aiIncludeExactAmounts ? 'SGD included' : 'Ratios only'}
            </span>
          </div>

          <p className="ov-card-sub" style={{ margin: 0 }}>
            Exports up to the latest 3 active months for LLM budget reviews. Markdown stays ratios-only; JSON includes exact SGD amounts only if you opt in below.
          </p>

          <div className="ibkr-options-box">
            <label
              className="ibkr-checkbox-row"
              htmlFor="chk-ai-include-amounts"
            >
              <input
                id="chk-ai-include-amounts"
                type="checkbox"
                checked={aiIncludeExactAmounts}
                onChange={(e) => setAiIncludeExactAmounts(e.target.checked)}
              />
              <span>
                Include exact SGD amounts (off by default — ratios only)
              </span>
            </label>
          </div>

          <div className="vault-actions-wrap">
            <button
              type="button"
              id="btn-copy-ai-md"
              className="btn btn-primary btn-compact"
              onClick={() => {
                void handleCopyAiMarkdown();
              }}
            >
              <Copy size={15} aria-hidden="true" />
              <span>{copiedAiMd ? 'Copied Markdown' : 'Copy Markdown'}</span>
            </button>
            <button
              type="button"
              id="btn-download-ai-md"
              className="btn btn-secondary btn-compact"
              onClick={handleDownloadAiMarkdown}
            >
              <Download size={15} aria-hidden="true" />
              <span>Download .md</span>
            </button>
            <button
              type="button"
              id="btn-download-ai-json"
              className="btn btn-secondary btn-compact"
              onClick={handleDownloadAiJson}
            >
              <Download size={15} aria-hidden="true" />
              <span>Download .json</span>
            </button>
          </div>
        </article>
        )}

        {/* 5. OWASP Security & AES-GCM PIN Lock Card */}
        {showCard5 && (
        <article
          className="card vault-card"
          style={{ order: vaultOrderOf('vault-security') }}
        >
          <div className="vault-card-header">
            <h2 className="vault-card-title">
              <ShieldCheck size={18} className="text-pos" aria-hidden="true" />
              <span>5. OWASP Security &amp; PIN Lock</span>
            </h2>
            <span
              className={
                pinMeta.enabled ? 'pill pill-pos' : 'pill pill-warn'
              }
            >
              {pinMeta.enabled
                ? 'AES-256-GCM Vault Active'
                : 'PIN Lock Off'}
            </span>
          </div>

          <ul className="owasp-list">
            <li>
              OAuth access tokens reside strictly in memory (never written to{' '}
              <code className="mono-num">localStorage</code>).
            </li>
            <li>
              Formula-injection guard neutralizes leading{' '}
              <code className="mono-num">= + - @</code> triggers in Sheets and CSV exports.
            </li>
            <li>
              PBKDF2-SHA256 (600,000 iterations) derives an AES-256-GCM key unlocked by a fixed 6-digit PIN or optional Face ID / Passkey.
            </li>
          </ul>

          {pendingRecoveryKey ? (
            <div
              id="recovery-key-box"
              className="recovery-key-box"
              role="region"
              aria-label="One-time Recovery Key"
            >
              <div
                className="vault-card-header"
                style={{
                  marginBottom: 0,
                  flexWrap: 'nowrap',
                  alignItems: 'center',
                }}
              >
                <span className="section-heading" style={{ marginBottom: 0 }}>
                  Save Recovery Key
                </span>
                <button
                  type="button"
                  id="btn-dismiss-recovery-key"
                  className="icon-btn"
                  aria-label="Dismiss Recovery Key banner"
                  onClick={clearPendingRecoveryKey}
                >
                  <X size={15} aria-hidden="true" />
                </button>
              </div>
              <div id="recovery-key-display" className="recovery-key-value mono-num">
                {pendingRecoveryKey}
              </div>
              <p className="field-hint" style={{ margin: 0 }}>
                Store this key offline (e.g., password manager or printed note). It is shown only once and lets you reset a forgotten PIN without losing local vault data.
              </p>
              <div className="vault-actions-wrap">
                <button
                  type="button"
                  id="btn-copy-recovery-key"
                  className="btn btn-secondary btn-compact"
                  onClick={() => {
                    void handleCopyRecoveryKey();
                  }}
                >
                  <Copy size={14} aria-hidden="true" />
                  <span>{copiedRecoveryKey ? 'Copied Key' : 'Copy Key'}</span>
                </button>
                <button
                  type="button"
                  id="btn-saved-recovery-key"
                  className="btn btn-primary btn-compact"
                  onClick={clearPendingRecoveryKey}
                >
                  <CheckCircle2 size={14} aria-hidden="true" />
                  <span>I&apos;ve Saved It</span>
                </button>
              </div>
            </div>
          ) : null}

          {!pinMeta.enabled ? (
            <div className="form-stack">
              <div className="form-row-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="input-setup-pin">
                    New {FIXED_PIN_LENGTH}-Digit PIN
                  </label>
                  <input
                    id="input-setup-pin"
                    className="field-input mono-num"
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={FIXED_PIN_LENGTH}
                    placeholder="••••••"
                    autoComplete="new-password"
                    aria-label="New 6 digit PIN"
                    value={setupPinInput}
                    onChange={(e) =>
                      setSetupPinInput(
                        e.target.value.replace(/\D/g, '').slice(0, FIXED_PIN_LENGTH),
                      )
                    }
                  />
                </div>

                <div className="field-group">
                  <label
                    className="field-label"
                    htmlFor="select-autolock-mins"
                  >
                    Auto-Lock
                  </label>
                  <select
                    id="select-autolock-mins"
                    className="field-select"
                    aria-label="Auto-lock timeout in minutes"
                    value={autoLockMins}
                    onChange={(e) => setAutoLockMins(Number(e.target.value))}
                  >
                    <option value={1}>1 min</option>
                    <option value={5}>5 min</option>
                    <option value={15}>15 min</option>
                    <option value={30}>30 min</option>
                  </select>
                </div>
              </div>

              <button
                type="button"
                id="btn-enable-pin"
                className="btn btn-primary btn-full"
                aria-label="Enable AES-GCM 6-digit PIN lock"
                onClick={() => {
                  void handleEnablePin();
                }}
              >
                <Lock size={16} aria-hidden="true" />
                <span>Enable 6-Digit PIN Lock</span>
              </button>
            </div>
          ) : (
            <div className="form-stack">
              <button
                type="button"
                id="btn-vault-lock-now"
                className="btn btn-primary btn-full"
                aria-label="Lock app now"
                onClick={lockNow}
              >
                <Lock size={16} aria-hidden="true" />
                <span>Lock App Now</span>
              </button>

              <div className="card-elevated">
                <div
                  className="vault-card-header"
                  style={{ marginBottom: 6 }}
                >
                  <span
                    className="section-heading"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Fingerprint size={15} className="text-sky" aria-hidden="true" />
                    Face ID / Passkey (Preferred)
                  </span>
                  <span
                    className={
                      pinMeta.passkey?.enabled
                        ? 'pill pill-pos'
                        : 'pill pill-neutral'
                    }
                  >
                    {pinMeta.passkey?.enabled ? 'Enrolled' : 'Optional'}
                  </span>
                </div>
                <p className="field-hint" style={{ margin: '0 0 10px' }}>
                  {pinMeta.passkey?.enabled
                    ? 'Biometric Passkey unlock is active. Your 6-digit PIN stays available as backup.'
                    : passkeySupported
                      ? 'Use Face ID / Touch ID via WebAuthn PRF for instant unlock. Some iOS standalone PWAs may still fall back to your 6-digit PIN.'
                      : 'This browser session does not advertise a platform authenticator. You can still unlock instantly on the 6th digit of your PIN.'}
                </p>
                {pinMeta.passkey?.enabled ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <label
                      htmlFor="toggle-passkey-auto-prompt"
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 8,
                        fontSize: '0.8125rem',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        id="toggle-passkey-auto-prompt"
                        type="checkbox"
                        checked={pinMeta.passkey.autoPrompt !== false}
                        onChange={(e) => setPasskeyAutoPrompt(e.target.checked)}
                        style={{ marginTop: 2 }}
                      />
                      <span>
                        Auto-prompt Face ID on app launch &amp; resume
                        <span
                          className="field-hint"
                          style={{ display: 'block', margin: '2px 0 0' }}
                        >
                          iOS home-screen PWAs may still require a quick tap if WebKit requires a gesture.
                        </span>
                      </span>
                    </label>
                    <button
                      type="button"
                      id="btn-remove-passkey"
                      className="btn btn-secondary btn-compact btn-full"
                      aria-label="Remove Face ID or Passkey unlock"
                      onClick={removePasskey}
                    >
                      <span>Remove Passkey Unlock</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    id="btn-setup-passkey"
                    className="btn btn-secondary btn-compact btn-full"
                    disabled={!passkeySupported || enrollingPasskey}
                    aria-label="Enable Face ID or Passkey unlock"
                    onClick={() => {
                      void handleEnrollPasskey();
                    }}
                  >
                    <Fingerprint size={16} aria-hidden="true" />
                    <span>
                      {enrollingPasskey
                        ? 'Waiting for Face ID / Passkey…'
                        : 'Enable Face ID / Passkey'}
                    </span>
                  </button>
                )}
              </div>

              <div className="card-elevated">
                <div className="vault-card-header" style={{ marginBottom: 6 }}>
                  <span className="section-heading" style={{ marginBottom: 0 }}>
                    Recovery Key &amp; Change PIN
                  </span>
                  <span
                    className={
                      pinMeta.recovery?.enabled ? 'pill pill-pos' : 'pill pill-neutral'
                    }
                  >
                    {pinMeta.recovery?.enabled ? 'Key Active' : 'Not Set'}
                  </span>
                </div>
                <p className="field-hint" style={{ margin: '0 0 8px' }}>
                  {pinMeta.recovery?.enabled
                    ? 'Your 24-character Recovery Key lets you reset a forgotten PIN directly from the lock screen without wiping local data.'
                    : 'Generate a 24-character Recovery Key to reset a forgotten PIN without losing local data.'}
                </p>
                <button
                  type="button"
                  id="btn-regenerate-recovery-key"
                  className="btn btn-secondary btn-compact btn-full"
                  onClick={() => {
                    void regenerateRecoveryKey();
                  }}
                >
                  <KeyRound size={15} aria-hidden="true" />
                  <span>
                    {pinMeta.recovery?.enabled
                      ? 'Regenerate Recovery Key'
                      : 'Generate Recovery Key'}
                  </span>
                </button>

                <hr className="vault-divider" style={{ margin: '12px 0' }} />

                <div className="field-group">
                  <span className="field-label">Change PIN (rotates Recovery Key)</span>
                  <div className="form-row-2">
                    <input
                      id="input-change-pin-current"
                      className="field-input mono-num"
                      type="password"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={8}
                      placeholder="Current PIN"
                      autoComplete="current-password"
                      aria-label="Current PIN to change"
                      value={changePinCurrent}
                      onChange={(e) =>
                        setChangePinCurrent(
                          e.target.value.replace(/\D/g, '').slice(0, 8),
                        )
                      }
                    />
                    <input
                      id="input-change-pin-new"
                      className="field-input mono-num"
                      type="password"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={FIXED_PIN_LENGTH}
                      placeholder="New 6-digit PIN"
                      autoComplete="new-password"
                      aria-label="New 6-digit PIN"
                      value={changePinNext}
                      onChange={(e) =>
                        setChangePinNext(
                          e.target.value
                            .replace(/\D/g, '')
                            .slice(0, FIXED_PIN_LENGTH),
                        )
                      }
                    />
                  </div>
                  <button
                    type="button"
                    id="btn-change-pin"
                    className="btn btn-secondary btn-compact btn-full"
                    disabled={changingPin}
                    onClick={() => {
                      void handleChangePin();
                    }}
                  >
                    <KeyRound size={15} aria-hidden="true" />
                    <span>{changingPin ? 'Updating PIN…' : 'Update PIN'}</span>
                  </button>
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="input-disable-pin">
                  Confirm Current PIN to Disable Lock
                </label>
                <div className="vault-inline-row">
                  <input
                    id="input-disable-pin"
                    className="field-input mono-num"
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={8}
                    placeholder="Current PIN"
                    autoComplete="current-password"
                    aria-label="Current PIN to disable lock"
                    value={disablePinInput}
                    onChange={(e) =>
                      setDisablePinInput(
                        e.target.value.replace(/\D/g, '').slice(0, 8),
                      )
                    }
                  />
                  <button
                    type="button"
                    id="btn-disable-pin"
                    className="btn btn-secondary btn-compact"
                    aria-label="Disable PIN lock"
                    onClick={() => {
                      void handleDisablePin();
                    }}
                  >
                    <Unlock size={16} aria-hidden="true" />
                    <span>Disable PIN Lock</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          <hr className="vault-divider" />

          <div className="vault-actions-wrap">
            <button
              type="button"
              id="btn-wipe-vault"
              className="btn btn-danger"
              style={{ flex: 1 }}
              aria-label={
                confirmWipe
                  ? 'Confirm wiping local vault'
                  : 'Wipe local vault'
              }
              onClick={handleWipeClick}
            >
              <Trash2 size={16} aria-hidden="true" />
              <span>
                {confirmWipe
                  ? 'Tap Again to Confirm Wipe'
                  : 'Wipe Local Vault'}
              </span>
            </button>
            {confirmWipe ? (
              <button
                type="button"
                id="btn-cancel-wipe-vault"
                className="btn btn-secondary"
                aria-label="Cancel local vault wipe"
                onClick={() => setConfirmWipe(false)}
              >
                Cancel
              </button>
            ) : null}
          </div>
        </article>
        )}

        {/* 6. Display, Theme & Fullscreen Layout Card */}
        {showCard6 && (
        <article
          className="card vault-card"
          style={{ order: vaultOrderOf('vault-display') }}
        >
          <div className="vault-card-header">
            <h2 className="vault-card-title">
              <Monitor size={18} className="text-sky" aria-hidden="true" />
              <span>6. Display, Theme &amp; Layout</span>
            </h2>
            <span className="pill pill-sky">
              {themeMode === 'auto'
                ? `Auto (${resolvedTheme === 'light' ? 'Light' : 'Dark'})`
                : themeMode === 'light'
                  ? 'Light'
                  : 'Dark'}
            </span>
          </div>

          <div className="field-group">
            <span className="field-label">Appearance</span>
            <div
              className="layout-mode-grid"
              role="radiogroup"
              aria-label="Color theme mode"
            >
              {(
                [
                  {
                    id: 'auto',
                    label: 'System Auto',
                    hint: `Now ${resolvedTheme === 'light' ? 'Light' : 'Dark'}`,
                    Icon: SunMoon,
                  },
                  {
                    id: 'dark',
                    label: 'Dark',
                    hint: 'Obsidian Slate',
                    Icon: Moon,
                  },
                  {
                    id: 'light',
                    label: 'Light',
                    hint: 'Daylight Paper',
                    Icon: Sun,
                  },
                ] as const
              ).map(({ id, label, hint, Icon }) => {
                const active = themeMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    id={`btn-theme-${id}`}
                    role="radio"
                    aria-checked={active}
                    aria-label={`Set color theme to ${label}`}
                    className={
                      active ? 'layout-option-btn is-active' : 'layout-option-btn'
                    }
                    onClick={() => {
                      setThemeMode(id as ThemeMode);
                      pushToast('info', `Theme set to ${label}.`);
                    }}
                  >
                    <Icon size={17} aria-hidden="true" />
                    <span className="layout-option-label">{label}</span>
                    <span className="layout-option-hint">{hint}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field-group">
            <span className="field-label">UI Density</span>
            <div
              className="form-row-2"
              role="radiogroup"
              aria-label="UI density preference"
            >
              {(
                [
                  {
                    id: 'standard',
                    label: 'Standard',
                    hint: '44px generous spacing',
                  },
                  {
                    id: 'compact',
                    label: 'Compact',
                    hint: 'More rows per iPhone screen',
                  },
                ] as const
              ).map(({ id, label, hint }) => {
                const active = densityMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    id={`btn-density-${id}`}
                    role="radio"
                    aria-checked={active}
                    aria-label={`Set UI density to ${label}`}
                    className={
                      active ? 'layout-option-btn is-active' : 'layout-option-btn'
                    }
                    onClick={() => {
                      setDensityMode(id as DensityMode);
                      pushToast('info', `UI density set to ${label}.`);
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
            <span className="field-label">Screen Size &amp; Width</span>
            <p className="field-hint" style={{ margin: '0 0 6px' }}>
              Choose how Meridian adapts across iPhone, iPad, and MacBook screens. Your Google Sheet data and OAuth setup remain untouched.
            </p>
            <div
              className="layout-mode-grid"
              role="radiogroup"
              aria-label="Screen size and layout mode"
            >
              {(
                [
                  {
                    id: 'auto',
                    label: 'Auto',
                    hint: 'iPhone / iPad / Mac',
                    Icon: Monitor,
                  },
                  {
                    id: 'compact',
                    label: 'Compact',
                    hint: '460px iPhone',
                    Icon: Smartphone,
                  },
                  {
                    id: 'wide',
                    label: 'Fullscreen',
                    hint: 'Edge-to-edge',
                    Icon: Maximize2,
                  },
                ] as const
              ).map(({ id, label, hint, Icon }) => {
                const active = layoutMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    id={`btn-layout-${id}`}
                    role="radio"
                    aria-checked={active}
                    aria-label={`Set layout to ${label} (${hint})`}
                    className={
                      active ? 'layout-option-btn is-active' : 'layout-option-btn'
                    }
                    onClick={() => {
                      setLayoutMode(id as LayoutMode);
                      pushToast('info', `Display layout set to ${label}.`);
                    }}
                  >
                    <Icon size={17} aria-hidden="true" />
                    <span className="layout-option-label">{label}</span>
                    <span className="layout-option-hint">{hint}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field-group">
            <span className="field-label">Budget View Mode</span>
            <div
              className="form-row-2"
              role="radiogroup"
              aria-label="Budget view mode"
            >
              {(
                [
                  {
                    id: '50-30-20',
                    label: '50 / 30 / 20',
                    hint: 'Needs / Wants / Savings',
                  },
                  {
                    id: 'flex',
                    label: 'Flex Mode',
                    hint: 'Fixed / Non-Monthly / Flex',
                  },
                ] as const
              ).map(({ id, label, hint }) => {
                const active = budgetMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    id={`btn-vault-budget-${id}`}
                    role="radio"
                    aria-checked={active}
                    className={
                      active ? 'layout-option-btn is-active' : 'layout-option-btn'
                    }
                    onClick={() => {
                      setBudgetMode(id as BudgetMode);
                      pushToast('info', `Budget view set to ${label}.`);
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
            <span className="field-label">Interface Complexity Preset</span>
            <div
              className="form-row-2"
              role="radiogroup"
              aria-label="Interface complexity preset"
            >
              {(
                [
                  {
                    id: 'full',
                    label: 'Full Dashboard',
                    hint: 'All charts & Sankey flows',
                  },
                  {
                    id: 'simple',
                    label: 'Simple Mode',
                    hint: 'Streamlined essential cards',
                  },
                ] as const
              ).map(({ id, label, hint }) => {
                const active = uiPreset === id;
                return (
                  <button
                    key={id}
                    type="button"
                    id={`btn-vault-preset-${id}`}
                    role="radio"
                    aria-checked={active}
                    className={
                      active ? 'layout-option-btn is-active' : 'layout-option-btn'
                    }
                    onClick={() => {
                      setUiPreset(id as UiPreset);
                      pushToast('info', `UI preset set to ${label}.`);
                    }}
                  >
                    <span className="layout-option-label">{label}</span>
                    <span className="layout-option-hint">{hint}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            id="btn-customize-layout-vault"
            className="btn btn-secondary btn-full"
            aria-label="Customize navigation bar order and tab cards"
            onClick={openLayoutEditor}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span>Customize Navigation Tabs &amp; Cards</span>
          </button>

          {typeof document !== 'undefined' && document.fullscreenEnabled ? (
            <button
              type="button"
              id="btn-vault-fullscreen"
              className="btn btn-secondary btn-full"
              aria-label="Toggle browser fullscreen mode"
              onClick={async () => {
                try {
                  if (document.fullscreenElement) {
                    await document.exitFullscreen();
                  } else if (document.documentElement.requestFullscreen) {
                    await document.documentElement.requestFullscreen();
                  }
                } catch {
                  pushToast(
                    'info',
                    'Browser fullscreen is controlled by your browser window or Home Screen PWA mode.',
                  );
                }
              }}
            >
              {typeof document !== 'undefined' && document.fullscreenElement ? (
                <Minimize2 size={16} aria-hidden="true" />
              ) : (
                <Expand size={16} aria-hidden="true" />
              )}
              <span>Toggle Browser Fullscreen</span>
            </button>
          ) : (
            <p className="field-hint" style={{ margin: 0 }}>
              Tip: On iPhone &amp; iPad, open Meridian from your Home Screen icon for true full-screen standalone mode without Safari bars.
            </p>
          )}
        </article>
        )}

        {showCardNoApi && (
        <article
          id="card-vault-no-api"
          className="card vault-card"
          style={{ order: orderedVaultCards.length + 1 }}
        >
          <div className="vault-card-header">
            <h2 className="vault-card-title">
              <BookOpen size={18} className="text-sky" aria-hidden="true" />
              <span>Using Meridian Without Google Sheets API</span>
            </h2>
            <span className={localOnlyMode ? 'pill pill-sky' : 'pill pill-neutral'}>
              {localOnlyMode ? 'Local Vault Active' : '3 Free Paths'}
            </span>
          </div>
          <p className="field-hint" style={{ margin: 0 }}>
            During Google OAuth testing, you do not need Google Cloud API keys or OAuth approval to use Meridian privately:
          </p>
          <ol className="vault-steps">
            <li>
              <strong>Local-Only Private Mode ($0, offline):</strong> Store your encrypted vault strictly on this device with a 6-digit PIN + 24-char Recovery Key, and back up via JSON or CSV snapshots.
            </li>
            <li>
              <strong>Apps Script Bridge ($0, no Google Cloud):</strong> Paste the included <code>Code.gs</code> into your own Google Sheet&apos;s Extensions → Apps Script to sync with zero OAuth expiry.
            </li>
            <li>
              <strong>JSON / CSV Test &amp; Backup Loop:</strong> Import bank PDF/CSV, IBKR CSV, or the repo&apos;s synthetic starter workbook (<code>fixtures/starter-workbook/</code>).
            </li>
          </ol>
          <div className="vault-actions-wrap">
            <button
              type="button"
              id="btn-open-no-api-guide"
              className="btn btn-secondary btn-compact"
              onClick={openNoApiGuide}
            >
              <BookOpen size={15} aria-hidden="true" />
              <span>Open Full Guide</span>
            </button>
            <button
              type="button"
              id="btn-vault-start-local-only"
              className="btn btn-primary btn-compact"
              onClick={startLocalOnlyMode}
            >
              <ShieldCheck size={15} aria-hidden="true" />
              <span>
                {localOnlyMode ? 'Local-Only Active' : 'Start Local-Only Mode'}
              </span>
            </button>
          </div>
        </article>
        )}

        {!showCard1 &&
        !showCard2 &&
        !showCardDrive &&
        !showCard3 &&
        !showCard4 &&
        !showCardAiSnapshot &&
        !showCard5 &&
        !showCard6 &&
        !showCardNoApi ? (
          <div className="card empty-state-card">
            <Search size={24} className="text-muted" aria-hidden="true" />
            <h2 className="empty-state-title">No matching Vault settings</h2>
            <p className="empty-state-desc">
              No cards, sheets, or snapshots match "{vaultSearch.trim()}".
            </p>
          </div>
        ) : null}
      </div>

      {doctorModalOpen ? (
        <Suspense fallback={null}>
          <SheetDoctorModal
            isOpen={doctorModalOpen}
            onClose={() => setDoctorModalOpen(false)}
          />
        </Suspense>
      ) : null}

      {ibkrModalOpen ? (
        <Suspense fallback={null}>
          <IbkrImportModal
            isOpen={ibkrModalOpen}
            onClose={() => {
              setIbkrModalOpen(false);
              setDriveIbkrPreload(null);
            }}
            initialFiles={driveIbkrPreload?.files}
            initialDriveFiles={driveIbkrPreload?.driveFiles}
            onDriveImportConfirmed={(files) => markDriveFilesSeen(files, 'imported')}
          />
        </Suspense>
      ) : null}

      {bankModalOpen ? (
        <Suspense fallback={null}>
          <BankImportModal
            isOpen={bankModalOpen}
            onClose={() => {
              setBankModalOpen(false);
              setDriveBankPreload(null);
            }}
            initialFiles={driveBankPreload?.files}
            initialDriveFiles={driveBankPreload?.driveFiles}
            onDriveImportConfirmed={(files) => markDriveFilesSeen(files, 'imported')}
          />
        </Suspense>
      ) : null}
    </section>
  );
}

export default SheetsVaultTab;
