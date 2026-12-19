import { AlertTriangle, GitMerge, X } from 'lucide-react';
import { useFinance } from '../store/financeStore';
import '../styles/wealth.css';

export function SyncConflictBanner() {
  const { pendingSyncConflict, resolveSyncConflict, dismissSyncConflict } =
    useFinance();

  if (!pendingSyncConflict) return null;

  return (
    <div
      id="banner-sync-conflict"
      className="sync-conflict-banner"
      role="region"
      aria-label="Offline sync conflict detected"
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
          <AlertTriangle
            size={18}
            className="text-warn"
            style={{ flexShrink: 0, marginTop: 2 }}
            aria-hidden="true"
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <strong style={{ fontSize: '0.88rem' }}>
              Sync conflict on &ldquo;{pendingSyncConflict.remoteTitle}&rdquo;
            </strong>
            <span className="field-hint" style={{ margin: 0, color: 'var(--text-primary)' }}>
              Local: <strong>{pendingSyncConflict.localCounts.transactions}</strong> txns
              {' · '}Sheet: <strong>{pendingSyncConflict.remoteCounts.transactions}</strong> txns
              {' ('}+{pendingSyncConflict.addedLocallyCount} local / +
              {pendingSyncConflict.addedRemotelyCount} remote /{' '}
              {pendingSyncConflict.modifiedBothCount} both edited)
            </span>
            <span className="field-hint" style={{ margin: 0 }}>
              A <strong className="mono-num">Pre-Conflict</strong> rollback snapshot is saved
              automatically before applying your choice.
            </span>
          </div>
        </div>

        <button
          id="btn-conflict-dismiss"
          type="button"
          className="icon-btn"
          aria-label="Dismiss sync conflict banner"
          onClick={dismissSyncConflict}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <div className="sync-conflict-actions">
        <button
          id="btn-conflict-merge"
          type="button"
          className="btn btn-primary btn-compact"
          onClick={() => {
            void resolveSyncConflict('merge');
          }}
        >
          <GitMerge size={14} aria-hidden="true" />
          <span>Smart Merge (Recommended)</span>
        </button>
        <button
          id="btn-conflict-keep-local"
          type="button"
          className="btn btn-secondary btn-compact"
          onClick={() => {
            void resolveSyncConflict('keep_local');
          }}
        >
          Keep Local
        </button>
        <button
          id="btn-conflict-use-remote"
          type="button"
          className="btn btn-secondary btn-compact"
          onClick={() => {
            void resolveSyncConflict('use_remote');
          }}
        >
          Use Sheet
        </button>
      </div>
    </div>
  );
}

export default SyncConflictBanner;
