# Singapore Bank PDF & CSV Import Guide (Non-Technical)

Meridian includes a built-in **SG Bank PDF & CSV Extractor** that reads your Singapore bank and credit card statements directly inside your browser — keeping sensitive financial files off third-party servers.

---

## Supported Singapore Banks & Formats

| Bank & Statement Type | Support Status | Notes |
| --- | --- | --- |
| **UOB Bank Account PDF** (eStatement) | **Verified** | Extracts deposits, withdrawals, opening/closing balance, reconciles running balances (`discrepancy = 0.00`), and proposes updated Cash/Savings balance. |
| **UOB Credit Card PDF** (eStatement) | **Verified** | Supports UOB Preferred Platinum Visa, Preferred Visa, One Card, PRVI Miles, Lady's, EVOL, etc. Handles `CR` repayments, foreign currency notes, `Ref No.` deduplication, and Dec → Jan year rollover. |
| **Check-MCC CSV Exports** | **Verified** | Imports card CSVs from Check-MCC tools, automatically strips card-title balance bleed (e.g. `PREFERRED VISA 1,282.81   50.00` → `UOB Preferred Visa`), and deduplicates by `Ref No.` |
| **DBS / POSB & OCBC Native CSVs** | **Verified** | Parses Transaction Date, Debit/Withdrawal, Credit/Deposit, and Description directly from internet banking exports. |
| **DBS / POSB & OCBC Text PDFs** | **Beta** | Text-based PDFs are parsed locally with a clear **Beta** badge. Always inspect Debit vs Credit rows before confirming, or export native CSV from DBS/OCBC for fastest accuracy. |
| **HSBC / Scanned Image PDFs** | **Not Supported** | Scanned/rasterized PDFs require heavy OCR libraries (~15 MB+) and are intentionally excluded to keep the iPhone PWA fast and offline-capable. Export as CSV if available. |

---

## Step-by-Step iPhone Safari Workflow (with iCloud Drive)

1. Download your monthly bank/credit card **PDF eStatement** (or CSV) from the **UOB TMRW**, **DBS Digibank**, or **OCBC Digital** app into the iPhone **Files** app (e.g., an iCloud Drive folder).
2. Open **Meridian** from your iPhone Home Screen (or Safari) → tap either:
   - **Activity** tab → **Import Bank**, or
   - **Sheets** tab → **4. Snapshots & Portability** → **Import Bank PDF / CSV**.
3. Tap the upload box and select **one or more** `.pdf` and/or `.csv` files together.
   - *Password-Protected PDF:* If a bank PDF asks for a password, Meridian prompts inline in memory, unlocks the PDF locally on your device, and wipes the password immediately after parsing.
4. For any Check-MCC CSV whose filename omits the month/year, verify the **Statement Month** selector inside the card.
5. *(Optional)* Tap **Download Clean CSV** on any parsed PDF card to export an OWASP formula-safe CSV copy back into iCloud Drive/Files — handy when a bank only gave you a PDF.

---

## Preventing Double-Counting with Internal Transfers

When you pay your UOB Credit Card from your UOB Bank Account, two statements see the movement:
- Your **Bank Account** shows a debit (e.g., `mBK-UOB Cards` or `GIRO`), and
- Your **Credit Card** shows a credit (`PAYMT THRU E-BANK`).

Meridian's built-in **SG Merchant Rules** (`src/services/merchantRules.ts`) automatically classify:
- Card repayments (`PAYMT THRU E-BANK`, `mBK-UOB Cards`, `BILL PAYMENT`),
- Own-account FAST transfers (`Funds Trf - FAST`), and
- Brokerage funding (`INTERACTIVE BROKERS`)

as **`Transfer`** instead of `Expense` or `Income`:
- **`Transfer`** rows **are still saved** in Google Sheets (`Transactions` column `L`) and visible under **Activity → Transfers** for a complete audit trail.
- **`Transfer`** and **`Excluded`** rows are **excluded automatically** from your **50/30/20 Overview** totals, **Net Cashflow**, and Google Sheets **`Budgets` `SUMIFS`** formulas so internal moves never inflate spending or savings.

---

## Automatic Recurring Sync, Deduplication & Overlap Merging

Every **SG Bank & Credit Card PDF/CSV** upload automatically reconciles against your active **Recurring** schedules (note: **IBKR CSVs** are investment transfers/trades and are intentionally excluded from recurring bill matching):

- **Matches Active Recurring Bills & Income:** Uploaded `Cleared` rows are matched by normalized merchant stem and amount tolerance against your active Recurring items and surfaced inside **Recurring Schedule Sync & Overlap Check**.
- **Merges Manual & "Log & Advance" Overlaps In-Place:** If you already tapped **Log & Advance** or added a manual placeholder transaction during the same billing cycle window, Meridian upgrades that existing entry in-place with the statement's exact date, settled amount, card/account name, and `ExternalRef` — keeping **strictly 1 transaction** with **zero duplicates**.
- **Never Double-Advances `NextDueDate`:** If a schedule's `NextDueDate` is already past the statement transaction date (e.g., already rolled forward via *Log & Advance*), Meridian links the bank row without advancing `NextDueDate` a second time.
- **Opt-In Baseline Amount Updates:** If a utility/telco bill or foreign-currency subscription drifted slightly from the schedule's saved amount, you can opt in to update the schedule baseline for future months (`updateScheduleAmount`).
- **Combined Multi-Month Pattern Detection:** New repeated merchants are detected across both the current upload and prior `Transactions` history (deduplicated so previously imported rows are never double-counted) and can either be added immediately or checked via **Add on Confirm Import**.

---

## Human Confirmation Diff, Snapshots & Google Sheets Auto-Sync

Before writing a single change, Meridian displays an expanded **Human Confirmation Diff Summary**:

1. **`New Txns` (`+`)** — Net-new bank rows included after deduplicating by `ExternalRef`.
2. **`Merged Overlaps` (`~`)** — Existing manual or *"Log & Advance"* entries upgraded in-place into verified bank entries.
3. **`Recurring Sync`** — Active recurring schedules updated plus any opted-in new recurring schedules.
4. **`Edited Accounts` (`~`)** — Proposed Account balance updates from closing balances / card statements (`Old -> New SGD`, toggleable per account).
5. **`Skipped / Dups` (`=`)** — Previously imported or manually unchecked rows.

When you tap **Confirm Import**:
- Meridian first saves a local **`Pre-Bank Import`** snapshot in the **Sheets** vault so you can roll back in one tap.
- If **Auto-sync** is enabled and you are connected in Live Mode (via either **Seamless Apps Script Bridge** or **Google OAuth**), Meridian automatically pushes updated `Transactions`, `Recurring`, `Accounts`, `Merchant_Rules`, and `Import_Log` tabs to Google Sheets.

---

## Limitations & Privacy / Security Guarantees

- **100% Browser-Local Extraction:** `pdfjs-dist` runs locally inside your browser using a bundled Web Worker (`worker-src 'self' blob:`). Neither your PDFs, CSVs, nor extracted rows are uploaded to any third-party backend.
- **Automatic PII Scrubbing:** Descriptions are scrubbed locally before saving or exporting to mask 16-digit card numbers, bank account numbers, reference suffixes, and page-1 statement holder names.
- **PDF Layout Sensitivity:** Banks occasionally tweak eStatement PDF column positions. Always review the **Balance Check** indicator and the editable row list before confirming.
- **CSV Injection Guard:** Exported CSVs and synced Google Sheet cells neutralize leading `=`, `+`, `-`, `@`, tab, and CR triggers per OWASP guidelines.
- **Public Device Precaution:** Enable Meridian's **AES-256-GCM PIN Lock** (Sheets tab → Card 5) if anyone else can access your device; note that Google OAuth tokens stay strictly in memory while the tab is open.
