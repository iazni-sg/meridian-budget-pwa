import type {
  BudgetCategory,
  MerchantRule,
  TransactionEntryStatus,
  TransactionType,
} from '../types/finance';
import { resolveCategoryForBudgets } from './categoryTaxonomy';

export function createDefaultSingaporeMerchantRules(): MerchantRule[] {
  return [
    {
      id: 'rule-transfer-card',
      pattern: 'PAYMT THRU E-BANK|MBK-UOB CARDS|CREDIT CARD|CARD PAYMENT|BILL PAYMENT.*CARD',
      category: 'Credit Card Payment',
      type: 'Expense',
      entryStatus: 'Transfer',
      active: true,
    },
    {
      id: 'rule-transfer-broker',
      pattern: 'INTERACTIVE BROKERS|IBKR|MOOMOO|SYFE|ENDOWUS|STASHAWAY|SAXO|TIGERS',
      category: 'Investing',
      type: 'Savings',
      entryStatus: 'Cleared',
      active: true,
    },
    {
      id: 'rule-transfer-self',
      pattern: 'FUNDS TRF - FAST|OWN ACCOUNT|TRANSFER TO SELF|OWN TRF',
      category: 'Internal Transfer',
      type: 'Expense',
      entryStatus: 'Transfer',
      active: true,
    },
    {
      id: 'rule-income-salary',
      pattern: 'SALA SALARY|SALARY PAYMENT|PAYROLL|BONUS PAYOUT',
      category: 'Salary',
      type: 'Income',
      entryStatus: 'Cleared',
      active: true,
    },
    {
      id: 'rule-income-interest',
      pattern: 'INTEREST CREDIT|ONE BONUS INTEREST|BONUS INTEREST|CASH REBATE|CASHBACK|ONE ACCOUNT INTEREST',
      category: 'Dividends & Interest',
      type: 'Income',
      entryStatus: 'Cleared',
      active: true,
    },
    {
      id: 'rule-needs-groceries',
      pattern: 'FAIRPRICE|NTUC|GIANT|COLD STORAGE|SHENG SIONG|DON DON DONKI|REDMART|GUARDIAN|WATSONS|PRIME SUPERMARKET|MEIDI-YA|7-ELEVEN',
      category: 'Groceries',
      type: 'Expense',
      entryStatus: 'Cleared',
      active: true,
    },
    {
      id: 'rule-needs-transport',
      pattern: 'BUS/MRT|TRANSITLINK|SIMPLYGO|NETS FLASHPAY|PARKING.SG|SHELL|ESSO|SPC|CALTEX|GRAB*|GOJEK|TADA|COMFORTDELGRO|LTA|ERP',
      category: 'Transport',
      type: 'Expense',
      entryStatus: 'Cleared',
      active: true,
    },
    {
      id: 'rule-needs-utilities',
      pattern: 'SP GROUP|SINGTEL|STARHUB|M1|SIMBA|MYREPUBLIC|GIGA|CIRCLES.LIFE|TOWN COUNCIL|HDB|POLYCLINIC|CLINIC',
      category: 'Bills & Utilities',
      type: 'Expense',
      entryStatus: 'Cleared',
      active: true,
    },
    {
      id: 'rule-needs-moto',
      pattern: 'BIKEBOYZ|MOTOR|BIKE|WORKSHOP|SERVICING|TYRE|AUTOWASH',
      category: 'Transport',
      type: 'Expense',
      entryStatus: 'Cleared',
      active: true,
    },
    {
      id: 'rule-wants-dining',
      pattern: 'MCDONALD|BURGERKING|BURGER KING|KFC|KOUFU|KOPITIAM|FOOD REPUBLIC|YA KUN|TOAST BOX|STARBUCKS|COFFEE|HAWKER|EATING|GRABFOOD|FOODPANDA|DELIVEROO|CAFE|BAKERY|BAECKEREI|RESTAURANT|SUSHI|RAMEN|BISTRO|DRINKS|FEATHERBLADE|WHOLLY GREENS|PIZZA HUT|FOOD DYNASTY',
      category: 'Dining',
      type: 'Expense',
      entryStatus: 'Cleared',
      active: true,
    },
    {
      id: 'rule-wants-shopping',
      pattern: 'SHOPEE|LAZADA|ALIEXPRESS|AMAZON|UNIQLO|DECATHLON|IKEA|APPLE.COM|CHALLENGER|COURTS|FUTURE RETAIL|OLIVE YOUNG|DAISO|KYOBO',
      category: 'Shopping',
      type: 'Expense',
      entryStatus: 'Cleared',
      active: true,
    },
    {
      id: 'rule-wants-subscriptions',
      pattern: 'NETFLIX|SPOTIFY|YOUTUBE|YUTUBE|ICLOUD|GOOGLE ONE|OPENAI|CHATGPT|DISNEY|PRIME VIDEO|ADOBE',
      category: 'Subscriptions',
      type: 'Expense',
      entryStatus: 'Cleared',
      active: true,
    },
    {
      id: 'rule-wants-holiday',
      pattern: 'AIRBNB|KLOOK|AGODA|BOOKING.COM|SINGAPORE AIR|SCOOT|JETSTAR|AIRASIA|TRIP.COM|HOTEL|INCHEON',
      category: 'Travel',
      type: 'Expense',
      entryStatus: 'Cleared',
      active: true,
    },
  ];
}

/**
 * Strips sensitive PII from raw bank/card transaction descriptions:
 * - 12-19 digit card numbers or masked card numbers
 * - SG bank account patterns (e.g. 123-456-789-0)
 * - Long PIB / bank ref codes when redundant
 * - Collapses extra whitespace
 */
export function scrubBankDescriptionPii(
  raw: string,
  extraMaskTokens?: string[],
): string {
  let out = raw;
  // Remove embedded cardholder / address headers if accidentally captured
  out = out.replace(/Ref\s*No\.?\s*:?\s*[A-Za-z0-9-]+/gi, '');
  // Remove card numbers with hyphens or spaces (12-19 digits)
  out = out.replace(/\b(?:\d[ -]?){12,19}\b/g, '••••');
  // Mask xxxxxx1234 style tokens
  out = out.replace(/\bx{4,}\d{3,6}\b/gi, '••••');
  // Mask UOB/SG bank account formats like 123-456-789-0
  out = out.replace(/\b\d{3}-\d{3,6}-\d{3}-\d\b/g, '••••');
  // Strip verbose PIB internet banking reference strings like PIB2611062511791230
  out = out.replace(/\bPIB\d{10,20}\b/gi, '');
  // Strip reference codes on inward TT lines (e.g. 1IR611029645C01 0016OI9354865)
  out = out.replace(/\b[0-9]{1,4}[A-Z]{1,3}[A-Z0-9]{8,}\b/g, '');

  if (extraMaskTokens && extraMaskTokens.length > 0) {
    const sorted = extraMaskTokens
      .map((t) => t.trim())
      .filter((t) => t.length >= 4)
      .sort((a, b) => b.length - a.length);
    for (const token of sorted) {
      const targetLower = token.toLowerCase();
      let result = '';
      let cursor = 0;
      const lowerOut = out.toLowerCase();
      let found = lowerOut.indexOf(targetLower, cursor);
      if (found !== -1) {
        while (found !== -1) {
          result += out.slice(cursor, found) + '[Self]';
          cursor = found + token.length;
          found = lowerOut.indexOf(targetLower, cursor);
        }
        out = result + out.slice(cursor);
      }
    }
    // Collapse consecutive [Self] markers cleanly (e.g. "1/[Self] [Self]")
    out = out.replace(/(?:\b1\/)?(?:\[Self\]\s*)+/g, '[Self] ');
  }

  // Collapse whitespace
  return out.replace(/\s+/g, ' ').trim();
}

function patternMatchesToken(upperDesc: string, rawToken: string): boolean {
  const token = rawToken.trim().toUpperCase();
  if (!token) return false;
  // Safe literal wildcard support without dynamic RegExp compilation (ReDoS-free)
  if (token.includes('.*')) {
    const parts = token.split('.*').filter(Boolean);
    let cursor = 0;
    for (const part of parts) {
      const idx = upperDesc.indexOf(part, cursor);
      if (idx === -1) return false;
      cursor = idx + part.length;
    }
    return true;
  }
  return upperDesc.includes(token);
}

export function classifyBankTransaction(
  description: string,
  direction: 'debit' | 'credit',
  rules: MerchantRule[],
  budgets: BudgetCategory[],
): {
  type: TransactionType;
  category: string;
  entryStatus: TransactionEntryStatus;
  matchedRuleId?: string;
} {
  const upperDesc = description.toUpperCase();

  for (const rule of rules) {
    if (!rule.active) continue;
    const tokens = rule.pattern.split('|');
    if (tokens.some((tok) => patternMatchesToken(upperDesc, tok))) {
      const resolvedCategory =
        rule.entryStatus !== 'Transfer' && rule.type !== 'Income'
          ? resolveCategoryForBudgets(rule.category, budgets, rule.type)
          : rule.category;
      return {
        type: rule.type,
        category: resolvedCategory,
        entryStatus: rule.entryStatus ?? 'Cleared',
        matchedRuleId: rule.id,
      };
    }
  }

  if (direction === 'credit') {
    // PayNow / GIRO credits default to Income unless caught by a transfer rule above;
    // card refunds keep Refunds & Cashback unless explicitly PayNow/Transfer
    return {
      type: 'Income',
      category: 'Other Income',
      entryStatus: 'Cleared',
    };
  }

  const fallbackExpenseCategory = resolveCategoryForBudgets(
    'Shopping',
    budgets,
    'Expense',
  );

  return {
    type: 'Expense',
    category: fallbackExpenseCategory,
    entryStatus: 'Cleared',
  };
}

/**
 * Guess a Quick-Add transaction category from merchant rules and budget
 * categories (budget-first aliases), returning undefined when the guess would
 * conflict with the requested transaction type.
 */
export function guessQuickAddCategory(
  merchantText: string,
  txnType: TransactionType,
  rules: MerchantRule[],
  budgets: BudgetCategory[],
): string | undefined {
  const text = merchantText.trim();
  if (!text) return undefined;
  const classified = classifyBankTransaction(
    text,
    txnType === 'Income' ? 'credit' : 'debit',
    rules,
    budgets,
  );
  if (classified.type !== txnType || classified.entryStatus === 'Transfer') {
    return undefined;
  }
  return classified.category;
}
