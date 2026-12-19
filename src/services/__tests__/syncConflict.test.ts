import { describe, expect, it } from 'vitest';
import { createStarterSingaporeData } from '../demoData';
import type { AppDataState } from '../../types/finance';
import {
  computeWorkbookFingerprint,
  detectWorkbookDivergence,
  mergeWorkbooksPreferLocal,
} from '../syncConflict';

function cloneState(data: AppDataState): AppDataState {
  return JSON.parse(JSON.stringify(data)) as AppDataState;
}

describe('syncConflict', () => {
  it('computes a stable deterministic fingerprint independent of row order', () => {
    const base = createStarterSingaporeData();
    const reordered = cloneState(base);
    reordered.transactions.reverse();
    reordered.accounts.reverse();
    reordered.budgets.reverse();

    const fpA = computeWorkbookFingerprint(base);
    const fpB = computeWorkbookFingerprint(reordered);

    expect(fpA).toBeTruthy();
    expect(fpA).toBe(fpB);

    const edited = cloneState(base);
    edited.transactions[0] = {
      ...edited.transactions[0],
      amountSgd: edited.transactions[0].amountSgd + 12.5,
    };
    expect(computeWorkbookFingerprint(edited)).not.toBe(fpA);
  });

  it('returns null from detectWorkbookDivergence when remote matches baseline or no dirty edits exist', () => {
    const base = createStarterSingaporeData();
    const fp = computeWorkbookFingerprint(base);
    const localDirty = cloneState(base);
    localDirty.transactions.push({
      ...localDirty.transactions[0],
      id: 'txn-local-new',
      note: 'Local coffee',
      amountSgd: 6.5,
    });

    expect(
      detectWorkbookDivergence({
        lastSyncedFingerprint: fp,
        localData: localDirty,
        remoteData: cloneState(base),
        localDirtyCount: 1,
        remoteTitle: 'Test Sheet',
      }),
    ).toBeNull();

    const remoteChanged = cloneState(base);
    remoteChanged.transactions.push({
      ...remoteChanged.transactions[0],
      id: 'txn-remote-new',
      note: 'Remote lunch',
      amountSgd: 14,
    });

    expect(
      detectWorkbookDivergence({
        lastSyncedFingerprint: fp,
        localData: base,
        remoteData: remoteChanged,
        localDirtyCount: 0,
        remoteTitle: 'Test Sheet',
      }),
    ).toBeNull();
  });

  it('detects divergence with accurate local/remote/collision counts when both sides edited', () => {
    const base = createStarterSingaporeData();
    const fp = computeWorkbookFingerprint(base);
    const sharedId = base.transactions[0].id;

    const local = cloneState(base);
    local.transactions[0] = { ...local.transactions[0], amountSgd: 111 };
    local.transactions.push({
      ...local.transactions[0],
      id: 'txn-local-only',
      note: 'Offline hawker',
      amountSgd: 5.2,
    });

    const remote = cloneState(base);
    remote.transactions[0] = { ...remote.transactions[0], amountSgd: 222 };
    remote.transactions.push({
      ...remote.transactions[0],
      id: 'txn-remote-only-1',
      note: 'Desktop bill 1',
      amountSgd: 45,
    });
    remote.transactions.push({
      ...remote.transactions[0],
      id: 'txn-remote-only-2',
      note: 'Desktop bill 2',
      amountSgd: 30,
    });

    const summary = detectWorkbookDivergence({
      lastSyncedFingerprint: fp,
      localData: local,
      remoteData: remote,
      localDirtyCount: 2,
      remoteTitle: 'Meridian Test',
    });

    expect(summary).not.toBeNull();
    expect(summary?.localDirtyCount).toBe(2);
    expect(summary?.addedLocallyCount).toBe(1);
    expect(summary?.addedRemotelyCount).toBe(2);
    expect(summary?.modifiedBothCount).toBe(1);
    expect(summary?.localCounts.transactions).toBe(base.transactions.length + 1);
    expect(summary?.remoteCounts.transactions).toBe(base.transactions.length + 2);
    expect(summary?.remoteTitle).toBe('Meridian Test');
    expect(sharedId).toBe(base.transactions[0].id);
  });

  it('merges remote-only records while preserving local edits on ID collisions', () => {
    const base = createStarterSingaporeData();
    const local = cloneState(base);
    const remote = cloneState(base);

    const sharedTxnId = local.transactions[0].id;
    local.transactions[0] = {
      ...local.transactions[0],
      note: 'Local edited desc',
      amountSgd: 99,
    };
    local.transactions.push({
      ...local.transactions[0],
      id: 'txn-local-merge-only',
      note: 'Local only',
      amountSgd: 12,
    });

    remote.transactions[0] = {
      ...remote.transactions[0],
      note: 'Remote edited desc',
      amountSgd: 88,
    };
    remote.transactions.push({
      ...remote.transactions[0],
      id: 'txn-remote-merge-only',
      note: 'Remote only',
      amountSgd: 25,
    });
    remote.goals = [
      ...(remote.goals ?? []),
      {
        id: 'goal-remote-only',
        name: 'Remote Goal',
        kind: 'savings',
        targetSgd: 5000,
        currentSgd: 1000,
        monthlyContributionSgd: 500,
      },
    ];

    const result = mergeWorkbooksPreferLocal(local, remote);
    const collided = result.merged.transactions.find((t) => t.id === sharedTxnId);

    expect(collided?.note).toBe('Local edited desc');
    expect(collided?.amountSgd).toBe(99);
    expect(result.merged.transactions.some((t) => t.id === 'txn-local-merge-only')).toBe(true);
    expect(result.merged.transactions.some((t) => t.id === 'txn-remote-merge-only')).toBe(true);
    expect((result.merged.goals ?? []).some((g) => g.id === 'goal-remote-only')).toBe(true);
    expect(result.addedFromRemoteCount).toBe(2);
    expect(result.keptLocalConflictCount).toBe(1);
  });
});
