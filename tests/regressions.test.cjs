const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function app() {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id))
      elements.set(id, {
        innerHTML: '',
        hidden: true,
        value: '',
        dataset: {},
        querySelector: (selector) => element(id + selector),
        querySelectorAll: () => [],
        addEventListener() {},
      });
    return elements.get(id);
  }
  const storage = new Map();
  const location = {
    pathname: '/budget/',
    search: '',
    hash: '',
    protocol: 'https:',
    origin: 'https://example.test',
    href: 'https://example.test/budget/',
    reload() {
      this.reloaded = true;
    },
  };
  const context = vm.createContext({
    console,
    URL,
    URLSearchParams,
    AbortController,
    Date,
    Math,
    Promise,
    Set,
    navigator: { language: 'en', onLine: true },
    location,
    history: {
      replaceState(_a, _b, url) {
        location.replaced = url;
      },
    },
    localStorage: {
      getItem: (k) => storage.get(k) ?? null,
      setItem: (k, v) => storage.set(k, v),
      removeItem: (k) => storage.delete(k),
    },
    document: { getElementById: element, documentElement: {}, addEventListener() {} },
    crypto: { randomUUID: () => 'operation-1' },
    setTimeout: () => 1,
    clearTimeout() {},
    confirm: () => true,
    fetch: async () => ({ text: async () => JSON.stringify({ ok: true }) }),
    btoa: (value) => Buffer.from(value, 'binary').toString('base64'),
    atob: (value) => Buffer.from(value, 'base64').toString('binary'),
  });
  context.window = context;
  context.addEventListener = () => {};
  vm.runInContext(readFileSync(path.join(__dirname, '../stats.js'), 'utf8'), context);
  vm.runInContext(readFileSync(path.join(__dirname, '../insights.js'), 'utf8'), context);
  const source = readFileSync(path.join(__dirname, '../app.js'), 'utf8');
  // Expose closure actions to the harness without changing the shipped application.
  vm.runInContext(
    source.replace(
      /  boot\(\);\n\}\)\(\);\s*$/,
      '  window.actions = { save, flushQueue, removeItem, openSettings, renderStats, renderDay, loadDay, loadMonth, loadAll, createMonth, allData, cancelPending, connect };\n})();',
    ),
    context,
  );
  context.__bz.S.cfg = { url: 'https://backend.test/exec', token: 'test', who: 'Tester' };
  return { context, S: context.__bz.S, actions: context.actions, element, storage, location };
}
function response(data) {
  return { text: async () => JSON.stringify(data) };
}
function day(amount = 0) {
  return { expense: { items: amount ? [{ amount, i: 0 }] : [] }, income: { items: [] } };
}
function pending(S) {
  S.queue.push({ id: 'pending', date: '2026-01-01', kind: 'expense', amount: 12 });
}

test('authorization errors retain pending entries instead of discarding them', async () => {
  const { context, S, actions } = app();
  pending(S);
  context.fetch = async () => response({ ok: false, error: 'unauthorized' });
  await actions.flushQueue();
  assert.equal(S.queue.length, 1);
  assert.equal(S.sync, 'bad');
});

test('storage failure preserves the amount and note for retry', async () => {
  const { context, S, actions, element } = app();
  S.expr = '12';
  S.note = 'Lunch';
  context.localStorage.setItem = () => {
    throw new Error('QuotaExceededError');
  };
  await actions.save();
  assert.equal(S.queue.length, 0);
  assert.equal(S.expr, '12');
  assert.equal(S.note, 'Lunch');
  assert.match(element('toast').innerHTML, /Cannot save on this phone/);
});

test('a timed-out save is queued without claiming it reached Google Sheets', async () => {
  const { context, S, actions, element } = app();
  S.expr = '12';
  context.fetch = async () => {
    const e = new Error('timeout');
    e.name = 'AbortError';
    throw e;
  };
  await actions.save();
  assert.equal(S.queue.length, 1);
  assert.match(element('toast').innerHTML, /Saved on this phone/);
  assert.doesNotMatch(element('toast').innerHTML, /Saved to Google Sheets/);
});

test('delete stays bound to its original date and prevents duplicate requests', async () => {
  const { context, S, actions } = app();
  S.date = '2026-01-01';
  S.days['2026-01-02'] = day(20);
  let finish,
    deletes = 0;
  context.fetch = async (_url, opts) => {
    if (opts.method === 'POST') {
      deletes++;
      return new Promise((resolve) => {
        finish = () => resolve(response({ ok: true, day: day() }));
      });
    }
    return response({ ok: true, index: { months: [] } });
  };
  const first = actions.removeItem('expense', 0, 12, 'log');
  await actions.removeItem('expense', 0, 12, 'log');
  S.date = '2026-01-02';
  finish();
  await first;
  assert.equal(deletes, 1);
  assert.equal(S.days['2026-01-01'].expense.items.length, 0);
  assert.equal(S.days['2026-01-02'].expense.items[0].amount, 20);
});

test('disconnect removes URL setup credentials before reload', () => {
  const { actions, element, location, storage } = app();
  location.hash = '#s=BZ1.saved&n=Tester';
  location.search = '?s=BZ1.saved';
  storage.set('bz.cfg', 'saved');
  storage.set('bz.budgets', '{"2026-11":3000}');
  actions.openSettings();
  element('dialogRoot#discBtn').onclick();
  assert.equal(storage.has('bz.cfg'), false);
  assert.equal(storage.has('bz.budgets'), false);
  assert.equal(location.replaced, '/budget/');
  assert.equal(location.reloaded, true);
});

test('daily insights use fresh items, including income, over stale monthly totals', () => {
  const { context } = app();
  const B = context.BZStats.build({
    lang: 'en',
    esc: String,
    money: (n) => `${n} RON`,
    eur: String,
    ico: () => '',
    today: '2026-01-01',
    fmtDay: String,
  });
  const html = B.day({
    date: '2026-01-01',
    known: true,
    P: { byMonth: { '2026-01': { d: [[100, 50]], elapsed: 0 } }, months: [] },
    items: [
      { amount: 12, kind: 'expense' },
      { amount: 200, kind: 'income' },
    ],
  });
  assert.match(html, /class="v num">12 RON/);
  assert.match(html, /Income 200 RON/);
  const empty = B.day({
    date: '2026-01-01',
    known: true,
    P: { byMonth: { '2026-01': { d: [[100, 50]], elapsed: 0 } }, months: [] },
    items: [],
  });
  assert.match(empty, /class="v num">0 RON/);
});

test('successful empty statistics show an empty state instead of loading forever', () => {
  const { S, actions, element } = app();
  S.allAt = Date.now();
  S.sv = 'total';
  actions.renderStats();
  assert.match(element('main').innerHTML, /No data for this period/);
  assert.doesNotMatch(element('main').innerHTML, /skeleton/);
});

test('daily insights add pending entries to compact totals while day details are unavailable', () => {
  const { context } = app();
  const B = context.BZStats.build({
    lang: 'en',
    esc: String,
    money: (n) => `${n} RON`,
    eur: String,
    ico: () => '',
    today: '2026-01-01',
    fmtDay: String,
  });
  const html = B.day({
    date: '2026-01-01',
    known: false,
    P: { byMonth: { '2026-01': { d: [[100, 50]], elapsed: 0 } }, months: [] },
    items: [
      { amount: 12, kind: 'expense', pending: true },
      { amount: 20, kind: 'income', pending: true },
    ],
  });
  assert.match(html, /class="v num">62 RON/);
  assert.match(html, /Income 120 RON/);
});

test('acknowledged writes reconcile the changed day and retain the rest of the month while forcing a refresh', async () => {
  const { context, S, actions, storage } = app();
  pending(S);
  S.cm['2026-01'] = {
    month: '2026-01',
    d: [
      [0, 0],
      [0, 20],
    ],
    bal: [],
    t: Date.now(),
  };
  S.months['2026-01'] = { expense: 20 };
  context.fetch = async () => response({ ok: true, day: day(12) });
  await actions.flushQueue();
  assert.equal(S.queue.length, 0);
  assert.equal(S.cm['2026-01'].d[0][1], 12);
  assert.equal(S.cm['2026-01'].d[1][1], 20);
  assert.equal(S.cm['2026-01'].t, 0);
  assert.equal(S.months['2026-01'], undefined);
  assert.equal(JSON.parse(storage.get('bz.cm'))['2026-01'].t, 0);
});

test('a delayed day read cannot undo an acknowledged save', async () => {
  const { context, S, actions } = app();
  S.date = '2026-01-01';
  pending(S);
  let finish;
  context.fetch = async (url, opts) => {
    if (opts.method === 'POST') return response({ ok: true, day: day(12) });
    if (new URL(url).searchParams.get('action') === 'day') {
      return new Promise((resolve) => {
        finish = () => resolve(response({ ok: true, day: day() }));
      });
    }
    return response({ ok: true, index: { months: [] } });
  };
  const read = actions.loadDay(S.date);
  await actions.flushQueue();
  finish();
  await read;
  assert.equal(S.days[S.date].expense.items[0]?.amount, 12);
});

test('month creation refreshes the index and clears missing days in that month', async () => {
  const { context, S, actions } = app();
  S.date = '2026-01-01';
  S.allAt = Date.now();
  S.days[S.date] = { missing: true };
  S.days['2026-01-02'] = { missing: true };
  S.days['2025-12-31'] = day(5);
  const calls = [];
  context.fetch = async (url, opts) => {
    const p =
      opts.method === 'POST'
        ? JSON.parse(opts.body)
        : Object.fromEntries(new URL(url).searchParams);
    calls.push(p.action);
    if (p.action === 'index') return response({ ok: true, index: { months: [] } });
    if (p.action === 'day') return response({ ok: true, day: day() });
    return response({ ok: true });
  };
  await actions.createMonth('2026-01');
  assert.equal(S.days['2026-01-02'], undefined);
  assert.equal(S.days['2025-12-31'].expense.items[0].amount, 5);
  assert.ok(calls.includes('index'));
});

test('statistics requested before a save cannot overwrite the refreshed totals', async () => {
  const { context, S, actions } = app();
  pending(S);
  let finishOldStats,
    statsCalls = 0;
  context.fetch = async (url, opts) => {
    if (opts.method === 'POST') return response({ ok: true, day: day(12) });
    const action = new URL(url).searchParams.get('action');
    if (action === 'index') return response({ ok: true, index: { months: ['2026-01'] } });
    statsCalls++;
    const result = (value) =>
      response({
        ok: true,
        stats: { months: [{ month: '2026-01', d: [[0, value]], bal: [100] }] },
      });
    if (statsCalls === 1)
      return new Promise((resolve) => {
        finishOldStats = () => resolve(result(0));
      });
    return result(12);
  };
  const oldRead = actions.loadAll();
  while (!finishOldStats) await Promise.resolve();
  await actions.flushQueue();
  while (S.loading.all) await Promise.resolve();
  finishOldStats();
  await oldRead;
  assert.equal(S.cm['2026-01'].d[0][1], 12);
});

test('a delayed month detail read cannot restore totals from before a deletion', async () => {
  const { context, S, actions } = app();
  S.date = '2026-01-01';
  let finish;
  context.fetch = async (url, opts) => {
    if (opts.method === 'POST') return response({ ok: true, day: day() });
    if (new URL(url).searchParams.get('action') === 'month') {
      return new Promise((resolve) => {
        finish = () => resolve(response({ ok: true, month: { expense: 12 } }));
      });
    }
    return response({ ok: true, index: { months: [] } });
  };
  const oldRead = actions.loadMonth('2026-01');
  await actions.removeItem('expense', 0, 12, 'log');
  finish();
  await oldRead;
  assert.equal(S.months['2026-01'], undefined);
});

function showOverview(S, actions) {
  const ym = S.date.slice(0, 7),
    [y, m] = ym.split('-').map(Number);
  const n = new Date(y, m, 0).getDate();
  S.idx = [ym];
  S.cm[ym] = { month: ym, d: Array.from({ length: n }, () => [0, 0]), bal: Array(n).fill(0) };
  S.sv = 'overview';
  S.allAt = Date.now();
  actions.renderStats();
  return ym;
}

test('a localized monthly limit is saved independently of Google Sheets', () => {
  const { S, actions, element, storage } = app();
  const ym = showOverview(S, actions);
  element('main#budgetInput').value = '3000,50';
  element('main#budgetForm').onsubmit({ preventDefault() {} });
  assert.equal(S.budgets[ym], 3000.5);
  assert.equal(JSON.parse(storage.get('bz.budgets'))[ym], 3000.5);
  element('main#budgetInput').value = '';
  element('main#budgetForm').onsubmit({ preventDefault() {} });
  assert.equal(S.budgets[ym], undefined);
});

test('budget storage failure keeps the old limit and the new input for retry', () => {
  const { context, S, actions, element } = app();
  const ym = showOverview(S, actions);
  S.budgets[ym] = 1000;
  context.localStorage.setItem = () => {
    throw new Error('QuotaExceededError');
  };
  element('main#budgetInput').value = '2000';
  element('main#budgetForm').onsubmit({ preventDefault() {} });
  assert.equal(S.budgets[ym], 1000);
  assert.equal(element('main#budgetInput').value, '2000');
  assert.match(element('toast').innerHTML, /Cannot save on this phone/);
});

test('invalid limits cannot replace a saved budget', () => {
  const { S, actions, element } = app();
  const ym = showOverview(S, actions);
  S.budgets[ym] = 1000;
  for (const value of ['-1', 'Infinity', '1e5', '1000000001', '1.123', '<script>']) {
    element('main#budgetInput').value = value;
    element('main#budgetForm').onsubmit({ preventDefault() {} });
    assert.equal(S.budgets[ym], 1000);
    assert.match(element('toast').innerHTML, /Enter a limit/);
  }
});

test('pending expense and income are included in every statistics period without changing the cached server totals', () => {
  const { S, actions } = app();
  S.idx = ['2026-01'];
  S.cm['2026-01'] = { month: '2026-01', d: [[100, 50]], bal: [50] };
  S.queue.push({ id: 'expense', date: '2026-01-01', kind: 'expense', amount: 12.5 });
  S.queue.push({ id: 'income', date: '2026-01-01', kind: 'income', amount: 20 });
  const m = actions.allData().months[0];
  assert.equal(m.expense, 62.5);
  assert.equal(m.income, 120);
  assert.equal(S.cm['2026-01'].d[0][1], 50);
});

test('a queued entry for a new month is visible without inventing a complete month of data', () => {
  const { S, actions } = app();
  pending(S);
  const m = actions.allData().months.find((m) => m.month === '2026-01');
  assert.ok(m);
  assert.equal(m.expense, 12);
  assert.equal(m.d.filter(Array.isArray).length, 1);
});

test('a failed first day load offers a retry instead of an endless skeleton', async () => {
  const { context, S, actions, element } = app();
  context.fetch = async () => {
    const e = new Error('timeout');
    e.name = 'AbortError';
    throw e;
  };
  await actions.loadDay(S.date);
  assert.match(element('daybox').innerHTML, /Retry/);
  assert.doesNotMatch(element('daybox').innerHTML, /skeleton/);
});

test('saving offline persists locally without starting a network request', async () => {
  const { context, S, actions } = app();
  S.online = false;
  S.expr = '10';
  let calls = 0;
  context.fetch = async () => {
    calls++;
    return response({ ok: true, day: day(10) });
  };
  await actions.save();
  assert.equal(calls, 0);
  assert.equal(S.queue.length, 1);
});

test('a trailing decimal can be saved and decimal arithmetic stays exact', () => {
  const { context } = app();
  assert.equal(context.__bz.evalExpr('12.').valid, true);
  assert.equal(context.__bz.evalExpr('0.10+0.20').value, 0.3);
  assert.equal(context.__bz.evalExpr('999999999999999999999999999999999').valid, false);
});

test('setup codes reject lookalike localhost domains and non-string credentials', () => {
  const { context } = app();
  const code = (url, token) =>
    'BZ1.' + Buffer.from(JSON.stringify({ u: url, t: token })).toString('base64url');
  assert.equal(context.__bz.decodeCode(code('http://localhost.evil.test/exec', 'test')), null);
  assert.equal(context.__bz.decodeCode(code('https://backend.test/exec', { value: 'test' })), null);
  assert.ok(context.__bz.decodeCode(code('http://localhost:8000/exec', 'test')));
});

test('removing an unsent calculation is atomic and never removes the operation currently being sent', () => {
  const { context, S, actions, storage } = app();
  S.online = false;
  pending(S);
  S.sendingId = 'pending';
  actions.cancelPending('pending');
  assert.equal(S.queue.length, 1);
  S.sendingId = null;
  context.localStorage.setItem = () => {
    throw new Error('QuotaExceededError');
  };
  actions.cancelPending('pending');
  assert.equal(S.queue.length, 1);
  context.localStorage.setItem = (key, value) => storage.set(key, value);
  actions.cancelPending('pending');
  assert.equal(S.queue.length, 0);
  assert.equal(JSON.parse(storage.get('bz.queue')).length, 0);
});

test('an ambiguous deletion response is not retried through JSONP', async () => {
  const { context, S, actions } = app();
  let writes = 0,
    scripts = 0;
  context.document.createElement = () => {
    scripts++;
    throw new Error('unexpected fallback');
  };
  context.fetch = async (_url, opts) => {
    if (opts.method === 'POST') {
      writes++;
      return { text: async () => '<html>temporary error</html>' };
    }
    return response({ ok: true, day: day() });
  };
  await actions.removeItem('expense', 0, 12, 'log');
  assert.equal(writes, 1);
  assert.equal(scripts, 0);
});

test('setup storage failure does not replace the active account', async () => {
  const { context, S, actions, element } = app();
  const original = S.cfg;
  context.localStorage.setItem = () => {
    throw new Error('QuotaExceededError');
  };
  await actions.connect(
    context.__bz.encodeCode({ url: 'https://other.test/exec', token: 'other' }),
    'Other',
  );
  assert.equal(S.cfg, original);
  assert.match(element('app').innerHTML, /Cannot save on this phone/);
});

test('a partial statistics refresh remains marked stale when another chunk later succeeds', async () => {
  const { context, S, actions } = app();
  const months = ['2026-01', '2026-02', '2026-03', '2026-04'];
  context.fetch = async (url) => {
    const p = Object.fromEntries(new URL(url).searchParams);
    if (p.action === 'index') return response({ ok: true, index: { months } });
    if (p.months.includes('2026-04')) return response({ ok: false, error: 'unauthorized' });
    await Promise.resolve();
    return response({
      ok: true,
      stats: { months: [{ month: '2026-01', d: [[0, 10]], bal: [100] }] },
    });
  };
  await actions.loadAll(true);
  assert.equal(S.monthStale, true);
  assert.equal(S.allAt, 0);
});

test('pending entries stay visible when the destination month needs to be created', () => {
  const { S, actions, element } = app();
  S.date = '2026-01-01';
  S.days[S.date] = { missing: true };
  pending(S);
  actions.renderDay();
  assert.match(element('daybox').innerHTML, /month does not exist/);
  assert.match(element('daybox').innerHTML, /12\.00 RON/);
  assert.match(element('daybox').innerHTML, /data-pending="pending"/);
});
