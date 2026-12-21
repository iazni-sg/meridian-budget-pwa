export type CategoryIconKey =
  | 'utensils'
  | 'shopping-bag'
  | 'car'
  | 'home'
  | 'zap'
  | 'heart-pulse'
  | 'film'
  | 'plane'
  | 'graduation-cap'
  | 'repeat'
  | 'wallet'
  | 'landmark'
  | 'piggy-bank'
  | 'trending-up'
  | 'gift'
  | 'coffee'
  | 'smartphone'
  | 'briefcase'
  | 'credit-card'
  | 'tag';

export interface CategoryStyle {
  icon: CategoryIconKey;
  color: string;
  bg: string;
}

export interface CategoryIconOption {
  key: CategoryIconKey;
  label: string;
}

export interface BrandMonogram {
  initials: string;
  bg: string;
  fg: string;
  brandKey?: string;
}

export const CATEGORY_ICON_OPTIONS: ReadonlyArray<CategoryIconOption> = [
  { key: 'utensils', label: 'Food' },
  { key: 'coffee', label: 'Coffee' },
  { key: 'shopping-bag', label: 'Shopping' },
  { key: 'car', label: 'Transport' },
  { key: 'home', label: 'Home' },
  { key: 'zap', label: 'Utilities' },
  { key: 'smartphone', label: 'Phone' },
  { key: 'heart-pulse', label: 'Health' },
  { key: 'film', label: 'Entertainment' },
  { key: 'plane', label: 'Travel' },
  { key: 'graduation-cap', label: 'Education' },
  { key: 'repeat', label: 'Subscriptions' },
  { key: 'wallet', label: 'Income' },
  { key: 'briefcase', label: 'Work' },
  { key: 'landmark', label: 'Bank / Tax' },
  { key: 'piggy-bank', label: 'Savings' },
  { key: 'trending-up', label: 'Investments' },
  { key: 'credit-card', label: 'Cards / Debt' },
  { key: 'gift', label: 'Gifts' },
  { key: 'tag', label: 'Other' },
];

export const CATEGORY_COLOR_SWATCHES: ReadonlyArray<{ color: string; bg: string; label: string }> = [
  { color: '#00c896', bg: 'rgba(0, 200, 150, 0.16)', label: 'Emerald' },
  { color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.16)', label: 'Amber' },
  { color: '#f43f5e', bg: 'rgba(244, 63, 94, 0.16)', label: 'Coral' },
  { color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.16)', label: 'Sky' },
  { color: '#a78bfa', bg: 'rgba(167, 139, 250, 0.16)', label: 'Violet' },
  { color: '#fb923c', bg: 'rgba(251, 146, 60, 0.16)', label: 'Orange' },
  { color: '#2dd4bf', bg: 'rgba(45, 212, 191, 0.16)', label: 'Teal' },
  { color: '#f472b6', bg: 'rgba(244, 114, 182, 0.16)', label: 'Pink' },
];

const VALID_ICON_KEYS = new Set<string>(CATEGORY_ICON_OPTIONS.map((o) => o.key));
const SAFE_COLOR_RE = /^(#[0-9a-fA-F]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))$/;

const DEFAULT_STYLE: CategoryStyle = {
  icon: 'tag',
  color: '#94a3b8',
  bg: 'rgba(148, 163, 184, 0.16)',
};

const KEYWORD_STYLES: ReadonlyArray<{ keywords: ReadonlyArray<string>; style: CategoryStyle }> = [
  {
    keywords: ['coffee', 'cafe', 'tea', 'boba', 'starbucks', 'toast box'],
    style: { icon: 'coffee', color: '#fb923c', bg: 'rgba(251, 146, 60, 0.16)' },
  },
  {
    keywords: ['grocer', 'fairprice', 'ntuc', 'cold storage', 'sheng siong', 'supermarket', 'redmart'],
    style: { icon: 'shopping-bag', color: '#2dd4bf', bg: 'rgba(45, 212, 191, 0.16)' },
  },
  {
    keywords: ['food', 'dining', 'hawker', 'kopitiam', 'restaurant', 'eat', 'meal', 'lunch', 'dinner', 'grabfood', 'deliveroo'],
    style: { icon: 'utensils', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.16)' },
  },
  {
    keywords: ['transport', 'mrt', 'bus', 'grab', 'taxi', 'gojek', 'ez-link', 'simplygo', 'petrol', 'fuel', 'parking', 'erp', 'car'],
    style: { icon: 'car', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.16)' },
  },
  {
    keywords: ['housing', 'rent', 'mortgage', 'hdb', 'condo', 'home', 'furniture', 'household'],
    style: { icon: 'home', color: '#a78bfa', bg: 'rgba(167, 139, 250, 0.16)' },
  },
  {
    keywords: ['bills', 'utilit', 'electric', 'water', 'sp group', 'gas', 'power'],
    style: { icon: 'zap', color: '#facc15', bg: 'rgba(250, 204, 21, 0.16)' },
  },
  {
    keywords: ['telco', 'mobile', 'phone', 'internet', 'wifi', 'broadband', 'singtel', 'starhub', 'm1', 'simba', 'giga'],
    style: { icon: 'smartphone', color: '#60a5fa', bg: 'rgba(96, 165, 250, 0.16)' },
  },
  {
    keywords: ['health', 'medical', 'doctor', 'clinic', 'hospital', 'dental', 'pharmacy', 'insurance', 'fitness', 'gym'],
    style: { icon: 'heart-pulse', color: '#f43f5e', bg: 'rgba(244, 63, 94, 0.16)' },
  },
  {
    keywords: ['subscription', 'recurring', 'spotify', 'netflix', 'icloud', 'youtube', 'disney', 'membership'],
    style: { icon: 'repeat', color: '#c084fc', bg: 'rgba(192, 132, 252, 0.16)' },
  },
  {
    keywords: ['entertain', 'movie', 'cinema', 'game', 'leisure', 'hobby', 'music', 'fun', 'social'],
    style: { icon: 'film', color: '#f472b6', bg: 'rgba(244, 114, 182, 0.16)' },
  },
  {
    keywords: ['travel', 'flight', 'hotel', 'vacation', 'holiday', 'trip', 'airline', 'scoot', 'sia'],
    style: { icon: 'plane', color: '#22d3ee', bg: 'rgba(34, 211, 238, 0.16)' },
  },
  {
    keywords: ['education', 'tuition', 'course', 'book', 'learning', 'school', 'uni', 'personal'],
    style: { icon: 'graduation-cap', color: '#818cf8', bg: 'rgba(129, 140, 248, 0.16)' },
  },
  {
    keywords: ['shopping', 'retail', 'apparel', 'clothes', 'shopee', 'lazada', 'amazon', 'uniqlo', 'beauty'],
    style: { icon: 'shopping-bag', color: '#fb7185', bg: 'rgba(251, 113, 133, 0.16)' },
  },
  {
    keywords: ['gift', 'giving', 'charity', 'donation', 'family', 'parents', 'angbao'],
    style: { icon: 'gift', color: '#f472b6', bg: 'rgba(244, 114, 182, 0.16)' },
  },
  {
    keywords: ['salary', 'payroll', 'income', 'bonus', 'freelance', 'allowance', 'dividend', 'interest', 'refund'],
    style: { icon: 'wallet', color: '#00c896', bg: 'rgba(0, 200, 150, 0.16)' },
  },
  {
    keywords: ['invest', 'investing', 'broker', 'etf', 'stock', 'ibkr', 'syfe', 'endowus', 'stashaway', 'moomoo', 'ssb', 't-bill', 'crypto'],
    style: { icon: 'trending-up', color: '#00c896', bg: 'rgba(0, 200, 150, 0.16)' },
  },
  {
    keywords: ['saving', 'emergency', 'sinking', 'goal', 'reserve'],
    style: { icon: 'piggy-bank', color: '#14b8a6', bg: 'rgba(20, 184, 166, 0.16)' },
  },
  {
    keywords: ['cpf', 'srs', 'tax', 'taxes', 'iras', 'bank', 'fee', 'transfer'],
    style: { icon: 'landmark', color: '#a78bfa', bg: 'rgba(167, 139, 250, 0.16)' },
  },
  {
    keywords: ['debt', 'loan', 'credit card', 'repayment', 'installment'],
    style: { icon: 'credit-card', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.16)' },
  },
  {
    keywords: ['work', 'business', 'office', 'software', 'saas'],
    style: { icon: 'briefcase', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.16)' },
  },
];

export function getCategoryStyle(
  category: string,
  customOverrides?: Record<string, CategoryStyle>,
): CategoryStyle {
  const normalized = category.trim().toLowerCase();
  if (!normalized) return DEFAULT_STYLE;

  if (customOverrides) {
    for (const [key, val] of Object.entries(customOverrides)) {
      if (key.trim().toLowerCase() === normalized && isValidCategoryStyle(val)) {
        return val;
      }
    }
  }

  for (const entry of KEYWORD_STYLES) {
    if (entry.keywords.some((kw) => normalized.includes(kw))) {
      return entry.style;
    }
  }

  return DEFAULT_STYLE;
}

function isValidCategoryStyle(value: unknown): value is CategoryStyle {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.icon === 'string' &&
    VALID_ICON_KEYS.has(v.icon) &&
    typeof v.color === 'string' &&
    SAFE_COLOR_RE.test(v.color.trim()) &&
    typeof v.bg === 'string' &&
    SAFE_COLOR_RE.test(v.bg.trim())
  );
}

export function parseCategoryStyles(raw: string | undefined): Record<string, CategoryStyle> {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, CategoryStyle> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      const key = k.trim();
      if (key && key.length <= 64 && isValidCategoryStyle(v)) {
        out[key] = {
          icon: v.icon,
          color: v.color.trim(),
          bg: v.bg.trim(),
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function serializeCategoryStyles(map: Record<string, CategoryStyle>): string {
  const clean: Record<string, CategoryStyle> = {};
  for (const [k, v] of Object.entries(map)) {
    const key = k.trim();
    if (key && isValidCategoryStyle(v)) {
      clean[key] = { icon: v.icon, color: v.color.trim(), bg: v.bg.trim() };
    }
  }
  return JSON.stringify(clean);
}

interface BrandRule {
  brandKey: string;
  patterns: ReadonlyArray<string>;
  initials: string;
  bg: string;
  fg: string;
}

const BRAND_RULES: ReadonlyArray<BrandRule> = [
  { brandKey: 'dbs', patterns: ['dbs', 'paylah'], initials: 'DB', bg: '#e11d48', fg: '#ffffff' },
  { brandKey: 'posb', patterns: ['posb'], initials: 'PO', bg: '#0284c7', fg: '#ffffff' },
  { brandKey: 'uob', patterns: ['uob'], initials: 'UO', bg: '#1d4ed8', fg: '#ffffff' },
  { brandKey: 'ocbc', patterns: ['ocbc'], initials: 'OC', bg: '#dc2626', fg: '#ffffff' },
  { brandKey: 'maribank', patterns: ['maribank', 'mari '], initials: 'MB', bg: '#f97316', fg: '#ffffff' },
  { brandKey: 'gxs', patterns: ['gxs'], initials: 'GX', bg: '#7c3aed', fg: '#ffffff' },
  { brandKey: 'trust', patterns: ['trust bank', 'trust'], initials: 'TR', bg: '#0ea5e9', fg: '#ffffff' },
  { brandKey: 'citi', patterns: ['citibank', 'citi'], initials: 'CI', bg: '#0369a1', fg: '#ffffff' },
  { brandKey: 'hsbc', patterns: ['hsbc'], initials: 'HS', bg: '#b91c1c', fg: '#ffffff' },
  { brandKey: 'sc', patterns: ['standard chartered', 'stanchart'], initials: 'SC', bg: '#047857', fg: '#ffffff' },
  { brandKey: 'ibkr', patterns: ['ibkr', 'interactive brokers'], initials: 'IB', bg: '#b91c1c', fg: '#ffffff' },
  { brandKey: 'cpf', patterns: ['cpf'], initials: 'CP', bg: '#6d28d9', fg: '#ffffff' },
  { brandKey: 'srs', patterns: ['srs'], initials: 'SR', bg: '#4f46e5', fg: '#ffffff' },
  { brandKey: 'grab', patterns: ['grab'], initials: 'GR', bg: '#00b14f', fg: '#ffffff' },
  { brandKey: 'spotify', patterns: ['spotify'], initials: 'SP', bg: '#1db954', fg: '#06120e' },
  { brandKey: 'netflix', patterns: ['netflix'], initials: 'NF', bg: '#e50914', fg: '#ffffff' },
  { brandKey: 'fairprice', patterns: ['fairprice', 'ntuc'], initials: 'FP', bg: '#0284c7', fg: '#ffffff' },
  { brandKey: 'shopee', patterns: ['shopee'], initials: 'SH', bg: '#ee4d2d', fg: '#ffffff' },
  { brandKey: 'lazada', patterns: ['lazada'], initials: 'LZ', bg: '#0f146d', fg: '#ffffff' },
  { brandKey: 'singtel', patterns: ['singtel'], initials: 'ST', bg: '#ef4444', fg: '#ffffff' },
  { brandKey: 'starhub', patterns: ['starhub'], initials: 'SH', bg: '#16a34a', fg: '#ffffff' },
  { brandKey: 'spgroup', patterns: ['sp group', 'sp services'], initials: 'SP', bg: '#0ea5e9', fg: '#ffffff' },
  { brandKey: 'apple', patterns: ['apple', 'icloud'], initials: 'AP', bg: '#3f3f46', fg: '#ffffff' },
  { brandKey: 'google', patterns: ['google', 'youtube'], initials: 'GG', bg: '#2563eb', fg: '#ffffff' },
];

const FALLBACK_PALETTE: ReadonlyArray<{ bg: string; fg: string }> = [
  { bg: '#0f766e', fg: '#ffffff' },
  { bg: '#1d4ed8', fg: '#ffffff' },
  { bg: '#6d28d9', fg: '#ffffff' },
  { bg: '#be123c', fg: '#ffffff' },
  { bg: '#b45309', fg: '#ffffff' },
  { bg: '#0369a1', fg: '#ffffff' },
  { bg: '#334155', fg: '#ffffff' },
];

function computeInitials(label: string): string {
  const words = label
    .trim()
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '??';
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function hashLabel(label: string): number {
  let h = 0;
  for (let i = 0; i < label.length; i += 1) {
    h = (h * 31 + label.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function getBrandMonogram(label: string): BrandMonogram {
  const normalized = label.trim().toLowerCase();
  if (!normalized) {
    return { initials: '??', bg: '#27272a', fg: '#e4e4e7' };
  }

  for (const rule of BRAND_RULES) {
    if (rule.patterns.some((p) => normalized.includes(p))) {
      return {
        initials: rule.initials,
        bg: rule.bg,
        fg: rule.fg,
        brandKey: rule.brandKey,
      };
    }
  }

  const palette = FALLBACK_PALETTE[hashLabel(normalized) % FALLBACK_PALETTE.length];
  return {
    initials: computeInitials(label),
    bg: palette.bg,
    fg: palette.fg,
  };
}
