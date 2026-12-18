---
name: meridian-parser-tdd
description: Strict Red-Green TDD workflow for adding or updating Singapore bank PDF/CSV, Check-MCC, and IBKR statement parsers and recurring reconciliation in Meridian PWA with synthetic anonymized fixtures and OWASP formula-injection defenses.
---

# Meridian Statement Parser & Financial Engine TDD Skill

Use this skill whenever adding a new bank/broker statement format (DBS/POSB, UOB, OCBC, Citibank, HSBC, Check-MCC, IBKR, Moomoo, Syfe, Endowus) or updating transaction deduplication and recurring payment detection in `src/services/`.

## 1. Strict Red-Green-Refactor Loop

Follow test-driven development rigorously before touching parser or engine implementation files:
1. **RED:** Write failing tests first in the matching Vitest suite (`src/services/__tests__/bankStatementParser.test.ts`, `ibkrParser.test.ts`, `recurringDetector.test.ts`, `driveStatements.test.ts`, `calculations.test.ts`, or a new dedicated `*.test.ts`) using **100% synthetic, anonymized fixtures**. Run `npx vitest run <test-file>` and verify it fails for the expected missing behavior.
2. **GREEN:** Write the minimal pure TypeScript logic in `src/services/` (`bankStatementParser.ts`, `pdfTextExtractor.ts`, `ibkrParser.ts`, `recurringDetector.ts`, etc.) to make all tests pass cleanly.
3. **REFACTOR:** Keep parser helpers pure, modular, and strictly typed (`0` `tsc -b` errors, `0` `oxlint` warnings), then re-run the entire Vitest suite (`npm test`).

## 2. Privacy & Client-Side Security Bounds

- **100% Browser-Local Execution:** All CSV and PDF extraction (`pdfjs-dist` worker) runs strictly in browser memory. Never upload raw statements, filenames, or account numbers to any backend.
- **Zero Real Fixtures:** Never embed real user statement lines, names, masked/unmasked card digits, or real brokerage account numbers in tests, comments, or fixtures. Always generate synthetic merchant strings, round sample amounts, and clearly fake IDs (e.g., `SYNTH001`).
- **Resource Limits:** Enforce Meridian's file count and size caps (`<= 25 MB` per file, `<= 50` files per batch) and reject encrypted/corrupted files cleanly without uncaught promise rejections.
- **OWASP Formula-Injection Defense:** Every parsed merchant, description, ticker, account label, note, or category destined for Google Sheets or CSV export MUST flow through `sanitizeForSheetCell` and `sanitizeCsvField` (`src/security/sanitize.ts`).

## 3. Financial Reconciliation Invariants

Verify every new parser or detector preserves these core invariants:
- **`Import_Log` Deduplication:** Assign deterministic import fingerprints (`sourceHash` / composite key) so re-uploading overlapping date ranges skips exact duplicates instead of inflating expenses or holdings.
- **Credit Card Repayments & Own-Account Transfers:** Tag credit card bill payments and self-transfers with `entryStatus: 'Transfer'` so Spend, Income, and 50/30/20 buckets never double-count card settlements.
- **Brokerage Funding (`Savings` vs. `Transfer`):** Tag outbound funding transfers to brokers (e.g., Interactive Brokers) with `type: 'Savings'` and `entryStatus: 'Cleared'` so Money Saved and 50/30/20 Savings track contributions accurately.
- **1-to-1 Recurring Overlap Sync:** Reconcile imported charges against active `Recurring` schedules (`recurringDetector.ts`). Upgrade overlapping manual / *"Log & Advance"* placeholders in-place into strictly `1` transaction without double-advancing `nextDueDate`.
- **4-Bucket Human Confirmation Diff:** Never silently write imported statements to React state or Google Sheets — route every batch through the review modal preview (**New Transactions / Trades**, **Updated Balances / Holdings**, **Skipped Duplicates**, **Recurring Suggestions**) for explicit user confirmation.
