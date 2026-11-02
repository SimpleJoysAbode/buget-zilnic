const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const context = vm.createContext({ window: {} });
vm.runInContext(readFileSync(path.join(__dirname, '../stats.js'), 'utf8'), context);
vm.runInContext(readFileSync(path.join(__dirname, '../insights.js'), 'utf8'), context);
const { prep, build } = context.window.BZStats;

function month(ym, expenses, balance = 1000) {
  return {
    month: ym,
    d: expenses.map((n) => (n === null ? null : [0, n])),
    elapsed: expenses.length,
    income: 0,
    expense: expenses.reduce((a, b) => a + (b || 0), 0),
    pl: -expenses.reduce((a, b) => a + (b || 0), 0),
    balance,
  };
}
const B = build({
  lang: 'en',
  today: '2026-11-18',
  esc: String,
  money: (n) => n.toFixed(2) + ' RON',
  ico: () => '',
  fmtDay: String,
  fmtMonth: String,
  monthName: String,
  monthShort: String,
});

test('months are chronological and no-spend streaks stop across missing calendar data', () => {
  const P = prep({ months: [month('2026-03', [0, 10]), month('2026-01', [10, 0])] });
  assert.deepEqual(
    Array.from(P.months, (m) => m.month),
    ['2026-01', '2026-03'],
  );
  const html = B.total({ P });
  assert.match(html, /Longest no-spend streak: 1 day/);
  assert.doesNotMatch(html, /Longest no-spend streak: 2 days/);
});

test('a month whose purchases and refunds cancel still counts as tracked', () => {
  const P = prep({ months: [month('2026-10', [10, -10])] });
  assert.equal(P.months[0].tracked, true);
  assert.match(B.total({ P }), /Months tracked/);
});

test('refunds are visible below the zero line in daily and grouped monthly bars', () => {
  const P = prep({ months: [month('2026-10', [20, -10]), month('2026-09', [-20])] });
  const html = B.month({ ym: '2026-10', P });
  const refund = /<g class="bar" data-date="2026-10-02">([\s\S]*?)<\/g>/.exec(html)[1];
  const rectangles = [...refund.matchAll(/<rect[^>]*y="([^"]+)"[^>]*height="([^"]+)"/g)];
  const [, top, height] = rectangles[rectangles.length - 1];
  assert.ok(Number(height) > 0, 'a refund must have a visible bar');
  assert.ok(Number(top) + Number(height) <= 120.001);
  const grouped = /<g class="bar" data-m="2026-09">([\s\S]*?)<\/g>/.exec(B.total({ P }))[1];
  const bars = [...grouped.matchAll(/<rect[^>]*y="([^"]+)"[^>]*height="([^"]+)"/g)];
  assert.ok(Number(bars[bars.length - 1][2]) > 0);
  assert.doesNotMatch(html + B.total({ P }), /NaN|Infinity|undefined/);
});

test('sparse pending months do not invent zero-spend days or crash month comparisons', () => {
  const P = prep({ months: [month('2026-10', [null, 10]), month('2026-11', [20, null])] });
  assert.equal(P.months[0].days.length, 1);
  const html =
    B.month({ ym: '2026-11', P }) + B.day({ date: '2026-11-01', P, items: [], known: false });
  assert.doesNotMatch(html, /NaN|Infinity|undefined/);
  assert.match(html, /No-spend days<\/div><div class="v num ">0/);
});

test('daily totals do not count queued entries a second time when the period data already includes them', () => {
  const P = prep({ months: [month('2026-11', [32])] });
  const html = B.day({
    date: '2026-11-01',
    P,
    items: [{ amount: 12, kind: 'expense', pending: true }],
    known: false,
    pendingIncluded: true,
  });
  assert.match(html, /class="v num">32\.00 RON/);
  assert.doesNotMatch(html, /class="v num">44\.00 RON/);
});
