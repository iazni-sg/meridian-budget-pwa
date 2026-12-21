import type {
  BudgetBucket,
  BudgetCategory,
  Transaction,
  TransactionType,
} from '../types/finance';
import {
  canonicalizeCategoryName,
  normalizeCategoryKey,
  STANDARD_CATEGORY_TAXONOMY,
} from './categoryTaxonomy';

export interface CategoryCatalogItem {
  category: string;
  bucket: BudgetBucket | 'Income';
  subcategories: readonly string[];
  keywords?: readonly string[];
}

export const SINGAPORE_CATEGORY_CATALOG: readonly CategoryCatalogItem[] = [
  // Needs (50%)
  {
    category: 'HDB / Rent',
    bucket: 'Needs',
    subcategories: [
      'HDB Mortgage / Loan',
      'Room Rental',
      'Whole Unit / Condo Rent',
      'MCST / Conservancy',
    ],
    keywords: ['HDB', 'RENT', 'LANDLORD', 'MORTGAGE', 'MCST'],
  },
  {
    category: 'Housing / Rent',
    bucket: 'Needs',
    subcategories: [
      'HDB Mortgage / Loan',
      'Room Rental',
      'Whole Unit / Condo Rent',
      'Home Maintenance',
    ],
  },
  {
    category: 'Groceries',
    bucket: 'Needs',
    subcategories: [
      'Supermarket (NTUC / Cold Storage)',
      'Wet Market & Produce',
      'Convenience (7-Eleven / Cheers)',
      'Pharmacy & Personal Care',
    ],
    keywords: ['FAIRPRICE', 'NTUC', 'GIANT', 'COLD STORAGE', 'SHENG SIONG', 'DONKI', '7-ELEVEN'],
  },
  {
    category: 'MRT & Transport',
    bucket: 'Needs',
    subcategories: [
      'Public Transit (SimplyGo)',
      'Ride-Hailing (Grab / Gojek / Tada)',
      'Fuel & ERP',
      'Parking',
      'Motorcycle',
    ],
    keywords: ['SIMPLYGO', 'BUS/MRT', 'TRANSIT', 'GRAB', 'GOJEK', 'TADA', 'SHELL', 'ESSO', 'PARKING', 'LTA', 'ERP'],
  },
  {
    category: 'Utilities & Telco',
    bucket: 'Needs',
    subcategories: [
      'SP Group Electricity & Water',
      'Mobile Plan (SIM-Only)',
      'Home Fibre Broadband',
      'Town Council S&CC',
    ],
    keywords: ['SP GROUP', 'SINGTEL', 'STARHUB', 'M1', 'SIMBA', 'GIGA', 'CIRCLES', 'TOWN COUNCIL'],
  },
  {
    category: 'Motorcycle Servicing & Repair',
    bucket: 'Needs',
    subcategories: [
      'Engine Oil & Scheduled Service',
      'Tyres, Chain & Brakes',
      'Road Tax & Inspection',
      'Riding Gear & Accessories',
    ],
    keywords: ['MOTOR', 'BIKE', 'SERVICING', 'TYRE', 'WORKSHOP', 'GLOVE'],
  },
  {
    category: 'Insurance & Protection',
    bucket: 'Needs',
    subcategories: [
      'Integrated Shield / Health',
      'Term Life / Critical Illness',
      'Motor Insurance',
      'Travel / Home Insurance',
    ],
    keywords: ['INCOME', 'PRUDENTIAL', 'AIA', 'GREAT EASTERN', 'SINGLIFE', 'INSURANCE'],
  },
  {
    category: 'Medical & Dental',
    bucket: 'Needs',
    subcategories: ['Polyclinic / GP', 'Dental', 'Specialist', 'Pharmacy / Medication'],
    keywords: ['POLYCLINIC', 'CLINIC', 'DENTAL', 'HOSPITAL', 'NUH', 'SGH'],
  },
  {
    category: 'Family & Parents',
    bucket: 'Needs',
    subcategories: ['Parents Allowance', 'Childcare & School', 'Household Supplies'],
  },
  {
    category: 'Taxes & CPF',
    bucket: 'Needs',
    subcategories: ['IRAS Income Tax', 'Property Tax', 'SRS / CPF Cash Top-Up'],
    keywords: ['IRAS', 'CPF', 'SRS'],
  },

  // Wants (30%)
  {
    category: 'Hawker & Dining',
    bucket: 'Wants',
    subcategories: [
      'Hawker Centre & Kopitiam',
      'Coffee & Cafe',
      'Restaurant & Casual Dining',
      'Food Delivery (GrabFood / Deliveroo)',
      'Drinks & Dessert',
    ],
    keywords: [
      'HAWKER',
      'KOPITIAM',
      'KOUFU',
      'STARBUCKS',
      'YA KUN',
      'TOAST BOX',
      'COFFEE',
      'GRABFOOD',
      'FOODPANDA',
      'DELIVEROO',
      'MCDONALD',
      'KFC',
      'RESTAURANT',
    ],
  },
  {
    category: 'Holiday Trips',
    bucket: 'Wants',
    subcategories: [
      'Flights & Airfare',
      'Hotels & Stays',
      'Overseas Dining & Attractions',
      'Local Transit & eSIM',
      'Trip Gear & Souvenirs',
    ],
    keywords: ['SCOOT', 'SINGAPORE AIR', 'AIRASIA', 'AGODA', 'BOOKING', 'AIRBNB', 'KLOOK', 'AIRALO'],
  },
  {
    category: 'Shopping & Lifestyle',
    bucket: 'Wants',
    subcategories: [
      'Online (Shopee / Lazada / Amazon)',
      'Apparel & Footwear',
      'Electronics & Gadgets',
      'Home & Living (IKEA / Daiso)',
      'Sports & Hobbies',
    ],
    keywords: ['SHOPEE', 'LAZADA', 'AMAZON', 'UNIQLO', 'IKEA', 'APPLE', 'DECATHLON', 'CHALLENGER'],
  },
  {
    category: 'Subscriptions',
    bucket: 'Wants',
    subcategories: [
      'Streaming (Netflix / Spotify / YouTube)',
      'Cloud Storage (iCloud / Google One)',
      'AI & Developer Tools',
      'Gym & Wellness',
    ],
    keywords: ['NETFLIX', 'SPOTIFY', 'YOUTUBE', 'ICLOUD', 'APPLE', 'GOOGLE ONE', 'OPENAI', 'DISNEY'],
  },
  {
    category: 'Education & Self-Dev',
    bucket: 'Wants',
    subcategories: ['Books & Journals', 'Online Courses', 'Workshops & Exams'],
    keywords: ['KINOKUNIYA', 'UDEMY', 'COURSERA'],
  },
  {
    category: 'Gifts & Donations',
    bucket: 'Wants',
    subcategories: ['Gifts & Ang Bao', 'Charity & Community Donations'],
  },

  // Savings (20%)
  {
    category: 'ETF Investing',
    bucket: 'Savings',
    subcategories: [
      'Index ETF DCA',
      'Individual Equities',
      'Brokerage Cash Funding',
      'Brokerage FX Conversion',
    ],
    keywords: ['IBKR', 'INTERACTIVE BROKERS', 'VOO', 'VWRA', 'CSPX', 'MOOMOO', 'SYFE', 'ENDOWUS'],
  },
  {
    category: 'Emergency Fund',
    bucket: 'Savings',
    subcategories: ['High-Yield Savings Lock', 'Singapore Savings Bonds / T-Bills', 'Fixed Deposit'],
    keywords: ['EMERGENCY', 'SSB', 'T-BILL', 'OCBC 360', 'UOB ONE'],
  },
  {
    category: 'General Savings',
    bucket: 'Savings',
    subcategories: ['Sinking Fund (Travel / Bike / Major)', 'CPF SA / OA Voluntary Top-Up', 'SRS Investing'],
  },

  // Income
  {
    category: 'Salary',
    bucket: 'Income',
    subcategories: ['Monthly Base Salary', '13th Month / AWS Bonus', 'Allowance / Overtime'],
    keywords: ['SALARY', 'PAYROLL', 'GIRO SALARY'],
  },
  {
    category: 'Bonus',
    bucket: 'Income',
    subcategories: ['Performance Bonus', 'AWS / Variable Bonus', 'Commission'],
    keywords: ['BONUS'],
  },
  {
    category: 'Bonus / Reimbursements',
    bucket: 'Income',
    subcategories: ['Work Expense Claim', 'Medical Reimbursement', 'Friend Split PayNow'],
    keywords: ['REIMB', 'CLAIM'],
  },
  {
    category: 'Interest & Rebates',
    bucket: 'Income',
    subcategories: ['Bank Bonus Interest', 'Credit Card Cashback', 'CDC / GSTV Payout'],
    keywords: ['INTEREST', 'CASHBACK', 'REBATE', 'GSTV', 'CDC'],
  },
  {
    category: 'Dividend',
    bucket: 'Income',
    subcategories: ['SGX Dividends', 'US / LSE ETF Dividends', 'T-Bill / Bond Coupon'],
    keywords: ['DIVIDEND', 'CDP'],
  },
  {
    category: 'Freelance',
    bucket: 'Income',
    subcategories: ['Consulting / Contract', 'Side Gig'],
  },
  {
    category: 'Other Income',
    bucket: 'Income',
    subcategories: ['Resale (Carousell)', 'Gift / Ang Bao Received', 'Tax / Deposit Refund'],
    keywords: ['CAROUSELL', 'REFUND'],
  },
];

export const INCOME_CATEGORY_NAMES: readonly string[] = SINGAPORE_CATEGORY_CATALOG.filter(
  (c) => c.bucket === 'Income',
).map((c) => c.category);

const SUBCATS_BY_CATEGORY = new Map<string, readonly string[]>(
  SINGAPORE_CATEGORY_CATALOG.map((item) => [
    item.category.trim().toLowerCase(),
    item.subcategories,
  ]),
);

export function getSubcategoriesForCategory(
  category: string,
  existingTxns?: readonly Transaction[],
): string[] {
  const key = normalizeCategoryKey(category);
  const canon = canonicalizeCategoryName(category);
  const canonSpec = canon
    ? STANDARD_CATEGORY_TAXONOMY.find((item) => item.category === canon)
    : undefined;
  const base = [
    ...(SUBCATS_BY_CATEGORY.get(key) ?? canonSpec?.subcategories ?? []),
  ];
  const seen = new Set(base.map((s) => s.toLowerCase()));

  if (existingTxns) {
    for (const t of existingTxns) {
      if (normalizeCategoryKey(t.category) !== key) continue;
      const sub = t.subcategory?.trim();
      if (sub && !seen.has(sub.toLowerCase())) {
        seen.add(sub.toLowerCase());
        base.push(sub);
      }
    }
  }
  return base;
}

export function getCategoriesForTransactionType(
  txnType: TransactionType,
  budgets: readonly BudgetCategory[],
): string[] {
  if (txnType === 'Income') {
    return [...INCOME_CATEGORY_NAMES];
  }
  const preferredBuckets: BudgetBucket[] =
    txnType === 'Savings' ? ['Savings'] : ['Needs', 'Wants'];
  const result: string[] = [];
  const seen = new Set<string>();

  for (const b of budgets) {
    if (!preferredBuckets.includes(b.bucket)) continue;
    const clean = b.category.trim();
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      result.push(clean);
    }
  }

  for (const item of STANDARD_CATEGORY_TAXONOMY) {
    if (item.bucket === 'Income') continue;
    if (!preferredBuckets.includes(item.bucket)) continue;
    if (!seen.has(item.category.toLowerCase())) {
      seen.add(item.category.toLowerCase());
      result.push(item.category);
    }
  }

  return result;
}

export function inferSubcategoryFromText(
  category: string,
  text: string,
): string {
  const catLower = (canonicalizeCategoryName(category) ?? category).trim().toLowerCase();
  const hay = text.toUpperCase();

  if (catLower === 'dining' || catLower === 'hawker & dining') {
    if (/GRABFOOD|FOODPANDA|DELIVEROO/.test(hay)) {
      return 'Food Delivery (GrabFood / Deliveroo)';
    }
    if (/STARBUCKS|YA KUN|TOAST BOX|COFFEE|CAFE|KOPI|BAKERY/.test(hay)) {
      return 'Coffee & Cafe';
    }
    if (/HAWKER|KOUFU|KOPITIAM|FOOD REPUBLIC|FOOD COURT|FOOD DYNASTY/.test(hay)) {
      return 'Hawker Centre & Kopitiam';
    }
    if (/RESTAURANT|BISTRO|SUSHI|RAMEN|STEAK|FEATHERBLADE|HOTPOT/.test(hay)) {
      return 'Restaurant & Casual Dining';
    }
    return '';
  }

  if (catLower === 'groceries') {
    if (/7-ELEVEN|CHEERS/.test(hay)) return 'Convenience (7-Eleven / Cheers)';
    if (/GUARDIAN|WATSONS|UNITY/.test(hay)) return 'Pharmacy & Personal Care';
    if (/FAIRPRICE|NTUC|GIANT|COLD STORAGE|SHENG SIONG|DON DON DONKI|REDMART/.test(hay)) {
      return 'Supermarket (NTUC / Cold Storage)';
    }
    return '';
  }

  if (catLower === 'transport' || catLower === 'mrt & transport') {
    if (/SIMPLYGO|BUS\/MRT|TRANSITLINK|EZ-LINK/.test(hay)) {
      return 'Public Transit (SimplyGo)';
    }
    if (/GRAB|GOJEK|TADA|COMFORTDELGRO/.test(hay)) {
      return 'Ride-Hailing (Grab / Gojek / Tada)';
    }
    if (/SHELL|ESSO|SPC|CALTEX|ERP|LTA/.test(hay)) return 'Fuel & ERP';
    if (/PARKING/.test(hay)) return 'Parking';
    if (/MOTOR|BIKE|WORKSHOP|SERVICING|TYRE/.test(hay)) return 'Vehicle / Bike Servicing';
    return '';
  }

  if (catLower === 'bills & utilities' || catLower === 'utilities & telco') {
    if (/SP GROUP/.test(hay)) return 'SP Group Electricity & Water';
    if (/TOWN COUNCIL/.test(hay)) return 'Town Council S&CC';
    if (/SINGTEL|STARHUB|M1|SIMBA|GIGA|CIRCLES/.test(hay)) {
      return 'Mobile Plan (SIM-Only)';
    }
    return '';
  }

  if (catLower === 'shopping' || catLower === 'shopping & lifestyle') {
    if (/SHOPEE|LAZADA|AMAZON|ALIEXPRESS/.test(hay)) {
      return 'Online (Shopee / Lazada / Amazon)';
    }
    if (/UNIQLO|ZARA|H&M|DECATHLON/.test(hay)) return 'Apparel & Footwear';
    if (/IKEA|DAISO/.test(hay)) return 'Home Goods (IKEA / Daiso)';
    if (/APPLE|CHALLENGER|COURTS/.test(hay)) return 'Electronics & Gadgets';
    return '';
  }

  if (catLower === 'subscriptions') {
    if (/ICLOUD|GOOGLE ONE|DROPBOX/.test(hay)) return 'Cloud Storage (iCloud / Google One)';
    if (/OPENAI|CHATGPT|GITHUB|CLAUDE/.test(hay)) return 'AI & Developer Tools';
    if (/NETFLIX|SPOTIFY|YOUTUBE|YUTUBE|DISNEY|PRIME/.test(hay)) {
      return 'Streaming (Netflix / Spotify / YouTube)';
    }
    return '';
  }

  if (catLower === 'investing' || catLower === 'etf investing') {
    if (/INTERACTIVE BROKERS|IBKR|MOOMOO|SAXO|SYFE|ENDOWUS|STASHAWAY/.test(hay)) {
      return 'Brokerage Cash Funding';
    }
    return 'Index ETF DCA';
  }

  if (catLower === 'salary') {
    if (/BONUS|AWS/.test(hay)) return '13th Month / AWS Bonus';
    return 'Monthly Base Salary';
  }

  return '';
}

export function isImportedTransaction(
  txn: Pick<Transaction, 'importSource' | 'externalRef' | 'note'>,
): boolean {
  const source = txn.importSource?.trim() ?? '';
  if (source.length > 0 && source.toLowerCase() !== 'manual') {
    return true;
  }
  const ref = txn.externalRef?.trim() ?? '';
  if (/^(uob|dbs|ocbc|citi|hsbc|scb|ibkr|csv|pdf):/i.test(ref)) {
    return true;
  }
  const note = txn.note?.trim() ?? '';
  if (note.startsWith('[IBKR]')) {
    return true;
  }
  return false;
}
