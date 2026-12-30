const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function worker() {
  const handlers = {}, files = new Map(), deleted = [];
  const origin = 'https://example.test';
  const key = request => new URL(request.url || request, origin + '/budget/sw.js').href;
  const cache = {
    async addAll(paths) { paths.forEach(p => files.set(key(p), new Response(p))); },
    async match(request) { return files.get(key(request)); },
    async put(request, response) { files.set(key(request), response); }
  };
  const context = vm.createContext({
    URL, location: { origin },
    self: { addEventListener: (name, handler) => { handlers[name] = handler; }, skipWaiting() {}, clients: { claim() {} } },
    caches: { open: async () => cache, keys: async () => ['buget-v5', 'buget-v6', 'buget-v7', 'buget-v8', 'another-app'], delete: async name => { deleted.push(name); } },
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
  return { context, files, deleted, lifecycle, request, key };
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
  assert.equal(await (await request.response).text(), 'insights.js');
  await request.done();
});

test('activation preserves caches belonging to other applications', async () => {
  const w = worker(); await w.lifecycle('activate');
  assert.deepEqual(w.deleted, ['buget-v5', 'buget-v6', 'buget-v7']);
});

test('offline navigation falls back to the app, but missing images fail as images', async () => {
  const w = worker(); await w.lifecycle('install');
  const page = w.request('?shortcut=1', 'navigate');
  assert.equal(await (await page.response).text(), 'index.html');
  await page.done();
  const image = w.request('icons/not-found.png');
  await assert.rejects(image.response, /offline/);
  await image.done();
});

test('cached responses return immediately while the worker keeps the refresh alive', async () => {
  const w = worker(); await w.lifecycle('install');
  let finish;
  w.context.fetch = () => new Promise(resolve => { finish = () => resolve(new Response('updated')); });
  const request = w.request('app.js');
  assert.equal(await (await request.response).text(), 'app.js');
  finish(); await request.done();
  assert.equal(await w.files.get(w.key('app.js')).text(), 'updated');
});
