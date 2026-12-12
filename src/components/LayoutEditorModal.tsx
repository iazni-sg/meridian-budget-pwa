import { useEffect, useState, type DragEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  GripVertical,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  ALL_NAV_TABS,
  moveArrayItem,
  TAB_CARD_DEFINITIONS,
  TAB_DISPLAY_LABELS,
} from '../services/layoutConfig';
import { useFinance } from '../store/financeStore';
import type { NavTab } from '../types/finance';
import '../styles/budget.css';

export function LayoutEditorModal() {
  const {
    layoutEditorOpen,
    closeLayoutEditor,
    userLayoutConfig,
    setUserLayoutConfig,
    resetUserLayoutConfig,
    activeTab,
    pushToast,
  } = useFinance();

  const [tabOverride, setTabOverride] = useState<NavTab | null>(null);
  const selectedTab = tabOverride ?? activeTab;
  const [dragTabIndex, setDragTabIndex] = useState<number | null>(null);
  const [dragCardIndex, setDragCardIndex] = useState<number | null>(null);

  const handleClose = () => {
    setTabOverride(null);
    closeLayoutEditor();
  };

  useEffect(() => {
    if (!layoutEditorOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTabOverride(null);
        closeLayoutEditor();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [layoutEditorOpen, closeLayoutEditor]);

  if (!layoutEditorOpen) return null;

  const moveTab = (fromIndex: number, toIndex: number) => {
    setUserLayoutConfig((prev) => {
      const nextOrder = moveArrayItem(prev.tabOrder, fromIndex, toIndex);
      return {
        ...prev,
        tabOrder: nextOrder,
        heroTab: nextOrder[2] ?? prev.heroTab,
      };
    });
  };

  const handleTabDrop = (targetIndex: number) => {
    if (dragTabIndex === null || dragTabIndex === targetIndex) {
      setDragTabIndex(null);
      return;
    }
    moveTab(dragTabIndex, targetIndex);
    setDragTabIndex(null);
  };

  const currentCards = userLayoutConfig.cardOrder[selectedTab] ?? [];
  const hiddenSet = new Set(userLayoutConfig.hiddenCards[selectedTab] ?? []);
  const cardLabelMap = new Map(
    TAB_CARD_DEFINITIONS[selectedTab].map((c) => [c.id, c.label]),
  );
  const visibleCardCount = currentCards.filter((id) => !hiddenSet.has(id)).length;

  const moveCard = (fromIndex: number, toIndex: number) => {
    setUserLayoutConfig((prev) => ({
      ...prev,
      cardOrder: {
        ...prev.cardOrder,
        [selectedTab]: moveArrayItem(
          prev.cardOrder[selectedTab] ?? [],
          fromIndex,
          toIndex,
        ),
      },
    }));
  };

  const handleCardDrop = (targetIndex: number) => {
    if (dragCardIndex === null || dragCardIndex === targetIndex) {
      setDragCardIndex(null);
      return;
    }
    moveCard(dragCardIndex, targetIndex);
    setDragCardIndex(null);
  };

  const toggleCardVisibility = (cardId: string) => {
    const isCurrentlyHidden = hiddenSet.has(cardId);
    if (!isCurrentlyHidden && visibleCardCount <= 1) {
      pushToast('info', 'Keep at least one visible card on each tab.');
      return;
    }
    setUserLayoutConfig((prev) => {
      const prevHidden = prev.hiddenCards[selectedTab] ?? [];
      const nextHidden = isCurrentlyHidden
        ? prevHidden.filter((id) => id !== cardId)
        : [...prevHidden, cardId];
      return {
        ...prev,
        hiddenCards: {
          ...prev.hiddenCards,
          [selectedTab]: nextHidden,
        },
      };
    });
  };

  const allowDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleClose();
        }
      }}
    >
      <div
        id="modal-layout-editor"
        className="modal-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-layout-editor-title"
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <SlidersHorizontal
              size={18}
              className="text-sky"
              aria-hidden="true"
            />
            <h2 id="modal-layout-editor-title" className="modal-title">
              Customize Layout
            </h2>
          </div>
          <button
            id="btn-close-layout-editor"
            type="button"
            className="icon-btn"
            aria-label="Close layout editor"
            onClick={handleClose}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <p className="field-hint" style={{ margin: 0 }}>
          Drag handles or tap Up/Down arrows to reorder navigation tabs and cards. Slot 3 is elevated as the raised centre hero button. Changes sync to your device and Google Sheet Settings tab.
        </p>

        {/* Section 1: Bottom Navigation Tabs */}
        <div className="layout-editor-section">
          <h3 className="section-heading">Bottom Navigation Bar</h3>
          <div className="layout-editor-list" role="list" aria-label="Navigation tab order">
            {userLayoutConfig.tabOrder.map((tab, idx) => {
              const isHeroSlot = idx === 2;
              return (
                <div
                  key={tab}
                  id={`layout-tab-row-${tab}`}
                  className={`layout-editor-row${dragTabIndex === idx ? ' is-dragging' : ''}`}
                  draggable
                  onDragStart={() => setDragTabIndex(idx)}
                  onDragOver={allowDrop}
                  onDrop={() => handleTabDrop(idx)}
                  onDragEnd={() => setDragTabIndex(null)}
                  role="listitem"
                >
                  <span className="layout-drag-handle" aria-hidden="true">
                    <GripVertical size={16} />
                  </span>
                  <div className="layout-editor-row-info">
                    <span className="layout-editor-row-title">
                      {TAB_DISPLAY_LABELS[tab]}
                    </span>
                    {isHeroSlot ? (
                      <span className="pill pill-pos">Centre Hero ★</span>
                    ) : (
                      <span className="pill pill-neutral">Slot {idx + 1}</span>
                    )}
                  </div>
                  <div className="layout-editor-row-actions">
                    <button
                      id={`btn-layout-tab-up-${tab}`}
                      type="button"
                      className="icon-btn layout-step-btn"
                      disabled={idx === 0}
                      aria-label={`Move ${TAB_DISPLAY_LABELS[tab]} left`}
                      onClick={() => moveTab(idx, idx - 1)}
                    >
                      <ChevronUp size={16} aria-hidden="true" />
                    </button>
                    <button
                      id={`btn-layout-tab-down-${tab}`}
                      type="button"
                      className="icon-btn layout-step-btn"
                      disabled={idx === userLayoutConfig.tabOrder.length - 1}
                      aria-label={`Move ${TAB_DISPLAY_LABELS[tab]} right`}
                      onClick={() => moveTab(idx, idx + 1)}
                    >
                      <ChevronDown size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Section 2: Cards per Tab */}
        <div className="layout-editor-section">
          <h3 className="section-heading">Cards by Tab</h3>
          <div
            className="filter-pills-row"
            role="tablist"
            aria-label="Choose tab cards to customize"
          >
            {ALL_NAV_TABS.map((tab) => {
              const active = selectedTab === tab;
              return (
                <button
                  key={tab}
                  id={`btn-layout-card-tab-${tab}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`filter-pill-btn${active ? ' is-active' : ''}`}
                  onClick={() => setTabOverride(tab)}
                >
                  {TAB_DISPLAY_LABELS[tab]}
                </button>
              );
            })}
          </div>

          <div
            className="layout-editor-list"
            role="list"
            aria-label={`${TAB_DISPLAY_LABELS[selectedTab]} cards`}
          >
            {currentCards.map((cardId, idx) => {
              const isHidden = hiddenSet.has(cardId);
              const label = cardLabelMap.get(cardId) ?? cardId;
              return (
                <div
                  key={cardId}
                  id={`layout-card-row-${cardId}`}
                  className={`layout-editor-row${isHidden ? ' is-hidden-card' : ''}${
                    dragCardIndex === idx ? ' is-dragging' : ''
                  }`}
                  draggable
                  onDragStart={() => setDragCardIndex(idx)}
                  onDragOver={allowDrop}
                  onDrop={() => handleCardDrop(idx)}
                  onDragEnd={() => setDragCardIndex(null)}
                  role="listitem"
                >
                  <span className="layout-drag-handle" aria-hidden="true">
                    <GripVertical size={16} />
                  </span>
                  <div className="layout-editor-row-info">
                    <span className="layout-editor-row-title">{label}</span>
                    {isHidden ? (
                      <span className="pill pill-neutral">Hidden</span>
                    ) : null}
                  </div>
                  <div className="layout-editor-row-actions">
                    <button
                      id={`btn-layout-card-toggle-${cardId}`}
                      type="button"
                      className="icon-btn layout-step-btn"
                      aria-label={isHidden ? `Show ${label}` : `Hide ${label}`}
                      aria-pressed={!isHidden}
                      onClick={() => toggleCardVisibility(cardId)}
                    >
                      {isHidden ? (
                        <EyeOff size={16} aria-hidden="true" />
                      ) : (
                        <Eye size={16} aria-hidden="true" />
                      )}
                    </button>
                    <button
                      id={`btn-layout-card-up-${cardId}`}
                      type="button"
                      className="icon-btn layout-step-btn"
                      disabled={idx === 0}
                      aria-label={`Move ${label} up`}
                      onClick={() => moveCard(idx, idx - 1)}
                    >
                      <ChevronUp size={16} aria-hidden="true" />
                    </button>
                    <button
                      id={`btn-layout-card-down-${cardId}`}
                      type="button"
                      className="icon-btn layout-step-btn"
                      disabled={idx === currentCards.length - 1}
                      aria-label={`Move ${label} down`}
                      onClick={() => moveCard(idx, idx + 1)}
                    >
                      <ChevronDown size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="modal-actions-row is-split-between">
          <button
            id="btn-layout-reset"
            type="button"
            className="btn btn-secondary btn-compact"
            onClick={resetUserLayoutConfig}
          >
            <RotateCcw size={15} aria-hidden="true" />
            <span>Reset to Default</span>
          </button>

          <button
            id="btn-layout-done"
            type="button"
            className="btn btn-primary btn-compact"
            onClick={handleClose}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

export default LayoutEditorModal;
