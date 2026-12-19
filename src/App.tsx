import { useState } from 'react';
import { ActivityTab } from './components/ActivityTab';
import { BottomNav } from './components/BottomNav';
import { InvestmentsTab } from './components/InvestmentsTab';
import { LayoutEditorModal } from './components/LayoutEditorModal';
import { NoApiGuideModal } from './components/NoApiGuideModal';
import { OverviewTab } from './components/OverviewTab';
import { PinLockScreen } from './components/PinLockScreen';
import { QuickAddModal, type SplitPrefillData } from './components/QuickAddModal';
import { QuickUiSwitcher } from './components/QuickUiSwitcher';
import { RecurringTab } from './components/RecurringTab';
import { SheetsVaultTab } from './components/SheetsVaultTab';
import { SplitTransactionModal } from './components/SplitTransactionModal';
import { TemplateCleanupModal } from './components/TemplateCleanupModal';
import { Toast } from './components/Toast';
import { TopBar } from './components/TopBar';
import { useFinance } from './store/financeStore';
import type { Transaction } from './types/finance';

export function App() {
  const {
    activeTab,
    stealthMode,
    layoutMode,
    locked,
    templateCleanupOpen,
    templateCleanupSummary,
    applyTemplateCleanup,
    closeTemplateCleanup,
  } = useFinance();
  const [globalQuickAddOpen, setGlobalQuickAddOpen] = useState(false);
  const [editingTxn, setEditingTxn] = useState<Transaction | null>(null);
  const [globalSplitOpen, setGlobalSplitOpen] = useState(false);
  const [splitPrefill, setSplitPrefill] = useState<SplitPrefillData | null>(
    null,
  );

  const openQuickAdd = (initialTxn?: Transaction | null) => {
    setEditingTxn(initialTxn ?? null);
    setGlobalQuickAddOpen(true);
  };

  const openSplit = (prefill?: SplitPrefillData) => {
    setGlobalQuickAddOpen(false);
    setSplitPrefill(prefill ?? null);
    setGlobalSplitOpen(true);
  };

  return (
    <div className={`app-viewport layout-${layoutMode}`}>
      <div className={`app-shell${stealthMode ? ' stealth-active' : ''}`}>
        <TopBar onOpenQuickAdd={() => openQuickAdd(null)} />

        <main className="app-main" aria-hidden={locked}>
          {activeTab === 'overview' && (
            <OverviewTab onOpenQuickAdd={() => openQuickAdd(null)} />
          )}
          {activeTab === 'activity' && (
            <ActivityTab onOpenQuickAdd={openQuickAdd} onOpenSplit={openSplit} />
          )}
          {activeTab === 'recurring' && <RecurringTab />}
          {activeTab === 'investments' && <InvestmentsTab />}
          {activeTab === 'sheets' && <SheetsVaultTab />}
        </main>

        <BottomNav />
        <Toast />

        <QuickAddModal
          isOpen={globalQuickAddOpen}
          initialTxn={editingTxn}
          onClose={() => {
            setGlobalQuickAddOpen(false);
            setEditingTxn(null);
          }}
          onOpenSplit={openSplit}
        />

        <SplitTransactionModal
          isOpen={globalSplitOpen}
          prefill={splitPrefill}
          onClose={() => {
            setGlobalSplitOpen(false);
            setSplitPrefill(null);
          }}
        />

        <LayoutEditorModal />
        <QuickUiSwitcher />
        <NoApiGuideModal />

        <TemplateCleanupModal
          isOpen={templateCleanupOpen}
          summary={templateCleanupSummary}
          onConfirm={applyTemplateCleanup}
          onClose={closeTemplateCleanup}
        />

        <PinLockScreen />
      </div>
    </div>
  );
}

export default App;
