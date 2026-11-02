// All backend requests are intercepted. These checks never touch a real spreadsheet.
const launchBrowser = require('./browser-launch.cjs');
const assert = require('node:assert/strict');
const http = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};
const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  try {
    res
      .writeHead(200, { 'Content-Type': types[path.extname(file)] || 'text/plain' })
      .end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});

async function fixture(browser, base, options = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    timezoneId: 'Europe/Bucharest',
  });
  const months = ['2026-10', '2026-11'].map((ym, i) => ({
    month: ym,
    d: Array.from({ length: i ? 30 : 31 }, (_, d) => [
      i && d === 0 ? 100 : 0,
      !i && d === 0 ? 50 : i && d === 17 ? 20 : 0,
    ]),
    bal: Array(i ? 30 : 31).fill(1000),
  }));
  await context.addInitScript(
    ({ base, months, configured, overrides }) => {
      const NativeDate = Date,
        fixed = new NativeDate('2026-11-18T10:00:00Z').valueOf();
      window.Date = class extends NativeDate {
        constructor(...args) {
          super(...(args.length ? args : [fixed]));
        }
        static now() {
          return fixed;
        }
      };
      if (location.origin !== base || localStorage.getItem('test.seeded')) return;
      localStorage.setItem('test.seeded', '1');
      const seed = {
        lang: 'en',
        ...(configured
          ? {
              cfg: { url: 'https://backend.test/exec', token: 'fixture', who: 'Tester' },
              idx: months.map((m) => m.month),
              cm: Object.fromEntries(months.map((m) => [m.month, m])),
            }
          : {}),
        ...overrides,
      };
      Object.entries(seed).forEach(([key, value]) =>
        localStorage.setItem('bz.' + key, JSON.stringify(value)),
      );
    },
    { base, months, configured: options.configured !== false, overrides: options.overrides || {} },
  );
  const state = { failDay: false, writes: 0, holdAdd: false, holdStats: false };
  const rows = new Map();
  const getRows = (date) => {
    if (!rows.has(date)) {
      const m = months.find((m) => m.month === date.slice(0, 7)),
        cell = m?.d[Number(date.slice(8)) - 1] || [0, 0];
      rows.set(date, {
        income: cell[0] ? [{ amount: cell[0], id: 'income-' + date, who: 'Tester' }] : [],
        expense: cell[1] ? [{ amount: cell[1], id: 'expense-' + date, who: 'Tester' }] : [],
      });
    }
    return rows.get(date);
  };
  const day = (date) =>
    Object.fromEntries(
      ['expense', 'income'].map((k) => [
        k,
        { items: getRows(date)[k].map((item, i) => ({ ...item, i })) },
      ]),
    );
  await context.route('https://backend.test/**', async (route) => {
    const req = route.request();
    const p =
      req.method() === 'POST'
        ? JSON.parse(req.postData())
        : Object.fromEntries(new URL(req.url()).searchParams);
    const result = { ok: true };
    if (req.method() === 'POST') state.writes++;
    if (p.action === 'index') result.index = { months: months.map((m) => m.month) };
    if (p.action === 'stats') {
      if (state.holdStats)
        await new Promise((resolve) => {
          state.releaseStats = resolve;
        });
      result.stats = { months: months.filter((m) => p.months.split(',').includes(m.month)) };
    }
    if (p.action === 'day') {
      if (state.failDay) {
        result.ok = false;
        result.error = 'unauthorized';
      } else result.day = day(p.date);
    }
    if (p.action === 'month') {
      const m = months.find((m) => m.month === p.month);
      result.month = {
        month: p.month,
        expense: m.d.reduce((s, c) => s + c[1], 0),
        income: m.d.reduce((s, c) => s + c[0], 0),
        elapsed: p.month === '2026-11' ? 18 : 31,
        balance: 1000,
        days: m.d.map((c, i) => ({
          date: p.month + '-' + String(i + 1).padStart(2, '0'),
          income: c[0],
          expense: c[1],
          terms: c[1] ? [c[1]] : [],
        })),
      };
    }
    if (p.action === 'add') {
      if (state.holdAdd)
        await new Promise((resolve) => {
          state.releaseAdd = resolve;
        });
      if (!getRows(p.date)[p.kind].some((row) => row.id === p.id)) {
        getRows(p.date)[p.kind].push({ amount: p.amount, id: p.id, note: p.note, who: p.who });
        const m = months.find((m) => m.month === p.date.slice(0, 7));
        m.d[Number(p.date.slice(8)) - 1][p.kind === 'income' ? 0 : 1] += p.amount;
      }
      result.day = day(p.date);
    }
    if (p.action === 'remove') {
      getRows(p.date)[p.kind].splice(p.index, 1);
      const m = months.find((m) => m.month === p.date.slice(0, 7));
      m.d[Number(p.date.slice(8)) - 1][p.kind === 'income' ? 0 : 1] -= p.amount;
      result.day = day(p.date);
    }
    await route.fulfill({ json: result });
  });
  const page = await context.newPage(),
    errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { context, page, state, errors };
}

async function settled(page) {
  await page.waitForFunction(() => window.__bz?.S.allAt && !window.__bz.S.loading.all);
}
async function waitUntil(predicate) {
  const end = Date.now() + 10000;
  while (!predicate()) {
    if (Date.now() > end) throw new Error('Timed out waiting for simulated backend');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
async function audit(page, label) {
  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  const violations = await page.evaluate(async () =>
    (
      await axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
      })
    ).violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => ({ target: n.target, reason: n.failureSummary })),
    })),
  );
  assert.deepEqual(
    violations,
    [],
    label + ' accessibility violations: ' + JSON.stringify(violations),
  );
}

(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await launchBrowser();
  try {
    {
      const { context, page, errors } = await fixture(browser, base, { configured: false });
      await page.goto(base);
      await page.locator('#codeIn').fill('invalid');
      await page.locator('#whoIn').fill('Tester');
      await page.locator('#whoIn').press('Enter');
      assert.match(await page.locator('.error').innerText(), /does not look right/);
      await audit(page, 'Setup');
      const code =
        'BZ1.' +
        Buffer.from(JSON.stringify({ u: 'https://backend.test/exec', t: 'fixture' })).toString(
          'base64url',
        );
      await page.locator('#codeIn').fill(code);
      await page.locator('#whoIn').press('Enter');
      await page.waitForSelector('.nav');
      assert.equal(
        await page.evaluate(() => JSON.parse(localStorage.getItem('bz.cfg')).who),
        'Tester',
      );
      assert.deepEqual(errors, []);
      await context.close();
      console.log('Passed setup validation and keyboard connection.');
    }
    {
      const { context, page, state, errors } = await fixture(browser, base);
      await page.goto(base);
      await settled(page);
      await context.setOffline(true);
      await page.locator('#amount').click();
      await page.keyboard.type('12.50+7.50');
      assert.match(await page.locator('#amount .expr').innerText(), /12\.50 \+ 7\.50/);
      await page.locator('#noteIn').fill('Lunch');
      await page.locator('#saveBtn').click();
      await page.waitForFunction(() => window.__bz.S.queue.length === 1);
      assert.equal(await page.locator('[data-pending]').count(), 1);
      await page.locator('[data-tab="stats"]').click();
      assert.match(await page.locator('.pulse-total').innerText(), /40\.00/);
      for (const [view, amount] of [
        ['day', '40.00'],
        ['month', '40.00'],
        ['year', '90.00'],
        ['total', '90.00'],
      ]) {
        await page.locator('[data-sv="' + view + '"]').click();
        assert.ok(
          (await page.locator('.hero .v').innerText()).includes(amount),
          view + ' must include queued spending',
        );
      }
      await page.locator('[data-tab="add"]').click();
      await page.locator('[data-pending]').click();
      await page.locator('[data-pending]').click();
      assert.equal(await page.evaluate(() => window.__bz.S.queue.length), 0);
      assert.equal(state.writes, 0);
      await page.locator('#amount').click();
      await page.keyboard.type('3');
      await page.locator('#saveBtn').click();
      state.holdAdd = true;
      await context.setOffline(false);
      await waitUntil(() => state.releaseAdd);
      assert.equal(await page.locator('[data-pending]').isDisabled(), true);
      await page.locator('#amount').click();
      await page.keyboard.type('8.5');
      await page.locator('#noteIn').fill('Draft survives sync');
      await page.locator('#noteIn').evaluate((el) => el.setSelectionRange(5, 5));
      state.releaseAdd();
      await page.waitForFunction(() => !window.__bz.S.busy && window.__bz.S.queue.length === 0);
      assert.match(await page.locator('#amount .expr').innerText(), /8\.5/);
      assert.equal(await page.locator('#noteIn').inputValue(), 'Draft survives sync');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'noteIn');
      assert.equal(await page.locator('#noteIn').evaluate((el) => el.selectionStart), 5);
      assert.equal(state.writes, 1);
      assert.deepEqual(errors, []);
      await context.close();
      console.log(
        'Passed offline entry, all-period totals, cancellation, reconnect sync and draft preservation.',
      );
    }
    {
      const { context, page, state, errors } = await fixture(browser, base);
      state.failDay = true;
      await page.goto(base);
      await page.waitForSelector('#retryDayBtn');
      assert.equal(await page.locator('#daybox .skeleton').count(), 0);
      state.failDay = false;
      await page.locator('#retryDayBtn').click();
      await page.waitForSelector('#daybox .item');
      await settled(page);
      await page.locator('[data-tab="stats"]').click();
      await page.locator('#budgetInput').fill('1234,56');
      state.holdStats = true;
      await page.locator('#syncBtn').click();
      await waitUntil(() => state.releaseStats);
      await page.locator('#budgetInput').focus();
      await page.locator('#budgetInput').evaluate((el) => el.setSelectionRange(3, 3));
      state.releaseStats();
      await page.waitForFunction(() => !window.__bz.S.loading.all);
      assert.equal(await page.locator('#budgetInput').inputValue(), '1234,56');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'budgetInput');
      assert.equal(await page.locator('#budgetInput').evaluate((el) => el.selectionStart), 3);
      await page.locator('#setBtn').click();
      await page.locator('#whoIn').fill('Renamed tester');
      await page.locator('[data-lang="ro"]').click();
      assert.equal(await page.locator('#whoIn').inputValue(), 'Renamed tester');
      assert.equal(await page.evaluate(() => document.documentElement.lang), 'ro');
      await page.locator('#closeBtn').focus();
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.lang), 'ro');
      await page.keyboard.press('Shift+Tab');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'closeBtn');
      await audit(page, 'Settings');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('[role="dialog"]').count(), 0);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'setBtn');
      assert.equal(
        await page.evaluate(() => JSON.parse(localStorage.getItem('bz.cfg')).who),
        'Renamed tester',
      );
      assert.equal(await page.locator('#budgetInput').inputValue(), '1234,56');
      assert.deepEqual(errors, []);
      await context.close();
      console.log(
        'Passed load retry, budget draft preservation, language changes and dialog keyboard focus.',
      );
    }
    {
      const { context, page, errors } = await fixture(browser, base);
      await page.goto(base);
      await settled(page);
      await audit(page, 'Add');
      for (const width of [320, 390, 768]) {
        await page.setViewportSize({ width, height: 844 });
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          true,
          'Add overflow at ' + width,
        );
        await page.locator('[data-tab="stats"]').click();
        for (const view of ['overview', 'day', 'month', 'year', 'total']) {
          await page.locator('[data-sv="' + view + '"]').click();
          assert.equal(
            await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
            true,
            view + ' overflow at ' + width,
          );
          if (width === 390) await audit(page, view);
        }
        await page.locator('[data-tab="add"]').click();
      }
      await page.locator('[data-tab="stats"]').click();
      await page.locator('[data-sv="month"]').click();
      await page.locator('svg [data-date="2026-11-18"]').first().focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.evaluate(() => window.__bz.S.sv), 'day');
      assert.equal(await page.evaluate(() => window.__bz.S.date), '2026-11-18');
      await page.locator('[data-tab="add"]').click();
      await page.locator('[data-del]').first().focus();
      await page.keyboard.press('Enter');
      assert.equal(
        await page.evaluate(() => document.activeElement.hasAttribute('data-del')),
        true,
      );
      await page.keyboard.press('Enter');
      await page.waitForFunction(
        () => window.__bz.S.days['2026-11-18']?.expense.items.length === 0,
      );
      await page.screenshot({ path: '/tmp/budget-add-after.png', fullPage: true });
      await page.locator('[data-tab="stats"]').click();
      await page.locator('[data-sv="overview"]').click();
      await page.screenshot({ path: '/tmp/budget-overview-after.png', fullPage: true });
      assert.deepEqual(errors, []);
      await context.close();
      console.log(
        'Passed accessibility checks, 320/390/768px layouts and keyboard chart drill-through.',
      );
    }
    {
      const { context, page, errors } = await fixture(browser, base, {
        overrides: {
          lang: 'unsupported',
          sv: 'invalid',
          days: null,
          cm: null,
          idx: null,
          queue: null,
          budgets: null,
        },
      });
      await page.goto(base);
      await page.waitForSelector('.nav');
      assert.equal(await page.evaluate(() => document.documentElement.lang), 'ro');
      assert.deepEqual(errors, []);
      await context.close();
      console.log('Passed recovery from malformed local preference and cache shapes.');
    }
  } finally {
    await browser.close();
  }
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => server.close());
