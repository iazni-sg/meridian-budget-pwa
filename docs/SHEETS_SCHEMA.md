# Meridian Google Sheets Schema (v2) & Live Formulas

Meridian stores financial data in an 8-tab **Schema v2** Google Spreadsheet defined in [`src/services/sheetsSchema.ts`](../src/services/sheetsSchema.ts) (preserving full backward compatibility with v1 6-tab sheets). You can let Meridian generate the entire workbook automatically via **Create / Reset Sheet**, upgrade an existing v1 sheet non-destructively via **Upgrade Sheet to Schema v2**, or inspect the layout below.

---

## Workbook Tabs Overview

Every Meridian workbook contains **6 required core tabs** plus **2 Schema v2 automation tabs**, each with row 1 frozen (`frozenRowCount: 1`):

1. **`Transactions`** (`A1:L`) — Expense, Income, and Savings ledger (v2 adds `Account`, `ImportSource`, `ExternalRef`, `EntryStatus`)
2. **`Budgets`** (`A1:F`) — 50/30/20 category limits + live `SUMIFS` spending rollups (excluding `Transfer` and `Excluded` rows)
3. **`Recurring`** (`A1:H`) — Scheduled bills and automated savings commitments
4. **`Investment_Txns`** (`A1:I`) — Multi-currency `BUY`, `SELL`, and `DIVIDEND` ledger
5. **`Holdings`** (`A1:Q`) — Formula-driven live portfolio table powered by `GOOGLEFINANCE`
6. **`Accounts`** (`A1:G`) — Cash, Savings, Debt, and Credit Card balances for Net Worth
7. **`Merchant_Rules`** (`A1:F`, *Schema v2*) — Local Singapore pattern rules assigning categories, types, and `Transfer` status
8. **`Import_Log`** (`A1:I`, *Schema v2*) — Immutable audit trail of Bank & IBKR imports (`Added`, `Edited`, `Removed`, `SnapshotID`)

---

## Exact Column Definitions

### 1. `Transactions` (`A1:L`)

| Col | Header | Format / Allowed Values | Notes |
| --- | --- | --- | --- |
| `A` | `ID` | String (unique) | e.g., `txn-dec-01` |
| `B` | `Date` | `YYYY-MM-DD` | Strict calendar ISO date |
| `C` | `Type` | `Expense` \| `Income` \| `Savings` | Case-insensitive normalization on read |
| `D` | `Category` | String | Matches `Budgets.Category` for 50/30/20 rollups |
| `E` | `Amount_SGD` | Number (`>= 0`) | Amount in SGD |
| `F` | `Note` | String | Sanitized against formula injection and scrubbed of PII |
| `G` | `RecurringID` | String (optional) | Links logged bills back to `Recurring.ID` |
| `H` | `SplitGroupID` | String (optional) | Groups split transactions created together |
| `I` | `Account` | String (optional, v2) | Bank account or credit card name (e.g., `UOB Preferred Visa`) |
| `J` | `ImportSource` | String (optional, v2) | e.g., `UOB-Bank-PDF`, `UOB-CC-PDF`, `CheckMCC-CSV`, `DBS-CSV` |
| `K` | `ExternalRef` | String (optional, v2) | Bank `Ref No.` or deterministic content hash for deduplication |
| `L` | `EntryStatus` | `Cleared` \| `Transfer` \| `Excluded` (v2) | `Transfer` and `Excluded` are stored for audit but excluded from 50/30/20 and `Budgets!E:F` |

### 2. `Budgets` (`A1:F`)

| Col | Header | Format / Allowed Values | Notes |
| --- | --- | --- | --- |
| `A` | `ID` | String (unique) | e.g., `bgt-hdb` |
| `B` | `Category` | String | e.g., `HDB / Rent`, `Motorcycle Servicing & Repair`, `Holiday Trips` |
| `C` | `Bucket` | `Needs` \| `Wants` \| `Savings` | Drives 50/30/20 allocation cards |
| `D` | `MonthlyLimit_SGD` | Number (`>= 0`) | Monthly SGD spending/savings target |
| `E` | `SpentThisMonth_SGD` | **Formula (Read-Only)** | `SUMIFS` over `Transactions` (`<>Income`, `<>Transfer`, `<>Excluded`) |
| `F` | `Remaining_SGD` | **Formula (Read-Only)** | `=D{row}-E{row}` |

### 3. `Recurring` (`A1:H`)

| Col | Header | Format / Allowed Values | Notes |
| --- | --- | --- | --- |
| `A` | `ID` | String (unique) | e.g., `rec-hdb` |
| `B` | `Name` | String | Display name of the bill or transfer |
| `C` | `Category` | String | Category assigned when logged via **Log & Advance** |
| `D` | `Amount_SGD` | Number (`>= 0`) | Amount per billing cycle |
| `E` | `Frequency` | `Weekly` \| `Biweekly` \| `Monthly` \| `Quarterly` \| `Yearly` | Used to compute monthly commitment & advance dates |
| `F` | `NextDueDate` | `YYYY-MM-DD` | Advances in UTC with month-end clamping (e.g., Jan 31 → Feb 28) |
| `G` | `Active` | `TRUE` \| `FALSE` | Paused items (`FALSE`) are excluded from monthly committed total |
| `H` | `Note` | String (optional) | Optional notes |

### 4. `Investment_Txns` (`A1:I`)

| Col | Header | Format / Allowed Values | Notes |
| --- | --- | --- | --- |
| `A` | `ID` | String (unique) | e.g., `inv-01` |
| `B` | `Date` | `YYYY-MM-DD` | Trade or dividend date |
| `C` | `Action` | `BUY` \| `SELL` \| `DIVIDEND` | Ledger action |
| `D` | `ExchangeTicker` | `EXCHANGE:TICKER` | **Mandatory format** (e.g., `NASDAQ:NVDA`, `NYSE:VOO`, `SGX:D05`, `LON:CSPX`, `HKG:0700`) |
| `E` | `Shares` | Number (`>= 0`) | Share quantity (`> 0` for `BUY`/`SELL`, `0` or `1` for `DIVIDEND`) |
| `F` | `PricePerShare` | Number (`>= 0`) | Native currency price (or dividend amount) |
| `G` | `Fee` | Number (`>= 0`) | Brokerage/clearing fee in native currency (default `0`) |
| `H` | `Currency` | `SGD` \| `USD` \| `GBP` \| `HKD` \| `EUR` \| `CNH` | Native trade or dividend currency (`CNY` normalizes to `CNH`) |
| `I` | `Note` | String (optional) | Trade notes |

### 5. `Holdings` (`A1:Q` — 100% Formula-Driven, Rows `2..41`)

| Col | Header | Source / Formula Purpose |
| --- | --- | --- |
| `A` | `ExchangeTicker` | `UNIQUE(FILTER(...))` spilling distinct tickers from `Investment_Txns!D2:D` |
| `B` | `Name` | `GOOGLEFINANCE(A{r}, "name")` |
| `C` | `Currency` | First matching non-`DIVIDEND` (`BUY`/`SELL`) currency from `Investment_Txns!H2:H`, falling back to any row (`USD` default) |
| `D` | `Shares` | Net shares (`BUY` minus `SELL` via `SUMIFS`) |
| `E` | `AvgCost` | Weighted average cost per share including `BUY` fees |
| `F` | `LivePrice` | `GOOGLEFINANCE(A{r}, "price")` |
| `G` | `DayChange` | `GOOGLEFINANCE(A{r}, "change")` |
| `H` | `DayChangePct` | `GOOGLEFINANCE(A{r}, "changepct")` |
| `I` | `High52` | `GOOGLEFINANCE(A{r}, "high52")` |
| `J` | `Low52` | `GOOGLEFINANCE(A{r}, "low52")` |
| `K` | `PE` | `GOOGLEFINANCE(A{r}, "pe")` |
| `L` | `MarketCap` | `GOOGLEFINANCE(A{r}, "marketcap")` |
| `M` | `FX_to_SGD` | `1` for `SGD`, or `GOOGLEFINANCE("CURRENCY:"&IF(C{r}="CNH","CNY",C{r})&"SGD")` |
| `N` | `MarketValue_SGD` | `D{r} * F{r} * M{r}` |
| `O` | `TotalGain_SGD` | `(F{r} - E{r}) * D{r} * M{r}` |
| `P` | `Dividends_Native` | `SUMIFS` of `DIVIDEND` payouts in native currency |
| `Q` | `Sparkline30D` | Comma-separated 30-day closing prices via `QUERY(GOOGLEFINANCE(...))` |

### 6. `Accounts` (`A1:G`)

| Col | Header | Format / Allowed Values | Notes |
| --- | --- | --- | --- |
| `A` | `ID` | String (unique) | e.g., `acc-dbs` |
| `B` | `Name` | String | e.g., `DBS Multiplier`, `OCBC 360`, `Citi Cash Back Card` |
| `C` | `Kind` | `Cash` \| `Savings` \| `Debt` \| `CreditCard` | `Cash`/`Savings` add to Net Worth; `Debt`/`CreditCard` subtract |
| `D` | `Balance_SGD` | Number | Positive balance (or positive amount owed for liabilities) |
| `E` | `Institution` | String | Bank or card issuer |
| `F` | `UpdatedAt` | `YYYY-MM-DD` | Last balance update date |
| `G` | `Note` | String (optional) | Optional notes |

### 7. `Merchant_Rules` (`A1:F`, *Schema v2*)

| Col | Header | Format / Allowed Values | Notes |
| --- | --- | --- | --- |
| `A` | `ID` | String (unique) | Rule ID (e.g., `rule-card-repayment`) |
| `B` | `Pattern` | String | Pipe-delimited case-insensitive substring matchers (ReDoS-safe) |
| `C` | `Category` | String | Default assigned budget category |
| `D` | `Type` | `Expense` \| `Income` \| `Savings` | Default assigned transaction type |
| `E` | `EntryStatus` | `Cleared` \| `Transfer` \| `Excluded` | Optional status override (e.g., `Transfer` for repayments/brokers) |
| `F` | `Active` | `TRUE` \| `FALSE` | Whether the rule applies during statement imports |

### 8. `Import_Log` (`A1:I`, *Schema v2*)

| Col | Header | Format / Allowed Values | Notes |
| --- | --- | --- | --- |
| `A` | `ID` | String (unique) | Import event ID (`imp-...`) |
| `B` | `Timestamp` | ISO 8601 String | UTC import timestamp |
| `C` | `SourceType` | `Bank` \| `IBKR` | Importer source |
| `D` | `Institution` | String | e.g., `UOB`, `DBS`, `OCBC`, `Interactive Brokers` |
| `E` | `StatementPeriod` | String | Statement period label or date |
| `F` | `Added` | Number (`>= 0`) | Added transaction/holding rows |
| `G` | `Edited` | Number (`>= 0`) | Updated account balances or modified holdings |
| `H` | `Removed` | Number (`>= 0`) | Replaced rows (`0` for Bank imports) |
| `I` | `SnapshotID` | String | Linked `Pre-Bank Import` / `Pre-IBKR Import` local backup ID |

---

## Input-Only Sync Ranges (Protecting Your Formulas)

During normal bidirectional sync (`syncAllInputTabs` in [`src/services/sheetsApi.ts`](../src/services/sheetsApi.ts)), Meridian clears and writes **only input columns** (`V2_INPUT_COLUMN_RANGES`) using `valueInputOption: 'USER_ENTERED'`:

| Tab | Synced Input Range | Protected Formula Columns (Never Overwritten on Sync) |
| --- | --- | --- |
| `Transactions` | `Transactions!A2:L` | *(None)* |
| `Budgets` | `Budgets!A2:D` | **`Budgets!E:F`** (`SpentThisMonth_SGD`, `Remaining_SGD`) |
| `Recurring` | `Recurring!A2:H` | *(None)* |
| `Investment_Txns` | `Investment_Txns!A2:I` | *(None)* |
| `Holdings` | *(Not synced)* | **`Holdings!A:Q`** (entire sheet remains formula-driven) |
| `Accounts` | `Accounts!A2:G` | *(None)* |
| `Merchant_Rules` | `Merchant_Rules!A2:F` | *(None)* |
| `Import_Log` | `Import_Log!A2:I` | *(None)* |

> When upgrading from v1 (6 tabs, `Transactions!A1:H`), `ensureSchemaV2` non-destructively appends `Merchant_Rules` and `Import_Log`, extends `Transactions!A1:L1` headers, and upgrades `Budgets!E:F` formulas without deleting your existing rows.

---

## Copy-Pasteable Formulas

### `Budgets` Formulas (for Row `2`)

- **Cell `E2` (`SpentThisMonth_SGD`):**

```excel
=SUMIFS(Transactions!$E$2:$E, Transactions!$D$2:$D, B2, Transactions!$C$2:$C, "<>Income", Transactions!$L$2:$L, "<>Transfer", Transactions!$L$2:$L, "<>Excluded", Transactions!$B$2:$B, ">="&TEXT(EOMONTH(TODAY(),-1)+1,"yyyy-mm-dd"), Transactions!$B$2:$B, "<="&TEXT(EOMONTH(TODAY(),0),"yyyy-mm-dd"))
```

- **Cell `F2` (`Remaining_SGD`):**

```excel
=D2-E2
```

### `Holdings` Formulas (for Row `2`, copy `B2:Q2` down to Row `41`)

- **Cell `A2` (`ExchangeTicker` — dynamic array spill, leave `A3:A41` blank):**

```excel
=IFERROR(UNIQUE(FILTER(Investment_Txns!D2:D, Investment_Txns!D2:D<>"")), "")
```

- **Cell `B2` (`Name`):**

```excel
=IF(A2="","",IFERROR(GOOGLEFINANCE(A2,"name"),A2))
```

- **Cell `C2` (`Currency`):**

```excel
=IF(A2="","",IFERROR(INDEX(FILTER(Investment_Txns!$H$2:$H, Investment_Txns!$D$2:$D=A2),1),"USD"))
```

- **Cell `D2` (`Shares`):**

```excel
=IF(A2="","",SUMIFS(Investment_Txns!$E$2:$E,Investment_Txns!$D$2:$D,A2,Investment_Txns!$C$2:$C,"BUY")-SUMIFS(Investment_Txns!$E$2:$E,Investment_Txns!$D$2:$D,A2,Investment_Txns!$C$2:$C,"SELL"))
```

- **Cell `E2` (`AvgCost`):**

```excel
=IF(A2="","",IFERROR((SUMPRODUCT((Investment_Txns!$D$2:$D=A2)*(Investment_Txns!$C$2:$C="BUY"),Investment_Txns!$E$2:$E,Investment_Txns!$F$2:$F)+SUMIFS(Investment_Txns!$G$2:$G,Investment_Txns!$D$2:$D,A2,Investment_Txns!$C$2:$C,"BUY"))/SUMIFS(Investment_Txns!$E$2:$E,Investment_Txns!$D$2:$D,A2,Investment_Txns!$C$2:$C,"BUY"),0))
```

- **Cell `F2` (`LivePrice`):**

```excel
=IF(A2="","",IFERROR(GOOGLEFINANCE(A2,"price"),0))
```

- **Cell `G2` (`DayChange`):**

```excel
=IF(A2="","",IFERROR(GOOGLEFINANCE(A2,"change"),0))
```

- **Cell `H2` (`DayChangePct`):**

```excel
=IF(A2="","",IFERROR(GOOGLEFINANCE(A2,"changepct"),0))
```

- **Cell `I2` (`High52`):**

```excel
=IF(A2="","",IFERROR(GOOGLEFINANCE(A2,"high52"),0))
```

- **Cell `J2` (`Low52`):**

```excel
=IF(A2="","",IFERROR(GOOGLEFINANCE(A2,"low52"),0))
```

- **Cell `K2` (`PE`):**

```excel
=IF(A2="","",IFERROR(GOOGLEFINANCE(A2,"pe"),""))
```

- **Cell `L2` (`MarketCap`):**

```excel
=IF(A2="","",IFERROR(GOOGLEFINANCE(A2,"marketcap"),""))
```

- **Cell `M2` (`FX_to_SGD`):**

```excel
=IF(A2="","",IF(C2="SGD",1,IFERROR(GOOGLEFINANCE("CURRENCY:"&C2&"SGD"),"")))
```

- **Cell `N2` (`MarketValue_SGD`):**

```excel
=IF(A2="","",IFERROR(D2*F2*M2,0))
```

- **Cell `O2` (`TotalGain_SGD`):**

```excel
=IF(A2="","",IFERROR((F2-E2)*D2*M2,0))
```

- **Cell `P2` (`Dividends_Native`):**

```excel
=IF(A2="","",SUMIFS(Investment_Txns!$F$2:$F,Investment_Txns!$D$2:$D,A2,Investment_Txns!$C$2:$C,"DIVIDEND"))
```

- **Cell `Q2` (`Sparkline30D`):**

```excel
=IF(A2="","",IFERROR(JOIN(",",QUERY(GOOGLEFINANCE(A2,"price",TODAY()-30,TODAY()),"select Col2 offset 1",0)),""))
```

---

## Mandatory `EXCHANGE:TICKER` Rule

Every ticker stored in `Investment_Txns` and `Holdings` **must** include its Google Finance exchange prefix in `EXCHANGE:TICKER` format (`^[A-Z0-9.-]{1,10}:[A-Z0-9.-]{1,15}$`):

- **US Equities & ETFs:** `NASDAQ:NVDA`, `NASDAQ:AAPL`, `NYSE:VOO`
- **Singapore SGX Listings:** `SGX:D05` (DBS Group), `SGX:ES3` (SPDR STI ETF)

Bare symbols like `NVDA` or `AAPL` are rejected both in the UI modal and by `validateExchangeTicker` because `GOOGLEFINANCE` can misresolve cross-listed tickers without an explicit exchange prefix. When Google Sheets temporarily returns `#N/A` or `#LOADING...` while refreshing quotes, Meridian's parser and **Sheet Doctor** gracefully preserve the row and fall back cleanly until live quotes resolve.

## Optional v3 tabs & columns (12-Tab Full Schema)
- **`Transactions!M:N`** — `M`: `Subcategory`; **`N`: `Owner`** (optional Track F4 household member tag, e.g., `Self`, `Partner`, `Joint`).
- **`Recurring!I`** — `Type` (`Expense` / `Income` / `Savings`).
- **`Accounts!H:J`** — Optional Track F4 multi-currency & household fields: `Currency` (`SGD`/`USD`/`GBP`/`EUR`/`HKD`/`CNH`), `NativeBalance` (converted via live `CURRENCY:*SGD` rates), and `Owner`. `Kind` accepts `Cash`, `Savings`, `Debt`, `CreditCard`, `CPF_OA`, `CPF_SA`, `CPF_MA`, `CPF_RA`, and `SRS` (CPF/SRS remain strictly distinct from liquid cashflow). Legacy 7-column `Accounts!A1:G` and 13-column `Transactions!A1:M` sheets keep **`100/100`** Sheet Doctor health (`info` `SCHEMA_UPGRADE_AVAILABLE`).
- **`Budgets!G:H`** — Optional `Rollover` (`TRUE` / `FALSE`) and `FlexGroup` (`fixed` / `non_monthly` / `flexible`). Sync writes **`Budgets!A2:D`** and **`Budgets!G2:H`** separately so live `SUMIFS` formulas in **`Budgets!E:F`** are never overwritten. Legacy 6-column `Budgets!A1:F` sheets score **`100/100`** (`info` `SCHEMA_UPGRADE_AVAILABLE`).
- **`Holdings!A2`** filters out zero-share positions (`LET`/`BYROW`, threshold `> 0.0001`).
- Optional **`Settings`** tab (`Key | Value | UpdatedAt`) persists `layout_config`, `theme_mode`, `density_mode`, **`budget_mode`** (`50-30-20` / `flex`), **`ui_preset`** (`full` / `simple`), **`custom_benchmarks`** (comma-separated `EXCHANGE:TICKER` list, up to 6), `drive_statement_folder` (immutable `folderId` + up to `200` `seenFiles` entries), and optional **`conflict_dismissed_pairs`** (JSON array of dismissed tap-vs-bank conflict pair keys, deduplicated and capped at `200`; missing key is valid for legacy workbooks and defaults to no dismissals — Track F11c `Not a Dup`).
- Optional **`NetWorth_Log`** tab (`Date | NetWorth_SGD | CashSavings_SGD | Investments_SGD | Liabilities_SGD | Source`).
- Optional **hidden** **`Price_History`** tab (`A1:G`): Ticker, Currency, 90-day / 1-year weekly / 5-year weekly `GOOGLEFINANCE` compact series (now including **`CURRENCY:EURSGD`** alongside `USDSGD`/`GBPSGD`/`HKDSGD`/`CNYSGD`, plus custom benchmark tickers), `ManualLog_JSON`, `LastUpdated`.
- Optional **`Goals`** tab (`A1:K`, Track F2): `ID`, `Name`, `Kind` (`savings` | `sinking` | `debt`), `Target_SGD`, `Current_SGD`, `MonthlyContribution_SGD`, `TargetDate`, `APR_Pct`, `MinPayment_SGD`, `LinkedCategory`, `Note`. Sinking-fund **Spend** drawdowns log as `Excluded` `Expense` rows in `Transactions` with `ExternalRef = goal-drawdown:<id>` so operating spend is never inflated.
- **Synthetic 12-Tab Test Workbook:** Run `npm run fixtures:starter` to regenerate [`fixtures/starter-workbook/`](../fixtures/starter-workbook/) (`.xlsx`, `.json`, and all 12 OWASP-sanitized CSVs, including CPF/SRS accounts, Wise USD `nativeBalance`, and household `owner` tags).

