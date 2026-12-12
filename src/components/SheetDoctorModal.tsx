import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CopyPlus,
  Info,
  Stethoscope,
  Wrench,
  X,
} from 'lucide-react';
import { useFinance } from '../store/financeStore';
import type { HealthSeverity } from '../types/finance';
import '../styles/wealth.css';

export interface SheetDoctorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function getSeverityPillClass(severity: HealthSeverity): string {
  switch (severity) {
    case 'critical':
      return 'pill pill-neg';
    case 'warning':
      return 'pill pill-warn';
    case 'info':
      return 'pill pill-sky';
  }
}

function renderSeverityIcon(severity: HealthSeverity) {
  switch (severity) {
    case 'critical':
      return <AlertCircle size={14} aria-hidden="true" />;
    case 'warning':
      return <AlertTriangle size={14} aria-hidden="true" />;
    case 'info':
      return <Info size={14} aria-hidden="true" />;
  }
}

function SheetDoctorContent({ onClose }: { onClose: () => void }) {
  const {
    healthReport,
    repairSheetInPlace,
    cloneCleanSheet,
    isSyncing,
    activeSheet,
  } = useFinance();

  const [cloneTitle, setCloneTitle] = useState(
    `${activeSheet?.title ?? 'Meridian Workbook'} (Clean Clone)`,
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const statusPillClass =
    !healthReport
      ? 'pill pill-neutral'
      : healthReport.status === 'healthy'
        ? 'pill pill-pos'
        : healthReport.status === 'degraded'
          ? 'pill pill-warn'
          : 'pill pill-neg';

  const scoreColorClass =
    !healthReport
      ? 'text-muted'
      : healthReport.status === 'healthy'
        ? 'text-pos'
        : healthReport.status === 'degraded'
          ? 'text-warn'
          : 'text-neg';

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        id="modal-sheet-doctor"
        className="modal-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-doctor-title"
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Stethoscope size={20} className="text-sky" aria-hidden="true" />
            <h2 id="sheet-doctor-title" className="modal-title">
              Sheet Doctor Report
            </h2>
          </div>
          <button
            type="button"
            id="btn-close-doctor-modal"
            className="icon-btn"
            aria-label="Close Sheet Doctor modal"
            onClick={onClose}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {!healthReport ? (
          <p className="field-hint" style={{ margin: 0 }}>
            Run a Sheet Doctor scan to inspect tab schemas, formulas, and row integrity.
          </p>
        ) : (
          <>
            <div className="doctor-score-banner">
              <div>
                <div className="recurring-total-label">Workbook Health Score</div>
                <div className={`doctor-score-num tabular-num ${scoreColorClass}`}>
                  {healthReport.score}/100
                </div>
              </div>
              <span className={statusPillClass}>
                {healthReport.status.toUpperCase()}
              </span>
            </div>

            <div className="doctor-metrics-grid">
              <div className="doctor-metric-cell">
                <div className="doctor-metric-val tabular-num">
                  {healthReport.totalRowsScanned}
                </div>
                <div className="doctor-metric-label">Scanned</div>
              </div>
              <div className="doctor-metric-cell">
                <div className="doctor-metric-val tabular-num text-pos">
                  {healthReport.salvageableRows}
                </div>
                <div className="doctor-metric-label">Salvageable</div>
              </div>
              <div className="doctor-metric-cell">
                <div className="doctor-metric-val tabular-num text-neg">
                  {healthReport.corruptedRows}
                </div>
                <div className="doctor-metric-label">Corrupted</div>
              </div>
            </div>

            {healthReport.missingTabs.length > 0 && (
              <div className="field-group">
                <span className="field-label">Missing Required Tabs</span>
                <div className="recurring-badges-row">
                  {healthReport.missingTabs.map((tab) => (
                    <span key={tab} className="pill pill-neg">
                      {tab}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="field-group">
              <span className="field-label">
                Detected Issues ({healthReport.issues.length})
              </span>
              {healthReport.issues.length === 0 ? (
                <div className="card-elevated text-pos" style={{ fontSize: '0.875rem' }}>
                  All 6 tabs, headers, formulas, and rows passed validation.
                </div>
              ) : (
                <div className="doctor-issues-list">
                  {healthReport.issues.map((issue) => (
                    <div key={issue.id} className="doctor-issue-item">
                      <div className="doctor-issue-meta">
                        <span className={getSeverityPillClass(issue.severity)}>
                          {renderSeverityIcon(issue.severity)}
                          <span>{issue.severity}</span>
                        </span>
                        <span className="pill pill-neutral">{issue.tab}</span>
                        {issue.row !== undefined ? (
                          <span className="mono-num text-muted">
                            Row {issue.row}
                          </span>
                        ) : null}
                        <span className="mono-num text-muted">{issue.code}</span>
                      </div>
                      <div className="doctor-issue-msg">{issue.message}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <hr className="vault-divider" />

            <div className="form-stack">
              <button
                type="button"
                id="btn-doctor-repair"
                className="btn btn-primary btn-full"
                aria-label="Repair spreadsheet in place"
                disabled={isSyncing}
                onClick={() => {
                  void repairSheetInPlace();
                }}
              >
                <Wrench size={18} aria-hidden="true" />
                <span>
                  {isSyncing ? 'Repairing…' : 'Repair In-Place'}
                </span>
              </button>

              <div className="field-group">
                <label className="field-label" htmlFor="input-clone-title">
                  Clean Clone Title
                </label>
                <input
                  id="input-clone-title"
                  className="field-input"
                  type="text"
                  placeholder="Meridian Workbook (Clean Clone)"
                  aria-label="Clean clone spreadsheet title"
                  value={cloneTitle}
                  onChange={(e) => setCloneTitle(e.target.value)}
                />
              </div>

              <button
                type="button"
                id="btn-doctor-clone"
                className="btn btn-secondary btn-full"
                aria-label="Clone clean data to new sheet"
                disabled={isSyncing}
                onClick={() => {
                  void cloneCleanSheet(cloneTitle);
                }}
              >
                <CopyPlus size={18} aria-hidden="true" />
                <span>
                  {isSyncing ? 'Cloning…' : 'Clone Clean Data to New Sheet'}
                </span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function SheetDoctorModal({ isOpen, onClose }: SheetDoctorModalProps) {
  if (!isOpen) {
    return null;
  }
  return <SheetDoctorContent onClose={onClose} />;
}

export default SheetDoctorModal;

