// The weekly dashboard: one Monday-to-Sunday week on one screen, with a single focus.
import * as C from './calc.js';
import * as N from './nutrition.js';
import { weekExport } from './format.js';
import { proteinIdeas, ideasText } from './coach.js';
import { SRC } from './sources.js';
import { $, $$, esc, int, fmt, signed, JC, toast, copyText } from './ui.js';
import { macroMeters, microTable } from './food-ui.js';

const NEAR = 0.1; // calories "on target" = within 10% (judgment call, stated in the UI)
const PLENTY = 4; // closed days needed before a week is judged (judgment call)

export function weekSummary(s, start, today) {
  const end = C.addDays(start, 6), asOf = end > today ? today : end, t = s.targets;
  const p = N.periodStats(s, start, asOf);
  const firstLog = s.log.reduce((m, e) => (e.date < m ? e.date : m), '9999');
  const dates = Array.from({ length: 7 }, (_, i) => C.addDays(start, i));
  // Days that are over and could have been logged. Today counts once it is closed.
  const due = dates.filter((d) => d >= firstLog && (d < today || (d === today && N.isDone(s, d))));
  const kcalOk = (d) => t.kcal != null && Math.abs(d.n.kcal - t.kcal) <= NEAR * t.kcal;
  const proteinOk = (d) => t.protein_min != null && d.n.protein_g >= t.protein_min - 0.5;

  // Planned items not eaten, over closed days only: on an open day they may just not be logged yet.
  const missed = new Map();
  let planned = 0, eaten = 0;
  for (const d of p.full) {
    const plan = N.planOf(s, d.date), got = N.eatenPlan(plan, N.entriesOn(s, d.date));
    planned += plan.length;
    eaten += got.size;
    for (const x of plan) if (!got.has(x.id)) missed.set(x.name, (missed.get(x.name) || 0) + 1);
  }
  const cur = C.rolling7(s.daily, asOf), prev = C.rolling7(s.daily, C.addDays(asOf, -7));
  return {
    start, end, asOf, dates, due, ...p, kcalOk, proteinOk,
    kcalDays: p.full.filter(kcalOk).length, proteinDays: p.full.filter(proteinOk).length,
    planned, eaten, missed: [...missed].sort((a, b) => b[1] - a[1]),
    cur, prev, rate: C.rateCheck(cur, prev, t), weighed: dates.filter((d) => s.daily.has(d)).length,
  };
}

// The one thing to work on, most important first. Returns HTML.
export function weekFocus(s, w) {
  const t = s.targets, n = w.avg?.n, closed = w.full.length;
  if (!s.log.length) return 'Log everything you eat for one full week. Nothing else can be judged until that’s there.';
  if (closed < Math.min(PLENTY, Math.max(1, w.due.length))) return `Finish the log. Only ${closed} of ${w.due.length} days ${w.due.length === 1 ? 'is' : 'are'} closed, so the week can’t be judged properly. Tick “Everything is logged” each night.`;
  if (!n) return 'Log and close each day this week.';
  if (w.rate?.verdict === 'faster') {
    const why = `You’re losing ${fmt(-w.rate.pct, 1)}% a week, above the ${t.rateMax}% limit, and that puts muscle at risk (${SRC.helms.short}).`;
    if (t.kcal == null || n.kcal < t.kcal * 0.95) return `Eat up to your target${t.kcal != null ? ` of ${int(t.kcal)} kcal` : ''}. ${why}`;
    const add = Math.max(100, Math.round(N.deficitFor(w.cur.avg, -w.rate.pct - t.rateMax) / 50) * 50);
    return `Eat a little more. ${why} You’re already eating to target, so the target may be too low. In the first two weeks much of the drop can be water ${JC}. If it lasts longer than that, <a href="#profile">raise the target</a> by about ${int(add)} kcal (7,700 kcal per kg, ${SRC.hall.short}).`;
  }
  if (t.protein_min != null && n.protein_g < t.protein_min - 0.5) {
    const short = Math.round(t.protein_min - n.protein_g), meals = ['breakfast', 'lunch', 'dinner'].map((m) => {
      const g = w.full.reduce((a, d) => a + (N.sum(N.entriesOn(s, d.date).filter((e) => e.meal === m)).n.protein_g || 0), 0) / closed;
      return { m, g };
    }).sort((a, b) => a.g - b.g);
    const ideas = proteinIdeas(s, 300, short).slice(0, 2);
    return `Protein. You averaged ${Math.round(n.protein_g)} g, ${short} g a day short. ${N.MEALS[meals[0].m]} is the weakest meal at ${Math.round(meals[0].g)} g, so fix that one first.${ideas.length ? ` Try ${ideasText(ideas)}.` : ''}`;
  }
  if (t.kcal != null && n.kcal > t.kcal * 1.05) {
    const worst = w.full.reduce((a, d) => (d.n.kcal > a.n.kcal ? d : a));
    return `Calories. You averaged ${int(n.kcal - t.kcal)} kcal a day over target. ${C.prettyDate(worst.date)} was the highest at ${int(worst.n.kcal)}. Decide what you’ll eat on that day before it starts.`;
  }
  if (w.weighed < C.MIN_DAYS_FOR_RATE && w.due.length >= PLENTY) return `Weigh in more often. You did ${w.weighed} ${w.weighed === 1 ? 'day' : 'days'}, and the trend needs at least ${C.MIN_DAYS_FOR_RATE}. Same time, every morning.`;
  if (t.kcal != null && n.kcal < t.kcal * 0.85) return `Eat closer to your target. You averaged ${int(t.kcal - n.kcal)} kcal a day under it. Either food is missing from the log, or you’re eating too little to hold on to muscle.`;
  if (w.rate?.verdict === 'slower') return `Accuracy. Your log is on target, but your weight changed by ${signed(w.rate.pct, 1)}% against a goal of −${t.rateMin}%. Weigh oil, nuts, rice and flour this week before cutting calories.`;
  if (w.planned && w.eaten / w.planned < 0.7) return `Follow the plan. You ate ${w.eaten} of ${w.planned} planned items. ${esc(w.missed[0][0])} was missed most: eat it, or have Claude swap it for something you’ll actually eat.`;
  const ref = C.refWeight(s.daily, w.asOf), issn = ref && Math.round(1.4 * ref.kg);
  if (issn && t.protein_max != null && t.protein_max < issn) return `Step up protein. You’re hitting your target, but it’s below the ${issn} g a day (1.4 g/kg) that ${SRC.issn.short} sets as the low end for people who train. <a href="#profile">Raise your target</a> by 10–15 g ${JC}.`;
  return 'Repeat it. Everything is on target, so change nothing.';
}

const range = (a, b) => `${C.prettyDate(a).slice(4)} – ${C.prettyDate(b).slice(4)}`;

// Small card on Today that opens the dashboard.
export function weekCard(s, today) {
  const w = weekSummary(s, C.weekStart(today), today), c = w.full.length;
  const bits = c ? [`${int(w.avg.n.kcal)} kcal a day`, s.targets.protein_min != null ? `protein on target ${w.proteinDays} of ${c} ${c === 1 ? 'day' : 'days'}` : null] : ['No closed days yet'];
  if (w.rate) bits.push(`weight ${signed(w.rate.kgDelta, 1)} kg`);
  return `<a class="card weekcard" href="#week"><span><b>This week</b><br><small>${bits.filter(Boolean).join(' · ')}</small></span><span aria-hidden="true">›</span></a>`;
}

export function viewWeek(el, s, [arg], version) {
  const today = C.todayISO(), thisWeek = C.weekStart(today), t = s.targets;
  const start = arg && C.isValidISO(arg) && arg <= today ? C.weekStart(arg) : thisWeek;
  const w = weekSummary(s, start, today), closed = w.full.length, current = start === thisWeek;
  const first = [...s.log.map((e) => e.date), ...s.daily.keys()].reduce((m, d) => (d < m ? d : m), today);
  const title = current ? 'This week' : start === C.addDays(thisWeek, -7) ? 'Last week' : 'Week';

  // Early in a week there is little to judge, so the focus comes from the week before.
  const before = current && closed < 3 ? weekSummary(s, C.addDays(start, -7), today) : null;
  const useBefore = before && before.full.length > 0;
  const focus = weekFocus(s, useBefore ? before : w);
  const focusTitle = useBefore ? 'Focus this week' : current && w.due.length < 7 ? 'Focus for the rest of the week' : 'Focus for next week';

  const row = (d) => {
    const x = w.days.find((y) => y.date === d), kg = s.daily.get(d), future = d > today;
    const cls = (ok) => (x?.done && ok ? ' class="v-ok"' : '');
    const state = future ? '' : !x ? 'no log' : x.done ? 'closed' : '<span class="v-warn">open</span>';
    return `<tr${future ? ' class="muted"' : ''}><td>${future ? C.prettyDate(d) : `<a href="#food" data-date="${d}">${C.prettyDate(d)}</a>`}</td>
      <td${cls(x && w.kcalOk(x))}>${x ? int(x.n.kcal) : '–'}</td><td${cls(x && w.proteinOk(x))}>${x ? `${int(x.n.protein_g)} g` : '–'}</td><td>${kg != null ? kg.toFixed(1) : '–'}</td><td>${state}</td></tr>`;
  };
  const verdict = w.rate && {
    on: ['v-ok', 'on target'], slower: ['v-warn', 'slower than target'], faster: ['v-bad', 'faster than target'],
  }[w.rate.verdict];

  el.innerHTML = `
    <header class="top"><a class="back" href="#today">‹ Back</a><h1>${title}</h1></header>
    <div class="daynav"><button data-w="-7" aria-label="Previous week" ${start <= C.weekStart(first) ? 'disabled' : ''}>‹</button><b>${range(w.start, w.end)}</b><button data-w="7" aria-label="Next week" ${current ? 'disabled' : ''}>›</button></div>
    <section class="card coach"><h2>${focusTitle}</h2><p class="tip info">${focus}</p>${useBefore ? '<p class="src">Based on last week’s results.</p>' : ''}</section>
    <section class="card"><h2>Day by day</h2>
      <table class="micro"><thead><tr><th>Day</th><th>kcal</th><th>Protein</th><th>kg</th><th>Log</th></tr></thead><tbody>${w.dates.map(row).join('')}</tbody></table>
      <p class="src">Green means on target on a closed day: calories within 10% ${JC}, protein reached. Tap a day to open it.</p></section>
    <section class="card"><h2>Daily average vs target</h2>${w.avg ? `
      <div class="stats"><div><b>${closed}/${w.due.length}</b><span>days closed</span></div><div><b>${t.kcal != null ? `${w.kcalDays}/${closed}` : '–'}</b><span>calories on target</span></div><div><b>${t.protein_min != null ? `${w.proteinDays}/${closed}` : '–'}</b><span>protein reached</span></div></div>
      <div class="mt">${macroMeters(s, w.avg, true)}</div>
      <details><summary>Fibre, sugar and minerals</summary>${microTable(s, w.avg)}<p class="src">Fat: 20–35% of calories is the usual range for adults (${SRC.amdr.short}). For minerals, judge the average over weeks, not one day.</p></details>`
      : '<p class="hint">Averages use only days you’ve ticked as “Everything is logged”. None in this week yet.</p>'}</section>
    <section class="card"><h2>Weight</h2>
      <div class="stats"><div><b>${fmt(w.cur.avg)}</b><span>7-day avg (kg)</span></div><div><b>${w.cur.n && w.prev.n ? signed(w.cur.avg - w.prev.avg, 2) : '–'}</b><span>kg vs week before</span></div><div><b>${w.weighed}</b><span>${w.weighed === 1 ? 'day' : 'days'} weighed</span></div></div>
      ${verdict ? `<p class="verdict ${verdict[0]}">${signed(w.rate.pct, 2)}%: ${verdict[1]}</p><p class="src">Target: lose ${t.rateMin}–${t.rateMax}% a week (${SRC.helms.short}); exact rate ${JC}.</p>`
        : `<p class="hint">The rate needs ${C.MIN_DAYS_FOR_RATE}+ weigh-ins in these 7 days and in the 7 before.</p>`}</section>
    <section class="card"><h2>Meal plan</h2>${w.planned ? `<p><b>${w.eaten} of ${w.planned}</b> planned items eaten on closed days.</p>
      ${w.missed.length ? `<ul class="list tight mt">${w.missed.slice(0, 6).map(([name, k]) => `<li><span>${esc(name)}</span><span class="muted">missed ${k}×</span></li>`).join('')}</ul>${w.missed.length > 6 ? `<p class="src">And ${w.missed.length - 6} more.</p>` : ''}` : '<p class="v-ok">Nothing missed.</p>'}`
      : `<p class="hint">${s.plan.length ? 'Shows what you missed once days with planned items are closed.' : 'No plan yet. <a href="#food/plan">Add one</a>.'}</p>`}</section>
    <section class="card"><h2>Sunday review</h2><p class="hint">Copies the whole week as text. Paste it into your Fitness Coach project and ask for your review.</p>
      <button class="btn wide" id="wkcopy">Copy week for Claude</button></section>`;

  $$('[data-w]', el).forEach((b) => { b.onclick = () => { const d = C.addDays(start, Number(b.dataset.w)); location.hash = d === thisWeek ? '#week' : `#week/${d}`; }; });
  $('#wkcopy', el).onclick = async () => { await copyText(weekExport(s, start, version)); toast('Week copied. Paste it into Claude'); };
}
