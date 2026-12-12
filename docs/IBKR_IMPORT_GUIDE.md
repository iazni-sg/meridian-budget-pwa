# Interactive Brokers (IBKR) CSV Import Guide

Meridian lets you import your Interactive Brokers (**IBKR**) portfolio directly in your browser using official IBKR CSV downloads — no broker login, API key, or third-party server needed.

> **Privacy First:** Meridian reads your CSV **100% locally inside your browser**. Before anything touches your local vault or Google Sheet, Meridian automatically discards your IBKR account number, full legal name, bank deposit details, and withdrawal records.

---

## Which IBKR CSV Should I Download & Upload?

IBKR offers several statement types. If you want the simplest, most reliable workflow, **use the Year-to-Date (YTD) Activity Statement** as your main file.

| Rank | Statement Type in IBKR | When to Use It | What Meridian Imports | Notes & Limitations |
| :-: | :--- | :--- | :--- | :--- |
| ⭐ **#1 Best** | **Activity Statement — Year-to-Date (YTD)** | **Best All-in-One** *(recommended every week or month, or after making trades)* | Latest **Open Positions**, exact **Listing Exchanges**, **YTD Trades**, & **YTD Dividends** | Always up to date with your true share counts, average cost, and native currencies (`USD`, `GBP`, `HKD`, `SGD`, `EUR`, `CNH`). |
| ⚡ **#2 Fast Sync** | **Activity Statement — Daily** | **Quick Holdings Refresh** *(right after a single day's buy/sell)* | Latest **Open Positions** as of that day | Lightweight and fast. If no trades or dividends happened on that single day, only your open holdings update. |
| 📚 **#3 History** | **Transaction History — Custom Dates** *(e.g. Account Setup → Today)* | **Multi-Year Dividend Backfill** *(optional 1-time import for prior years)* | Past **Dividends** *(in account base currency)* and Buy/Sell rows | **Do NOT use to build current holdings.** IBKR's Transaction History CSV omits your Open Positions summary, omits the Listing Exchange column (`LON:`, `HKG:`, etc.), and omits corporate actions such as **stock splits, ticker renames, and position transfers**. |
| ⚠️ **Archive** | **Activity Statement — Monthly** | Reviewing a closed month *(optional)* | Open Positions frozen at month-end | Misses any trades made after month-end. Prefer **YTD** instead. |
| 🗂️ **Archive** | **Activity Statement — Annual** | Old closed tax years *(optional archive)* | Past year's trades & dividends | **Never overwrite current holdings** with a prior year's Annual statement — switch the modal to **Append Trades / Dividends** if you import an old year. |

### Recommended Routine for Everyday Users
1. **Weekly / Monthly (Normal Routine):** Download **Activity Statement → Year to Date (YTD) → CSV** and upload it in **Update Current Holdings** mode.
2. **Optional 1-Time Multi-Year Dividend Setup:** If you opened your IBKR account years ago and want old dividend history too, upload a **Transaction History** CSV from account setup up to the end of last year using **Append Trades / Dividends** with *Buy/Sell Trades* unchecked and *Dividends* checked — then upload this year's **YTD Activity Statement** for live holdings + this year's dividends.

---

## Step 1: How to Download the CSV from IBKR

### Option A: Activity Statement (Recommended — YTD or Daily)
1. Sign in to **IBKR Client Portal** (`interactivebrokers.com` or `interactivebrokers.com.sg` in your browser).
2. Open the menu and go to **Performance & Reports** → **Statements**.
3. Under **Default Statements**, click **Activity**.
4. Set:
   - **Period:** Choose **Year to Date** *(recommended)* or **Daily**.
   - **Format:** Click **CSV** (do **not** pick PDF or HTML).
5. Save the `.csv` file to your iPhone Files app, iPad, or Mac.

### Option B: Transaction History (Optional Multi-Year Dividend Backfill)
1. In **IBKR Client Portal**, open **Performance & Reports** → **Transaction History**.
2. Pick your **Custom Date Range** (for example, from your first funding year up to `Dec 31` of last year).
3. Click **Export / Download CSV**.

---

## Step 2: How to Upload into Meridian

1. Open **Meridian** and tap the **Invest** tab (bottom bar) → tap **Import IBKR** *(also available inside **Sheets → Backup & Portability → Import IBKR CSV**)*.
2. Tap **Choose File** and pick the IBKR `.csv` file you downloaded.
3. Meridian immediately classifies your statement and shows a banner:
   - **Green (`YTD` / `DAILY`):** Safe to apply **Update Current Holdings** (this keeps manual non-IBKR stocks like `SGX:D05` checked by default).
   - **Amber (`TRANSACTION HISTORY` / `MONTHLY`):** Defaults to **Append Trades / Dividends** (or alerts you that Transaction History omits current positions/splits).
   - **Red (`ANNUAL`):** Reminds you not to overwrite current holdings with a past year's file.
4. **Check Exchange Prefixes (`EXCHANGE:TICKER`):**
   - Meridian automatically translates IBKR exchanges into `GOOGLEFINANCE` format:
     - `NASDAQ` / `NYSE` / `BATS` → `NASDAQ:...`, `NYSE:...`, `BATS:...`
     - `LSEETF` / `LSE` (London ETFs in USD or GBP) → `LON:...` (for example `LON:CSPX`)
     - `SEHK` (Hong Kong stocks with auto zero-padding) → `HKG:0700`
     - `SGX` (Singapore) → `SGX:...`
   - Any ticker without an exchange column shows a **"Verify exchange"** badge so you can edit it directly in the preview box before importing.
5. Tap **Confirm Import**.
6. *(Live Google Sheets users)* Tap **Sync** in Meridian's top header bar to push the updated `Investment_Txns` rows to your Google Sheet and let `GOOGLEFINANCE` refresh live prices and FX rates (`USD`, `GBP`, `HKD`, `EUR`, `CNH` → `SGD`).

---

## Undo, Safety & Risks to Know

### Automatic Snapshot Before Every Import
Every time you click **Confirm Import**, Meridian automatically saves a local backup named **`Pre-IBKR Import`** in **Sheets → Snapshot History** before touching your portfolio. If anything looks wrong, open **Sheets → Snapshot History** and tap **Restore** to undo the entire import in 1 tap.

### Built-In Risks & How Meridian Protects You
| Risk | Why It Happens | How Meridian Handles It |
| --- | --- | --- |
| **Sensitive Account Data** | IBKR CSVs include your account ID, legal name, and bank transfers. | Meridian skips PII sections completely in browser memory — only equity tickers, quantities, costs, and dividends enter app state. |
| **Duplicate Imports** | Re-uploading the same YTD file each month overlaps earlier dividends/positions. | Meridian computes deterministic fingerprints (`Date \| Action \| Ticker \| Shares \| Price \| Currency`) and automatically skips duplicate rows. |
| **Double-Counted Dividends** | Importing an all-time **Transaction History** file (dividends converted to account base currency like `SGD`) plus a **YTD Activity Statement** (dividends in native currency like `USD`) overlaps this year's dates. | Either select `Jan 1 <Year 1> – Dec 31 <Last Year>` for Transaction History, or uncheck *Include Dividends* on one of the two imports for overlapping years. |
| **Splits / Transfers Distortion** | **Transaction History** does not include corporate action share adjustments or ACATS transfers, so net `Buy - Sell` shares can disagree with your actual brokerage holdings. | Meridian hides **Update Current Holdings** for Transaction History files and leaves *Include Buy/Sell Trades* unchecked by default so you keep using **Activity Statement (YTD/Daily)** for true open shares. |
| **Spreadsheet Formula Injection** | Malicious or malformed CSV descriptions starting with `=`, `+`, `-`, `@`. | Every security description and note is sanitized via OWASP-compliant formula neutralization before touching app state or Google Sheets. |

### Why CSV Upload Instead of Broker MCP / Live API?
1. **Zero Server & Zero Credentials Exposure:** IBKR Web API / CP Gateway / MCP bridges require running an always-on local gateway daemon or managing OAuth brokerage keys, which a free static PWA on GitHub Pages cannot safely host without exposing your brokerage session.
2. **Read-Only Isolation:** A CSV file can never execute orders, transfer cash, or trigger 2FA/session expiry loops — and updating your statement takes 10 seconds once a week or after trades.

## Multi-file Smart Merge (Stage 5)
Select several IBKR CSVs at once (e.g. your YTD Activity Statement and a Transaction History export). Meridian merges them: the Activity Statement is authoritative for open positions, dividends reported in both USD and SGD within ±1 day are de-duplicated, and well-known tickers (e.g. VTI, VWRA, BABA) get their exchange pre-filled. Review the 4-bucket diff before confirming.
