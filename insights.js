/* Budget insights: deterministic calculations and HTML, using existing month data. */
(function () {
  'use strict';
  const copy = {
    en: {
      focus: 'Your month, in focus',
      recorded: 'Spending recorded through today',
      days: 'days',
      comparison: 'Month vs month',
      sameDays: (n) => `First ${n} days of each month`,
      momentum: 'Your weekly momentum',
      lastWeeks: 'Last 7 complete days vs the previous 7',
      lower: 'less',
      higher: 'more',
      steady: 'Holding steady',
      newBaseline: 'No positive spending total to compare',
      pendingNote: 'Includes entries waiting to sync',
      noComparison: 'A previous month is needed for a fair comparison.',
      needWeeks: 'Available after 14 consecutive calendar days of data. Today is excluded.',
      forecast: 'Where this month is heading',
      estimate: 'Trend estimate',
      forecastBasis: (n) =>
        `Based on ${n} completed days. Allows a full day today and includes future entries.`,
      needForecast: 'Your forecast unlocks after 7 complete days this month.',
      scenario: 'What if you spent less?',
      cutLabel: 'Reduce remaining unrecorded spending by',
      scenarioTotal: 'Estimated month-end spending',
      potential: 'Potential reduction',
      limit: 'Your monthly spending limit',
      limitHelp: 'Saved on this phone for this month.',
      limitInput: 'Monthly limit in RON',
      saveLimit: 'Save limit',
      budgetSaved: 'Monthly limit saved',
      budgetCleared: 'Monthly limit cleared',
      invalidBudget: 'Enter a limit from 0 to 1,000,000,000, with up to 2 decimal places.',
      setLimit:
        'Set a limit to see your remaining budget and daily allowance. Clear the field to remove it.',
      remaining: 'Budget left to allocate',
      over: 'Over your limit by',
      perDay: 'Per remaining day',
      allocation: 'Includes today. Future entries are already deducted.',
      against: 'recorded against your limit',
      calendar: 'Your spending calendar',
      calendarHelp: 'Tap any recorded day to explore it.',
      none: 'No spending',
      light: 'Lower',
      heavy: 'Higher',
      future: 'Future',
      unavailable: 'No day data',
      planned: 'Future spending already entered',
      spikes: 'Days that stand out',
      typical: 'Typical spending day',
      times: (n) => `${n}× your typical spending day`,
      noSpikes: 'No unusually expensive days in the data so far.',
      needSpikes: 'Available after 7 complete days and 5 days with spending this month.',
      methods: 'How these insights work',
      methodText:
        'Comparisons use matching calendar days. Weekly trends require two complete, consecutive weeks and exclude today. The forecast extends the average of completed days, with future entries as a minimum. Standout days exceed both twice the median positive daily total and the median plus three median absolute deviations. Empty cells are treated as zero recorded spending, not proof that nothing was spent. Amounts can change as you add entries.',
      noMonth: 'Start this month’s story',
      noMonthHelp:
        'Add an entry for this month to unlock your overview. Your past months are still available in the other views.',
      wd: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    },
    ro: {
      focus: 'Luna ta, mai clară',
      recorded: 'Cheltuieli înregistrate până azi',
      days: 'zile',
      comparison: 'Luna aceasta vs luna trecută',
      sameDays: (n) => `Primele ${n} zile din fiecare lună`,
      momentum: 'Ritmul săptămânii tale',
      lastWeeks: 'Ultimele 7 zile complete vs cele 7 anterioare',
      lower: 'mai puțin',
      higher: 'mai mult',
      steady: 'Ritm constant',
      newBaseline: 'Fără un total pozitiv pentru comparație',
      pendingNote: 'Include sumele în așteptarea sincronizării',
      noComparison: 'Ai nevoie de luna precedentă pentru o comparație corectă.',
      needWeeks:
        'Disponibil după 14 zile calendaristice consecutive cu date. Ziua de azi este exclusă.',
      forecast: 'Încotro se îndreaptă luna',
      estimate: 'Estimare de ritm',
      forecastBasis: (n) =>
        `Pe baza a ${n} zile complete. Include o zi întreagă azi și sumele viitoare deja introduse.`,
      needForecast: 'Estimarea apare după 7 zile complete din luna aceasta.',
      scenario: 'Cum ar fi să cheltuiești mai puțin?',
      cutLabel: 'Redu cheltuielile rămase neînregistrate cu',
      scenarioTotal: 'Cheltuieli estimate la final de lună',
      potential: 'Reducere posibilă',
      limit: 'Limita ta lunară de cheltuieli',
      limitHelp: 'Salvată pe acest telefon, pentru luna aceasta.',
      limitInput: 'Limita lunară în RON',
      saveLimit: 'Salvează',
      budgetSaved: 'Limita lunară a fost salvată',
      budgetCleared: 'Limita lunară a fost eliminată',
      invalidBudget: 'Introdu o limită între 0 și 1.000.000.000, cu cel mult 2 zecimale.',
      setLimit:
        'Alege o limită pentru bugetul rămas și suma disponibilă pe zi. Golește câmpul pentru a o elimina.',
      remaining: 'Buget rămas de alocat',
      over: 'Limita depășită cu',
      perDay: 'Pe zi rămasă',
      allocation: 'Include ziua de azi. Sumele viitoare sunt deja scăzute.',
      against: 'înregistrat din limita ta',
      calendar: 'Calendarul cheltuielilor tale',
      calendarHelp: 'Atinge o zi cu date pentru a o explora.',
      none: 'Fără cheltuieli',
      light: 'Mai puțin',
      heavy: 'Mai mult',
      future: 'Viitor',
      unavailable: 'Fără date pentru zi',
      planned: 'Cheltuieli viitoare deja introduse',
      spikes: 'Zile care ies în evidență',
      typical: 'O zi obișnuită de cheltuieli',
      times: (n) => `${n}× față de o zi obișnuită`,
      noSpikes: 'Nu apar zile neobișnuit de scumpe în datele de până acum.',
      needSpikes: 'Disponibil după 7 zile complete și 5 zile cu cheltuieli în luna aceasta.',
      methods: 'Cum funcționează aceste analize',
      methodText:
        'Comparațiile folosesc aceleași zile calendaristice. Ritmul săptămânal cere două săptămâni complete și consecutive, fără ziua de azi. Estimarea extinde media zilelor complete, cu sumele viitoare deja introduse ca minim. Zilele neobișnuite depășesc atât dublul medianei totalurilor zilnice pozitive, cât și mediana plus trei abateri absolute mediane. Celulele goale înseamnă zero cheltuieli înregistrate, nu neapărat zero cheltuieli reale. Rezultatele se pot schimba când adaugi sume.',
      noMonth: 'Începe povestea lunii',
      noMonthHelp:
        'Adaugă o sumă pentru luna aceasta ca să activezi panorama. Lunile anterioare rămân disponibile în celelalte vizualizări.',
      wd: ['Lu', 'Ma', 'Mi', 'Jo', 'Vi', 'Sâ', 'Du'],
    },
  };
  const cents = (n) => (Number.isFinite(Number(n)) ? Math.round(Number(n) * 100) : 0);
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const pad = (n) => String(n).padStart(2, '0');
  const dim = (ym) =>
    new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5)), 0)).getUTCDate();
  function shift(iso, n) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + n, 12)).toISOString().slice(0, 10);
  }
  function median(a) {
    const s = a.slice().sort((x, y) => x - y),
      n = s.length;
    return n ? (s[Math.floor(n / 2)] + s[Math.ceil(n / 2) - 1]) / 2 : 0;
  }
  function analyze(P, today, budget = 0, pending = []) {
    const ym = today.slice(0, 7),
      day = Number(today.slice(8)),
      n = dim(ym);
    const months = P.months || [],
      m = months.find((x) => x.month === ym);
    const A = {
      month: ym,
      today,
      day,
      daysInMonth: n,
      hasMonth: !!m,
      cells: [],
      comparison: null,
      trend: null,
      forecast: null,
      spikes: [],
      spikeReady: false,
      pending: !!m?.pending,
    };
    const data = new Map();
    months.forEach((mm) =>
      (mm.d || []).forEach((cell, i) => {
        if (
          Array.isArray(cell) &&
          cell.length >= 2 &&
          cell.every((v) => Number.isFinite(Number(v)))
        )
          data.set(mm.month + '-' + pad(i + 1), cents(cell[1]));
      }),
    );
    pending.forEach((op) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(op.date) || !Number.isFinite(Number(op.amount))) return;
      data.set(op.date, (data.get(op.date) || 0) + (op.kind === 'expense' ? cents(op.amount) : 0));
      if (op.date.startsWith(ym + '-')) {
        A.hasMonth = true;
        A.pending = true;
      }
    });
    const value = (iso) => data.get(iso);
    for (let i = 1; i <= n; i++) {
      const date = ym + '-' + pad(i),
        amount = value(date);
      A.cells.push({
        date,
        day: i,
        amount: amount === undefined ? null : amount / 100,
        future: i > day,
      });
    }
    const current = A.cells.filter((x) => !x.future && x.amount !== null);
    A.spent = sum(current.map((x) => cents(x.amount))) / 100;
    A.planned =
      sum(A.cells.filter((x) => x.future && x.amount !== null).map((x) => cents(x.amount))) / 100;
    A.recorded = (cents(A.spent) + cents(A.planned)) / 100;
    A.budget = Number.isFinite(budget) && budget > 0 ? cents(budget) / 100 : 0;
    A.budgetRemaining = (cents(A.budget) - cents(A.recorded)) / 100;
    A.dailyAllowance = Math.max(0, A.budgetRemaining) / (n - day + 1);
    const closed = A.cells.filter((x) => x.day < day && x.amount !== null);
    const complete = closed.length === day - 1 && current.length === day;
    const pm = shift(ym + '-01', -1).slice(0, 7),
      count = Math.min(day, dim(pm));
    const dates = Array.from({ length: count }, (_, i) => pad(i + 1));
    if (
      m &&
      dates.every((d) => value(ym + '-' + d) !== undefined && value(pm + '-' + d) !== undefined)
    ) {
      const currentSum = sum(dates.map((d) => value(ym + '-' + d))),
        previous = sum(dates.map((d) => value(pm + '-' + d)));
      A.comparison = { current: currentSum / 100, previous: previous / 100, days: count };
    }
    const weeks = Array.from({ length: 14 }, (_, i) => value(shift(today, i - 14)));
    if (weeks.every((v) => v !== undefined))
      A.trend = { current: sum(weeks.slice(7)) / 100, previous: sum(weeks.slice(0, 7)) / 100 };
    if (complete && day > 7 && A.cells.every((x) => x.amount !== null)) {
      const average = Math.max(0, sum(closed.map((x) => cents(x.amount))) / closed.length);
      const todayAmount = value(today),
        unfilledToday = Math.max(0, average - todayAmount);
      const remaining = Math.max(average * (n - day), cents(A.planned));
      const amount = Math.round(cents(A.spent) + unfilledToday + remaining);
      A.forecast = {
        amount: amount / 100,
        sampleDays: closed.length,
        unrecorded: Math.max(0, amount - cents(A.recorded)) / 100,
      };
    }
    const positive = closed.filter((x) => x.amount > 0).map((x) => cents(x.amount));
    A.spikeReady = complete && closed.length >= 7 && positive.length >= 5;
    if (A.spikeReady) {
      const typical = median(positive),
        mad = median(positive.map((x) => Math.abs(x - typical)));
      const threshold = Math.max(2 * typical, typical + 3 * mad);
      A.typical = typical / 100;
      A.spikes = current
        .filter((x) => cents(x.amount) > threshold)
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 3)
        .map((x) => ({ ...x, ratio: x.amount / A.typical }));
    }
    return A;
  }
  function scenario(A, cut) {
    if (!A.forecast) return null;
    const reduction = Number.isFinite(Number(cut)) ? Math.max(0, Math.min(50, Number(cut))) : 0;
    const saved = Math.round((cents(A.forecast.unrecorded) * reduction) / 100);
    return { amount: (cents(A.forecast.amount) - saved) / 100, saved: saved / 100, cut: reduction };
  }
  function build(X) {
    const { esc, money, ico } = X,
      T = copy[X.lang] || copy.ro;
    const mny = (n) => esc(money(n));
    function change(d) {
      if (d.previous <= 0) return `<strong>${mny(d.current)}</strong><p>${esc(T.newBaseline)}</p>`;
      const difference = d.current - d.previous,
        pct = Math.abs((difference / d.previous) * 100);
      return `<strong class="${difference < 0 ? 'insight-good' : difference > 0 ? 'insight-warn' : ''}">${pct < 0.5 ? esc(T.steady) : esc(pct.toFixed(0) + '% ' + (difference < 0 ? T.lower : T.higher))}</strong><p class="num">${mny(d.current)} / ${mny(d.previous)}</p>`;
    }
    function scenarioHTML(A, cut) {
      const s = scenario(A, cut);
      return s
        ? `<span>${esc(T.scenarioTotal)}</span><strong class="num">${mny(s.amount)}</strong><span>${esc(T.potential)}: <b class="num">${mny(s.saved)}</b></span>`
        : '';
    }
    function overview({ P, budget, cut = 15, pending = [] }) {
      const A = analyze(P, X.today, budget, pending);
      if (!A.hasMonth)
        return `<section class="insight-card insight-empty"><span class="insight-symbol">${ico('calendar')}</span><h2>${esc(T.noMonth)}</h2><p>${esc(T.noMonthHelp)}</p></section>`;
      let html = `<section class="pulse-hero" aria-label="${esc(T.focus)}"><div><p class="eyebrow">${esc(T.focus)}</p><h2>${esc(X.fmtMonth(A.month))}</h2><div class="pulse-total num">${mny(A.spent)}</div><p>${esc(T.recorded)}</p></div><div class="month-ring" style="--progress:${(A.day / A.daysInMonth) * 100}%"><span><b>${A.day}</b><small>/ ${A.daysInMonth} ${esc(T.days)}</small></span></div></section>`;
      if (A.pending)
        html += `<p class="insight-pending">${ico('clock', 's16')}${esc(T.pendingNote)}</p>`;
      html += `<div class="insight-pair"><section class="insight-card"><h3>${ico('bar-chart', 's16')}${esc(T.comparison)}</h3>${A.comparison ? change(A.comparison) + `<small>${esc(T.sameDays(A.comparison.days))}</small>` : `<p>${esc(T.noComparison)}</p>`}</section><section class="insight-card"><h3>${ico('arrow-right', 's16')}${esc(T.momentum)}</h3>${A.trend ? change(A.trend) + `<small>${esc(T.lastWeeks)}</small>` : `<p>${esc(T.needWeeks)}</p>`}</section></div>`;
      html += `<section class="insight-card forecast-card"><p class="eyebrow">${esc(T.estimate)}</p><h3>${esc(T.forecast)}</h3>`;
      if (A.forecast) {
        const reduction = scenario(A, cut).cut;
        html += `<div class="forecast-total num">${mny(A.forecast.amount)}</div><p>${esc(T.forecastBasis(A.forecast.sampleDays))}</p><div class="scenario-control"><h4>${esc(T.scenario)}</h4><label for="paceRange">${esc(T.cutLabel)} <output id="paceValue" for="paceRange">${reduction}%</output></label><input id="paceRange" type="range" min="0" max="50" step="5" value="${reduction}" aria-valuetext="${reduction}%"><div id="scenarioResult" class="scenario-result" role="status" aria-live="polite">${scenarioHTML(A, reduction)}</div></div>`;
      } else html += `<p>${esc(T.needForecast)}</p>`;
      html += '</section>';
      const budgetValue = A.budget
        ? A.budget.toFixed(2).replace('.', X.lang === 'ro' ? ',' : '.')
        : '';
      html += `<section class="insight-card budget-card"><h3>${esc(T.limit)}</h3><p>${esc(T.limitHelp)}</p><form id="budgetForm"><label class="sr-only" for="budgetInput">${esc(T.limitInput)}</label><div class="budget-form"><input id="budgetInput" class="field num" inputmode="decimal" autocomplete="off" maxlength="14" placeholder="3000" value="${budgetValue}" aria-describedby="budgetHelp"><button class="btn primary" type="submit">${esc(T.saveLimit)}</button></div></form>`;
      if (A.budget) {
        const progress = Math.max(0, Math.min(100, (A.recorded / A.budget) * 100));
        html += `<div class="budget-meter ${A.budgetRemaining < 0 ? 'is-over' : ''}" role="progressbar" aria-label="${esc(T.against)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress.toFixed(1)}" aria-valuetext="${mny(A.recorded)} / ${mny(A.budget)}"><span style="width:${progress}%"></span></div><p class="num">${mny(A.recorded)} / ${mny(A.budget)}</p><div class="budget-numbers"><div><span>${esc(A.budgetRemaining < 0 ? T.over : T.remaining)}</span><strong class="num ${A.budgetRemaining < 0 ? 'insight-warn' : ''}">${mny(Math.abs(A.budgetRemaining))}</strong></div><div><span>${esc(T.perDay)}</span><strong class="num">${mny(A.dailyAllowance)}</strong></div></div><p id="budgetHelp">${esc(T.allocation)}</p>`;
      } else html += `<p id="budgetHelp">${esc(T.setLimit)}</p>`;
      html += '</section>';
      html += `<section class="insight-card"><h3>${esc(T.calendar)}</h3><p>${esc(T.calendarHelp)}</p><div class="spend-calendar"><div class="calendar-weekdays" aria-hidden="true">${T.wd.map((d) => `<span>${esc(d)}</span>`).join('')}</div><div class="calendar-grid">`;
      const offset = (new Date(A.month + '-01T12:00:00Z').getUTCDay() + 6) % 7;
      html += '<span aria-hidden="true"></span>'.repeat(offset);
      const max = Math.max(
        1,
        ...A.cells.filter((c) => !c.future).map((c) => Math.max(0, c.amount || 0)),
      );
      html += A.cells
        .map((c) => {
          const intensity = c.future
            ? 'future'
            : c.amount === null
              ? 'unknown'
              : c.amount <= 0
                ? '0'
                : String(Math.min(4, Math.max(1, Math.ceil((c.amount / max) * 4))));
          const label =
            X.fmtDay(c.date) +
            ' · ' +
            (c.amount === null ? T.unavailable : money(c.amount)) +
            (c.future ? ' · ' + T.future : '');
          return `<button type="button" class="heat-day heat-${intensity}${c.date === A.today ? ' heat-today' : ''}" ${c.amount === null ? 'disabled' : `data-date="${c.date}"`} aria-label="${esc(label)}" title="${esc(label)}"><span>${c.day}</span><small class="num">${c.amount === null ? '–' : esc(Math.abs(c.amount) >= 1000 ? (c.amount / 1000).toFixed(1).replace('.', X.lang === 'ro' ? ',' : '.') + 'k' : String(Math.round(c.amount)))}</small></button>`;
        })
        .join('');
      html += `</div></div><div class="heat-legend"><span>${esc(T.light)}</span>${[0, 1, 2, 3, 4].map((i) => `<i class="heat-${i}"></i>`).join('')}<span>${esc(T.heavy)}</span><i class="heat-future"></i><span>${esc(T.future)}</span></div>${A.planned ? `<p>${esc(T.planned)}: <b class="num">${mny(A.planned)}</b></p>` : ''}</section>`;
      html += `<section class="insight-card"><h3>${ico('search', 's16')}${esc(T.spikes)}</h3>`;
      if (A.spikeReady) {
        html += `<p>${esc(T.typical)}: <b class="num">${mny(A.typical)}</b></p>`;
        html += A.spikes.length
          ? `<div class="spike-list">${A.spikes.map((s) => `<button type="button" data-date="${s.date}"><span><b>${esc(X.fmtDay(s.date))}</b><small>${esc(T.times(s.ratio.toFixed(1).replace('.', X.lang === 'ro' ? ',' : '.')))}</small></span><strong class="num">${mny(s.amount)}</strong>${ico('arrow-right', 's16')}</button>`).join('')}</div>`
          : `<p>${esc(T.noSpikes)}</p>`;
      } else html += `<p>${esc(T.needSpikes)}</p>`;
      html += `</section><details class="insight-method"><summary>${esc(T.methods)}</summary><p>${esc(T.methodText)}</p></details>`;
      return html;
    }
    return { overview, scenarioHTML, T };
  }
  window.BZInsights = { analyze, scenario, build };
})();
