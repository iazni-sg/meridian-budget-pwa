import { sanitizeForSheetCell } from '../security/sanitize';
import type {
  AppDataState,
  BudgetBucket,
  BudgetCategory,
  TransactionType,
} from '../types/finance';
import type { CategoryStyle } from './visualRegistry';

export interface StandardCategorySpec {
  category: string;
  bucket: BudgetBucket | 'Income';
  aliases: readonly string[];
  subcategories: readonly string[];
  keywords?: readonly string[];
}

export const STANDARD_CATEGORY_TAXONOMY: readonly StandardCategorySpec[] = [
  // Needs (8)
  {
    category: 'Housing',
    bucket: 'Needs',
    aliases: ['hdb / rent', 'housing / rent', 'rent', 'mortgage'],
    subcategories: ['HDB Mortgage / Loan', 'Room Rental', 'Condo Rent', 'MCST / Maintenance'],
    keywords: ['HDB', 'RENT', 'LANDLORD', 'MORTGAGE', 'MCST'],
  },
  {
    category: 'Bills & Utilities',
    bucket: 'Needs',
    aliases: ['utilities & telco', 'utilities', 'bills', 'telco'],
    subcategories: ['SP Group Electricity & Water', 'Mobile Plan (SIM-Only)', 'Home Fibre Broadband', 'Town Council S&CC'],
    keywords: ['SP GROUP', 'SINGTEL', 'STARHUB', 'M1', 'SIMBA', 'GIGA', 'CIRCLES', 'TOWN COUNCIL'],
  },
  {
    category: 'Groceries',
    bucket: 'Needs',
    aliases: ['supermarket'],
    subcategories: ['Supermarket (NTUC / Cold Storage)', 'Wet Market & Produce', 'Convenience (7-Eleven / Cheers)', 'Pharmacy & Household'],
    keywords: ['FAIRPRICE', 'NTUC', 'GIANT', 'COLD STORAGE', 'SHENG SIONG', 'DONKI', 'REDMART', '7-ELEVEN'],
  },
  {
    category: 'Transport',
    bucket: 'Needs',
    aliases: ['mrt & transport', 'public transport', 'taxi', 'commute', 'motorcycle servicing & repair', 'vehicle', 'fuel', 'petrol'],
    subcategories: ['Public Transit (SimplyGo)', 'Ride-Hailing (Grab / Gojek / Tada)', 'Fuel & ERP', 'Parking', 'Vehicle / Bike Servicing'],
    keywords: ['SIMPLYGO', 'BUS/MRT', 'TRANSIT', 'GRAB', 'GOJEK', 'TADA', 'SHELL', 'ESSO', 'SPC', 'CALTEX', 'PARKING', 'LTA', 'ERP', 'MOTOR', 'BIKE'],
  },
  {
    category: 'Health',
    bucket: 'Needs',
    aliases: ['medical & dental', 'medical', 'healthcare', 'fitness'],
    subcategories: ['Polyclinic / GP', 'Dental', 'Specialist', 'Pharmacy & Wellness'],
    keywords: ['POLYCLINIC', 'CLINIC', 'DENTAL', 'HOSPITAL', 'NUH', 'SGH', 'GUARDIAN', 'WATSONS'],
  },
  {
    category: 'Insurance',
    bucket: 'Needs',
    aliases: ['insurance & protection', 'protection'],
    subcategories: ['Integrated Shield / Health', 'Term Life / Critical Illness', 'Motor Insurance', 'Travel / Home Insurance'],
    keywords: ['AIA', 'PRUDENTIAL', 'GREAT EASTERN', 'SINGLIFE', 'INSURANCE'],
  },
  {
    category: 'Family',
    bucket: 'Needs',
    aliases: ['family & parents', 'parents', 'childcare'],
    subcategories: ['Parents Allowance', 'Childcare & School', 'Household Supplies'],
  },
  {
    category: 'Taxes & Fees',
    bucket: 'Needs',
    aliases: ['taxes & cpf', 'tax', 'taxes', 'bank fees'],
    subcategories: ['IRAS Income Tax', 'Property Tax', 'Bank / Card Fees', 'SRS / CPF Cash Top-Up'],
    keywords: ['IRAS', 'CPF', 'SRS'],
  },

  // Wants (7)
  {
    category: 'Dining',
    bucket: 'Wants',
    aliases: ['hawker & dining', 'food & drink', 'food and drink', 'food & dining', 'restaurants', 'eating out', 'food'],
    subcategories: ['Hawker Centre & Kopitiam', 'Coffee & Cafe', 'Restaurant & Casual Dining', 'Food Delivery (GrabFood / Deliveroo)'],
    keywords: ['HAWKER', 'KOPITIAM', 'KOUFU', 'STARBUCKS', 'YA KUN', 'TOAST BOX', 'COFFEE', 'GRABFOOD', 'FOODPANDA', 'DELIVEROO', 'MCDONALD', 'KFC', 'RESTAURANT'],
  },
  {
    category: 'Shopping',
    bucket: 'Wants',
    aliases: ['shopping & lifestyle', 'retail', 'lifestyle'],
    subcategories: ['Online (Shopee / Lazada / Amazon)', 'Apparel & Footwear', 'Electronics & Gadgets', 'Home Goods (IKEA / Daiso)'],
    keywords: ['SHOPEE', 'LAZADA', 'AMAZON', 'UNIQLO', 'IKEA', 'APPLE', 'DECATHLON', 'CHALLENGER', 'DAISO'],
  },
  {
    category: 'Subscriptions',
    bucket: 'Wants',
    aliases: [],
    subcategories: ['Streaming (Netflix / Spotify / YouTube)', 'Cloud Storage (iCloud / Google One)', 'AI & Developer Tools', 'Gym & Wellness'],
    keywords: ['NETFLIX', 'SPOTIFY', 'YOUTUBE', 'ICLOUD', 'GOOGLE ONE', 'OPENAI', 'DISNEY'],
  },
  {
    category: 'Entertainment',
    bucket: 'Wants',
    aliases: ['leisure', 'hobbies'],
    subcategories: ['Movies & Cinema', 'Games & Hobbies', 'Concerts & Events', 'Social Outings'],
  },
  {
    category: 'Travel',
    bucket: 'Wants',
    aliases: ['holiday trips', 'holiday', 'vacation', 'trips'],
    subcategories: ['Flights & Airfare', 'Hotels & Stays', 'Overseas Spend', 'Local Transit & eSIM'],
    keywords: ['SCOOT', 'SINGAPORE AIR', 'AIRASIA', 'AGODA', 'BOOKING', 'AIRBNB', 'KLOOK', 'AIRALO'],
  },
  {
    category: 'Education & Personal',
    bucket: 'Wants',
    aliases: ['education & self-dev', 'education', 'personal care', 'grooming'],
    subcategories: ['Online Courses', 'Books & Journals', 'Workshops & Exams', 'Personal Care & Grooming'],
    keywords: ['KINOKUNIYA', 'UDEMY', 'COURSERA'],
  },
  {
    category: 'Gifts & Giving',
    bucket: 'Wants',
    aliases: ['gifts & donations', 'gifts', 'donations', 'charity'],
    subcategories: ['Gifts & Ang Bao', 'Charity & Donations'],
  },

  // Savings (3)
  {
    category: 'Emergency Fund',
    bucket: 'Savings',
    aliases: [],
    subcategories: ['High-Yield Savings Lock', 'Singapore Savings Bonds / T-Bills', 'Fixed Deposit'],
    keywords: ['EMERGENCY', 'SSB', 'T-BILL', 'OCBC 360', 'UOB ONE'],
  },
  {
    category: 'Investing',
    bucket: 'Savings',
    aliases: ['etf investing', 'investments', 'stocks', 'brokerage'],
    subcategories: ['IBKR ETF DCA', 'Syfe', 'Endowus', 'StashAway', 'Individual Equities'],
    keywords: ['IBKR', 'INTERACTIVE BROKERS', 'VOO', 'VWRA', 'CSPX', 'MOOMOO', 'SYFE', 'ENDOWUS', 'STASHAWAY'],
  },
  {
    category: 'Savings Goals',
    bucket: 'Savings',
    aliases: ['general savings', 'savings', 'sinking fund', 'sinking funds'],
    subcategories: ['Sinking Fund', 'CPF SA / OA Voluntary Top-Up', 'SRS Contribution'],
  },

  // Income (5)
  {
    category: 'Salary',
    bucket: 'Income',
    aliases: [],
    subcategories: ['Monthly Base Salary', 'Allowance / Overtime'],
    keywords: ['SALARY', 'PAYROLL', 'GIRO SALARY'],
  },
  {
    category: 'Bonus',
    bucket: 'Income',
    aliases: ['bonus / reimbursements', 'aws'],
    subcategories: ['Performance Bonus', '13th Month / AWS Bonus', 'Commission'],
    keywords: ['BONUS'],
  },
  {
    category: 'Dividends & Interest',
    bucket: 'Income',
    aliases: ['interest & rebates', 'dividend', 'dividends', 'interest'],
    subcategories: ['SGX Dividends', 'US / LSE ETF Dividends', 'Bank Bonus Interest', 'T-Bill / Bond Coupon'],
    keywords: ['DIVIDEND', 'INTEREST', 'CDP', 'COUPON'],
  },
  {
    category: 'Refunds & Cashback',
    bucket: 'Income',
    aliases: ['cashback', 'reimbursements', 'refunds', 'rebates'],
    subcategories: ['Credit Card Cashback', 'Work Expense Claim', 'Merchant Refund', 'CDC / GSTV Payout'],
    keywords: ['REIMB', 'CLAIM', 'CASHBACK', 'REBATE', 'REFUND', 'GSTV', 'CDC'],
  },
  {
    category: 'Other Income',
    bucket: 'Income',
    aliases: ['freelance', 'side income'],
    subcategories: ['Consulting / Side Gig', 'Resale (Carousell)', 'Gift / Ang Bao Received'],
    keywords: ['CAROUSELL'],
  },
];

export const STANDARD_EXPENSE_CATEGORIES: readonly string[] = STANDARD_CATEGORY_TAXONOMY.filter(
  (c) => c.bucket === 'Needs' || c.bucket === 'Wants',
).map((c) => c.category);

export const STANDARD_SAVINGS_CATEGORIES: readonly string[] = STANDARD_CATEGORY_TAXONOMY.filter(
  (c) => c.bucket === 'Savings',
).map((c) => c.category);

export const STANDARD_INCOME_CATEGORIES: readonly string[] = STANDARD_CATEGORY_TAXONOMY.filter(
  (c) => c.bucket === 'Income',
).map((c) => c.category);

export function normalizeCategoryKey(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

const ALIAS_TO_CANONICAL = new Map<string, string>();
const SPEC_BY_CANONICAL = new Map<string, StandardCategorySpec>();

for (const spec of STANDARD_CATEGORY_TAXONOMY) {
  const canonKey = normalizeCategoryKey(spec.category);
  ALIAS_TO_CANONICAL.set(canonKey, spec.category);
  SPEC_BY_CANONICAL.set(canonKey, spec);
  for (const alias of spec.aliases) {
    ALIAS_TO_CANONICAL.set(normalizeCategoryKey(alias), spec.category);
  }
}

export function canonicalizeCategoryName(raw: string): string | null {
  const key = normalizeCategoryKey(raw);
  if (!key) return null;
  return ALIAS_TO_CANONICAL.get(key) ?? null;
}

export function getCanonicalSpec(raw: string): StandardCategorySpec | null {
  const canon = canonicalizeCategoryName(raw);
  if (!canon) return null;
  return SPEC_BY_CANONICAL.get(normalizeCategoryKey(canon)) ?? null;
}

export function resolveCategoryForBudgets(
  suggestedCategory: string,
  budgets: readonly BudgetCategory[],
  txnType?: TransactionType,
): string {
  const cleanSuggested = suggestedCategory.trim();
  if (!cleanSuggested) return suggestedCategory;

  const canonical = canonicalizeCategoryName(cleanSuggested);
  if (txnType === 'Income') {
    return canonical ?? cleanSuggested;
  }

  const suggestedKey = normalizeCategoryKey(cleanSuggested);
  const exactBudget = budgets.find(
    (b) => normalizeCategoryKey(b.category) === suggestedKey,
  );
  if (exactBudget) return exactBudget.category;

  if (canonical) {
    const aliasMatch = budgets.find((b) => {
      if (txnType === 'Savings' && b.bucket !== 'Savings') return false;
      if (txnType === 'Expense' && b.bucket === 'Savings') return false;
      return canonicalizeCategoryName(b.category) === canonical;
    });
    if (aliasMatch) return aliasMatch.category;
    return canonical;
  }

  return cleanSuggested;
}

export interface CategoryDriftEntry {
  category: string;
  txnCount: number;
  recurringCount: number;
  ruleCount: number;
  goalCount: number;
  suggestedTarget: string | null;
  reason: 'orphaned' | 'legacy';
}

export interface DuplicateBudgetGroup {
  canonicalCategory: string;
  categories: string[];
  entries: CategoryDriftEntry[];
}

export interface CategoryDriftReport {
  orphaned: CategoryDriftEntry[];
  duplicateBudgetGroups: DuplicateBudgetGroup[];
  legacyBudgets: CategoryDriftEntry[];
  totalIssueCount: number;
}

function createEmptyCounts() {
  return { txnCount: 0, recurringCount: 0, ruleCount: 0, goalCount: 0 };
}

export function detectCategoryDrift(data: AppDataState): CategoryDriftReport {
  const budgetKeySet = new Set<string>();
  const budgetsByCanonical = new Map<string, BudgetCategory[]>();
  const countsByKey = new Map<string, { display: string; txnCount: number; recurringCount: number; ruleCount: number; goalCount: number }>();

  const bump = (
    rawCategory: string | undefined,
    field: 'txnCount' | 'recurringCount' | 'ruleCount' | 'goalCount',
  ) => {
    const display = (rawCategory ?? '').trim();
    if (!display) return;
    const key = normalizeCategoryKey(display);
    if (!countsByKey.has(key)) {
      countsByKey.set(key, { display, ...createEmptyCounts() });
    }
    countsByKey.get(key)![field] += 1;
  };

  for (const b of data.budgets) {
    const key = normalizeCategoryKey(b.category);
    budgetKeySet.add(key);
    const canon = canonicalizeCategoryName(b.category);
    if (canon) {
      const list = budgetsByCanonical.get(canon) ?? [];
      list.push(b);
      budgetsByCanonical.set(canon, list);
    }
  }

  for (const t of data.transactions) {
    if (t.type === 'Income') continue;
    if (t.entryStatus === 'Transfer' || t.entryStatus === 'Excluded') continue;
    bump(t.category, 'txnCount');
  }
  for (const r of data.recurring) {
    if (r.type === 'Income') continue;
    bump(r.category, 'recurringCount');
  }
  for (const rule of data.merchantRules) {
    if (!rule.active) continue;
    if (rule.type === 'Income' || rule.entryStatus === 'Transfer') continue;
    bump(rule.category, 'ruleCount');
  }
  for (const g of data.goals ?? []) {
    if (g.linkedCategory) bump(g.linkedCategory, 'goalCount');
  }

  const orphaned: CategoryDriftEntry[] = [];
  for (const [key, item] of countsByKey.entries()) {
    if (budgetKeySet.has(key)) continue;
    const resolved = resolveCategoryForBudgets(item.display, data.budgets);
    const suggestedTarget =
      normalizeCategoryKey(resolved) !== key ? resolved : null;
    orphaned.push({
      category: item.display,
      txnCount: item.txnCount,
      recurringCount: item.recurringCount,
      ruleCount: item.ruleCount,
      goalCount: item.goalCount,
      suggestedTarget,
      reason: 'orphaned',
    });
  }
  orphaned.sort((a, b) => b.txnCount - a.txnCount || a.category.localeCompare(b.category));

  const duplicateBudgetGroups: DuplicateBudgetGroup[] = [];
  const dupBudgetKeys = new Set<string>();
  for (const [canonicalCategory, group] of budgetsByCanonical.entries()) {
    if (group.length < 2) continue;
    const preferred =
      group.find((b) => normalizeCategoryKey(b.category) === normalizeCategoryKey(canonicalCategory))?.category ??
      canonicalCategory;
    const entries: CategoryDriftEntry[] = group.map((b) => {
      const key = normalizeCategoryKey(b.category);
      dupBudgetKeys.add(key);
      const counts = countsByKey.get(key) ?? createEmptyCounts();
      return {
        category: b.category,
        txnCount: counts.txnCount,
        recurringCount: counts.recurringCount,
        ruleCount: counts.ruleCount,
        goalCount: counts.goalCount,
        suggestedTarget: normalizeCategoryKey(b.category) === normalizeCategoryKey(preferred) ? null : preferred,
        reason: 'legacy',
      };
    });
    duplicateBudgetGroups.push({
      canonicalCategory,
      categories: group.map((b) => b.category),
      entries,
    });
  }

  const legacyBudgets: CategoryDriftEntry[] = [];
  for (const b of data.budgets) {
    const key = normalizeCategoryKey(b.category);
    if (dupBudgetKeys.has(key)) continue;
    const canon = canonicalizeCategoryName(b.category);
    if (!canon || normalizeCategoryKey(canon) === key) continue;
    const counts = countsByKey.get(key) ?? createEmptyCounts();
    legacyBudgets.push({
      category: b.category,
      txnCount: counts.txnCount,
      recurringCount: counts.recurringCount,
      ruleCount: counts.ruleCount,
      goalCount: counts.goalCount,
      suggestedTarget: canon,
      reason: 'legacy',
    });
  }

  const totalIssueCount =
    orphaned.length + duplicateBudgetGroups.length + legacyBudgets.length;

  return {
    orphaned,
    duplicateBudgetGroups,
    legacyBudgets,
    totalIssueCount,
  };
}

export interface CategoryRemapStats {
  transactionsUpdated: number;
  recurringUpdated: number;
  rulesUpdated: number;
  goalsUpdated: number;
  budgetsMerged: number;
  budgetsRenamed: number;
}

export interface CategoryRemapResult {
  data: AppDataState;
  categoryStyles: Record<string, CategoryStyle>;
  stats: CategoryRemapStats;
}

export function applyCategoryRemap(
  data: AppDataState,
  mapping: Record<string, string>,
  categoryStyles: Record<string, CategoryStyle> = {},
): CategoryRemapResult {
  const normalizedMap = new Map<string, string>();
  for (const [oldRaw, targetRaw] of Object.entries(mapping)) {
    const oldKey = normalizeCategoryKey(oldRaw);
    const cleanTarget = sanitizeForSheetCell(targetRaw.trim());
    const targetKey = normalizeCategoryKey(cleanTarget);
    if (!oldKey || !targetKey || oldKey === targetKey) continue;
    normalizedMap.set(oldKey, cleanTarget);
  }

  const stats: CategoryRemapStats = {
    transactionsUpdated: 0,
    recurringUpdated: 0,
    rulesUpdated: 0,
    goalsUpdated: 0,
    budgetsMerged: 0,
    budgetsRenamed: 0,
  };

  if (normalizedMap.size === 0) {
    return { data, categoryStyles: { ...categoryStyles }, stats };
  }

  const mapCategory = (current: string): string | null => {
    return normalizedMap.get(normalizeCategoryKey(current)) ?? null;
  };

  const transactions = data.transactions.map((t) => {
    const next = mapCategory(t.category);
    if (!next) return t;
    stats.transactionsUpdated += 1;
    return { ...t, category: next };
  });

  const recurring = data.recurring.map((r) => {
    const next = mapCategory(r.category);
    if (!next) return r;
    stats.recurringUpdated += 1;
    return { ...r, category: next };
  });

  const merchantRules = data.merchantRules.map((rule) => {
    const next = mapCategory(rule.category);
    if (!next) return rule;
    stats.rulesUpdated += 1;
    return { ...rule, category: next };
  });

  const goals = (data.goals ?? []).map((g) => {
    if (!g.linkedCategory) return g;
    const next = mapCategory(g.linkedCategory);
    if (!next) return g;
    stats.goalsUpdated += 1;
    return { ...g, linkedCategory: next };
  });

  // Merge or rename budgets in order without losing monthly limits
  const nextBudgets: BudgetCategory[] = [];
  const budgetIndexByKey = new Map<string, number>();

  for (const b of data.budgets) {
    const srcKey = normalizeCategoryKey(b.category);
    const mappedTarget = normalizedMap.get(srcKey);
    const finalName = mappedTarget ?? b.category;
    const finalKey = normalizeCategoryKey(finalName);

    const existingIdx = budgetIndexByKey.get(finalKey);
    if (existingIdx !== undefined) {
      const existing = nextBudgets[existingIdx];
      nextBudgets[existingIdx] = {
        ...existing,
        monthlyLimitSgd: Number((existing.monthlyLimitSgd + b.monthlyLimitSgd).toFixed(2)),
        rollover: existing.rollover || b.rollover || undefined,
        flexGroup: existing.flexGroup ?? b.flexGroup,
      };
      stats.budgetsMerged += 1;
      continue;
    }

    if (mappedTarget) {
      stats.budgetsRenamed += 1;
    }
    budgetIndexByKey.set(finalKey, nextBudgets.length);
    nextBudgets.push(mappedTarget ? { ...b, category: mappedTarget } : b);
  }

  const nextStyles: Record<string, CategoryStyle> = { ...categoryStyles };
  for (const [oldKey, targetDisplay] of normalizedMap.entries()) {
    const targetKey = normalizeCategoryKey(targetDisplay);
    if (nextStyles[oldKey]) {
      if (!nextStyles[targetKey]) {
        nextStyles[targetKey] = nextStyles[oldKey];
      }
      delete nextStyles[oldKey];
    }
  }

  return {
    data: {
      ...data,
      budgets: nextBudgets,
      transactions,
      recurring,
      merchantRules,
      goals,
    },
    categoryStyles: nextStyles,
    stats,
  };
}
