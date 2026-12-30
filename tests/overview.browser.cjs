// Run with Playwright and Chromium installed; the test starts its own local server.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const http = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  try { res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'text/plain' }).end(await readFile(file)); }
  catch { res.writeHead(404).end(); }
});

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, timezoneId: 'Europe/Bucharest' });
    const oct = { month: '2026-10', d: Array.from({ length: 31 }, () => [0, 60]), bal: Array(31).fill(4000) };
    const nov = { month: '2026-11', d: Array.from({ length: 30 }, (_, i) => [i === 0 ? 4000 : 0, i === 5 ? 300 : i < 17 ? 30 : i === 17 ? 25 : i === 18 ? 120 : 0]), bal: Array(30).fill(3000) };
    const months = [oct, nov];
    await context.addInitScript(({ months, base }) => {
      const NativeDate = Date, fixed = new NativeDate('2026-11-18T10:00:00Z').valueOf();
      window.Date = class extends NativeDate {
        constructor(...args) { super(...(args.length ? args : [fixed])); }
        static now() { return fixed; }
      };
      if (location.origin !== base || localStorage.getItem('test.seeded')) return;
      localStorage.setItem('test.seeded', '1');
      localStorage.setItem('bz.lang', JSON.stringify('en'));
      localStorage.setItem('bz.cfg', JSON.stringify({ url: 'https://backend.test/exec', token: 'test', who: 'Tester' }));
      localStorage.setItem('bz.idx', JSON.stringify(months.map(m => m.month)));
      localStorage.setItem('bz.cm', JSON.stringify(Object.fromEntries(months.map(m => [m.month, m]))));
    }, { months, base });
    let backendOnline = true, writes = 0;
    await context.route('https://backend.test/**', async route => {
      if (!backendOnline) return route.abort('internetdisconnected');
      const req = route.request();
      if (req.method() === 'POST') writes++;
      const params = req.method() === 'POST' ? JSON.parse(req.postData()) : Object.fromEntries(new URL(req.url()).searchParams);
      const result = { ok: true };
      if (params.action === 'index') result.index = { months: months.map(m => m.month) };
      if (params.action === 'stats') result.stats = { months: months.filter(m => params.months.split(',').includes(m.month)) };
      if (params.action === 'day') {
        const m = months.find(m => m.month === params.date.slice(0, 7)), cell = m.d[Number(params.date.slice(8)) - 1];
        result.day = { expense: { items: cell[1] ? [{ amount: cell[1], i: 0, id: params.date }] : [] }, income: { items: cell[0] ? [{ amount: cell[0], i: 0 }] : [] } };
      }
      await route.fulfill({ json: result });
    });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base);
    // Responsive entry view; no live Google Sheets writes.
    await page.waitForSelector('#pad');
    for (const [width, height] of [[768, 1024], [820, 1180], [1024, 768], [1180, 820], [1180, 744], [1366, 1024], [960, 600], [700, 640]]) {
      await page.setViewportSize({ width, height });
      const layout = await page.evaluate(() => {
        const rect = s => document.querySelector(s).getBoundingClientRect();
        return {
          noOverflow: document.documentElement.scrollWidth <= innerWidth,
          appWidth: rect('.app').width,
          saveBottom: rect('#saveBtn').bottom,
          navTop: rect('.nav').top,
          keyHeight: rect('#pad button').height,
          entryRight: rect('.entry-panel').right,
          entryBottom: rect('.entry-panel').bottom,
          dayLeft: rect('#daybox').left,
          dayTop: rect('#daybox').top
        };
      });
      const label = width + 'x' + height;
      assert.ok(layout.noOverflow, label + ': horizontal overflow');
      assert.ok(Math.abs(layout.appWidth - width) < 1, label + ': app must fill tablet width');
      assert.ok(layout.saveBottom <= layout.navTop, label + ': save must be above navigation');
      assert.ok(layout.keyHeight >= 44, label + ': keypad touch target');
      if (width >= 900 && width > height && (width >= 1100 || height >= 680)) {
        assert.ok(layout.entryRight <= layout.dayLeft, label + ': side-by-side daily transactions');
      } else {
        assert.ok(layout.entryBottom <= layout.dayTop, label + ': daily transactions below entry');
      }
    }
    await page.locator('[data-k="7"]').click();
    assert.equal(await page.locator('#saveBtn').isEnabled(), true);
    await page.locator('[data-k="clear"]').click();
    assert.equal(await page.locator('#saveBtn').isEnabled(), false);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('[data-tab="stats"]').click();
    await page.waitForSelector('.pulse-hero');
    for (const [width, height] of [[768, 1024], [1180, 820]]) {
      await page.setViewportSize({ width, height });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'tablet overview overflow');
      assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.overview-grid')).gridTemplateColumns.split(' ').length), 2);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.locator('.heat-day').count(), 30);
    assert.equal(await page.locator('.spike-list button').count(), 1);
    await page.locator('#budgetInput').fill('3000,50');
    await page.locator('#budgetForm button').click();
    await page.waitForSelector('.budget-meter');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('bz.budgets'))['2026-11']), 3000.5);
    const initial = await page.locator('#scenarioResult').innerText();
    await page.locator('#paceRange').focus(); await page.locator('#paceRange').press('End');
    assert.equal(await page.locator('#paceValue').innerText(), '50%');
    assert.notEqual(await page.locator('#scenarioResult').innerText(), initial);
    await page.locator('#budgetInput').fill('-1');
    await page.locator('#budgetForm button').click();
    assert.match(await page.locator('#toast').innerText(), /Enter a limit/);
    assert.equal(await page.evaluate(() => window.__bz.S.budgets['2026-11']), 3000.5);
    await page.locator('.heat-day[data-date="2026-11-06"]').click();
    await page.waitForSelector('.hero');
    assert.equal(await page.evaluate(() => window.__bz.S.date), '2026-11-06');
    assert.match(await page.locator('.hero .v').innerText(), /300\.00/);
    await page.locator('[data-sv="overview"]').click();
    await page.locator('#budgetInput').fill('3000.5');
    await page.waitForFunction(() => document.getElementById('toast').hidden);
    await page.evaluate(() => { document.activeElement.blur(); window.scrollTo(0, 0); });
    await page.screenshot({ path: '/tmp/budget-overview-en.png', fullPage: true });
    await page.locator('#setBtn').click();
    await page.locator('[data-lang="ro"]').click();
    await page.locator('#closeBtn').click();
    assert.match(await page.locator('.pulse-hero').innerText(), /Luna ta, mai clară/i);
    await page.setViewportSize({ width: 320, height: 812 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: '/tmp/budget-overview-ro.png', fullPage: true });
    await page.evaluate(() => navigator.serviceWorker.ready);
    backendOnline = false; await context.setOffline(true);
    await page.reload();
    await page.locator('[data-tab="stats"]').click();
    await page.waitForSelector('.pulse-hero');
    assert.equal(await page.locator('#budgetInput').inputValue(), '3000.5');
    await page.locator('#budgetInput').fill('2000');
    await page.locator('#budgetForm button').click();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('bz.budgets'))['2026-11']), 2000);
    assert.equal(writes, 0, 'local budget edits must not write to Google Sheets');
    assert.deepEqual(errors, []);
    console.log('Mobile browser checks passed: overview, scenario, budget validation/persistence, heatmap drill-down, Romanian, 320px layout, offline reload/edit.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => server.close());
