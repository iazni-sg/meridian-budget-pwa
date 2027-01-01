import { useState } from 'react';
import { AccountsInvestTab } from './components/AccountsInvestTab';
import { BottomNav } from './components/BottomNav';
import { BudgetsGoalsTab } from './components/BudgetsGoalsTab';
import { HomeTab } from './components/HomeTab';
import { LayoutEditorModal } from './components/LayoutEditorModal';
import { NoApiGuideModal } from './components/NoApiGuideModal';
import { OverviewTab } from './components/OverviewTab';
import { PinLockScreen } from './components/PinLockScreen';
import { QuickAddModal, type SplitPrefillData } from './components/QuickAddModal';
import { QuickUiSwitcher } from './components/QuickUiSwitcher';
import { SheetsVaultTab } from './components/SheetsVaultTab';
import { SplitTransactionModal } from './components/SplitTransactionModal';
import { TemplateCleanupModal } from './components/TemplateCleanupModal';
import { Toast } from './components/Toast';
import { TopBar } from './components/TopBar';
import { guessQuickAddCategory } from './services/merchantRules';
import { parseQuickAddUrl, type QuickAddPrefill } from './services/quickAddUrl';
import { useFinance } from './store/financeStore';
import type { Transaction } from './types/finance';

function clearQuickAddQuery(): void {
  if (typeof window === 'undefined' || !window.location.search) return;
  window.history.replaceState({}, '', `${window.location.pathname}${window.location.hash}`);
}

export function App() {
  const {
    data,
    activeTab,
    stealthMode,
    layoutMode,
    locked,
    templateCleanupOpen,
    templateCleanupSummary,
    applyTemplateCleanup,
    closeTemplateCleanup,
  } = useFinance();
  const [urlPrefill, setUrlPrefill] = useState<QuickAddPrefill | null>(() => {
    if (typeof window === 'undefined') return null;
    const parsed = parseQuickAddUrl(window.location.search);
    if (!parsed || parsed.category || !parsed.note) return parsed;
    const guess = guessQuickAddCategory(
      parsed.note,
      parsed.type,
      data.merchantRules,
      data.budgets,
    );
    return guess ? { ...parsed, category: guess } : parsed;
  });
  const [globalQuickAddOpen, setGlobalQuickAddOpen] = useState(false);
  const [editingTxn, setEditingTxn] = useState<Transaction | null>(null);
  const [globalSplitOpen, setGlobalSplitOpen] = useState(false);
  const [splitPrefill, setSplitPrefill] = useState<SplitPrefillData | null>(
    null,
  );

  const isQuickAddOpen = globalQuickAddOpen || (!locked && urlPrefill !== null);

  const consumeUrlPrefill = () => {
    if (urlPrefill !== null) {
      setUrlPrefill(null);
      clearQuickAddQuery();
    }
  };

  const openQuickAdd = (initialTxn?: Transaction | null) => {
    setEditingTxn(initialTxn ?? null);
    setGlobalQuickAddOpen(true);
  };

  const openSplit = (prefill?: SplitPrefillData) => {
    setGlobalQuickAddOpen(false);
    consumeUrlPrefill();
    setSplitPrefill(prefill ?? null);
    setGlobalSplitOpen(true);
  };

  return (
    <div className={`app-viewport layout-${layoutMode}`}>
      <div className={`app-shell${stealthMode ? ' stealth-active' : ''}`}>
        <TopBar onOpenQuickAdd={() => openQuickAdd(null)} />

        <main className="app-main" aria-hidden={locked}>
          {activeTab === 'home' && (
            <OverviewTab onOpenQuickAdd={() => openQuickAdd(null)} />
          )}
          {activeTab === 'accounts' && <AccountsInvestTab />}
          {activeTab === 'overview' && (
            <HomeTab onOpenQuickAdd={openQuickAdd} onOpenSplit={openSplit} />
          )}
          {activeTab === 'budgets' && <BudgetsGoalsTab />}
          {activeTab === 'vault' && <SheetsVaultTab />}
        </main>

        <BottomNav onOpenQuickAdd={() => openQuickAdd(null)} />
        <Toast />

        <QuickAddModal
          isOpen={isQuickAddOpen}
          initialTxn={editingTxn}
          urlPrefill={editingTxn ? null : urlPrefill}
          onClose={() => {
            setGlobalQuickAddOpen(false);
            setEditingTxn(null);
            consumeUrlPrefill();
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
