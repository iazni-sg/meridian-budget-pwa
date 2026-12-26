import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { FinanceProvider, useFinance } from '../../store/financeStore';
import { BottomNav } from '../BottomNav';
import { HomeTab } from '../HomeTab';
import { OverviewTab } from '../OverviewTab';

function HomeDashboardHarness() {
  const { activeTab, setUserLayoutConfig } = useFinance();
  return (
    <div>
      <div data-testid="active-tab">{activeTab}</div>
      <button
        type="button"
        onClick={() =>
          setUserLayoutConfig((prev) => ({
            ...prev,
            cardOrder: {
              ...prev.cardOrder,
              home: [
                'home-recent-activity',
                'home-net-worth',
                'home-safe-to-spend',
                'home-expenses-cashflow',
                'home-insights',
              ],
            },
            hiddenCards: {
              ...prev.hiddenCards,
              home: ['home-insights'],
            },
          }))
        }
      >
        Reorder Home
      </button>
      <OverviewTab onOpenQuickAdd={() => {}} />
    </div>
  );
}

function ActivityFeedHarness() {
  const { setUserLayoutConfig } = useFinance();
  return (
    <div>
      <button
        type="button"
        onClick={() =>
          setUserLayoutConfig((prev) => ({
            ...prev,
            cardOrder: {
              ...prev.cardOrder,
              overview: ['activity-feed', 'activity-summary', 'activity-scheduled'],
            },
            hiddenCards: {
              ...prev.hiddenCards,
              overview: ['activity-scheduled'],
            },
          }))
        }
      >
        Reorder Activity
      </button>
      <HomeTab onOpenQuickAdd={() => {}} onOpenSplit={() => {}} />
    </div>
  );
}

describe('Track U2 — Home dashboard & Activity feed swap + live Layout Editor', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('labels Tab 3 as Activity while preserving stable nav IDs', () => {
    render(
      <FinanceProvider>
        <BottomNav />
      </FinanceProvider>,
    );
    expect(document.querySelector('#nav-home')?.textContent?.trim()).toBe('Home');
    expect(document.querySelector('#nav-overview')?.textContent?.trim()).toBe('Activity');
  });

  it('renders the 5 Home cards in locked order and wires live reorder & hide', () => {
    render(
      <FinanceProvider>
        <HomeDashboardHarness />
      </FinanceProvider>,
    );

    const cardIds = Array.from(
      document.querySelectorAll('[data-home-card-id]'),
    ).map((el) => el.getAttribute('data-home-card-id'));
    expect(cardIds).toEqual([
      'home-safe-to-spend',
      'home-expenses-cashflow',
      'home-net-worth',
      'home-insights',
      'home-recent-activity',
    ]);

    expect(document.querySelector('#overview-safe-to-spend')).toBeTruthy();
    expect(document.querySelector('#ov-card-expenses')).toBeTruthy();
    expect(document.querySelector('#ov-card-cashflow')).toBeTruthy();
    expect(document.querySelector('#ov-card-networth')).toBeTruthy();
    expect(document.querySelector('#ov-card-insights')).toBeTruthy();
    expect(document.querySelector('#home-card-recent')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Reorder Home' }));

    const reorderedIds = Array.from(
      document.querySelectorAll('[data-home-card-id]'),
    ).map((el) => el.getAttribute('data-home-card-id'));
    expect(reorderedIds).toEqual([
      'home-recent-activity',
      'home-net-worth',
      'home-safe-to-spend',
      'home-expenses-cashflow',
    ]);
    expect(document.querySelector('#ov-card-insights')).toBeNull();
  });

  it('navigates from Home Recent Activity "See all" to Tab 3 Activity', () => {
    render(
      <FinanceProvider>
        <HomeDashboardHarness />
      </FinanceProvider>,
    );

    const seeAll = document.querySelector('#btn-home-see-all-activity') as HTMLButtonElement;
    expect(seeAll).toBeTruthy();
    fireEvent.click(seeAll);
    expect(screen.getByTestId('active-tab').textContent).toBe('overview');
  });

  it('shows Cashflow Sankey and 6-month Income Trend inside the Cash Flow sheet', () => {
    render(
      <FinanceProvider>
        <HomeDashboardHarness />
      </FinanceProvider>,
    );

    fireEvent.click(document.querySelector('#ov-card-cashflow') as HTMLButtonElement);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Income Trend/i)).toBeTruthy();
    expect(dialog.querySelector('#card-overview-sankey')).toBeTruthy();
  });

  it('renders Activity with slim month strip (no 6-month hero bars), collapsed scheduled bills, and live reorder', () => {
    render(
      <FinanceProvider>
        <ActivityFeedHarness />
      </FinanceProvider>,
    );

    expect(document.querySelector('#activity-month-strip')).toBeTruthy();
    expect(document.querySelector('.spendee-hero-card')).toBeNull();
    expect(document.querySelector('.spendee-bars-wrap')).toBeNull();

    const scheduledCard = document.querySelector('#activity-scheduled-card');
    expect(scheduledCard).toBeTruthy();
    expect(scheduledCard?.querySelector('.scheduled-strip-chips')).toBeNull();

    fireEvent.click(document.querySelector('#btn-toggle-activity-scheduled') as HTMLButtonElement);
    expect(scheduledCard?.querySelector('.scheduled-strip-chips')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Reorder Activity' }));
    const activityIds = Array.from(
      document.querySelectorAll('[data-activity-card-id]'),
    ).map((el) => el.getAttribute('data-activity-card-id'));
    expect(activityIds).toEqual(['activity-feed', 'activity-summary']);
    expect(document.querySelector('#activity-scheduled-card')).toBeNull();
  });
});
