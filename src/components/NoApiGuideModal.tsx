import { useEffect } from 'react';
import {
  CloudOff,
  FileSpreadsheet,
  KeyRound,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useFinance } from '../store/financeStore';
import '../styles/wealth.css';

export function NoApiGuideModal() {
  const {
    noApiGuideOpen,
    closeNoApiGuide,
    startLocalOnlyMode,
    setActiveTab,
    setActiveVaultSubtab,
  } = useFinance();

  useEffect(() => {
    if (!noApiGuideOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeNoApiGuide();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [noApiGuideOpen, closeNoApiGuide]);

  if (!noApiGuideOpen) return null;

  return (
    <div
      id="modal-no-api-guide"
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="no-api-guide-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeNoApiGuide();
      }}
    >
      <div className="modal-sheet" style={{ maxWidth: 520 }}>
        <div className="modal-header">
          <h2
            id="no-api-guide-title"
            className="modal-title"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
          >
            <CloudOff size={18} className="text-sky" aria-hidden="true" />
            Using Meridian Without Google Sheets API
          </h2>
          <button
            id="btn-close-no-api-guide"
            type="button"
            className="icon-btn"
            aria-label="Close no Google API guide"
            onClick={closeNoApiGuide}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="form-stack">
          <p className="field-hint" style={{ margin: 0 }}>
            Google Cloud OAuth in free <strong>Testing</strong> mode blocks any
            Google account not manually added as a test user (capped at 100
            accounts, 7-day expiry). You can still use every Meridian feature at{' '}
            <strong>$0/month</strong> using any of these 3 paths:
          </p>

          <section className="card-elevated" aria-label="Option 1: Local-Only Private Vault">
            <div className="vault-card-header" style={{ marginBottom: 6 }}>
              <span className="section-heading" style={{ marginBottom: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <ShieldCheck size={15} className="text-pos" aria-hidden="true" />
                1. Local-Only Private Vault (Zero Google Account)
              </span>
              <span className="pill pill-pos">Instant</span>
            </div>
            <p className="field-hint" style={{ margin: '0 0 10px' }}>
              Keep everything privately in this browser — set a 6-digit PIN + 24-character Recovery Key to encrypt local data and snapshots (PBKDF2-SHA256 600k + AES-256-GCM). Before a PIN is set, local data is unencrypted in this browser. Import bank/IBKR statements locally and back up via <strong>Export JSON / CSV</strong> in Vault → Backup.
            </p>
            <button
              id="btn-start-local-only"
              type="button"
              className="btn btn-primary btn-compact btn-full"
              onClick={startLocalOnlyMode}
            >
              Start Local-Only Private Mode
            </button>
          </section>

          <section className="card-elevated" aria-label="Option 2: Private Apps Script Bridge">
            <div className="vault-card-header" style={{ marginBottom: 6 }}>
              <span className="section-heading" style={{ marginBottom: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <FileSpreadsheet size={15} className="text-sky" aria-hidden="true" />
                2. 2-Min Private Apps Script Bridge (Any Google Account)
              </span>
              <span className="pill pill-sky">Recommended for Sync</span>
            </div>
            <p className="field-hint" style={{ margin: '0 0 10px' }}>
              Open a blank <code className="mono-num">sheets.new</code> spreadsheet on <strong>any</strong> Google account, paste Meridian’s bound Apps Script, add your generated 256-bit secret, and deploy as a Web App. Zero Google Cloud Console, zero 100-user cap, zero 7-day expiry.
            </p>
            <button
              id="btn-guide-open-bridge"
              type="button"
              className="btn btn-secondary btn-compact btn-full"
              onClick={() => {
                closeNoApiGuide();
                setActiveTab('vault');
                setActiveVaultSubtab('sync');
              }}
            >
              Open Vault → Sync Bridge Setup
            </button>
          </section>

          <section className="card-elevated" aria-label="Option 3: Self-Hosted Fork and BYO OAuth">
            <div className="vault-card-header" style={{ marginBottom: 6 }}>
              <span className="section-heading" style={{ marginBottom: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <KeyRound size={15} className="text-warn" aria-hidden="true" />
                3. Self-Hosted Fork + Own Free OAuth Client ID
              </span>
              <span className="pill pill-neutral">Advanced</span>
            </div>
            <p className="field-hint" style={{ margin: 0 }}>
              Fork the repo on GitHub Pages or Vercel, create your own free Google Cloud project with the Google Sheets API enabled, add the exact origin shown in <strong>Vault → Sync</strong>, and add your own Google account as a Test User. Full steps live in <code className="mono-num">SETUP.md</code>.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

export default NoApiGuideModal;
