import type { AppDataState } from '../types/finance';

export interface StarterDemoSummary {
  txnIds: string[];
  recurringIds: string[];
  accountIds: string[];
  investmentTxnIds: string[];
  hasAny: boolean;
  hasRealUserTransactions: boolean;
  hasRealUserInvestments: boolean;
}

export interface TemplateCleanupSelection {
  removeTransactions: boolean;
  removeRecurring: boolean;
  removeAccounts: boolean;
  removeInvestments: boolean;
}

const STARTER_TXN_RE = /^txn-(?:dec|nov)-\d{2}$/i;
const STARTER_RECURRING_IDS = new Set([
  'rec-hdb',
  'rec-circles',
  'rec-icloud',
  'rec-moto-ins',
  'rec-voo',
  'rec-salary',
]);
const STARTER_ACCOUNT_IDS = new Set(['acc-dbs', 'acc-ocbc', 'acc-citi']);
const STARTER_INV_IDS = new Set([
  'inv-01',
  'inv-02',
  'inv-03',
  'inv-04',
  'inv-05',
  'inv-06',
]);

export function detectStarterDemoItems(data: AppDataState): StarterDemoSummary {
  const txnIds: string[] = [];
  let hasRealUserTransactions = false;
  for (const t of data.transactions) {
    if (STARTER_TXN_RE.test(t.id)) {
      txnIds.push(t.id);
    } else {
      hasRealUserTransactions = true;
    }
  }

  const recurringIds: string[] = [];
  for (const r of data.recurring) {
    if (STARTER_RECURRING_IDS.has(r.id)) {
      recurringIds.push(r.id);
    }
  }

  const accountIds: string[] = [];
  for (const a of data.accounts) {
    if (STARTER_ACCOUNT_IDS.has(a.id)) {
      accountIds.push(a.id);
    }
  }

  const investmentTxnIds: string[] = [];
  let hasRealUserInvestments = false;
  for (const inv of data.investmentTxns) {
    if (STARTER_INV_IDS.has(inv.id)) {
      investmentTxnIds.push(inv.id);
    } else {
      hasRealUserInvestments = true;
    }
  }

  return {
    txnIds,
    recurringIds,
    accountIds,
    investmentTxnIds,
    hasAny:
      txnIds.length > 0 ||
      recurringIds.length > 0 ||
      accountIds.length > 0 ||
      investmentTxnIds.length > 0,
    hasRealUserTransactions,
    hasRealUserInvestments,
  };
}
