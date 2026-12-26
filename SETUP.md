# Meridian Setup Guide ($0/month — Any Google Account + iPhone PWA)

Meridian runs **100% in your browser** backed by your own Google Sheet — no backend server, no credit card, no Mac/Xcode, and no 7-day sideload expiry.

You can try **Demo Mode** or **Local-Only Private Mode** immediately at [`https://iazni-sg.github.io/meridian-budget-pwa/`](https://iazni-sg.github.io/meridian-budget-pwa/) with zero sign-in, or connect your own personal Google Sheet in **~2 minutes** using **Way 2** below.

---

## Three Ways to Get Started (All `$0/month`)

1. **Demo Mode / Local-Only Private Mode (0 sec):** Open the live app and explore the built-in synthetic **Demo Mode**, or tap **No Google Sheets API? View Guide → Start Local-Only Private Mode**. The header pill switches to **`Local Vault`**. Your ledger, Goals & Debt, Rollovers, and preferences live strictly in your browser — **local vault data and snapshots are unencrypted until you set a 6-digit PIN under Vault → Security**, which encrypts them with **AES-256-GCM** and generates a **24-character Recovery Key** to save offline. Back up regularly via **Vault → Backup → Export JSON / Export All CSVs**.
2. **Private Apps Script Bridge (Recommended for Sync — ~2 min):** Connect a blank `sheets.new` Google Sheet using **Way 2** below. Requires **zero** Google Cloud Console APIs, zero OAuth *Testing* user caps, and zero 7-day consent expiry.
3. **Self-Hosted Fork + BYO OAuth (~10 min):** Follow **Way 3** below to host your own copy and use a free Google Cloud OAuth Web Client ID. External *Testing* apps allow up to 100 test users and expire test-user authorizations after 7 days.

### Optional: Import the Synthetic 12-Tab Starter Workbook

- **No-API JSON Test:** Open **Vault → Backup → Import JSON Backup** and choose [`fixtures/starter-workbook/meridian-starter-test-workbook.json`](./fixtures/starter-workbook/meridian-starter-test-workbook.json) to load complete synthetic Singapore transactions, rollover budgets, recurring bills, goals, accounts, and holdings (works in Demo Mode or Local Vault).
- **Google Sheets Live Formula Test:** Upload [`fixtures/starter-workbook/meridian-starter-test-workbook.xlsx`](./fixtures/starter-workbook/meridian-starter-test-workbook.xlsx) to Google Drive, open with Google Sheets (**File → Save as Google Sheets**), and connect via Way 2 or Way 3.

---

## Way 2 — Private Apps Script Bridge (Recommended for Any Google Account): 2-Minute `sheets.new` Setup

**Why this is the default path:**
- Works with **any personal Google account** (e.g., `@gmail.com`) at **$0/month**.
- **Zero Google Cloud Console** setup, zero 100-user OAuth *Testing* cap, zero OAuth token expiry, and zero 7-day consent expiry.
- Meridian **automatically bootstraps all 8 core tabs + live `SUMIFS` / `GOOGLEFINANCE` formulas** (plus optional `Settings`, `NetWorth_Log`, hidden `Price_History`, and `Goals` tabs) on your very first Connect.
- Your data stays strictly inside your own Google Sheet and your browser's local vault; set a 6-digit PIN in **Vault → Security** to enable **AES-256-GCM** encryption for local data and snapshots (before that, local browser storage is unencrypted).

### Step 1: Open a Blank Google Sheet & Paste the Bridge Script
1. Open [`sheets.new`](https://sheets.new) in your browser while signed into the Google account you want to store your budget in (or open an existing Meridian sheet). Give it a name such as `Meridian Personal Finance`.
2. In the Google Sheet menu, click **Extensions → Apps Script**.
3. Delete the starter `myFunction()` code inside `Code.gs`.
4. Open Meridian (**Vault** tab → **1. Google Connection & Auth → Seamless Zero-Tap Sync**) and tap **Copy Apps Script Code** (or copy [`scripts/meridian-apps-script-bridge.gs`](./scripts/meridian-apps-script-bridge.gs)).
5. Paste it into `Code.gs` and press **Ctrl+S / Cmd+S** to save.

### Step 2: Add Your Private 256-Bit Secret
1. Inside Meridian (**Seamless Zero-Tap Sync**), tap **Generate Secret**, then **Copy Secret**.
2. Back in the Apps Script editor, click **Project Settings** (gear icon on the left) → **Script properties → Add script property**:
   - **Property:** `MERIDIAN_BRIDGE_SECRET`
   - **Value:** `<paste your 256-bit generated secret>`
3. *(Optional — read-only Google Drive statement scanning with zero OAuth)* Add another script property:
   - **Property:** `MERIDIAN_ALLOWED_FOLDER_ID`
   - **Value:** `<your Google Drive statement folder ID>`
4. Click **Save script properties**.

### Step 3: Deploy the Web App
1. In the Apps Script editor, click **Deploy → New deployment**.
2. Click the gear icon next to *Select type* and choose **Web app**.
3. Configure exactly:
   - **Execute as:** `Me`
   - **Who has access:** `Anyone` *(all requests without your 256-bit `MERIDIAN_BRIDGE_SECRET` are rejected using constant-time comparison)*
4. Click **Deploy** and complete Google's account authorization prompt for your own script (this is not a Google Cloud OAuth consent screen), then copy the generated `https://script.google.com/macros/s/.../exec` **Web app URL**.

### Step 4: Connect in Meridian (Auto-Bootstrap!)
1. Back in Meridian (**Vault** tab → **1. Google Connection & Auth**), paste your `/exec` URL and secret (if not already filled) and tap **Test & Enable Seamless Sync**.
2. If you connected a brand-new blank `sheets.new` workbook (`Sheet1`), Meridian automatically runs `repairWorkbook` over the Bridge to create all **8 core tabs** + live `Budgets` & `Holdings` formulas + optional v3 tabs, seeded with the **Singapore Starter** template (or your current local Demo data).
3. Want to start fresh later? Choose **Singapore Template** or **Blank Template** in **2. Paste & Switch Google Sheet** and tap **Reset Connected Sheet via Bridge** — no OAuth required!
4. **Recommended:** Scroll to **5. OWASP Security & PIN Lock**, set a fixed **6-digit PIN** (auto-unlocks on the 6th digit) and optional **Face ID / Passkey**. Meridian encrypts your Bridge URL and secret with **AES-256-GCM** (`meridian_bridge_vault_v1`) so every launch and unlock syncs automatically with zero popups. *(If PIN lock is off, Bridge credentials stay strictly in RAM for the current tab only.)*

---

## Install on Your iPhone (Safari → Add to Home Screen)

1. Open your Meridian URL (for example `https://iazni-sg.github.io/meridian-budget-pwa/`, or your own fork's URL) in **iOS Safari** *(not an in-app browser inside chat apps)*.
2. Tap **Share** (`↑` square with upward arrow) in Safari's toolbar.
3. Scroll down and tap **Add to Home Screen**.
4. Confirm the name says **Meridian** and tap **Add**.
5. Launch **Meridian** from your Home Screen — full-screen standalone mode, Dynamic Island / Home Indicator safe areas, offline caching, and zero 7-day Xcode expiry.

---

## Way 3 — Self-Hosted Fork + Free Google Cloud OAuth (Optional, *Testing* Mode)

Use this option if you want to host your own copy of Meridian (GitHub Pages or Vercel) or prefer browser-native OAuth 2.0 popups instead of the Apps Script Bridge.

> **Important Note on Google Cloud Free Tier:** External Google Cloud OAuth apps in *Testing* mode allow up to 100 manually listed test users and expire test-user authorizations every 7 days (access tokens last about 1 hour). For effortless personal iPhone sync, **Way 2** above is strongly recommended.

### 3.1 Fork & Deploy ($0)
- **GitHub Pages:** Fork the repository → **Settings → Pages → Build and deployment → Source: GitHub Actions**. Push to `main` and `.github/workflows/deploy.yml` publishes to `https://<your-github-username>.github.io/meridian-budget-pwa/`.
  - *Note:* This repo uses **Git SHA-256 object format** (`git >= 2.40`). Keep the `git init --object-format=sha256` checkout steps inside `.github/workflows/`.
- **Vercel (alternative):** Import your fork on [vercel.com](https://vercel.com) (Preset: **Vite**, Build: `npm run build`, Output: `dist`). Included [`vercel.json`](./vercel.json) automatically sets OWASP HTTP headers (`CSP`, `HSTS`, `X-Frame-Options`, `COOP`, `Referrer-Policy`).

### 3.2 Create a Free Google Cloud OAuth Web Client ID
1. Open [Google Cloud Console](https://console.cloud.google.com/) and create a project (e.g., `MeridianBudget`).
2. Go to **APIs & Services → Library**, search **Google Sheets API**, and click **Enable**. *(No Google Finance API exists or is needed — `=GOOGLEFINANCE(...)` runs inside your Sheet natively.)*
3. Open **APIs & Services → OAuth consent screen** (or **Google Auth Platform**):
   - Audience / User Type: **External**
   - Publishing status: keep in **Testing** *(free; skips formal verification review)*
   - Scope: add `https://www.googleapis.com/auth/spreadsheets`
   - Test users: add your own `@gmail.com` address
4. Go to **Credentials → + Create Credentials → OAuth client ID → Web application**:
   - **Authorized JavaScript origins:** copy the exact origin displayed inside Meridian (**Vault** tab → *Quick OAuth Setup* — it automatically reflects `window.location.origin`, e.g., `https://<your-origin>`, **no trailing slash** and **no subpath**). Add `http://localhost:5173` only if developing locally.
   - **Authorized redirect URIs:** leave completely empty.
5. Copy the generated `*.apps.googleusercontent.com` Client ID, paste it into Meridian (**Vault** tab → **Optional Standard OAuth 2.0 Web Client ID**), tap **Save Client ID**, and tap **Sign in with Google (OAuth)**.
6. In **2. Paste & Switch Google Sheet**, either paste an existing Google Sheet URL or use **Create / Reset Sheet** to create a brand-new 8-tab workbook in your Drive.

---

## Optional Workflows

### Import Holdings from Interactive Brokers (IBKR)
1. In **IBKR Client Portal** → **Performance & Reports → Statements → Activity**, pick **Year to Date (YTD)** and download the **CSV**. *(Optional: also download Transaction History CSV for multi-year dividends — Meridian Smart Merges both.)*
2. Open Meridian → **Accounts → Portfolio → IBKR** (or **Vault → Backup → Import IBKR CSV**), upload your CSV(s), inspect the **4-Bucket Human Confirmation Diff** and `GOOGLEFINANCE` tickers (`LON:`, `NASDAQ:`, `NYSE:`, `HKG:`, `SGX:`), and tap **Confirm Import**.
3. See [`docs/IBKR_IMPORT_GUIDE.md`](./docs/IBKR_IMPORT_GUIDE.md) for full details.

### Import Singapore Bank & Credit Card PDFs / CSVs
1. Save bank eStatement PDF(s) or CSV(s) (**UOB Bank/Card PDF**, **Check-MCC CSV**, **DBS/OCBC CSV**, **DBS/OCBC Beta PDF**) to Files.
2. Open **Activity** and tap the **Import Bank** icon (or **Vault → Backup → Import Bank PDF / CSV**), select one or more files, optionally tap **Download Clean CSV**, review the **4-Bucket Human Confirmation Diff** (internal card repayments auto-tagged `Transfer`, overlapping manual recurring entries merged cleanly in-place), and tap **Confirm Import**.
3. See [`docs/BANK_IMPORT_GUIDE.md`](./docs/BANK_IMPORT_GUIDE.md).

### Link a Google Drive Statement Folder
- **With Way 2 (Apps Script Bridge):** Set `MERIDIAN_ALLOWED_FOLDER_ID` in Apps Script properties (Way 2 → Step 2 item 3 above), then paste the Google Drive folder URL into **Vault → Google Drive Statement Folder → Link Folder** and tap **Scan Folder Now**. Zero extra OAuth scopes needed!
- **With Way 3 (OAuth):** Enable **Google Drive API** in Google Cloud Console, add `https://www.googleapis.com/auth/drive.readonly` to the consent screen, paste the folder URL in Meridian, and tap **Grant Drive Read-Only**.

### Export Upcoming Bills to Apple / Google Calendar (`.ics`)
- Open **Budgets → Recurring → Bill Calendar**, choose `30d`, `60d`, or `90d`, and tap **Export .ics**. Meridian generates a standard RFC-5545 `.ics` file you can import directly into Apple Calendar or Google Calendar.

---

## Troubleshooting & Quick Tips

- **Blank `sheets.new` sheet didn’t populate?** Confirm your Apps Script Web App deployment is set to *Execute as:* **Me** and *Who has access:* **Anyone**, and re-deploy a **New version** after editing `Code.gs`. Tap **Test & Enable Seamless Sync** again.
- **`origin_mismatch` error (Way 3 OAuth only):** Match the exact origin shown in Meridian's **Quick OAuth Setup** box with **no** trailing slash `/` and **no** `/meridian-budget-pwa/` subpath. Wait 1–2 minutes after saving in Google Cloud Console.
- **Popups blocked on iPhone (Way 3 OAuth only):** Temporarily allow pop-ups in iOS **Settings → Apps → Safari**. *(Way 2 Apps Script Bridge never uses pop-ups.)*
- **`#N/A` or `#LOADING...` on stock tickers right after bootstrap:** Google Sheets needs a few seconds to evaluate `GOOGLEFINANCE(...)` formulas on a new sheet. Open the Sheet once in Drive (or wait ~10 seconds) and tap **Sync** in Meridian.
- **Broken or edited sheet tab?** Open **Vault → 3. Sheet Doctor & Recovery → Run Sheet Doctor** to inspect health and repair in place or clone clean rows into a new workbook (automatic local snapshot saved first).
