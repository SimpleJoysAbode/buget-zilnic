# Buget zilnic

A mobile, offline-capable daily budget app connected to an existing Google Sheets Apps Script web app. The Apps Script backend is maintained separately.

## Overview

Open **Insights → Overview** (**Statistici → Panoramă**) to see:

- A comparison with the same calendar days last month, and two complete weeks of spending momentum.
- A month-end forecast after seven completed days, with a slider to explore reducing remaining unrecorded spending.
- An optional monthly spending limit, remaining budget, and allowance per remaining day. Limits stay on this phone and are separate for each month; future entries are deducted.
- A spending calendar with tap-through to each day's entries, and unusual spending days compared with the month's median positive daily total.

Insights use recorded day totals and queued local entries. They do not infer missing purchases or recurring charges. Comparisons and estimates wait for enough data. The in-app **How these insights work** disclosure explains the calculations. Both Romanian and English are supported, and cached insights and budget editing work offline.

## Local preview

Run `npm start` (requires Python 3), then visit `http://127.0.0.1:8000`. Alternatively, serve this folder with any static server. Use the setup code for your existing backend. Keep setup codes and access tokens out of source control.

## Entry and synchronization behavior

- Entries are saved on the phone before they are sent. Offline saves do not start network requests. All statistics views include queued expenses and income; unsent entries can be removed from the Add screen unless they are currently being sent.
- An unsent calculation is shown as one removable entry. Once synced, the backend can expand its terms into individual entries.
- Failed day loads offer a retry, and cached data stays visible during a refresh. Acknowledged writes update compact day totals without temporarily removing the rest of the month. Balances wait for refreshed server data after a write or while a month has pending entries.
- Unfinished amount, note and monthly-limit edits survive background refreshes. Use the keyboard to enter amounts, including decimal points or commas, plus/minus, Backspace and Delete. Setup supports Enter; Settings supports Escape and traps keyboard focus while open. Charts support keyboard drill-through.
- Romanian and English share the same controls, spacing and number conventions. Saved monthly limits show two decimals in the selected language.

The separately maintained Apps Script backend remains responsible for authorization, validating operations and recognizing repeated add-operation IDs. Browser checks use a simulated backend, not a live spreadsheet.

## Offline application updates

The service worker caches one complete application version. Bump the version in `sw.js` when changing application files so installed apps receive a coherent update on their next reload. Cache names are scoped to the installation path; API responses and setup query strings are not stored in the application cache. Entries and limits are stored separately and retained across application updates.

## Checks

With Node.js 20 or newer:

```sh
npm ci
npm test
npm run format:check
```

The browser checks start their own servers and use a simulated backend. They require Chromium. They use `CHROMIUM_PATH`, `/usr/bin/chromium` when available, or a browser installed by Playwright:

```sh
npx playwright install chromium
npm run test:browser
```

The checks cover setup, keyboard entry, offline saves and reloads, queue removal, sync, period totals, draft persistence, date drill-through, Romanian labels, Settings focus behavior, malformed local cache shapes, 320/390/768 px layouts, and automated WCAG A/AA accessibility checks. Screenshots are written to `/tmp/budget-overview-en.png`, `/tmp/budget-overview-ro.png`, `/tmp/budget-add-after.png` and `/tmp/budget-overview-after.png`. Automated checks do not replace manual assistive-technology testing.

Run `npm run format` to apply the shared Prettier formatting.
