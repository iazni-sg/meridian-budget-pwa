# Meridian Setup Guide (Zero-Cost GitHub Pages / Vercel + iPhone PWA)

This step-by-step guide is written for a first-time builder (**GitHub:** `iazni-sg`, **Google account:** `<your-email>@gmail.com`) running Meridian completely free (**\$0/month**) on GitHub Pages (or Vercel) and your iPhone Home Screen.

No backend server, no credit card, no Mac/Xcode, and no 7-day sideload expiry required.

---

## Step 1: Push Your Repo to GitHub (`iazni-sg/meridian-budget-pwa`)

All application code, PWA icons, tests, and GitHub Actions deployment workflows were built and committed locally on your `main` branch. Because remote GitHub repositories are created under your personal GitHub account, you just need to create an empty repository once and push your local `main` branch up to it.

1. Sign in to [GitHub](https://github.com) as **`iazni-sg`**.
2. Click the **`+`** icon in the top-right corner and select **New repository**.
3. Fill in the form exactly like this:
   - **Owner:** `iazni-sg`
   - **Repository name:** `meridian-budget-pwa`
   - **Visibility:** **Public** *(required for free GitHub Pages on a free GitHub account)*
   - **Initialize this repository with:** Leave **Add a README file**, **Add .gitignore**, and **Choose a license** all **UNCHECKED** *(your local repo already has them — adding new ones on GitHub would cause a push conflict)*.
4. Click **Create repository**.
5. Open a terminal inside the `meridian-budget-pwa` project folder and run this exact command:

```bash
git remote add origin https://github.com/iazni-sg/meridian-budget-pwa.git && git push -u origin main
```

When that finishes, refresh your GitHub repository page — all files and commits are now on GitHub.

---

## Step 2: Enable Free Hosting (\$0)

Choose **Option A** (recommended, completely inside GitHub) or **Option B** (Vercel).

### Option A (Recommended): GitHub Pages

1. On your `iazni-sg/meridian-budget-pwa` GitHub page, click **Settings** (top tab).
2. In the left sidebar, click **Pages**.
3. Under **Build and deployment**, find the **Source** dropdown and select **GitHub Actions**.
4. Click the **Actions** tab at the top of your repository. You will see the **Deploy PWA to GitHub Pages** workflow (`.github/workflows/deploy.yml`) running automatically.
5. Wait **~1 minute** until the workflow shows a green checkmark. Your app is now live at:
   - **`https://iazni-sg.github.io/meridian-budget-pwa/`**

### Option B: Free Vercel Import

If you prefer Vercel (or want a second mirror with HTTP response headers):

1. Sign in at [vercel.com](https://vercel.com) using your **`iazni-sg`** GitHub account.
2. Click **Add New…** → **Project**.
3. Find **`iazni-sg/meridian-budget-pwa`** and click **Import**.
4. Leave the Framework Preset (**Vite**), Build Command (`npm run build`), and Output Directory (`dist`) at their defaults.
5. Click **Deploy**.
6. Your repo already includes [`vercel.json`](./vercel.json), which automatically configures OWASP HTTP security headers (`Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`) on every response.

> **Important:** Note your exact Vercel domain (for example `https://meridian-budget-pwa.vercel.app`) — you will add it as an Authorized JavaScript Origin in Step 3 if you use Vercel.

---

## Step 3: Free Google Cloud OAuth Web Client ID (for `<your-email>@gmail.com`)

Meridian runs 100% in your browser and talks directly to your own Google Sheet using a free Google OAuth Client ID. Google Cloud does **not** charge anything for this and does **not** require billing to be enabled.

### 3.1 Create the Google Cloud Project

1. Open [Google Cloud Console](https://console.cloud.google.com/) and sign in with **`<your-email>@gmail.com`**.
2. Click the project selector dropdown in the top navigation bar (next to the Google Cloud logo) and click **New Project**.
3. Enter Project name: **`MeridianBudget`**.
4. Click **Create**.
5. Once created, make sure **`MeridianBudget`** is selected in the top project dropdown.

### 3.2 Enable the Google Sheets API

1. Open the left navigation menu (**☰**) → **APIs & Services** → **Library**.
2. In the search box, type **`Google Sheets API`** and press Enter.
3. Click **Google Sheets API** in the results.
4. Click **Enable**. *(No extra Google Finance API is needed — Google Sheets evaluates `=GOOGLEFINANCE(...)` formulas natively inside your Sheet, including `LON:CSPX`, `LON:CNDX`, `LON:VWRA`, `LON:VALU` benchmarks and FX rates.)*

### 3.3 Configure the OAuth Consent Screen (Testing Mode = Free)

> *Note: Google Cloud Console shows this either under **Google Auth Platform** or **APIs & Services → OAuth consent screen** depending on your account layout. The steps below work in both.*

1. Open **APIs & Services** → **OAuth consent screen** (or **Google Auth Platform → Overview → Get started**).
2. Under **User Type** / **Audience**, choose **External** (required for personal `@gmail.com` accounts) and click **Create** / **Next**.
3. Fill in the app details:
   - **App name:** `Meridian`
   - **User support email:** `<your-email>@gmail.com`
   - **Developer contact information / Email address:** `<your-email>@gmail.com`
4. Keep **Publishing status** set to **Testing** *(do **not** click "Publish App" — Testing mode is free and skips Google's slow/formal app verification review)*.
5. Under **Scopes** (or **Data Access → Add or remove scopes**):
   - Click **Add or remove scopes**.
   - Search for or manually paste:
     ```text
     https://www.googleapis.com/auth/spreadsheets
     ```
   - Check the box for `.../auth/spreadsheets`, click **Update**, and click **Save and Continue**.
6. Under **Test users** (or **Audience → Test users → Add users**):
   - Click **Add users**.
   - Enter **`<your-email>@gmail.com`**.
   - Click **Add**, then **Save and Continue**.

### 3.4 Create the Web Application OAuth Client ID

1. Go to **APIs & Services** → **Credentials** (or **Google Auth Platform → Clients**).
2. Click **+ Create Credentials** → **OAuth client ID** (or **+ Create Client**).
3. Set **Application type** to **Web application**.
4. Set **Name** to **`Meridian Web PWA`**.
5. Under **Authorized JavaScript origins**, click **+ Add URI** and add the exact origin(s) where you will open Meridian *(origin only — **no trailing slash** and **no `/meridian-budget-pwa/` path**)*:
   - **`https://iazni-sg.github.io`** *(for GitHub Pages)*
   - **`http://localhost:5173`** *(optional, if you also want to test live sync locally with `npm run dev`)*
   - **`https://<your-vercel-project>.vercel.app`** *(only if you also deployed Option B on Vercel)*
6. Under **Authorized redirect URIs**: **leave completely empty** *(Meridian uses Google Identity Services' in-page token popup flow, which does not use redirect URIs)*.
7. Click **Create**.
8. Copy the generated **Client ID** — it looks like `123456789012-abc123def456.apps.googleusercontent.com`.

> **About the 7-Day Testing Mode Token Note:**
> Because your OAuth app stays in free **Testing** mode (private to `<your-email>@gmail.com`), Google automatically expires Testing-mode authorization every 7 days. Once a week, simply tap **Sign in with Google** inside Meridian again. Your Client ID, Google Sheet URL, and data stay saved — nothing is ever lost.

---

## Step 4: Connect & Create Your Master Sheet in Meridian

1. Open Meridian in your browser: `https://iazni-sg.github.io/meridian-budget-pwa/`.
   - Even before connecting Google, Meridian already works offline in **Demo Mode** with realistic Singapore starter data.
2. Tap the **Sheets** tab in the bottom navigation bar.
3. Under **1. Google Connection & Auth**:
   - Paste your `*.apps.googleusercontent.com` Client ID into **Google OAuth 2.0 Web Client ID**.
   - Tap **Save Client ID**.
   - Tap **Sign in with Google** and pick **`<your-email>@gmail.com`**.
   - *First-time Testing screen:* If Google shows *"Google hasn’t verified this app"*, tap **Continue** (or **Advanced → Go to Meridian (unsafe)**). That warning only appears because you kept your own private app in Testing mode instead of publishing it publicly.
4. Under **2. Paste & Switch Google Sheet**, choose one of two options:
   - **Create a brand-new Master Sheet (recommended):** Under **Start Fresh Sheet**, keep **Singapore Template** (preloads SGD categories, sample transactions, and live `SUMIFS` + `GOOGLEFINANCE` formulas) or choose **Blank Template** (clean headers + live formulas only), enter a title such as `Meridian Personal Finance`, and tap **Create / Reset Sheet**. Meridian creates all **8 tabs** (Schema v2) and formulas in your Google Drive automatically!
   - **OR connect an existing sheet:** Paste any Google Sheet URL (`https://docs.google.com/spreadsheets/d/...`) into **Paste Google Sheet URL or ID** and tap **Connect**. Existing 6-tab sheets work seamlessly and can be upgraded non-destructively to 8-tab Schema v2 in **3. Sheet Doctor & Recovery → Upgrade Sheet to Schema v2** (or on your next Sync).
5. Optional but recommended: Scroll down to **5. OWASP Security & PIN Lock**, enter a fixed **6-digit numeric PIN** (which auto-unlocks immediately on the 6th digit), choose an auto-lock timeout (`1 min`, `5 min`, `15 min`, or `30 min`), and tap **Enable PIN Lock** to encrypt all cached local data and snapshots with AES-256-GCM. You can also enroll **Face ID / Passkey** for automatic prompt on launch & resume.

---

## Step 5: Install on Your iPhone (No Xcode / No 7-Day Expiry!)

1. Open **`https://iazni-sg.github.io/meridian-budget-pwa/`** in **iOS Safari** on your iPhone *(make sure it is Safari itself, not an in-app browser inside Telegram/WhatsApp/GitHub)*.
2. Tap the **Share** button (`↑` square with an upward arrow) in Safari's bottom toolbar.
3. Scroll down the share sheet and tap **Add to Home Screen**.
4. Confirm the app name says **Meridian** and tap **Add** (top-right).
5. Return to your iPhone Home Screen and tap the **Meridian** icon.
   - It launches full-screen without Safari's address bar, adapts cleanly to the Dynamic Island and Home Indicator, caches app assets offline, and **never expires after 7 days** like free Xcode developer builds.

---

## Step 6 (Optional): Import Holdings from Interactive Brokers (IBKR)

If you invest with **Interactive Brokers**, you do not need to enter every position by hand:

1. Log into **IBKR Client Portal** → **Performance & Reports** → **Statements** → **Activity**.
2. Choose **Year to Date (YTD)** as the period *(recommended best all-in-one file)* and download the **CSV**.
3. Open Meridian → **Invest** tab → tap **Import IBKR** and upload that `.csv` file.
4. Review the **4-Bucket Human Confirmation Diff** and translated `GOOGLEFINANCE` tickers (such as `LON:...`, `NASDAQ:...`, `HKG:...`), keep **Auto-sync** checked (or tap **Sync**), and tap **Confirm Import**.

For full beginner guidance comparing YTD, Daily, Monthly, Annual, and Transaction History CSVs (plus privacy & duplicate safeguards), read [`docs/IBKR_IMPORT_GUIDE.md`](./docs/IBKR_IMPORT_GUIDE.md).

---

## Step 7 (Optional): Import Singapore Bank & Credit Card PDFs / CSVs

Meridian parses Singapore bank statements directly on your iPhone or laptop (**UOB Bank Account PDF**, **UOB Credit Card PDF**, **Check-MCC CSV**, **DBS & OCBC CSVs**, plus **DBS/OCBC Beta PDFs**):

1. Save your bank eStatement PDF(s) or CSV(s) into the iPhone **Files** app (iCloud Drive).
2. Open **Activity → Import Bank** (or **Sheets → Import Bank PDF / CSV**) and select one or more statements.
3. *(Optional)* Tap **Download Clean CSV** on any parsed PDF statement to save a clean, formula-safe CSV copy locally.
4. Inspect the **4-Bucket Human Confirmation Diff Summary** (`+Added`, `~Edited Accounts`, `-0 Removed`, `=Skipped Dups`) — internal card repayments (`PAYMT THRU E-BANK`, `mBK-UOB Cards`) are tagged `Transfer` automatically so they never double-count in your 50/30/20 spending.
5. Keep **Auto-sync to Google Sheets** enabled (while signed in) and tap **Confirm Import**.

For details on supported banks, limitations, and local PII redaction, read [`docs/BANK_IMPORT_GUIDE.md`](./docs/BANK_IMPORT_GUIDE.md).

---

## Step 8 (Optional): Link a Google Drive Statement Folder

If you save bank or IBKR statements in a dedicated Google Drive folder on your phone or laptop, Meridian can scan that folder for new `.pdf` and `.csv` statements and pre-load them straight into the **4-Bucket Human Confirmation Diff** modal.

1. **One-time Google Cloud Console setup (still \$0/month, stays in Testing mode):**
   - Open [Google Cloud Console](https://console.cloud.google.com/) and make sure your **`MeridianBudget`** project is selected.
   - Open **APIs & Services → Library**, search **`Google Drive API`**, and click **Enable**.
   - Open **APIs & Services → OAuth consent screen** (or **Google Auth Platform → Data Access**) → **Add or remove scopes**, add:
     ```text
     https://www.googleapis.com/auth/drive.readonly
     ```
     then click **Update** and **Save**.
2. **Link the folder inside Meridian:**
   - Open Meridian → **Sheets** tab → **Google Drive Statement Folder** card.
   - Paste your Google Drive folder link (`https://drive.google.com/drive/folders/...`) or raw folder ID and tap **Link Folder**.
3. **Authorize & scan:**
   - Tap **Grant Drive Read-Only** (incremental opt-in scope — zero Drive edit or delete permissions; your normal Sheets sign-in remains `spreadsheets`-only) and approve the read-only Drive prompt.
   - Tap **Scan Folder Now**. When new statements appear, tap **Review New Bank** or **Review New IBKR** (or tap the **Overview** new-statements banner) to verify every transaction in the **4-Bucket Human Confirmation Diff** before saving to Google Sheets.

> **Why Folder ID + foreground check?**
> - **Survives folder renames & moves:** Meridian stores your Google Drive folder's immutable **Folder ID** in your Sheet's `Settings` tab (`drive_statement_folder`) and automatically refreshes the folder name on each scan.
> - **iPhone Home-Screen behavior:** iOS suspends installed PWAs in the background, so Meridian automatically checks for new statements on unlock and when returning to the foreground (15-minute cooldown) whenever live Drive read-only access is active — or immediately whenever you tap **Scan Folder Now**.
> - **Demo Mode:** In Demo Mode, tapping **Scan Demo Folder** loads two synthetic sample statements (DBS + IBKR) so you can test the full scan, Overview banner, preload, and deduplication flow offline.

---

## Step 9 (Recommended for iPhone PWA): Seamless Zero-Tap Auto-Sync via Private Apps Script Bridge

Standard Google Cloud OAuth in free **Testing** mode expires your consent every 7 days and expires short-lived tokens after 1 hour — and iPhone Home-Screen PWAs isolate Safari cookies, often showing a "Tap Sync with Google" banner on fresh opens. To sync **automatically with zero button taps** right after PIN or Face ID unlock (`$0/month`, staying 100% private in your own Google account):

1. Open your Meridian Google Sheet → **Extensions → Apps Script**.
2. In Meridian (**Sheets** tab → **1. Google Connection & Auth → Seamless Zero-Tap Sync**), tap **Copy Apps Script Code** (or copy [`scripts/meridian-apps-script-bridge.gs`](./scripts/meridian-apps-script-bridge.gs)), replace the starter code inside `Code.gs`, and save (**Ctrl/Cmd+S**).
3. Tap **Generate Secret** in Meridian, tap **Copy Secret**, and in Apps Script open **Project Settings** (gear icon) → **Script properties → Add script property**:
   - **Property:** `MERIDIAN_BRIDGE_SECRET` → **Value:** `<paste your 256-bit generated secret>`
   - *(Optional read-only Drive folder lock)* **Property:** `MERIDIAN_ALLOWED_FOLDER_ID` → **Value:** `<your Google Drive statement folder ID>`
4. Click **Deploy → New deployment → Type: Web app**:
   - **Execute as:** `Me`
   - **Who has access:** `Anyone` *(requests without your 256-bit `MERIDIAN_BRIDGE_SECRET` are rejected using constant-time comparison)*
   - Approve the Google consent prompt for your own account and copy the `https://script.google.com/macros/s/.../exec` Web App URL.
5. Paste the Web App URL and secret into Meridian's **Seamless Zero-Tap Sync** section and tap **Test & Enable Seamless Sync**.
6. Keep a **6-digit PIN / Face ID** enabled in Card 5 (**OWASP Security & PIN Lock**). Meridian encrypts your bridge URL and 256-bit secret with **AES-256-GCM** using your PIN/Face ID vault (`meridian_bridge_vault_v1`) so every future unlock syncs **Google Sheets** and your linked **Drive Statement Folder** automatically without popups or expiry. *(If PIN lock is disabled, bridge credentials live strictly in RAM for the open tab only.)*

---

## Troubleshooting & Quick Tips

- **`origin_mismatch` error during Google sign-in:** Double-check **Authorized JavaScript origins** in Google Cloud Console. It must be `https://iazni-sg.github.io` with **no** trailing slash `/` and **no** `/meridian-budget-pwa/` subpath. Wait 1–2 minutes after saving changes in Google Cloud Console before retrying.
- **Popups blocked on iPhone:** If tapping **Sign in with Google** does nothing in iOS Safari, open iPhone **Settings → Apps → Safari** (or **Settings → Safari**) and temporarily ensure **Block Pop-ups** is turned off, or tap "Allow" when Safari prompts to open the Google sign-in window.
- **`#N/A` or `#LOADING...` on stock tickers right after sheet creation:** Google Sheets takes a few seconds to evaluate `GOOGLEFINANCE(...)` formulas on a brand-new sheet. Open your sheet once via **Drive Version History** (or wait 10 seconds) and tap the **Sync / Refresh** button in Meridian's top bar.
- **Accidentally messed up a tab in Google Sheets?** Open the **Sheets** tab → **3. Sheet Doctor & Recovery** → tap **Run Sheet Doctor** to inspect health and repair in place or clone clean rows into a new sheet. Meridian automatically saves a local snapshot before every repair.
