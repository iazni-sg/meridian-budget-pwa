import { describe, expect, it } from 'vitest';
import { createStarterSingaporeData } from '../demoData';
import {
  buildBankAccountProposals,
  exportCombinedBankStatementsToCsv,
  exportParsedBankStatementToCsv,
  parseBankCsv,
  parseBankPdfPages,
} from '../bankStatementParser';
import { groupPdfItemsIntoLines, type PdfPageItems, type PdfTextItem } from '../pdfTextExtractor';

function makePage(pageNumber: number, rawRows: Array<Array<[number, string]>>, startY = 740): PdfPageItems {
  const items: PdfTextItem[] = [];
  rawRows.forEach((cols, rowIdx) => {
    const y = startY - rowIdx * 20;
    cols.forEach(([x, str]) => {
      items.push({ str, x, y, width: str.length * 5, height: 10 });
    });
  });
  return {
    pageNumber,
    items,
    lines: groupPdfItemsIntoLines(items),
  };
}

describe('bankStatementParser', () => {
  const starter = createStarterSingaporeData();
  const baseOpts = {
    rules: starter.merchantRules,
    budgets: starter.budgets,
    existingTxns: [],
  };

  it('parses UOB Bank Account (CASA) PDF layout, reconciles balances to 0.00, marks transfers, and masks PII', () => {
    const pages: PdfPageItems[] = [
      makePage(1, [
        [[76, 'MR SYNTHETIC TESTER']],
        [[76, '123 EXAMPLE AVENUE']],
        [[76, 'SINGAPORE 500123']],
        [[47, 'Statement of Account']],
        [[47, 'Period: 01 Nov 2026 to 30 Nov 2026']],
        [[53, 'One Account']],
        [[53, '111-222-333-4']],
      ]),
      makePage(2, [
        [[52, 'Account Transaction Details']],
        [[52, 'Date'], [120, 'Description'], [344, 'Withdrawals'], [435, 'Deposits'], [517, 'Balance']],
        [[52, '01 Nov'], [120, 'BALANCE B/F'], [521, '1,000.00']],
        [[52, '02 Nov'], [120, 'Bill Payment'], [356, '300.00'], [515, '700.00']],
        [[120, 'mBK-UOB Cards']],
        [[52, '04 Nov'], [120, 'Inward Credit-FAST'], [435, '2,500.00'], [515, '3,200.00']],
        [[120, 'SALA Salary Payment']],
        [[120, 'SYNTHETIC TESTER']],
        [[52, '10 Nov'], [120, 'NETS Debit-Consumer'], [367, '15.50'], [515, '3,184.50']],
        [[120, 'NTUC FAIRPRICE XTRA']],
        [[52, '20 Nov'], [120, 'Funds Trf - FAST'], [367, '500.00'], [515, '2,684.50']],
        [[120, 'INTERACTIVE BROKERS']],
        [[52, '30 Nov'], [120, 'One Bonus Interest'], [451, '12.30'], [515, '2,696.80']],
        [[120, 'Total'], [352, '815.50'], [426, '2,512.30'], [510, '2,696.80']],
        [[47, '------------------------------------------------------------ End of Transaction Details']],
      ]),
    ];

    const res = parseBankPdfPages(pages, 'eStatement_202611.pdf', baseOpts);
    expect(res.kind).toBe('uob_bank_pdf');
    expect(res.accountName).toBe('UOB One Account');
    expect(res.openingBalance).toBe(1000);
    expect(res.closingBalance).toBe(2696.8);
    expect(res.balanceCheck.checked).toBe(true);
    expect(res.balanceCheck.balanced).toBe(true);
    expect(res.balanceCheck.discrepancySgd).toBe(0);
    expect(res.rows).toHaveLength(5);

    expect(res.rows[0]).toMatchObject({
      date: '2026-11-02',
      direction: 'debit',
      entryStatus: 'Transfer',
      category: 'Credit Card Payment',
    });
    expect(res.rows[1]).toMatchObject({
      date: '2026-11-04',
      direction: 'credit',
      type: 'Income',
      category: 'Salary',
    });
    expect(res.rows[2]).toMatchObject({
      date: '2026-11-10',
      direction: 'debit',
      type: 'Expense',
      category: 'Groceries',
    });
    expect(res.rows[3]).toMatchObject({
      date: '2026-11-20',
      direction: 'debit',
      type: 'Savings',
      entryStatus: 'Cleared',
      category: 'ETF Investing',
    });

    const json = JSON.stringify(res);
    expect(json).not.toContain('SYNTHETIC TESTER');
    expect(json).not.toContain('111-222-333-4');
  });

  it('parses UOB Credit Card PDF with Dec->Jan rollover, CR payments, foreign currency, Ref No., and reconciles', () => {
    const pages: PdfPageItems[] = [
      makePage(1, [
        [[380, 'Statement Date'], [504, '12 JAN 2026']],
        [[380, 'Amount to Pay'], [506, 'SGD 350.00']],
        [[54, 'MR SYNTHETIC TESTER']],
        [[61, 'PREFERRED PLATINUM VISA']],
        [[61, '0000-0000-0000-1234 SYNTHETIC TESTER']],
        [[63, 'Post'], [103, 'Trans'], [149, 'Description of Transaction'], [474, 'Transaction Amount']],
        [[63, 'Date'], [103, 'Date'], [530, 'SGD']],
        [[149, 'PREVIOUS BALANCE'], [515, '200.00']],
        [[61, '02 JAN'], [103, '02 JAN'], [149, 'PAYMT THRU E-BANK/HOMEB/CYBERB (EP10)'], [515, '200.00 CR']],
        [[61, '31 DEC'], [103, '29 DEC'], [149, 'SHELL PASIR RIS SINGAPORE'], [526, '75.00']],
        [[149, 'Ref No. : REF1234567890']],
        [[61, '05 JAN'], [103, '03 JAN'], [149, 'CHERRY GARDEN SEOUL'], [526, '275.00']],
        [[149, 'Ref No. : REF9998887776']],
        [[149, 'KRW 295,000.00']],
        [[149, 'SUB TOTAL'], [515, '350.00']],
        [[149, 'TOTAL BALANCE FOR PREFERRED PLATINUM VISA'], [515, '350.00']],
        [[50, 'End of Transaction Details']],
      ]),
    ];

    const res = parseBankPdfPages(pages, 'eStatement_UOBPPV_202601.pdf', baseOpts);
    expect(res.kind).toBe('uob_cc_pdf');
    expect(res.statementDate).toBe('2026-01-12');
    expect(res.amountToPay).toBe(350);
    expect(res.balanceCheck.balanced).toBe(true);
    expect(res.rows).toHaveLength(3);

    expect(res.rows[0]).toMatchObject({
      date: '2026-01-02',
      direction: 'credit',
      entryStatus: 'Transfer',
    });
    expect(res.rows[1]).toMatchObject({
      date: '2025-12-29',
      direction: 'debit',
      category: 'MRT & Transport',
      externalRef: 'REF1234567890',
    });
    expect(res.rows[2]).toMatchObject({
      date: '2026-01-03',
      foreignCurrencyNote: 'KRW 295,000.00',
    });

    const json = JSON.stringify(res);
    expect(json).not.toContain('0000-0000-0000-1234');
    expect(json).not.toContain('SYNTHETIC TESTER');
  });

  it('parses Check-MCC CSV, strips card-title balance bleed, deduplicates Ref No., and exports formula-safe CSV', () => {
    const csv = [
      'Card,Card Number,Cardholder,Post Date,Trans Date,Description,Ref No.,Amount (SGD),Type',
      '"PREFERRED VISA 1,282.81   50.00",0000-0000-0000-1234,SYNTHETIC USER,02 JAN,02 JAN,PAYMT THRU E-BANK/HOMEB/CYBERB (EP1),,400.00,Credit',
      '"PREFERRED VISA 1,282.81   50.00",0000-0000-0000-1234,SYNTHETIC USER,31 DEC,29 DEC,FAIRPRICE FINEST SINGAPORE,7410380628500001,64.20,Debit',
      '"PREFERRED VISA 1,282.81   50.00",0000-0000-0000-1234,SYNTHETIC USER,05 JAN,03 JAN,=CMD|TEST SHOP,7410380628500002,15.00,Debit',
    ].join('\n');

    const res = parseBankCsv(csv, 'preferred-visa-12th-january-2026.csv', {
      ...baseOpts,
      existingTxns: [
        {
          id: 'existing-1',
          date: '2025-12-29',
          type: 'Expense',
          category: 'Groceries',
          amountSgd: 64.2,
          note: 'FAIRPRICE FINEST SINGAPORE',
          externalRef: '7410380628500001',
        },
      ],
    });

    expect(res.kind).toBe('checkmcc_csv');
    expect(res.accountName).toBe('UOB Preferred Visa');
    expect(res.inferredYearMonth).toBe('2026-01');
    expect(res.rows[0].entryStatus).toBe('Transfer');
    expect(res.rows[1].date).toBe('2025-12-29');
    expect(res.rows[1].isDuplicate).toBe(true);
    expect(res.rows[2].isDuplicate).toBe(false);

    const exported = exportParsedBankStatementToCsv(res);
    expect(exported).toContain("'=CMD|TEST SHOP");
    expect(exported).not.toContain('0000-0000-0000-1234');
    expect(exported).not.toContain('SYNTHETIC USER');
  });

  it('parses DBS & OCBC native CSVs and Beta PDFs cleanly and builds Account balance proposals', () => {
    const dbsCsv = [
      'Account Details,DBS Multiplier',
      'Transaction Date,Reference,Debit Amount,Credit Amount,Transaction Ref1',
      '05 Dec 2026,FAST PAYMENT,22.50,,MCDONALDS SINGAPORE',
      '01 Dec 2026,GIRO SALARY,,5000.00,SALARY PAYMENT CORP',
    ].join('\n');
    const parsedDbs = parseBankCsv(dbsCsv, 'dbs_dec2026.csv', baseOpts);
    expect(parsedDbs.kind).toBe('dbs_csv');
    expect(parsedDbs.rows).toHaveLength(2);
    expect(parsedDbs.rows[0].category).toBe('Hawker & Dining');
    expect(parsedDbs.rows[1].type).toBe('Income');

    const ocbcCsv = [
      'Transaction date,Value date,Description,Withdrawals (SGD),Deposits (SGD)',
      '10/12/2026,10/12/2026,NTUC FAIRPRICE ONLINE,88.40,',
      '11/12/2026,11/12/2026,BONUS INTEREST,,18.20',
    ].join('\n');
    const parsedOcbc = parseBankCsv(ocbcCsv, 'ocbc_dec2026.csv', baseOpts);
    expect(parsedOcbc.kind).toBe('ocbc_csv');
    expect(parsedOcbc.rows).toHaveLength(2);
    expect(parsedOcbc.rows[0].category).toBe('Groceries');

    const ocbcBetaPdf = [
      makePage(1, [
        [[50, 'OCBC Bank Statement 30 Nov 2026']],
        [[50, '10 Nov'], [130, 'GRABFOOD SINGAPORE'], [360, '18.90'], [500, '981.10']],
        [[50, '11 Nov'], [130, 'SALARY PAYMENT'], [440, '3,000.00'], [500, '3,981.10']],
      ]),
    ];
    const parsedOcbcPdf = parseBankPdfPages(ocbcBetaPdf, 'ocbc_stmt.pdf', baseOpts);
    expect(parsedOcbcPdf.kind).toBe('ocbc_pdf');
    expect(parsedOcbcPdf.isBeta).toBe(true);
    expect(parsedOcbcPdf.rows).toHaveLength(2);

    const proposals = buildBankAccountProposals(
      [
        {
          ...parsedDbs,
          accountName: 'DBS Multiplier',
          accountKind: 'Cash',
          closingBalance: 21000,
          statementDate: '2026-12-10',
        },
      ],
      starter.accounts,
    );
    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({
      accountId: 'acc-dbs',
      oldBalanceSgd: 8450,
      newBalanceSgd: 21000,
    });

    const combined = exportCombinedBankStatementsToCsv([parsedDbs, parsedOcbc], [
      ...parsedDbs.rows,
      { ...parsedOcbc.rows[0], included: true, subcategory: 'Online Groceries' },
      { ...parsedOcbc.rows[1], included: false },
    ]);
    const combinedLines = combined.split('\n');
    expect(combinedLines[0]).toContain('StatementFile,Institution,Date,PostDate,Account,Description,Type,Category,Subcategory');
    expect(combinedLines).toHaveLength(4); // header + 2 DBS + 1 included OCBC (excluded OCBC filtered out)
    expect(combined).toContain('Online Groceries');
    expect(combined).not.toContain('BONUS INTEREST');
  });

  it('routes Citibank SG and HSBC SG CSV & PDF statements to beta parsers with synthetic-first warnings', () => {
    const citiCsv = [
      'Citibank Singapore Statement Export (Synthetic)',
      'Date,Description,Debit,Credit',
      '12/12/2026,SYNTH CAFE SINGAPORE,12.80,',
      '13/12/2026,SYNTH REBATE,,5.00',
    ].join('\n');
    const parsedCitiCsv = parseBankCsv(citiCsv, 'citi_sg_dec2026.csv', baseOpts);
    expect(parsedCitiCsv.institution).toBe('CITI');
    expect(parsedCitiCsv.kind).toBe('citi_csv');
    expect(parsedCitiCsv.isBeta).toBe(true);
    expect(parsedCitiCsv.accountName).toBe('Citibank SG Account');
    expect(parsedCitiCsv.rows).toHaveLength(2);
    expect(parsedCitiCsv.warnings[0]).toMatch(/Beta/i);
    expect(parsedCitiCsv.warnings[0]).toMatch(/synthetic-first/i);

    const hsbcCsv = [
      'Date,Description,Amount',
      '2026-12-14,=EVIL SYNTH MERCHANT,29.90',
    ].join('\n');
    const parsedHsbcCsv = parseBankCsv(hsbcCsv, 'hsbc_everyday_dec2026.csv', baseOpts);
    expect(parsedHsbcCsv.institution).toBe('HSBC');
    expect(parsedHsbcCsv.kind).toBe('hsbc_csv');
    expect(parsedHsbcCsv.isBeta).toBe(true);
    expect(parsedHsbcCsv.accountName).toBe('HSBC SG Account');
    expect(parsedHsbcCsv.rows).toHaveLength(1);
    expect(parsedHsbcCsv.warnings[0]).toMatch(/Beta/i);
    expect(exportParsedBankStatementToCsv(parsedHsbcCsv)).toContain("'=EVIL SYNTH MERCHANT");

    const citiBetaPdf = [
      makePage(1, [
        [[50, 'CITIBANK SINGAPORE CREDIT CARD STATEMENT 15 Dec 2026']],
        [[50, '10 Dec'], [130, 'SYNTH GROCERY'], [360, '45.20']],
      ]),
    ];
    const parsedCitiPdf = parseBankPdfPages(citiBetaPdf, 'citi_cc_stmt.pdf', baseOpts);
    expect(parsedCitiPdf.institution).toBe('CITI');
    expect(parsedCitiPdf.kind).toBe('citi_pdf');
    expect(parsedCitiPdf.isBeta).toBe(true);
    expect(parsedCitiPdf.accountKind).toBe('CreditCard');
    expect(parsedCitiPdf.rows).toHaveLength(1);
    expect(parsedCitiPdf.warnings[0]).toMatch(/synthetic-first/i);

    const hsbcBetaPdf = [
      makePage(1, [
        [[50, 'HSBC Singapore Account Statement 15 Dec 2026']],
        [[50, '11 Dec'], [130, 'SYNTH DINING'], [360, '18.50'], [500, '981.50']],
      ]),
    ];
    const parsedHsbcPdf = parseBankPdfPages(hsbcBetaPdf, 'hsbc_stmt.pdf', baseOpts);
    expect(parsedHsbcPdf.institution).toBe('HSBC');
    expect(parsedHsbcPdf.kind).toBe('hsbc_pdf');
    expect(parsedHsbcPdf.isBeta).toBe(true);
    expect(parsedHsbcPdf.rows).toHaveLength(1);
    expect(parsedHsbcPdf.warnings[0]).toMatch(/synthetic-first/i);
  });
});

