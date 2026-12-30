const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function worker() {
  const handlers = {}, files = new Map(), deleted = [], batches = [];
  let rejectBatch = false;
  const origin = 'https://example.test';
  const key = request => new URL(request.url || request, origin + '/budget/sw.js').href;
  const cache = {
    async addAll(paths) {
      batches.push(paths);
      if (rejectBatch) throw new Error('offline');
      paths.forEach(p => files.set(key(p), new Response(p.url || p)));
    },
    async match(request) { return files.get(key(request)); },
    async put(request, response) { files.set(key(request), response); }
  };
  const context = vm.createContext({
    URL, Request, location: { origin },
    self: { registration: { scope: origin + '/budget/' }, addEventListener: (name, handler) => { handlers[name] = handler; }, skipWaiting() {}, clients: { claim() {} } },
    caches: { open: async () => cache, keys: async () => ['buget-v5', 'buget-v6', 'buget-v7', 'buget-v8', 'buget-v9', 'another-app'], delete: async name => { deleted.push(name); } },
    fetch: async () => { throw new TypeError('offline'); }
  });
  vm.runInContext(readFileSync(path.join(__dirname, '../sw.js'), 'utf8'), context);
  async function lifecycle(name) {
    let work;
    handlers[name]({ waitUntil(promise) { work = promise; } });
    await work;
  }
  function request(file, mode = 'cors') {
    const work = [];
    let response;
    handlers.fetch({
      request: { url: key(file), method: 'GET', mode },
      waitUntil(promise) { work.push(promise); }, respondWith(promise) { response = promise; }
    });
    return { response, done: () => Promise.all(work) };
  }
  async function refresh(fail = false) {
    rejectBatch = fail;
    let work, reply;
    handlers.message({ data: { type: 'BZ_REFRESH_SHELL' }, ports: [{ postMessage: value => { reply = value; } }], waitUntil(promise) { work = promise; } });
    await work;
    return reply;
  }
  return { context, files, deleted, batches, lifecycle, request, key, refresh };
}

test('first installation makes every application icon available offline', async () => {
  const w = worker(); await w.lifecycle('install');
  for (const name of readdirSync(path.join(__dirname, '../icons'))) {
    const request = w.request('icons/' + name);
    assert.ok(await request.response, 'missing offline icon: ' + name);
    await request.done();
  }
});

test('the overview module is available on the first offline reload', async () => {
  const w = worker(); await w.lifecycle('install');
  const request = w.request('insights.js');
  assert.equal(await (await request.response).text(), w.key('insights.js'));
  await request.done();
});

test('activation preserves caches belonging to other applications', async () => {
  const w = worker(); await w.lifecycle('activate');
  assert.deepEqual(w.deleted, ['buget-v5', 'buget-v6', 'buget-v7', 'buget-v8']);
});

test('offline navigation falls back to the app, but missing images fail as images', async () => {
  const w = worker(); await w.lifecycle('install');
  const page = w.request('?shortcut=1', 'navigate');
  assert.equal(await (await page.response).text(), w.key('index.html'));
  await page.done();
  const image = w.request('icons/not-found.png');
  await assert.rejects(image.response, /offline/);
  await image.done();
});

test('normal shell reads cannot mix installed files with newer network responses', async () => {
  const w = worker(); await w.lifecycle('install');
  let networkCalls = 0;
  w.context.fetch = async () => { networkCalls++; return new Response('newer'); };
  const request = w.request('app.js');
  assert.equal(await (await request.response).text(), w.key('app.js'));
  await request.done();
  assert.equal(networkCalls, 0);
});

test('manual refresh replaces the complete shell using HTTP cache reload', async () => {
  const w = worker(); await w.lifecycle('install');
  w.files.set(w.key('app.js'), new Response('old'));
  assert.equal((await w.refresh()).ok, true);
  assert.equal(w.batches.length, 2);
  assert.ok(w.batches[1].every(request => request.cache === 'reload'));
  assert.equal(w.batches[1].length, w.batches[0].length);
  assert.equal(await w.files.get(w.key('app.js')).text(), w.key('app.js'));
});

test('failed manual refresh leaves the previous cached app usable', async () => {
  const w = worker(); await w.lifecycle('install');
  w.files.set(w.key('app.js'), new Response('previous'));
  assert.equal((await w.refresh(true)).ok, false);
  assert.equal(await (await w.request('app.js').response).text(), 'previous');
});
