# Cashbook — offline checkbook register

A local-first personal ledger with a checkbook-style register: three balances per account (Current, Cleared, Ending), linked transfers, recurring schedules, split transactions, an overdraft-aware projection chart, CSV import and export, and plain or password-encrypted backups. There is no backend and no login. All data stays in this browser's IndexedDB.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/ (service worker enabled → installable PWA)
npm run preview    # serve the production build
```

Needs Node 18+. Open **Settings → Load demo data** to try every feature right away.

## Make the Android app

The same code runs as an Android app through Capacitor.

You need Node 20+ and Android Studio (it includes the Android SDK and Java).

```bash
npm install
npm run android:init   # first time only: builds the web app and creates the android/ folder
npm run android        # rebuild, copy into android/, and open Android Studio
```

In Android Studio, wait for Gradle to finish. Then press ▶ Run to start it on the emulator or a phone with USB debugging on.
To get an APK you can install or share, use **Build → Build App Bundle(s) / APK(s) → Build APK(s)**.
The file appears in `android/app/build/outputs/apk/debug/app-debug.apk`.

After every code change, run `npm run android` again.
In the app, backups and CSV exports open Android's share sheet (Save to Drive or Files, WhatsApp, Gmail…), and the back button closes dialogs before leaving a screen.
To change the app icon, right-click `android/app/src/main/res` in Android Studio → **New → Image Asset**.

## Stack

React 19 · Vite 6 (SWC) · Tailwind CSS v4 · Baloo 2 font (bundled, works offline) (`@tailwindcss/vite`) · lucide-react · Recharts. Storage is a small IndexedDB wrapper (`src/lib/db.js`), so there is no Dexie dependency.

## How the money works

- Every amount is an **integer in the currency's minor unit** (cents, paise, or whole yen for JPY). Amounts are parsed from text using string math (`parseToCents`), so floats never touch a balance.
- **Current** = opening balance + every transaction dated today or earlier.
- **Cleared** = opening balance + only `Cleared` and `Reconciled` transactions.
- **Ending** = Current + every future-dated manual transaction + scheduled occurrences inside the projection window (30/60/90/180/365 days; set it in Settings).
- **Running balance** is recalculated on every row, ordered by `(date, sameDayOrder, id)`. The same-day order (oldest first, newest first, or deposits first) is a setting.

## Features at a glance

| Area | What you get |
|---|---|
| Register | Running balance, Withdrawal/Deposit columns, a "Today" divider, scheduled rows shown inline, one-click status chip (Uncleared → Cleared (blue) → Reconciled (green)), "Reconcile cleared" |
| Bulk mode | Select-all checkbox and a floating bar to mark Cleared, Reconciled or Uncleared, or Delete |
| Search & filter | Payee, notes, category or exact amount (`186.42`); filter by status and date range |
| Dashboard | Totals grouped by currency, account-type filter pills, optional Ending balance on each card, projection chart, next 14 days |
| Transfers | Two linked transactions. Editing the amount or date of either side updates the other with the opposite sign. Deleting asks whether to delete both sides or only one. Transfers between different currencies ask for the amount received. |
| Schedules | Daily, Weekly, Biweekly, Monthly (month-end safe), Yearly. Due occurrences post automatically on load, every minute, and when the tab regains focus. `appliedOccurrences` stops anything posting twice. From a scheduled row you can edit that one occurrence, skip it, post it now, or edit the entire series. |
| Splits | Split one transaction across any number of categories; the total is the sum of the lines |
| CSV | Export any register; import with column auto-detection (Date, Payee/Description, Amount or Debit/Credit, Category, Notes, Status) and a preview before anything is imported |
| Backup | Single `.json` file, or `.cashflow.enc` encrypted with AES-GCM 256 using a key derived from your password with PBKDF2-SHA256 (310k iterations) |
| Safe restore | The whole file is validated first (types, integer cents, dates, references, and that transfer pairs point at each other). It is then written in **one IndexedDB transaction**. A bad file or wrong password leaves existing data untouched. |
| Localization | Rupees by default (₹1,00,000 Indian grouping, lakh/crore on chart axes, DD/MM/YYYY). 14 built-in currencies (USD, INR, EUR, GBP, JPY, QAR, AED, SAR, CAD, AUD, CHF, CNY, SGD, KWD) plus custom ones; date formats MM/DD/YYYY, DD/MM/YYYY, YYYY-MM-DD |
| Themes | Light, Dark, High-contrast, Follow system (also honours the OS "more contrast" setting) |
| Shortcuts | `N` new transaction · `T` transfer · `/` search · `Esc` close dialog or clear search · `G` then `D` dashboard · `G` then `S` schedules |

## Project structure

```
src/
  main.jsx                 app entry, service-worker registration
  App.jsx                  layout, routing (hash), modal host, shortcuts, auto-post heartbeat
  index.css                Tailwind v4 + theme tokens (light / dark / high-contrast)
  lib/
    money.js               integer-cent parsing and formatting
    dates.js               calendar-day math, formats, month-end clamping
    db.js                  IndexedDB wrapper (atomic batches, replaceAll)
    store.js               app state and every mutation (transfers, schedules, restore…)
    ledger.js              balances, register rows, projection series
    schedules.js           occurrence engine (skip / modify / due / next)
    backup.js              backup format and strict validation
    crypto.js              PBKDF2 + AES-GCM envelope
    csv.js                 CSV export, RFC-4180 parser, import mapping
    demo.js                demo dataset generator
    dataActions.js         demo / export / restore flows
    settings.js, currencies.js, hooks.js
  components/              modals (transaction, transfer, account, schedule, occurrence,
                           CSV import, password), projection chart, UI primitives
  views/                   Dashboard, Register, Schedules, Settings
public/                    manifest, service worker, icon
```

## Notes

- Editing a whole series never back-fills past dates. If you change the start date or frequency, posting resumes from today. When you create a schedule whose start date is in the past, you choose whether to post the earlier occurrences.
- Deleting a transaction that a schedule posted does not make it post again.
- The encrypted backup password cannot be recovered. Keep it somewhere safe.
- Browsers can clear site storage under pressure, so take a backup now and then.
