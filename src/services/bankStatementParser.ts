import { sanitizeCsvField } from '../security/sanitize';
import { validateISODate } from '../security/validation';
import type {
  AccountItem,
  AccountKind,
  BankAccountBalanceProposal,
  BankBalanceCheck,
  BankInstitution,
  BudgetCategory,
  MerchantRule,
  ParsedBankRow,
  ParsedBankStatement,
  Transaction,
  TransactionEntryStatus,
  TransactionType,
} from '../types/finance';
import { inferSubcategoryFromText } from './categoryCatalog';
import { parseCsvRows } from './ibkrParser';
import { classifyBankTransaction, scrubBankDescriptionPii } from './merchantRules';
import type { PdfPageItems } from './pdfTextExtractor';

const MONTH_ABBR_TO_NUM: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

export interface ParseBankOptions {
  rules: MerchantRule[];
  budgets: BudgetCategory[];
  existingTxns: Transaction[];
  overrideYearMonth?: string; // YYYY-MM for yearless CSVs
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toIsoDate(year: number, month: number, day: number): string {
  const iso = `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
  if (validateISODate(iso)) return iso;
  // Clamp invalid leap day (e.g. 29 Feb on non-leap rollover)
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(Math.min(day, lastDay))}`;
}

export function parseMoneyToken(
  raw: string,
): { value: number; isCr: boolean } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let isCr = false;
  let cleaned = trimmed;

  const parenMatch = /^\(([^)]+)\)$/.exec(cleaned);
  if (parenMatch) {
    isCr = true;
    cleaned = parenMatch[1].trim();
  }

  const crMatch = /^(.+?)\s+CR$/i.exec(cleaned);
  if (crMatch) {
    isCr = true;
    cleaned = crMatch[1].trim();
  }

  cleaned = cleaned
    .replace(/^(?:SGD|S\$|\$|MYR|USD|EUR|GBP|HKD|JPY|KRW)\s*/i, '')
    .replace(/,/g, '')
    .trim();

  if (cleaned.startsWith('-')) {
    isCr = true;
    cleaned = cleaned.slice(1).trim();
  }

  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) {
    return null;
  }
  const value = Number(cleaned);
  return Number.isFinite(value) ? { value, isCr } : null;
}

function parseFullEnglishDate(raw: string): string | null {
  const match = /\b(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})\b/.exec(raw.trim());
  if (!match) return null;
  const day = Number(match[1]);
  const month = MONTH_ABBR_TO_NUM[match[2].toLowerCase()];
  const year = Number(match[3]);
  if (!month || day < 1 || day > 31 || year < 1990) return null;
  return toIsoDate(year, month, day);
}

function parseSlashDate(raw: string): string | null {
  const match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(raw.trim());
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return toIsoDate(year, month, day);
}

function parseDayMonthToken(raw: string): { day: number; month: number } | null {
  const dmy = /^(\d{1,2})\s+([A-Za-z]{3,9})\b/.exec(raw.trim());
  if (dmy) {
    const day = Number(dmy[1]);
    const month = MONTH_ABBR_TO_NUM[dmy[2].toLowerCase()];
    if (month && day >= 1 && day <= 31) {
      return { day, month };
    }
  }
  const slash = /^(\d{1,2})\/(\d{1,2})$/.exec(raw.trim());
  if (slash) {
    const day = Number(slash[1]);
    const month = Number(slash[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { day, month };
    }
  }
  return null;
}

function resolveDateInStatementWindow(
  day: number,
  month: number,
  endDateIso: string,
  startDateIso?: string,
): string {
  const endYear = Number(endDateIso.slice(0, 4));
  const endMonth = Number(endDateIso.slice(5, 7));

  if (startDateIso) {
    const startYear = Number(startDateIso.slice(0, 4));
    if (startYear !== endYear) {
      const candidateStart = toIsoDate(startYear, month, day);
      if (candidateStart >= startDateIso && candidateStart <= endDateIso) {
        return candidateStart;
      }
      return toIsoDate(endYear, month, day);
    }
    return toIsoDate(endYear, month, day);
  }

  // Handle Dec transactions billed on a January statement
  const resolvedYear = month > endMonth ? endYear - 1 : endYear;
  return toIsoDate(resolvedYear, month, day);
}

function inferYearMonthFromFileName(fileName: string): string | null {
  // Pattern 1: "preferred-visa-...-12th-november-2026.csv"
  const monthWordMatch = new RegExp(
    `\\b(${Object.keys(MONTH_ABBR_TO_NUM).join('|')})[-_\\s]+(\\d{4})\\b`,
    'i',
  ).exec(fileName);
  if (monthWordMatch) {
    const m = MONTH_ABBR_TO_NUM[monthWordMatch[1].toLowerCase()];
    const y = Number(monthWordMatch[2]);
    if (m && y >= 1990 && y <= 2100) {
      return `${String(y).padStart(4, '0')}-${pad2(m)}`;
    }
  }

  // Pattern 2: "202611" or "2026-11"
  const compactYm = /(?:^|[^0-9])(20\d{2})[-_]?([01]\d)(?:$|[^0-9])/.exec(fileName);
  if (compactYm) {
    const y = Number(compactYm[1]);
    const m = Number(compactYm[2]);
    if (m >= 1 && m <= 12) {
      return `${String(y).padStart(4, '0')}-${pad2(m)}`;
    }
  }

  return null;
}

function normalizeUobCardName(rawCard: string): string {
  // Check-MCC CSV sometimes bleeds card statement totals like "PREFERRED VISA 1,282.81   50.00"
  const strippedTotals = rawCard
    .replace(/\s+\d[\d,]*\.\d{2}(?:\s+\d[\d,]*\.\d{2})*\s*$/g, '')
    .replace(/\b(?:\d[ -]?){12,19}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!strippedTotals) return 'UOB Credit Card';
  const upper = strippedTotals.toUpperCase();
  if (upper.includes('PREFERRED PLATINUM')) return 'UOB Preferred Platinum Visa';
  if (upper.includes('PREFERRED VISA')) return 'UOB Preferred Visa';
  if (upper.includes('ONE CARD')) return 'UOB One Card';
  if (upper.includes('PRIVI')) return 'UOB PRVI Miles Card';
  if (upper.includes('LADY')) return "UOB Lady's Card";
  if (upper.includes('EVOL')) return 'UOB EVOL Card';

  const titled = strippedTotals
    .toLowerCase()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase());
  return titled.startsWith('Uob ') ? `UOB ${titled.slice(4)}` : `UOB ${titled}`;
}

function buildTxnContentKey(
  date: string,
  type: TransactionType,
  amountSgd: number,
  description: string,
): string {
  const normDesc = description
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 32);
  return `${date}|${type}|${amountSgd.toFixed(2)}|${normDesc}`;
}

function buildExistingLookup(existingTxns: Transaction[]): {
  existingRefs: Set<string>;
  existingFingerprints: Set<string>;
} {
  const existingRefs = new Set<string>();
  const existingFingerprints = new Set<string>();

  for (const txn of existingTxns) {
    if (txn.externalRef && txn.externalRef.trim()) {
      existingRefs.add(txn.externalRef.trim().toLowerCase());
    }
    existingFingerprints.add(
      buildTxnContentKey(txn.date, txn.type, txn.amountSgd, txn.note),
    );
  }
  return { existingRefs, existingFingerprints };
}

function extractStatementHolderTokens(pages: PdfPageItems[]): string[] {
  const firstPage = pages[0];
  if (!firstPage) return [];

  const tokens = new Set<string>();
  const stopWords = new Set([
    'CONTACT',
    'STATEMENT',
    'ACCOUNT',
    'SINGAPORE',
    'UNITED',
    'OVERSEAS',
    'BANK',
    'LIMITED',
    'CALL',
    'WITHIN',
    'OUTSIDE',
    'EMAIL',
    'SUMMARY',
    'CREDIT',
    'PAYMENT',
    'MINIMUM',
    'DATE',
    'LIMIT',
    'PAGE',
    'PREFERRED',
    'PLATINUM',
    'VISA',
    'CARD',
    'ROAD',
    'STREET',
    'AVENUE',
    'DRIVE',
    'RISE',
    'CLOSE',
    'CRESCENT',
    'WALK',
    'LANE',
    'NORTH',
    'SOUTH',
    'EAST',
    'WEST',
  ]);

  const addNamePhrase = (phrase: string) => {
    const bare = phrase
      .replace(/^(MR|MS|MRS|MDM|DR|MISS)\s+/i, '')
      .replace(/[,]+/g, ' ')
      .trim();
    if (bare.length >= 4 && !/\d/.test(bare)) {
      tokens.add(bare);
    }
    for (const word of bare.split(/\s+/)) {
      const clean = word.replace(/[^A-Za-z]/g, '');
      if (clean.length >= 4 && !stopWords.has(clean.toUpperCase())) {
        tokens.add(clean);
      }
    }
  };

  const leftLines = firstPage.lines.map((line) =>
    line.items
      .filter((it) => it.x < 210)
      .map((it) => it.str)
      .join(' ')
      .trim(),
  );

  for (let i = 0; i < firstPage.lines.length; i += 1) {
    const leftText = leftLines[i];
    if (!leftText) continue;

    if (/^(MR|MS|MRS|MDM|DR|MISS)\s+[A-Z]/i.test(leftText)) {
      addNamePhrase(leftText);
    }

    // Bank statements list recipient name 1-2 lines above "SINGAPORE 123456" without honorific
    if (/^SINGAPORE\s+\d{5,6}$/i.test(leftText)) {
      for (const offset of [1, 2, 3]) {
        const prev = leftLines[i - offset];
        if (!prev) continue;
        // Skip street lines containing house/unit numbers
        if (/^\d|^\bBLK\b/i.test(prev)) continue;
        if (/\bCONTACT US\b|\bPAGE\b/i.test(prev)) break;
        addNamePhrase(prev);
      }
    }

    // Masked card number line often appends Cardholder Name at the end
    const cardHolderLine = /^\d{4}[-\s*xX]+\d{4}\s+([A-Za-z][A-Za-z\s'.-]{3,})$/.exec(
      firstPage.lines[i].text.trim(),
    );
    if (cardHolderLine) {
      addNamePhrase(cardHolderLine[1]);
    }
  }

  return Array.from(tokens);
}

function finalizeBankRow(
  raw: {
    index: number;
    date: string;
    postDate?: string;
    rawDescription: string;
    amountSgd: number;
    direction: 'debit' | 'credit';
    accountName: string;
    importSource: string;
    bankRef?: string;
    foreignCurrencyNote?: string;
    extraMaskTokens?: string[];
  },
  options: ParseBankOptions,
  lookup: { existingRefs: Set<string>; existingFingerprints: Set<string> },
  seenBatchKeys: Set<string>,
): ParsedBankRow {
  const cleanDesc =
    scrubBankDescriptionPii(raw.rawDescription, raw.extraMaskTokens) ||
    'Bank Transaction';
  const classification = classifyBankTransaction(
    cleanDesc,
    raw.direction,
    options.rules,
    options.budgets,
  );

  let finalType: TransactionType = classification.type;
  let finalCategory = classification.category;
  let finalStatus: TransactionEntryStatus = classification.entryStatus;

  // Guard: a credit without a rule (e.g. credit card merchant refund) should never be misclassified as Expense
  if (raw.direction === 'credit' && !classification.matchedRuleId) {
    finalType = 'Income';
    finalCategory = raw.importSource.includes('CC') || raw.importSource.includes('CSV')
      ? 'Refunds & Cashback'
      : 'Other Income';
    finalStatus = 'Cleared';
  }

  const externalRef =
    raw.bankRef && raw.bankRef.trim()
      ? raw.bankRef.trim()
      : `${raw.importSource.toLowerCase()}-${fnv1aHex(
          `${raw.accountName}|${raw.date}|${raw.direction}|${raw.amountSgd.toFixed(2)}|${cleanDesc}|${raw.postDate ?? ''}`,
        )}`;

  const fp = buildTxnContentKey(raw.date, finalType, raw.amountSgd, cleanDesc);
  const dupSeedKey = `${externalRef.toLowerCase()}`;

  const isDuplicate =
    lookup.existingRefs.has(dupSeedKey) ||
    lookup.existingFingerprints.has(fp) ||
    seenBatchKeys.has(dupSeedKey);

  seenBatchKeys.add(dupSeedKey);

  return {
    tempId: `bank-row-${raw.index}-${fnv1aHex(`${externalRef}-${raw.index}`)}`,
    date: raw.date,
    postDate: raw.postDate,
    description: cleanDesc,
    amountSgd: Number(raw.amountSgd.toFixed(2)),
    direction: raw.direction,
    type: finalType,
    category: finalCategory,
    subcategory: inferSubcategoryFromText(finalCategory, cleanDesc) || undefined,
    entryStatus: finalStatus,
    accountName: raw.accountName,
    importSource: raw.importSource,
    externalRef,
    foreignCurrencyNote: raw.foreignCurrencyNote,
    matchedRuleId: classification.matchedRuleId,
    isDuplicate,
    included: !isDuplicate,
  };
}

function isUobBoilerplateLine(text: string): boolean {
  const upper = text.toUpperCase();
  return (
    !text.trim() ||
    upper.startsWith('PLEASE NOTE THAT YOU ARE BOUND') ||
    upper.startsWith('IF YOU DO NOT NOTIFY') ||
    upper.startsWith('UNITED OVERSEAS BANK') ||
    upper.startsWith('PAGE ') ||
    upper.startsWith('----') ||
    upper.startsWith('SGD ') ||
    upper === 'SGD' ||
    upper.startsWith('CURRENCY ') ||
    upper.includes('(CONTINUED)')
  );
}

/**
 * Clean-room parser for UOB Singapore Bank Account (One Account / CASA) PDFs.
 * Reads X/Y geometry directly and verifies debits/credits using running balance deltas.
 */
function parseUobBankAccountPdf(
  pages: PdfPageItems[],
  fileName: string,
  options: ParseBankOptions,
): ParsedBankStatement {
  const fullText = pages
    .map((p) => p.lines.map((l) => l.text).join('\n'))
    .join('\n');

  let startDate: string | undefined;
  let endDate: string | undefined;
  let periodLabel = 'Unknown Period';

  const periodMatch =
    /Period:\s*(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})\s+to\s+(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/i.exec(
      fullText,
    );
  if (periodMatch) {
    startDate = parseFullEnglishDate(periodMatch[1]) ?? undefined;
    endDate = parseFullEnglishDate(periodMatch[2]) ?? undefined;
    periodLabel = `${periodMatch[1]} to ${periodMatch[2]}`;
  }

  if (!endDate) {
    const asAtMatch = /as at\s+(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/i.exec(fullText);
    if (asAtMatch) {
      endDate = parseFullEnglishDate(asAtMatch[1]) ?? undefined;
    }
  }
  const fallbackEnd =
    endDate ?? `${new Date().getFullYear()}-${pad2(new Date().getMonth() + 1)}-28`;

  let accountName = 'UOB One Account';
  if (/Uniplus Account/i.test(fullText)) accountName = 'UOB Uniplus Account';
  else if (/Stash Account/i.test(fullText)) accountName = 'UOB Stash Account';
  else if (/KrisFlyer UOB Account/i.test(fullText)) accountName = 'KrisFlyer UOB Account';
  else if (/Wealth Account/i.test(fullText)) accountName = 'UOB Wealth Account';

  let openingBalance: number | undefined;
  let closingBalance: number | undefined;
  let expectedTotalWithdrawals: number | undefined;
  let expectedTotalDeposits: number | undefined;

  interface DraftBankTxn {
    date: string;
    descParts: string[];
    amount: number;
    colGuess: 'debit' | 'credit';
    runningBalance?: number;
  }

  const drafts: DraftBankTxn[] = [];
  let inDetails = false;
  let finishedDetails = false;
  let colWithdrawMid = 400; // threshold separating Withdrawals (<) from Deposits (>=)
  let colBalanceMin = 490; // threshold for Balance column
  let descMaxX = 300;
  let current: DraftBankTxn | null = null;

  const flushCurrent = () => {
    if (current) {
      drafts.push(current);
      current = null;
    }
  };

  for (const page of pages) {
    if (finishedDetails) break;
    for (const line of page.lines) {
      const text = line.text.trim();
      if (!text) continue;

      if (/^Account Transaction Details$/i.test(text)) {
        inDetails = true;
        continue;
      }

      if (!inDetails) continue;

      if (/End of Transaction Details/i.test(text)) {
        flushCurrent();
        finishedDetails = true;
        break;
      }

      if (isUobBoilerplateLine(text) || /^Deposit Insurance/i.test(text)) {
        continue;
      }

      // Column header row: Date | Description | Withdrawals | Deposits | Balance
      const withdrawHdr = line.items.find((it) => /^Withdrawals$/i.test(it.str));
      const depositHdr = line.items.find((it) => /^Deposits$/i.test(it.str));
      const balanceHdr = line.items.find((it) => /^Balance$/i.test(it.str));
      if (withdrawHdr && depositHdr && balanceHdr) {
        descMaxX = Math.max(250, withdrawHdr.x - 25);
        colWithdrawMid = (withdrawHdr.x + depositHdr.x) / 2 + 12;
        colBalanceMin = (depositHdr.x + balanceHdr.x) / 2 + 15;
        continue;
      }

      // Skip repeated account header line like "One Account 111-222-333-4 (continued)"
      if (
        line.items[0] &&
        line.items[0].x < 80 &&
        !/^\d{1,2}\s+[A-Za-z]{3}\b/.test(line.items[0].str) &&
        /\bAccount\b/i.test(text)
      ) {
        continue;
      }

      // Summary Total row at end of transaction details
      if (/^Total\b/i.test(line.items.find((it) => it.x >= 95 && it.x < descMaxX)?.str ?? '')) {
        flushCurrent();
        for (const it of line.items) {
          const parsed = parseMoneyToken(it.str);
          if (!parsed) continue;
          if (it.x >= colBalanceMin) {
            closingBalance = parsed.value;
          } else if (it.x >= colWithdrawMid) {
            expectedTotalDeposits = parsed.value;
          } else if (it.x >= descMaxX) {
            expectedTotalWithdrawals = parsed.value;
          }
        }
        continue;
      }

      // BALANCE B/F row
      if (text.toUpperCase().includes('BALANCE B/F')) {
        for (let i = line.items.length - 1; i >= 0; i -= 1) {
          const parsed = parseMoneyToken(line.items[i].str);
          if (parsed) {
            openingBalance = parsed.isCr ? -parsed.value : parsed.value;
            break;
          }
        }
        continue;
      }

      // Detect transaction start row via DD MMM in left date column (x < 95)
      const leftItem = line.items[0];
      const dateToken =
        leftItem && leftItem.x < 95 ? parseDayMonthToken(leftItem.str) : null;

      if (dateToken) {
        flushCurrent();
        const isoDate = resolveDateInStatementWindow(
          dateToken.day,
          dateToken.month,
          fallbackEnd,
          startDate,
        );
        const descItems: string[] = [];
        let txAmount: number | null = null;
        let colGuess: 'debit' | 'credit' = 'debit';
        let runningBalance: number | undefined;

        for (const it of line.items.slice(1)) {
          if (it.x >= colBalanceMin) {
            const pBal = parseMoneyToken(it.str);
            if (pBal) {
              runningBalance = pBal.value;
              continue;
            }
          }
          if (it.x >= descMaxX && it.x < colBalanceMin) {
            const pAmt = parseMoneyToken(it.str);
            if (pAmt && txAmount === null) {
              txAmount = pAmt.value;
              colGuess = it.x >= colWithdrawMid ? 'credit' : 'debit';
              continue;
            }
          }
          if (it.x < descMaxX) {
            descItems.push(it.str);
          }
        }

        if (txAmount !== null) {
          current = {
            date: isoDate,
            descParts: descItems,
            amount: txAmount,
            colGuess,
            runningBalance,
          };
        }
        continue;
      }

      // Continuation description line belonging to active transaction
      if (current) {
        const contParts = line.items
          .filter((it) => it.x >= 95 && it.x < descMaxX)
          .map((it) => it.str);
        if (contParts.length > 0) {
          current.descParts.push(contParts.join(' '));
        }
      }
    }
  }
  flushCurrent();

  // Cross-verify debit vs credit with running balances
  const holderTokens = extractStatementHolderTokens(pages);
  let prevBal = openingBalance;
  const lookup = buildExistingLookup(options.existingTxns);
  const seenBatchKeys = new Set<string>();
  const rows: ParsedBankRow[] = [];
  let totalDebits = 0;
  let totalCredits = 0;

  drafts.forEach((d, idx) => {
    let direction: 'debit' | 'credit' = d.colGuess;
    if (prevBal !== undefined && d.runningBalance !== undefined) {
      const errIfDebit = Math.abs(prevBal - d.amount - d.runningBalance);
      const errIfCredit = Math.abs(prevBal + d.amount - d.runningBalance);
      if (errIfDebit <= 0.02 && errIfCredit > 0.05) {
        direction = 'debit';
      } else if (errIfCredit <= 0.02 && errIfDebit > 0.05) {
        direction = 'credit';
      }
    }
    if (d.runningBalance !== undefined) {
      prevBal = d.runningBalance;
    }

    if (direction === 'debit') totalDebits += d.amount;
    else totalCredits += d.amount;

    const rawDesc = d.descParts.join(' ');
    const row = finalizeBankRow(
      {
        index: idx,
        date: d.date,
        rawDescription: rawDesc,
        amountSgd: d.amount,
        direction,
        accountName,
        importSource: 'UOB-Bank-PDF',
        extraMaskTokens: holderTokens,
      },
      options,
      lookup,
      seenBatchKeys,
    );
    rows.push(row);
  });

  if (closingBalance === undefined && drafts.length > 0) {
    closingBalance = drafts[drafts.length - 1].runningBalance;
  }

  let balanceCheck: BankBalanceCheck;
  if (openingBalance !== undefined && closingBalance !== undefined) {
    const expectedDelta = Number((closingBalance - openingBalance).toFixed(2));
    const computedDelta = Number((totalCredits - totalDebits).toFixed(2));
    const discrepancy = Number(Math.abs(expectedDelta - computedDelta).toFixed(2));
    const balanced = discrepancy <= 0.02;
    balanceCheck = {
      checked: true,
      balanced,
      expectedDeltaSgd: expectedDelta,
      computedDeltaSgd: computedDelta,
      discrepancySgd: discrepancy,
      note: balanced
        ? `Opening (${openingBalance.toFixed(2)}) + Deposits (${totalCredits.toFixed(2)}) - Withdrawals (${totalDebits.toFixed(2)}) matches Closing (${closingBalance.toFixed(2)}).`
        : `Reconciliation diff of S$${discrepancy.toFixed(2)} vs Closing (${closingBalance.toFixed(2)}). Review extracted rows before confirming.`,
    };
  } else {
    balanceCheck = {
      checked: false,
      balanced: rows.length > 0,
      discrepancySgd: 0,
      note: 'Opening or closing balance not found on statement.',
    };
  }

  const warnings: string[] = [];
  if (
    expectedTotalWithdrawals !== undefined &&
    Math.abs(expectedTotalWithdrawals - totalDebits) > 0.05
  ) {
    warnings.push(
      `Extracted withdrawals (S$${totalDebits.toFixed(2)}) differ from statement Total row.`,
    );
  }
  if (
    expectedTotalDeposits !== undefined &&
    Math.abs(expectedTotalDeposits - totalCredits) > 0.05
  ) {
    warnings.push(
      `Extracted deposits (S$${totalCredits.toFixed(2)}) differ from statement Total row.`,
    );
  }
  if (!balanceCheck.balanced) {
    warnings.push(balanceCheck.note);
  }

  return {
    fileName,
    institution: 'UOB',
    kind: 'uob_bank_pdf',
    isBeta: false,
    accountName,
    accountKind: 'Savings',
    periodLabel,
    statementDate: endDate,
    openingBalance,
    closingBalance,
    totalDebits: Number(totalDebits.toFixed(2)),
    totalCredits: Number(totalCredits.toFixed(2)),
    inferredYearMonth: endDate ? endDate.slice(0, 7) : undefined,
    balanceCheck,
    rows,
    warnings,
  };
}

/**
 * Clean-room parser for UOB Singapore Credit Card PDFs (Preferred Platinum Visa, Preferred Visa, One Card, etc.).
 */
function parseUobCreditCardPdf(
  pages: PdfPageItems[],
  fileName: string,
  options: ParseBankOptions,
): ParsedBankStatement {
  const fullText = pages
    .map((p) => p.lines.map((l) => l.text).join('\n'))
    .join('\n');

  let statementDateIso: string | undefined;
  let periodLabel = 'Credit Card Statement';
  const stmtDateMatch = /Statement Date\s+(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/i.exec(
    fullText,
  );
  if (stmtDateMatch) {
    statementDateIso = parseFullEnglishDate(stmtDateMatch[1]) ?? undefined;
    periodLabel = `Statement ${stmtDateMatch[1]}`;
  }
  const fallbackEnd =
    statementDateIso ??
    `${new Date().getFullYear()}-${pad2(new Date().getMonth() + 1)}-28`;

  let amountToPay: number | undefined;
  const payMatch = /Amount to Pay\s+SGD\s+([\d,]+\.\d{2})/i.exec(fullText);
  if (payMatch) {
    const parsedPay = parseMoneyToken(payMatch[1]);
    if (parsedPay) amountToPay = parsedPay.value;
  }

  // Primary card name from Summary table or card section heading
  let defaultCardName = 'UOB Credit Card';
  const cardMatch =
    /\b(PREFERRED PLATINUM VISA|PREFERRED VISA|ONE CARD|LADY'S SOLITAIRE|LADY'S CARD|PRVI MILES[^\n]*|EVOL CARD)\b/i.exec(
      fullText,
    );
  if (cardMatch) {
    defaultCardName = normalizeUobCardName(cardMatch[1]);
  }

  let activeCardName = defaultCardName;
  let previousBalance: number | undefined;
  let subTotalAmount: number | undefined;
  let totalBalanceAmount: number | undefined;

  interface DraftCcTxn {
    postDate: string;
    transDate: string;
    cardName: string;
    descParts: string[];
    refNo?: string;
    foreignCurrencyNote?: string;
    amountSgd: number;
    direction: 'debit' | 'credit';
  }

  const drafts: DraftCcTxn[] = [];
  let inTransactions = false;
  let finishedDetails = false;
  let current: DraftCcTxn | null = null;

  const flushCurrent = () => {
    if (current) {
      drafts.push(current);
      current = null;
    }
  };

  for (const page of pages) {
    if (finishedDetails) break;
    for (const line of page.lines) {
      const text = line.text.trim();
      if (!text) continue;

      if (
        /Denomination of UNI\$/i.test(text) ||
        /End of Transaction Details/i.test(text) ||
        /^Payment Advice$/i.test(text)
      ) {
        flushCurrent();
        finishedDetails = true;
        break;
      }

      // Detect table header "Post Trans Description of Transaction Transaction Amount"
      if (
        /Description of Transaction/i.test(text) ||
        (/Post\s+Trans/i.test(text) && /Description/i.test(text))
      ) {
        inTransactions = true;
        continue;
      }

      if (!inTransactions) continue;
      if (isUobBoilerplateLine(text)) continue;
      if (/^Date\s+Date\b/i.test(text)) continue;

      // Update active card heading if a standalone card section title appears
      if (
        line.items[0] &&
        line.items[0].x < 80 &&
        /^(PREFERRED PLATINUM VISA|PREFERRED VISA|UOB ONE CARD|PRVI MILES|LADY'S|EVOL)/i.test(
          text,
        )
      ) {
        activeCardName = normalizeUobCardName(text);
        continue;
      }

      // Skip "4265-XXXX-XXXX-XXXX CARDHOLDER" lines strictly without capturing
      if (/^\d{4}[-\s*xX]+\d{4}/.test(text)) {
        continue;
      }

      if (/\bPREVIOUS BALANCE\b/i.test(text)) {
        const rightTok = line.items[line.items.length - 1];
        const parsed = rightTok ? parseMoneyToken(rightTok.str) : null;
        if (parsed) {
          previousBalance = parsed.isCr ? -parsed.value : parsed.value;
        }
        continue;
      }

      if (/^SUB TOTAL\b/i.test(text)) {
        flushCurrent();
        const rightTok = line.items[line.items.length - 1];
        const parsed = rightTok ? parseMoneyToken(rightTok.str) : null;
        if (parsed) {
          subTotalAmount = parsed.isCr ? -parsed.value : parsed.value;
        }
        continue;
      }

      if (/^TOTAL BALANCE FOR\b/i.test(text)) {
        flushCurrent();
        const rightTok = line.items[line.items.length - 1];
        const parsed = rightTok ? parseMoneyToken(rightTok.str) : null;
        if (parsed) {
          totalBalanceAmount = parsed.isCr ? -parsed.value : parsed.value;
        }
        continue;
      }

      // Check for transaction start line: left two columns (<140) hold Post Date & Trans Date (both DD MMM)
      const dateCandidates = line.items
        .filter((it) => it.x < 140)
        .map((it) => ({ item: it, dm: parseDayMonthToken(it.str) }))
        .filter((pair) => pair.dm !== null);

      let postDm: { day: number; month: number } | null = null;
      let transDm: { day: number; month: number } | null = null;

      if (dateCandidates.length >= 2) {
        postDm = dateCandidates[0].dm;
        transDm = dateCandidates[1].dm;
      } else if (dateCandidates.length === 1) {
        // Fallback if PDF merged "02 NOV   02 NOV" into a single text item
        const mergedMatch =
          /^(\d{1,2}\s+[A-Za-z]{3})\s+(\d{1,2}\s+[A-Za-z]{3})\b/.exec(
            dateCandidates[0].item.str,
          );
        if (mergedMatch) {
          postDm = parseDayMonthToken(mergedMatch[1]);
          transDm = parseDayMonthToken(mergedMatch[2]);
        }
      }

      if (postDm && transDm) {
        flushCurrent();
        const postIso = resolveDateInStatementWindow(
          postDm.day,
          postDm.month,
          fallbackEnd,
        );
        const transIso = resolveDateInStatementWindow(
          transDm.day,
          transDm.month,
          fallbackEnd,
        );

        let amountSgd: number | null = null;
        let isCr = false;
        const descParts: string[] = [];

        for (const it of line.items) {
          if (it.x < 140) continue;
          if (it.x >= 450) {
            const parsedAmt = parseMoneyToken(it.str);
            if (parsedAmt) {
              amountSgd = parsedAmt.value;
              isCr = parsedAmt.isCr;
              continue;
            }
            if (/^CR$/i.test(it.str)) {
              isCr = true;
              continue;
            }
          }
          descParts.push(it.str);
        }

        if (amountSgd !== null) {
          current = {
            postDate: postIso,
            transDate: transIso,
            cardName: activeCardName,
            descParts,
            amountSgd,
            direction: isCr ? 'credit' : 'debit',
          };
        }
        continue;
      }

      // Continuation lines for active credit card row (Ref No., FX amount, or wrapped merchant description)
      if (current) {
        const descText = line.items
          .filter((it) => it.x >= 140 && it.x < 460)
          .map((it) => it.str)
          .join(' ')
          .trim();
        if (!descText) continue;

        const refMatch = /^Ref\s*No\.?\s*:?\s*([A-Za-z0-9-]+)$/i.exec(descText);
        if (refMatch) {
          current.refNo = refMatch[1];
          continue;
        }
        const fxMatch = /^([A-Z]{3})\s+([\d,]+\.\d{2})$/.exec(descText);
        if (fxMatch) {
          current.foreignCurrencyNote = `${fxMatch[1]} ${fxMatch[2]}`;
          continue;
        }
        current.descParts.push(descText);
      }
    }
  }
  flushCurrent();

  const holderTokens = extractStatementHolderTokens(pages);
  const lookup = buildExistingLookup(options.existingTxns);
  const seenBatchKeys = new Set<string>();
  const rows: ParsedBankRow[] = [];
  let totalDebits = 0;
  let totalCredits = 0;

  drafts.forEach((d, idx) => {
    if (d.direction === 'debit') totalDebits += d.amountSgd;
    else totalCredits += d.amountSgd;

    const row = finalizeBankRow(
      {
        index: idx,
        date: d.transDate,
        postDate: d.postDate,
        rawDescription: d.descParts.join(' '),
        amountSgd: d.amountSgd,
        direction: d.direction,
        accountName: d.cardName,
        importSource: 'UOB-CC-PDF',
        bankRef: d.refNo,
        foreignCurrencyNote: d.foreignCurrencyNote,
        extraMaskTokens: holderTokens,
      },
      options,
      lookup,
      seenBatchKeys,
    );
    rows.push(row);
  });

  const closingTarget = totalBalanceAmount ?? amountToPay ?? subTotalAmount;
  let balanceCheck: BankBalanceCheck;
  if (previousBalance !== undefined && closingTarget !== undefined) {
    const netComputed = Number((previousBalance + totalDebits - totalCredits).toFixed(2));
    const altSubTotalMatch =
      subTotalAmount !== undefined
        ? Math.abs(Number((totalDebits - totalCredits).toFixed(2)) - subTotalAmount)
        : Number.POSITIVE_INFINITY;
    const diffClosing = Math.abs(netComputed - closingTarget);
    const discrepancy = Number(Math.min(diffClosing, altSubTotalMatch).toFixed(2));
    const balanced = discrepancy <= 0.02;
    balanceCheck = {
      checked: true,
      balanced,
      expectedDeltaSgd: Number((closingTarget - previousBalance).toFixed(2)),
      computedDeltaSgd: Number((totalDebits - totalCredits).toFixed(2)),
      discrepancySgd: discrepancy,
      note: balanced
        ? `Previous (${previousBalance.toFixed(2)}) + Debits (${totalDebits.toFixed(2)}) - Credits (${totalCredits.toFixed(2)}) reconciles with statement total (${closingTarget.toFixed(2)}).`
        : `Card reconciliation diff of S$${discrepancy.toFixed(2)} vs statement total (${closingTarget.toFixed(2)}).`,
    };
  } else {
    balanceCheck = {
      checked: false,
      balanced: rows.length > 0,
      discrepancySgd: 0,
      note: 'Statement summary balance could not be reconciled automatically.',
    };
  }

  const warnings: string[] = [];
  if (!balanceCheck.balanced) warnings.push(balanceCheck.note);

  return {
    fileName,
    institution: 'UOB',
    kind: 'uob_cc_pdf',
    isBeta: false,
    accountName: defaultCardName,
    accountKind: 'CreditCard',
    periodLabel,
    statementDate: statementDateIso,
    openingBalance: previousBalance,
    closingBalance: closingTarget,
    amountToPay,
    totalDebits: Number(totalDebits.toFixed(2)),
    totalCredits: Number(totalCredits.toFixed(2)),
    inferredYearMonth: statementDateIso ? statementDateIso.slice(0, 7) : undefined,
    balanceCheck,
    rows,
    warnings,
  };
}

/**
 * Clean-room Beta PDF parsers for DBS/POSB, OCBC, Citibank SG, and HSBC SG PDF statements.
 */
function parseGenericSgBankPdfBeta(
  pages: PdfPageItems[],
  fileName: string,
  institution: 'DBS' | 'OCBC' | 'CITI' | 'HSBC',
  options: ParseBankOptions,
): ParsedBankStatement {
  const fullText = pages
    .map((p) => p.lines.map((l) => l.text).join('\n'))
    .join('\n');

  const isCreditCard =
    /CREDIT CARD|AMOUNT DUE|MINIMUM PAYMENT|CREDIT LIMIT/i.test(fullText);
  const accountKind: AccountKind = isCreditCard ? 'CreditCard' : 'Savings';
  const accountName =
    institution === 'DBS'
      ? isCreditCard
        ? 'DBS / POSB Credit Card'
        : /POSB/i.test(fullText)
          ? 'POSB Savings Account'
          : 'DBS Multiplier Account'
      : institution === 'OCBC'
        ? isCreditCard
          ? 'OCBC Credit Card'
          : 'OCBC 360 Account'
        : institution === 'CITI'
          ? isCreditCard
            ? 'Citibank SG Credit Card'
            : 'Citibank SG Account'
          : isCreditCard
            ? 'HSBC SG Credit Card'
            : 'HSBC SG Account';

  const stmtFullDate =
    parseFullEnglishDate(fullText) ??
    (() => {
      const m = /\b(\d{1,2}\/\d{1,2}\/\d{4})\b/.exec(fullText);
      return m ? parseSlashDate(m[1]) : null;
    })();
  const fallbackEnd =
    stmtFullDate ??
    `${new Date().getFullYear()}-${pad2(new Date().getMonth() + 1)}-28`;

  const lookup = buildExistingLookup(options.existingTxns);
  const seenBatchKeys = new Set<string>();
  const rows: ParsedBankRow[] = [];
  let totalDebits = 0;
  let totalCredits = 0;

  let prevBalance: number | undefined;
  let rowIndex = 0;

  for (const page of pages) {
    for (const line of page.lines) {
      const text = line.text.trim();
      if (!text || /Total|Balance B\/F|Previous Balance|Page \d+/i.test(text)) {
        continue;
      }

      const firstItem = line.items[0];
      if (!firstItem || firstItem.x > 130) continue;

      const fullIso =
        parseFullEnglishDate(firstItem.str) ?? parseSlashDate(firstItem.str);
      const dm = fullIso ? null : parseDayMonthToken(firstItem.str);
      const resolvedDate =
        fullIso ??
        (dm
          ? resolveDateInStatementWindow(dm.day, dm.month, fallbackEnd)
          : null);
      if (!resolvedDate) continue;

      const descParts: string[] = [];
      const numericCells: Array<{ x: number; value: number; isCr: boolean }> = [];

      for (const it of line.items.slice(1)) {
        if (it.x >= 320) {
          const parsedNum = parseMoneyToken(it.str);
          if (parsedNum) {
            numericCells.push({ x: it.x, ...parsedNum });
            continue;
          }
        }
        if (it.x < 340) {
          descParts.push(it.str);
        }
      }

      if (numericCells.length === 0 || descParts.length === 0) continue;

      let amountSgd = numericCells[0].value;
      let direction: 'debit' | 'credit' = numericCells[0].isCr ? 'credit' : 'debit';

      if (accountKind === 'Savings' && numericCells.length >= 2) {
        const runningBal = numericCells[numericCells.length - 1].value;
        amountSgd = numericCells[0].value;
        if (prevBalance !== undefined) {
          if (Math.abs(prevBalance + amountSgd - runningBal) <= 0.02) {
            direction = 'credit';
          } else if (Math.abs(prevBalance - amountSgd - runningBal) <= 0.02) {
            direction = 'debit';
          } else {
            direction = numericCells[0].x >= 415 ? 'credit' : 'debit';
          }
        } else {
          direction = numericCells[0].x >= 415 ? 'credit' : 'debit';
        }
        prevBalance = runningBal;
      }

      if (direction === 'debit') totalDebits += amountSgd;
      else totalCredits += amountSgd;

      rows.push(
        finalizeBankRow(
          {
            index: rowIndex++,
            date: resolvedDate,
            rawDescription: descParts.join(' '),
            amountSgd,
            direction,
            accountName,
            importSource: `${institution}-PDF`,
          },
          options,
          lookup,
          seenBatchKeys,
        ),
      );
    }
  }

  const kindByInst: Record<'DBS' | 'OCBC' | 'CITI' | 'HSBC', 'dbs_pdf' | 'ocbc_pdf' | 'citi_pdf' | 'hsbc_pdf'> = {
    DBS: 'dbs_pdf',
    OCBC: 'ocbc_pdf',
    CITI: 'citi_pdf',
    HSBC: 'hsbc_pdf',
  };

  return {
    fileName,
    institution,
    kind: kindByInst[institution],
    isBeta: true,
    accountName,
    accountKind,
    periodLabel: stmtFullDate ? `Statement ${stmtFullDate}` : `${institution} PDF (Beta)`,
    statementDate: stmtFullDate ?? undefined,
    totalDebits: Number(totalDebits.toFixed(2)),
    totalCredits: Number(totalCredits.toFixed(2)),
    inferredYearMonth: fallbackEnd.slice(0, 7),
    balanceCheck: {
      checked: false,
      balanced: rows.length > 0,
      discrepancySgd: 0,
      note: `Beta ${institution} PDF parser extracted ${rows.length} rows. Verify amounts & Debit/Credit direction carefully.`,
    },
    rows,
    warnings: [
      `${institution} PDF extractor is Beta (synthetic-first; no verified public layout). Double-check Debit/Credit direction before confirming, or export directly as CSV from ${institution} internet banking.`,
    ],
  };
}

export function parseBankPdfPages(
  pages: PdfPageItems[],
  fileName: string,
  options: ParseBankOptions,
): ParsedBankStatement {
  if (pages.length === 0) {
    throw new Error(`No readable pages found inside "${fileName}".`);
  }

  const combinedUpper = pages
    .slice(0, 3)
    .map((p) => p.lines.map((l) => l.text).join('\n'))
    .join('\n')
    .toUpperCase();

  if (
    combinedUpper.includes('ACCOUNT TRANSACTION DETAILS') ||
    (combinedUpper.includes('BALANCE B/F') &&
      combinedUpper.includes('WITHDRAWALS') &&
      combinedUpper.includes('DEPOSITS'))
  ) {
    return parseUobBankAccountPdf(pages, fileName, options);
  }

  if (
    combinedUpper.includes('PREVIOUS BALANCE') &&
    (combinedUpper.includes('UNITED OVERSEAS BANK') ||
      combinedUpper.includes('UOB') ||
      combinedUpper.includes('PREFERRED'))
  ) {
    return parseUobCreditCardPdf(pages, fileName, options);
  }

  if (combinedUpper.includes('DBS') || combinedUpper.includes('POSB')) {
    return parseGenericSgBankPdfBeta(pages, fileName, 'DBS', options);
  }

  if (
    combinedUpper.includes('OCBC') ||
    combinedUpper.includes('OVERSEA-CHINESE')
  ) {
    return parseGenericSgBankPdfBeta(pages, fileName, 'OCBC', options);
  }

  if (
    combinedUpper.includes('CITIBANK') ||
    /\bCITI\b/.test(combinedUpper)
  ) {
    return parseGenericSgBankPdfBeta(pages, fileName, 'CITI', options);
  }

  if (
    combinedUpper.includes('HSBC') ||
    combinedUpper.includes('HONGKONG AND SHANGHAI')
  ) {
    return parseGenericSgBankPdfBeta(pages, fileName, 'HSBC', options);
  }

  throw new Error(
    `Could not recognize the bank statement format in "${fileName}". Supported PDFs: UOB Bank Account, UOB Credit Card, DBS/POSB (Beta), OCBC (Beta), Citibank SG (Beta), and HSBC SG (Beta).`,
  );
}

/**
 * Parses Check-MCC exported CSVs plus native DBS iBanking, OCBC Online Banking, and Generic Bank CSVs.
 */
export function parseBankCsv(
  csvText: string,
  fileName: string,
  options: ParseBankOptions,
): ParsedBankStatement {
  const rows = parseCsvRows(csvText).filter((r) =>
    r.some((c) => String(c ?? '').trim().length > 0),
  );
  if (rows.length < 2) {
    throw new Error(`The CSV file "${fileName}" does not contain any transaction rows.`);
  }

  // Locate header row (handles DBS/OCBC CSVs that place account summary metadata in top rows)
  let headerIdx = -1;
  let formatKind: 'checkmcc' | 'dbs_csv' | 'ocbc_csv' | 'generic' = 'generic';

  for (let i = 0; i < Math.min(25, rows.length); i += 1) {
    const joined = rows[i].map((c) => c.trim().toLowerCase()).join('|');
    if (
      joined.includes('trans date') &&
      joined.includes('description') &&
      joined.includes('amount') &&
      joined.includes('type')
    ) {
      headerIdx = i;
      formatKind = 'checkmcc';
      break;
    }
    if (
      joined.includes('transaction date') &&
      (joined.includes('debit amount') || joined.includes('credit amount'))
    ) {
      headerIdx = i;
      formatKind = 'dbs_csv';
      break;
    }
    if (
      joined.includes('transaction date') &&
      (joined.includes('withdrawals') || joined.includes('deposits'))
    ) {
      headerIdx = i;
      formatKind = 'ocbc_csv';
      break;
    }
    if (
      joined.includes('date') &&
      joined.includes('description') &&
      (joined.includes('amount') || joined.includes('debit') || joined.includes('withdrawal'))
    ) {
      headerIdx = i;
      formatKind = 'generic';
      break;
    }
  }

  if (headerIdx === -1) {
    throw new Error(
      `Unrecognized bank CSV headers in "${fileName}". Upload a Check-MCC CSV or DBS/OCBC/standard Date,Description,Amount CSV.`,
    );
  }

  const headers = rows[headerIdx].map((h) => h.trim().toLowerCase());
  const colIdx = (patterns: string[]): number =>
    headers.findIndex((h) => patterns.some((p) => h === p || h.includes(p)));

  const lookup = buildExistingLookup(options.existingTxns);
  const seenBatchKeys = new Set<string>();
  const parsedRows: ParsedBankRow[] = [];
  let totalDebits = 0;
  let totalCredits = 0;

  if (formatKind === 'checkmcc') {
    const iCard = colIdx(['card']);
    const iPost = colIdx(['post date']);
    const iTrans = colIdx(['trans date']);
    const iDesc = colIdx(['description']);
    const iRef = colIdx(['ref no']);
    const iAmt = colIdx(['amount']);
    const iType = colIdx(['type']);

    const inferredYm =
      options.overrideYearMonth && /^\d{4}-\d{2}$/.test(options.overrideYearMonth)
        ? options.overrideYearMonth
        : inferYearMonthFromFileName(fileName);
    const needsYearSelection = !inferredYm;
    const effectiveYm =
      inferredYm ??
      `${new Date().getFullYear()}-${pad2(new Date().getMonth() + 1)}`;
    const refEndIso = `${effectiveYm}-28`;

    let primaryCardName = 'UOB Credit Card';
    const warnings: string[] = [];
    if (needsYearSelection) {
      warnings.push(
        `Statement year/month not found in "${fileName}". Verify or pick the Statement Month below to ensure accurate dates.`,
      );
    }

    rows.slice(headerIdx + 1).forEach((r, idx) => {
      const rawCard = iCard >= 0 ? String(r[iCard] ?? '') : '';
      const rawPost = iPost >= 0 ? String(r[iPost] ?? '') : '';
      const rawTrans = iTrans >= 0 ? String(r[iTrans] ?? '') : '';
      const rawDesc = iDesc >= 0 ? String(r[iDesc] ?? '') : '';
      const rawRef = iRef >= 0 ? String(r[iRef] ?? '').trim() : '';
      const rawAmt = iAmt >= 0 ? String(r[iAmt] ?? '') : '';
      const rawType = iType >= 0 ? String(r[iType] ?? '').trim().toLowerCase() : '';

      const amtParsed = parseMoneyToken(rawAmt);
      if (!amtParsed || !rawDesc.trim()) return;

      const dmTrans = parseDayMonthToken(rawTrans) ?? parseDayMonthToken(rawPost);
      const isoFromSlash =
        parseFullEnglishDate(rawTrans) ??
        parseSlashDate(rawTrans) ??
        (validateISODate(rawTrans) ? rawTrans : null);
      const transIso =
        isoFromSlash ??
        (dmTrans
          ? resolveDateInStatementWindow(dmTrans.day, dmTrans.month, refEndIso)
          : null);
      if (!transIso) return;

      const dmPost = parseDayMonthToken(rawPost);
      const postIso = dmPost
        ? resolveDateInStatementWindow(dmPost.day, dmPost.month, refEndIso)
        : undefined;

      const cardName = rawCard.trim() ? normalizeUobCardName(rawCard) : primaryCardName;
      if (parsedRows.length === 0 && rawCard.trim()) primaryCardName = cardName;

      const direction: 'debit' | 'credit' =
        rawType === 'credit' || amtParsed.isCr ? 'credit' : 'debit';

      if (direction === 'debit') totalDebits += amtParsed.value;
      else totalCredits += amtParsed.value;

      parsedRows.push(
        finalizeBankRow(
          {
            index: idx,
            date: transIso,
            postDate: postIso,
            rawDescription: rawDesc,
            amountSgd: amtParsed.value,
            direction,
            accountName: cardName,
            importSource: 'CheckMCC-CSV',
            bankRef: rawRef || undefined,
          },
          options,
          lookup,
          seenBatchKeys,
        ),
      );
    });

    return {
      fileName,
      institution: primaryCardName.startsWith('DBS')
        ? 'DBS'
        : primaryCardName.startsWith('OCBC')
          ? 'OCBC'
          : 'UOB',
      kind: 'checkmcc_csv',
      isBeta: false,
      accountName: primaryCardName,
      accountKind: 'CreditCard',
      periodLabel: inferredYm ? `Check-MCC CSV (${inferredYm})` : 'Check-MCC CSV',
      needsYearSelection,
      inferredYearMonth: effectiveYm,
      totalDebits: Number(totalDebits.toFixed(2)),
      totalCredits: Number(totalCredits.toFixed(2)),
      balanceCheck: {
        checked: false,
        balanced: parsedRows.length > 0,
        discrepancySgd: 0,
        note: `Check-MCC CSV does not embed previous/closing card balances (${parsedRows.length} rows parsed).`,
      },
      rows: parsedRows,
      warnings,
    };
  }

  // Native DBS, OCBC, or Generic CSV
  const iDate = colIdx(['transaction date', 'date']);
  const iDesc = colIdx(['description', 'transaction ref1', 'details', 'merchant']);
  const iRef = colIdx(['reference', 'ref']);
  const iDebit = colIdx(['debit', 'withdrawal']);
  const iCredit = colIdx(['credit', 'deposit']);
  const iAmt = colIdx(['amount']);

  const topSample = `${fileName}\n${rows.slice(0, Math.min(8, rows.length)).map((r) => r.join(' ')).join('\n')}`.toUpperCase();
  const isCitiCsv =
    formatKind === 'generic' &&
    (topSample.includes('CITIBANK') || /\bCITI\b/.test(topSample));
  const isHsbcCsv =
    formatKind === 'generic' &&
    !isCitiCsv &&
    (topSample.includes('HSBC') || topSample.includes('HONGKONG AND SHANGHAI'));

  const institution: BankInstitution =
    formatKind === 'dbs_csv'
      ? 'DBS'
      : formatKind === 'ocbc_csv'
        ? 'OCBC'
        : isCitiCsv
          ? 'CITI'
          : isHsbcCsv
            ? 'HSBC'
            : 'GENERIC';
  const accountName =
    formatKind === 'dbs_csv'
      ? 'DBS / POSB Account'
      : formatKind === 'ocbc_csv'
        ? 'OCBC Bank Account'
        : isCitiCsv
          ? 'Citibank SG Account'
          : isHsbcCsv
            ? 'HSBC SG Account'
            : 'Bank Import';
  const importSource =
    formatKind === 'dbs_csv'
      ? 'DBS-CSV'
      : formatKind === 'ocbc_csv'
        ? 'OCBC-CSV'
        : isCitiCsv
          ? 'CITI-CSV'
          : isHsbcCsv
            ? 'HSBC-CSV'
            : 'Generic-CSV';
  const resolvedKind =
    formatKind === 'generic'
      ? isCitiCsv
        ? 'citi_csv'
        : isHsbcCsv
          ? 'hsbc_csv'
          : 'generic_csv'
      : formatKind;
  const isBeta = isCitiCsv || isHsbcCsv;
  const warnings = isBeta
    ? [
        `${institution} CSV parser is Beta (synthetic-first; no verified public layout). Verify amounts, dates, and Debit/Credit direction before confirming.`,
      ]
    : [];

  rows.slice(headerIdx + 1).forEach((r, idx) => {
    const rawDate = iDate >= 0 ? String(r[iDate] ?? '').trim() : '';
    const dateIso =
      (validateISODate(rawDate) ? rawDate : null) ??
      parseFullEnglishDate(rawDate) ??
      parseSlashDate(rawDate);
    if (!dateIso) return;

    const descParts = [
      iDesc >= 0 ? String(r[iDesc] ?? '').trim() : '',
      iRef >= 0 ? String(r[iRef] ?? '').trim() : '',
    ].filter(Boolean);
    const rawDesc = descParts.join(' ');
    if (!rawDesc) return;

    let amountSgd: number | null = null;
    let direction: 'debit' | 'credit' = 'debit';

    const debitParsed = iDebit >= 0 ? parseMoneyToken(String(r[iDebit] ?? '')) : null;
    const creditParsed = iCredit >= 0 ? parseMoneyToken(String(r[iCredit] ?? '')) : null;

    if (debitParsed && debitParsed.value > 0) {
      amountSgd = debitParsed.value;
      direction = 'debit';
    } else if (creditParsed && creditParsed.value > 0) {
      amountSgd = creditParsed.value;
      direction = 'credit';
    } else if (iAmt >= 0) {
      const amt = parseMoneyToken(String(r[iAmt] ?? ''));
      if (amt && amt.value > 0) {
        amountSgd = amt.value;
        direction = amt.isCr ? 'credit' : 'debit';
      }
    }

    if (amountSgd === null) return;
    if (direction === 'debit') totalDebits += amountSgd;
    else totalCredits += amountSgd;

    parsedRows.push(
      finalizeBankRow(
        {
          index: idx,
          date: dateIso,
          rawDescription: rawDesc,
          amountSgd,
          direction,
          accountName,
          importSource,
        },
        options,
        lookup,
        seenBatchKeys,
      ),
    );
  });

  return {
    fileName,
    institution,
    kind: resolvedKind,
    isBeta,
    accountName,
    accountKind: 'Savings',
    periodLabel: `${importSource} (${parsedRows.length} rows)`,
    totalDebits: Number(totalDebits.toFixed(2)),
    totalCredits: Number(totalCredits.toFixed(2)),
    balanceCheck: {
      checked: false,
      balanced: parsedRows.length > 0,
      discrepancySgd: 0,
      note: isBeta
        ? `Beta ${institution} CSV parser extracted ${parsedRows.length} rows. Verify amounts & Debit/Credit direction carefully.`
        : `Parsed ${parsedRows.length} rows from ${importSource}.`,
    },
    rows: parsedRows,
    warnings,
  };
}

export function exportParsedBankStatementToCsv(
  statement: ParsedBankStatement,
): string {
  const headers = [
    'Date',
    'PostDate',
    'Account',
    'Description',
    'Type',
    'Category',
    'Subcategory',
    'Status',
    'Amount_SGD',
    'Direction',
    'ExternalRef',
    'ForeignCurrency',
  ];

  const dataRows = statement.rows.map((r) => [
    r.date,
    r.postDate ?? '',
    r.accountName,
    r.description,
    r.type,
    r.category,
    r.subcategory ?? '',
    r.entryStatus,
    r.amountSgd.toFixed(2),
    r.direction,
    r.externalRef,
    r.foreignCurrencyNote ?? '',
  ]);

  return [headers, ...dataRows]
    .map((row) => row.map((cell) => sanitizeCsvField(cell)).join(','))
    .join('\n');
}

export function exportCombinedBankStatementsToCsv(
  statements: ParsedBankStatement[],
  editedRows?: ParsedBankRow[],
): string {
  const headers = [
    'StatementFile',
    'Institution',
    'Date',
    'PostDate',
    'Account',
    'Description',
    'Type',
    'Category',
    'Subcategory',
    'Status',
    'Amount_SGD',
    'Direction',
    'ExternalRef',
    'ForeignCurrency',
  ];

  const editedByTempId = new Map<string, ParsedBankRow>();
  if (editedRows) {
    for (const er of editedRows) {
      editedByTempId.set(er.tempId, er);
    }
  }

  const combined: Array<{ sortDate: string; cells: string[] }> = [];

  for (const stmt of statements) {
    for (const orig of stmt.rows) {
      const r = editedByTempId.get(orig.tempId) ?? orig;
      if (editedRows && !r.included) continue;
      combined.push({
        sortDate: r.date,
        cells: [
          stmt.fileName,
          stmt.institution,
          r.date,
          r.postDate ?? '',
          r.accountName,
          r.description,
          r.type,
          r.category,
          r.subcategory ?? '',
          r.entryStatus,
          r.amountSgd.toFixed(2),
          r.direction,
          r.externalRef,
          r.foreignCurrencyNote ?? '',
        ],
      });
    }
  }

  combined.sort((a, b) => a.sortDate.localeCompare(b.sortDate));

  return [headers, ...combined.map((entry) => entry.cells)]
    .map((row) => row.map((cell) => sanitizeCsvField(cell)).join(','))
    .join('\n');
}

export function buildBankAccountProposals(
  statements: ParsedBankStatement[],
  existingAccounts: AccountItem[],
): BankAccountBalanceProposal[] {
  const latestByAccount = new Map<string, ParsedBankStatement>();

  for (const stmt of statements) {
    const newBal =
      stmt.accountKind === 'CreditCard'
        ? stmt.amountToPay ?? stmt.closingBalance
        : stmt.closingBalance;
    if (newBal === undefined || !Number.isFinite(newBal)) continue;

    const key = stmt.accountName.trim().toLowerCase();
    const prev = latestByAccount.get(key);
    const prevDate = prev?.statementDate ?? '';
    const curDate = stmt.statementDate ?? '';
    if (!prev || curDate >= prevDate) {
      latestByAccount.set(key, stmt);
    }
  }

  const proposals: BankAccountBalanceProposal[] = [];
  for (const stmt of latestByAccount.values()) {
    const targetBal =
      stmt.accountKind === 'CreditCard'
        ? (stmt.amountToPay ?? stmt.closingBalance ?? 0)
        : (stmt.closingBalance ?? 0);

    const matched = existingAccounts.find((a) => {
      const nLower = a.name.trim().toLowerCase();
      const sLower = stmt.accountName.trim().toLowerCase();
      return (
        nLower === sLower ||
        (a.kind === stmt.accountKind &&
          a.institution.toLowerCase().includes(stmt.institution.toLowerCase()))
      );
    });

    proposals.push({
      accountId: matched?.id,
      name: matched?.name ?? stmt.accountName,
      kind: matched?.kind ?? stmt.accountKind,
      institution: matched?.institution ?? stmt.institution,
      oldBalanceSgd: matched ? matched.balanceSgd : null,
      newBalanceSgd: Number(Math.abs(targetBal).toFixed(2)),
      updatedAt: stmt.statementDate ?? new Date().toISOString().slice(0, 10),
      include: true,
    });
  }

  return proposals;
}
