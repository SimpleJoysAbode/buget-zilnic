const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const context = vm.createContext({ window: {} });
vm.runInContext(readFileSync(path.join(__dirname, '../insights.js'), 'utf8'), context);
vm.runInContext(readFileSync(path.join(__dirname, '../stats.js'), 'utf8'), context);
const { analyze, scenario, build } = context.window.BZInsights;

function month(ym, amounts) {
  const n = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)), 0).getDate();
  return {
    month: ym,
    d: Array.from({ length: n }, (_, i) => [
      0,
      typeof amounts === 'number' ? amounts : amounts[i] || 0,
    ]),
  };
}
function data(...months) {
  return { months };
}
const escapeHTML = (x) =>
  String(x).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
function builder(lang = 'en', today = '2026-11-18') {
  return build({
    lang,
    today,
    esc: escapeHTML,
    money: (n) => n.toFixed(2) + ' RON',
    ico: () => '',
    fmtMonth: (x) => x,
    fmtDay: (x) => x,
  });
}

test('budget subtracts future entries and allocates over remaining days including today', () => {
  const A = analyze(data(month('2026-11', [30, 100])), '2026-11-01', 300);
  assert.equal(A.spent, 30);
  assert.equal(A.planned, 100);
  assert.equal(A.budgetRemaining, 170);
  assert.equal(A.dailyAllowance, 170 / 30);
  assert.equal(A.forecast, null);
});

test('forecast fills an incomplete today and projects only remaining days', () => {
  const amounts = Array(17).fill(10).concat(5);
  const A = analyze(data(month('2026-11', amounts)), '2026-11-18', 500);
  assert.equal(A.spent, 175);
  assert.equal(A.forecast.sampleDays, 17);
  assert.equal(A.forecast.amount, 300);
  const s = scenario(A, 20);
  assert.equal(s.saved, 25);
  assert.equal(s.amount, 275);
});

test('scenario never discounts money already spent or entered in future days', () => {
  const amounts = Array(9).fill(10).concat(0, 500);
  const A = analyze(data(month('2026-11', amounts)), '2026-11-10');
  assert.equal(A.recorded, 590);
  assert.equal(A.forecast.amount, 600);
  assert.equal(scenario(A, 50).amount, 595);
  assert.ok(scenario(A, 100).amount >= A.recorded);
  assert.equal(scenario(A, -10).saved, 0);
});

test('forecast waits for seven complete days and for complete month coverage', () => {
  const P = data(month('2026-11', 10));
  assert.equal(analyze(P, '2026-11-07').forecast, null);
  assert.ok(analyze(P, '2026-11-08').forecast);
  P.months[0].d[3] = null;
  const A = analyze(P, '2026-11-08');
  assert.equal(A.forecast, null);
  assert.equal(A.cells[3].amount, null);
});

test('month comparison uses only matching days when month lengths differ', () => {
  const amounts = Array(29).fill(1).concat(1000, 1000);
  const A = analyze(data(month('2026-02', 2), month('2026-03', amounts)), '2026-03-30');
  assert.equal(A.comparison.days, 28);
  assert.equal(A.comparison.current, 28);
  assert.equal(A.comparison.previous, 56);
  const leap = analyze(data(month('2024-02', 2), month('2024-03', 1)), '2024-03-30');
  assert.equal(leap.comparison.days, 29);
  assert.equal(leap.comparison.previous, 58);
});

test('weekly momentum crosses the year boundary and excludes an incomplete today', () => {
  const jan = month('2027-01', 20);
  jan.d[7][1] = 999;
  const P = data(month('2026-12', 10), jan);
  const A = analyze(P, '2027-01-08');
  assert.equal(A.trend.previous, 70);
  assert.equal(A.trend.current, 140);
  P.months[0].d[30] = null;
  assert.equal(analyze(P, '2027-01-08').trend, null);
});

test('spikes use a robust baseline, not an average distorted by the spike itself', () => {
  const amounts = [10, 10, 10, 10, 10, 100, ...Array(11).fill(0), 200];
  const A = analyze(data(month('2026-11', amounts)), '2026-11-18');
  assert.equal(A.typical, 10);
  assert.equal(A.spikes.length, 2);
  assert.equal(A.spikes[0].date, '2026-11-18');
  assert.equal(A.spikes[1].date, '2026-11-06');
  assert.equal(A.spikes[1].ratio, 10);
});

test('sparse or varied spending is not reported as an anomaly without evidence', () => {
  assert.equal(analyze(data(month('2026-11', [1, 1, 1, 100])), '2026-11-18').spikeReady, false);
  const A = analyze(data(month('2026-11', [1, 2, 3, 4, 5, 6, 7])), '2026-11-18');
  assert.equal(A.spikeReady, true);
  assert.equal(A.spikes.length, 0);
});

test('refunds and cents are preserved without floating-point budget errors', () => {
  const A = analyze(data(month('2026-11', [0.1, 0.2, -0.1])), '2026-11-03', 1);
  assert.equal(A.spent, 0.2);
  assert.equal(A.budgetRemaining, 0.8);
  const over = analyze(data(month('2026-11', [200])), '2026-11-01', 100);
  assert.equal(over.budgetRemaining, -100);
  assert.equal(over.dailyAllowance, 0);
});

test('unsynced entries update current and future spending without treating income as an expense', () => {
  const A = analyze(data(month('2026-11', 0)), '2026-11-18', 100, [
    { date: '2026-11-18', kind: 'expense', amount: 12.5 },
    { date: '2026-11-19', kind: 'expense', amount: 20 },
    { date: '2026-11-18', kind: 'income', amount: 1000 },
  ]);
  assert.equal(A.pending, true);
  assert.equal(A.spent, 12.5);
  assert.equal(A.planned, 20);
  assert.equal(A.budgetRemaining, 67.5);
});

test('empty, zero-spending and first-day states render without fake forecasts or percentages', () => {
  const B = builder();
  assert.match(B.overview({ P: data() }), /Start this month/);
  const html = B.overview({ P: data(month('2026-11', 0), month('2026-10', 0)) });
  assert.doesNotMatch(html, /NaN|Infinity|undefined/);
  assert.match(html, /No positive spending total/);
  assert.equal(analyze(data(month('2026-11', 0)), '2026-11-18').spikes.length, 0);
  const early = builder('en', '2026-11-01').overview({ P: data(month('2026-11', 0)) });
  assert.match(early, /unlocks after 7 complete days/);
  assert.doesNotMatch(early, /id="paceRange"/);
});

test('Romanian overview and scenario use localized labels and escape dynamic text', () => {
  const B = builder('ro');
  const P = data(month('2026-11', 10));
  const html = B.overview({ P, budget: 500 });
  assert.match(html, /Luna ta, mai clară/);
  assert.match(html, /Limita ta lunară/);
  const xss = build({
    lang: 'en',
    today: '2026-11-18',
    esc: escapeHTML,
    money: () => '<script>bad()</script>',
    ico: () => '',
    fmtMonth: () => '<img onerror="bad()">',
    fmtDay: () => '<svg onload="bad()">',
  }).overview({ P });
  assert.doesNotMatch(xss, /<script>|<img|<svg/);
  assert.match(xss, /&lt;script&gt;/);
});

test('the existing Month view uses the same forecast as the new Overview', () => {
  const m = {
    ...month('2026-11', Array(17).fill(10).concat(5)),
    elapsed: 18,
    expense: 175,
    income: 0,
    avg: 175 / 18,
    balance: null,
  };
  const P = context.window.BZStats.prep(data(m));
  const B = context.window.BZStats.build({
    lang: 'en',
    today: '2026-11-18',
    esc: escapeHTML,
    money: (n) => n.toFixed(2) + ' RON',
    ico: () => '',
    fmtDay: (x) => x,
  });
  const html = B.month({ ym: m.month, P });
  assert.equal(analyze(P, '2026-11-18').forecast.amount, 300);
  assert.match(html, /Estimate for month end<\/div><div class="v num ">300\.00 RON/);
});
