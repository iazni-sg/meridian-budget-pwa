import type {
  NetWorthSnapshotEntry,
  NetWorthSummary,
} from '../types/finance';

export interface NetWorthDeltas {
  lastMonthDeltaSgd: number | null;
  lastMonthPct: number | null;
  lastMonthBaselineDate: string | null;
  ytdDeltaSgd: number | null;
  ytdPct: number | null;
  ytdBaselineDate: string | null;
}

export interface NetWorthAllocationSegments {
  cashPct: number;
  investmentsPct: number;
  retirementPct: number;
  liabilitiesPct: number;
  totalPoolSgd: number;
}

function sortSnapshotEntries(
  entries: readonly NetWorthSnapshotEntry[],
): NetWorthSnapshotEntry[] {
  return entries
    .filter((entry) => /^\d{4}-\d{2}-\d{2}$/.test(entry.date))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function computeNetWorthSegments(
  summary: NetWorthSummary,
): NetWorthAllocationSegments {
  const cash = Math.max(0, summary.cashAndSavingsSgd);
  const inv = Math.max(0, summary.investmentsSgd);
  const retirement = Math.max(0, summary.retirementSgd ?? 0);
  const debt = Math.max(0, summary.liabilitiesSgd);
  const totalPoolSgd = cash + inv + retirement + debt;

  if (totalPoolSgd <= 0) {
    return {
      cashPct: 0,
      investmentsPct: 0,
      retirementPct: 0,
      liabilitiesPct: 0,
      totalPoolSgd: 0,
    };
  }

  return {
    cashPct: (cash / totalPoolSgd) * 100,
    investmentsPct: (inv / totalPoolSgd) * 100,
    retirementPct: (retirement / totalPoolSgd) * 100,
    liabilitiesPct: (debt / totalPoolSgd) * 100,
    totalPoolSgd,
  };
}

export function computeNetWorthDeltas(
  currentNetWorthSgd: number,
  log: readonly NetWorthSnapshotEntry[] | undefined,
  referenceDateIso = '2026-12-12',
): NetWorthDeltas {
  const sorted = sortSnapshotEntries(log ?? []);
  if (sorted.length === 0 || !Number.isFinite(currentNetWorthSgd)) {
    return {
      lastMonthDeltaSgd: null,
      lastMonthPct: null,
      lastMonthBaselineDate: null,
      ytdDeltaSgd: null,
      ytdPct: null,
      ytdBaselineDate: null,
    };
  }

  const refYearMonth = referenceDateIso.slice(0, 7);
  const refYear = referenceDateIso.slice(0, 4);

  // Prior month baseline: latest snapshot in an earlier YYYY-MM (closest prior month)
  const earlierMonths = sorted.filter(
    (entry) => entry.date.slice(0, 7) < refYearMonth,
  );
  const lastMonthBaseline =
    earlierMonths.length > 0 ? earlierMonths[earlierMonths.length - 1] : null;

  // YTD baseline: latest snapshot from Dec (or earlier) of previous year; fallback to earliest snapshot in current year
  const priorYearEntries = sorted.filter(
    (entry) => entry.date.slice(0, 4) < refYear,
  );
  const currentYearEntries = sorted.filter(
    (entry) => entry.date.slice(0, 4) === refYear && entry.date < referenceDateIso,
  );
  const ytdBaseline =
    priorYearEntries.length > 0
      ? priorYearEntries[priorYearEntries.length - 1]
      : currentYearEntries.length > 0
        ? currentYearEntries[0]
        : null;

  const lastMonthDeltaSgd = lastMonthBaseline
    ? Number((currentNetWorthSgd - lastMonthBaseline.netWorthSgd).toFixed(2))
    : null;
  const lastMonthPct =
    lastMonthBaseline && Math.abs(lastMonthBaseline.netWorthSgd) > 1e-6 && lastMonthDeltaSgd !== null
      ? (lastMonthDeltaSgd / Math.abs(lastMonthBaseline.netWorthSgd)) * 100
      : null;

  const ytdDeltaSgd = ytdBaseline
    ? Number((currentNetWorthSgd - ytdBaseline.netWorthSgd).toFixed(2))
    : null;
  const ytdPct =
    ytdBaseline && Math.abs(ytdBaseline.netWorthSgd) > 1e-6 && ytdDeltaSgd !== null
      ? (ytdDeltaSgd / Math.abs(ytdBaseline.netWorthSgd)) * 100
      : null;

  return {
    lastMonthDeltaSgd,
    lastMonthPct,
    lastMonthBaselineDate: lastMonthBaseline?.date ?? null,
    ytdDeltaSgd,
    ytdPct,
    ytdBaselineDate: ytdBaseline?.date ?? null,
  };
}

export function upsertDailyNetWorthSnapshot(
  existingLog: readonly NetWorthSnapshotEntry[] | undefined,
  summary: NetWorthSummary,
  dateIso: string,
  source: NetWorthSnapshotEntry['source'] = 'auto',
): NetWorthSnapshotEntry[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
    return sortSnapshotEntries(existingLog ?? []);
  }
  const map = new Map<string, NetWorthSnapshotEntry>();
  for (const item of existingLog ?? []) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(item.date)) {
      map.set(item.date, { ...item });
    }
  }
  const existingToday = map.get(dateIso);
  const nextEntry: NetWorthSnapshotEntry = {
    date: dateIso,
    netWorthSgd: Number(summary.netWorthSgd.toFixed(2)),
    cashAndSavingsSgd: Number(summary.cashAndSavingsSgd.toFixed(2)),
    investmentsSgd: Number(summary.investmentsSgd.toFixed(2)),
    liabilitiesSgd: Number(summary.liabilitiesSgd.toFixed(2)),
    source: existingToday?.source === 'manual' && source === 'auto' ? 'manual' : source,
  };
  map.set(dateIso, nextEntry);

  const sorted = sortSnapshotEntries(Array.from(map.values()));
  if (sorted.length <= 120) {
    return sorted;
  }
  // Keep month-end / latest entries per YYYY-MM plus most recent 60 snapshots
  const tail = sorted.slice(-60);
  const tailDates = new Set(tail.map((s) => s.date));
  const monthlyMilestones = new Map<string, NetWorthSnapshotEntry>();
  for (const item of sorted.slice(0, -60)) {
    const ym = item.date.slice(0, 7);
    monthlyMilestones.set(ym, item);
  }
  const merged = [
    ...Array.from(monthlyMilestones.values()).filter((s) => !tailDates.has(s.date)),
    ...tail,
  ];
  return sortSnapshotEntries(merged).slice(-120);
}

/**
 * Deterministic Net Worth historical checkpoints for Demo Mode so users
 * immediately see segmented allocation + Last Month and YTD delta badges.
 */
export function createDemoNetWorthLog(): NetWorthSnapshotEntry[] {
  return [
    {
      date: '2025-12-31',
      netWorthSgd: 129500,
      cashAndSavingsSgd: 32900,
      investmentsSgd: 21400,
      liabilitiesSgd: 1080,
      source: 'backfill',
    },
    {
      date: '2026-06-30',
      netWorthSgd: 141200,
      cashAndSavingsSgd: 36800,
      investmentsSgd: 24720,
      liabilitiesSgd: 840,
      source: 'backfill',
    },
    {
      date: '2026-09-30',
      netWorthSgd: 149800,
      cashAndSavingsSgd: 39200,
      investmentsSgd: 26980,
      liabilitiesSgd: 730,
      source: 'backfill',
    },
    {
      date: '2026-10-31',
      netWorthSgd: 152900,
      cashAndSavingsSgd: 40400,
      investmentsSgd: 27840,
      liabilitiesSgd: 730,
      source: 'backfill',
    },
    {
      date: '2026-11-30',
      netWorthSgd: 154100,
      cashAndSavingsSgd: 41690,
      investmentsSgd: 28240,
      liabilitiesSgd: 700,
      source: 'backfill',
    },
  ];
}
