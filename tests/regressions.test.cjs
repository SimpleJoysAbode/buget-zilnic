const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function app() {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      innerHTML: '', hidden: true, value: '', dataset: {},
      querySelector: selector => element(id + selector),
      querySelectorAll: () => [], addEventListener() {}
    });
    return elements.get(id);
  }
  const storage = new Map(), session = new Map();
  const location = { pathname: '/budget/', search: '', hash: '', protocol: 'https:', origin: 'https://example.test', href: 'https://example.test/budget/', reload() { this.reloaded = true; } };
  const context = vm.createContext({
    console, URL, URLSearchParams, AbortController, Date, Math, Promise, Set,
    navigator: { language: 'en', onLine: true }, location,
    history: { replaceState(_a, _b, url) { location.replaced = url; } },
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) },
    sessionStorage: { getItem: k => session.get(k) ?? null, setItem: (k, v) => session.set(k, v), removeItem: k => session.delete(k) },
    MessageChannel: class {
      constructor() {
        this.port1 = { close() {} };
        this.port2 = { close() {}, postMessage: value => this.port1.onmessage({ data: value }) };
      }
    },
    document: { getElementById: element, documentElement: {}, addEventListener() {} },
    crypto: { randomUUID: () => 'operation-1' },
    setTimeout: () => 1, clearTimeout() {}, confirm: () => true,
    fetch: async () => ({ text: async () => JSON.stringify({ ok: true }) }),
    btoa: value => Buffer.from(value, 'binary').toString('base64'),
    atob: value => Buffer.from(value, 'base64').toString('binary'),
  });
  context.window = context;
  context.addEventListener = () => {};
  vm.runInContext(readFileSync(path.join(__dirname, '../stats.js'), 'utf8'), context);
  vm.runInContext(readFileSync(path.join(__dirname, '../insights.js'), 'utf8'), context);
  const source = readFileSync(path.join(__dirname, '../app.js'), 'utf8');
  // Expose closure actions to the harness without changing the shipped application.
  vm.runInContext(source.replace(/  boot\(\);\n\}\)\(\);\s*$/, '  window.actions = { save, flushQueue, removeItem, openSettings, renderStats, loadDay, loadMonth, loadAll, createMonth, updateApplication, restoreUpdateView };\n})();'), context);
  context.__bz.S.cfg = { url: 'https://backend.test/exec', token: 'test', who: 'Tester' };
  return { context, S: context.__bz.S, actions: context.actions, element, storage, session, location };
}
function response(data) { return { text: async () => JSON.stringify(data) }; }
function day(amount = 0) { return { expense: { items: amount ? [{ amount, i: 0 }] : [] }, income: { items: [] } }; }
function pending(S) { S.queue.push({ id: 'pending', date: '2026-01-01', kind: 'expense', amount: 12 }); }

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
  S.expr = '12'; S.note = 'Lunch';
  context.localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
  await actions.save();
  assert.equal(S.queue.length, 0);
  assert.equal(S.expr, '12');
  assert.equal(S.note, 'Lunch');
  assert.match(element('toast').innerHTML, /Cannot save on this phone/);
});

test('a timed-out save is queued without claiming it reached Google Sheets', async () => {
  const { context, S, actions, element } = app();
  S.expr = '12';
  context.fetch = async () => { const e = new Error('timeout'); e.name = 'AbortError'; throw e; };
  await actions.save();
  assert.equal(S.queue.length, 1);
  assert.match(element('toast').innerHTML, /Saved on this phone/);
  assert.doesNotMatch(element('toast').innerHTML, /Saved to Google Sheets/);
});

test('delete stays bound to its original date and prevents duplicate requests', async () => {
  const { context, S, actions } = app();
  S.date = '2026-01-01';
  S.days['2026-01-02'] = day(20);
  let finish, deletes = 0;
  context.fetch = async (_url, opts) => {
    if (opts.method === 'POST') {
      deletes++;
      return new Promise(resolve => { finish = () => resolve(response({ ok: true, day: day() })); });
    }
    return response({ ok: true, index: { months: [] } });
  };
  const first = actions.removeItem('expense', 0, 12, 'log');
  await actions.removeItem('expense', 0, 12, 'log');
  S.date = '2026-01-02';
  finish(); await first;
  assert.equal(deletes, 1);
  assert.equal(S.days['2026-01-01'].expense.items.length, 0);
  assert.equal(S.days['2026-01-02'].expense.items[0].amount, 20);
});

test('disconnect removes URL setup credentials before reload', () => {
  const { actions, element, location, storage } = app();
  location.hash = '#s=BZ1.saved&n=Tester'; location.search = '?s=BZ1.saved';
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
  const B = context.BZStats.build({ lang: 'en', esc: String, money: n => `${n} RON`, eur: String, ico: () => '', today: '2026-01-01', fmtDay: String });
  const html = B.day({ date: '2026-01-01', known: true, P: { byMonth: { '2026-01': { d: [[100, 50]], elapsed: 0 } }, months: [] }, items: [{ amount: 12, kind: 'expense' }, { amount: 200, kind: 'income' }] });
  assert.match(html, /class="v num">12 RON/);
  assert.match(html, /Income 200 RON/);
  const empty = B.day({ date: '2026-01-01', known: true, P: { byMonth: { '2026-01': { d: [[100, 50]], elapsed: 0 } }, months: [] }, items: [] });
  assert.match(empty, /class="v num">0 RON/);
});

test('successful empty statistics show an empty state instead of loading forever', () => {
  const { S, actions, element } = app();
  S.allAt = Date.now(); S.sv = 'total';
  actions.renderStats();
  assert.match(element('main').innerHTML, /No data for this period/);
  assert.doesNotMatch(element('main').innerHTML, /skeleton/);
});

test('daily insights add pending entries to compact totals while day details are unavailable', () => {
  const { context } = app();
  const B = context.BZStats.build({ lang: 'en', esc: String, money: n => `${n} RON`, eur: String, ico: () => '', today: '2026-01-01', fmtDay: String });
  const html = B.day({ date: '2026-01-01', known: false, P: { byMonth: { '2026-01': { d: [[100, 50]], elapsed: 0 } }, months: [] }, items: [{ amount: 12, kind: 'expense', pending: true }, { amount: 20, kind: 'income', pending: true }] });
  assert.match(html, /class="v num">62 RON/);
  assert.match(html, /Income 120 RON/);
});

test('acknowledged historical writes invalidate both statistics caches', async () => {
  const { context, S, actions, storage } = app();
  pending(S); S.cm['2026-01'] = { t: Date.now() }; S.months['2026-01'] = { expense: 50 };
  context.fetch = async () => response({ ok: true, day: day(12) });
  await actions.flushQueue();
  assert.equal(S.queue.length, 0);
  assert.equal(S.cm['2026-01'], undefined);
  assert.equal(S.months['2026-01'], undefined);
  assert.equal(JSON.parse(storage.get('bz.cm'))['2026-01'], undefined);
});

test('a delayed day read cannot undo an acknowledged save', async () => {
  const { context, S, actions } = app();
  S.date = '2026-01-01'; pending(S);
  let finish;
  context.fetch = async (url, opts) => {
    if (opts.method === 'POST') return response({ ok: true, day: day(12) });
    if (new URL(url).searchParams.get('action') === 'day') {
      return new Promise(resolve => { finish = () => resolve(response({ ok: true, day: day() })); });
    }
    return response({ ok: true, index: { months: [] } });
  };
  const read = actions.loadDay(S.date);
  await actions.flushQueue();
  finish(); await read;
  assert.equal(S.days[S.date].expense.items[0]?.amount, 12);
});

test('month creation refreshes the index and clears missing days in that month', async () => {
  const { context, S, actions } = app();
  S.date = '2026-01-01'; S.allAt = Date.now();
  S.days[S.date] = { missing: true };
  S.days['2026-01-02'] = { missing: true };
  S.days['2025-12-31'] = day(5);
  const calls = [];
  context.fetch = async (url, opts) => {
    const p = opts.method === 'POST' ? JSON.parse(opts.body) : Object.fromEntries(new URL(url).searchParams);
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
  pending(S); let finishOldStats, statsCalls = 0;
  context.fetch = async (url, opts) => {
    if (opts.method === 'POST') return response({ ok: true, day: day(12) });
    const action = new URL(url).searchParams.get('action');
    if (action === 'index') return response({ ok: true, index: { months: ['2026-01'] } });
    statsCalls++;
    const result = value => response({ ok: true, stats: { months: [{ month: '2026-01', d: [[0, value]], bal: [100] }] } });
    if (statsCalls === 1) return new Promise(resolve => { finishOldStats = () => resolve(result(0)); });
    return result(12);
  };
  const oldRead = actions.loadAll();
  while (!finishOldStats) await Promise.resolve();
  await actions.flushQueue();
  while (S.loading.all) await Promise.resolve();
  finishOldStats(); await oldRead;
  assert.equal(S.cm['2026-01'].d[0][1], 12);
});

test('a delayed month detail read cannot restore totals from before a deletion', async () => {
  const { context, S, actions } = app();
  S.date = '2026-01-01'; let finish;
  context.fetch = async (url, opts) => {
    if (opts.method === 'POST') return response({ ok: true, day: day() });
    if (new URL(url).searchParams.get('action') === 'month') {
      return new Promise(resolve => { finish = () => resolve(response({ ok: true, month: { expense: 12 } })); });
    }
    return response({ ok: true, index: { months: [] } });
  };
  const oldRead = actions.loadMonth('2026-01');
  await actions.removeItem('expense', 0, 12, 'log');
  finish(); await oldRead;
  assert.equal(S.months['2026-01'], undefined);
});

function showOverview(S, actions) {
  const ym = S.date.slice(0, 7), [y, m] = ym.split('-').map(Number);
  const n = new Date(y, m, 0).getDate();
  S.idx = [ym]; S.cm[ym] = { month: ym, d: Array.from({ length: n }, () => [0, 0]), bal: Array(n).fill(0) };
  S.sv = 'overview'; S.allAt = Date.now();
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
  const ym = showOverview(S, actions); S.budgets[ym] = 1000;
  context.localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
  element('main#budgetInput').value = '2000';
  element('main#budgetForm').onsubmit({ preventDefault() {} });
  assert.equal(S.budgets[ym], 1000);
  assert.equal(element('main#budgetInput').value, '2000');
  assert.match(element('toast').innerHTML, /Cannot save on this phone/);
});

test('invalid limits cannot replace a saved budget', () => {
  const { S, actions, element } = app();
  const ym = showOverview(S, actions); S.budgets[ym] = 1000;
  for (const value of ['-1', 'Infinity', '1e5', '1000000001', '1.123', '<script>']) {
    element('main#budgetInput').value = value;
    element('main#budgetForm').onsubmit({ preventDefault() {} });
    assert.equal(S.budgets[ym], 1000);
    assert.match(element('toast').innerHTML, /Enter a limit/);
  }
});


function mockUpdate(context, { ok = true, check, beforeReply } = {}) {
  const calls = [];
  const worker = {
    state: 'activated',
    addEventListener() {}, removeEventListener() {},
    postMessage(message, ports) {
      calls.push(message.type);
      if (beforeReply) beforeReply();
      ports[0].postMessage({ ok });
    }
  };
  context.navigator.serviceWorker = { ready: Promise.resolve({
    active: worker,
    async update() { calls.push('check'); if (check) await check(); }
  }) };
  return calls;
}
test('app refresh preserves setup, pending queue, current amount and note', async () => {
  const { context, S, actions, storage, session, location } = app();
  S.expr = '25+7'; S.note = 'Lunch'; S.date = '2026-01-02';
  pending(S);
  storage.set('bz.cfg', JSON.stringify(S.cfg));
  storage.set('bz.queue', JSON.stringify(S.queue));
  const before = [...storage];
  const calls = mockUpdate(context);
  await actions.updateApplication();
  assert.deepEqual(calls, ['check', 'BZ_REFRESH_SHELL']);
  assert.equal(location.reloaded, true);
  assert.deepEqual([...storage], before);
  const draft = JSON.parse(session.get('bz.update-view'));
  assert.equal(draft.expr, '25+7');
  assert.equal(draft.note, 'Lunch');
  assert.equal(draft.date, '2026-01-02');
  assert.equal(draft.token, undefined);
  assert.equal(draft.cfg, undefined);
  S.expr = ''; S.note = '';
  actions.restoreUpdateView();
  assert.equal(S.expr, '25+7');
  assert.equal(S.note, 'Lunch');
  assert.equal(session.has('bz.update-view'), false);
  assert.equal(S.queue.length, 1);
});
test('failed shell refresh does not reload or change saved data', async () => {
  const { context, S, actions, storage, session, location, element } = app();
  S.expr = '17'; storage.set('bz.cfg', 'saved');
  mockUpdate(context, { ok: false });
  await actions.updateApplication();
  assert.equal(location.reloaded, undefined);
  assert.equal(S.expr, '17');
  assert.equal(storage.get('bz.cfg'), 'saved');
  assert.equal(session.size, 0);
  assert.match(element('toast').innerHTML, /Update failed/);
});
test('offline and active transactions prevent application reload', async () => {
  const { context, S, actions, location } = app();
  const calls = mockUpdate(context);
  context.navigator.onLine = false;
  await actions.updateApplication();
  context.navigator.onLine = true; S.busy = true;
  await actions.updateApplication();
  assert.deepEqual(calls, []);
  assert.equal(location.reloaded, undefined);
  S.busy = false;
  mockUpdate(context, { beforeReply: () => { S.busy = true; } });
  await actions.updateApplication();
  assert.equal(location.reloaded, undefined);
});
test('app refresh does not discard an edited monthly budget', async () => {
  const { context, S, actions, element, location } = app();
  S.tab = 'stats'; S.sv = 'overview';
  element('budgetInput').value = '1234';
  const calls = mockUpdate(context);
  await actions.updateApplication();
  assert.deepEqual(calls, []);
  assert.equal(location.reloaded, undefined);
  assert.match(element('toast').innerHTML, /Save the monthly limit/);
});
test('repeated taps do not start concurrent refreshes', async () => {
  const { context, actions, location } = app();
  let release;
  const calls = mockUpdate(context, { check: () => new Promise(resolve => { release = resolve; }) });
  const first = actions.updateApplication();
  await actions.updateApplication();
  while (!release) await Promise.resolve();
  release(); await first;
  assert.deepEqual(calls, ['check', 'BZ_REFRESH_SHELL']);
  assert.equal(location.reloaded, true);
});
