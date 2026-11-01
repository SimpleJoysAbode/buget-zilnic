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

Serve this folder with a static server, for example `python -m http.server 8000`, then visit `http://localhost:8000`. Use the setup code for your existing backend. Keep setup codes and access tokens out of source control.

## Checks

With Node.js 20 or newer:

```sh
node tests/regressions.test.cjs
node tests/insights.test.cjs
node tests/service-worker.test.cjs
```

The mobile browser check starts its own server and uses a simulated backend. It requires Playwright and Chromium:

```sh
CHROMIUM_PATH=/usr/bin/chromium node tests/overview.browser.cjs
```

It covers the forecast slider, limit validation and persistence, date drill-through, Romanian labels, 320 px layout, and offline reload and editing. Screenshots are written to `/tmp/budget-overview-en.png` and `/tmp/budget-overview-ro.png`. No live Sheets writes are made by the tests.
