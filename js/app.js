import * as db from './db.js';
import * as C from './calc.js';
import * as F from './format.js';
import * as N from './nutrition.js';
import { SRC } from './sources.js';
import { load } from './state.js';
import { coach } from './coach.js';
import { $, $$, esc, fmt, int, signed, num, EST, JC, toast, copyText } from './ui.js';
import { viewFood, setRefresh, ctx, macroMeters, waterCard, bindWater } from './food-ui.js';

// Bump together with VERSION in sw.js on every release.
export const VERSION = '0.2.0';

// ---------- shared pieces ----------

function targetsHTML(s) {
  const today = C.todayISO();
  const ref = C.refWeight(s.daily, today);
  const t = s.targets;
  const out = [];
  if (t.kcal != null) out.push(`<p class="tline"><b>${int(t.kcal)} kcal</b> per day</p>`);
  const est = C.energyEstimate(s.profile, ref, today);
  if (est) {
    out.push(`<p class="src">Maintenance ≈ <b>${int(est.tdee)} kcal/day</b> ${EST}: resting ${int(est.bmr)} kcal (${SRC.mifflin.short}) × ${est.f} (${esc(est.label)}; ${SRC.activity.short}).${
      t.kcal != null ? ` Your target is ${Math.round(est.tdee - t.kcal)} kcal/day below this estimate.` : ''}</p>`);
  } else if (!ref) {
    out.push('<p class="src">Log a weigh-in to see the maintenance estimate and protein per kg.</p>');
  }
  if (t.protein_min != null) {
    const lo = t.protein_min, hi = t.protein_max;
    out.push(`<p class="tline"><b>${lo === hi ? lo : `${lo}–${hi}`} g</b> protein per day</p>`);
    if (ref) {
      const gk = (x) => (x / ref.kg).toFixed(2);
      out.push(`<p class="src">= ${gk(lo)}${lo !== hi ? '–' + gk(hi) : ''} g/kg at ${ref.kg.toFixed(1)} kg (${esc(ref.how)}). ISSN range for people who train: 1.4–2.0 g/kg = ${Math.round(1.4 * ref.kg)}–${Math.round(2 * ref.kg)} g/day (${SRC.issn.short}).${
        hi < 1.4 * ref.kg ? ` <span class="tag jc">below ISSN range: agreed starting point</span>` : ''}</p>`);
    }
  }
  if (t.goalKg && ref && ref.kg > t.goalKg) {
    const weeks = (pct) => Math.ceil(Math.log(t.goalKg / ref.kg) / Math.log(1 - pct / 100));
    out.push(`<p class="tline"><b>${t.goalKg} kg</b> goal weight</p><p class="src">${(ref.kg - t.goalKg).toFixed(1)} kg to go: about ${weeks(t.rateMax)}–${weeks(t.rateMin)} weeks at ${t.rateMax}–${t.rateMin}% a week ${EST}. Expect it to slow down near the end.</p>`);
  }
  if (t.src) out.push(`<p class="src">Targets from: ${esc(t.src)}${t.setOn ? ` (set ${esc(t.setOn)})` : ''}</p>`);
  return out.join('');
}

// Maintenance worked out from his own food log and weigh-ins, once there is enough data.
function measuredHTML(s) {
  const today = C.todayISO(), t = s.targets, m = N.measuredMaintenance(s, today), ref = C.refWeight(s.daily, today);
  if (m.need) {
    return `<p class="src"><b>Measured maintenance</b> unlocks with ${N.MEASURE_MIN_DAYS} closed food days (you have ${m.foodDays}) between 17 and 4 days ago, plus 3 weigh-ins this week and 3 two weeks ago ${JC}. It replaces the formula with your own numbers.</p>`;
  }
  const rate = t.rateMin, aim = Math.round((m.tdee - N.deficitFor(ref.kg, rate)) / 50) * 50;
  const est = C.energyEstimate(s.profile, ref, today);
  const tooLow = est && aim < est.bmr;
  return `<p class="tline"><b>${int(m.tdee)} kcal</b> measured maintenance ${EST}</p>
    <p class="src">You averaged ${int(m.intake)} kcal over ${m.foodDays} closed days while your weight moved ${signed(m.kgPerWeek, 2)} kg a week, counted at 7,700 kcal per kg (${SRC.hall.short}, a rule of thumb). Missed food in the log makes this read too low.</p>
    <p class="src">For ${rate}% a week that gives about <b>${int(aim)} kcal/day</b>.${tooLow ? ' That is below your resting energy, so don’t go there: check the log and talk it through with your coach.'
    : t.kcal != null && Math.abs(aim - t.kcal) >= 100 ? ` <button class="linkbtn" data-usekcal="${aim}">Use ${int(aim)} as my target</button>` : ' Your target already matches.'}</p>`;
}

function chartSVG(daily, today, DAYS = 60) {
  const W = 340, H = 170, L = 34, R = 8, T = 10, B = 22;
  const start = C.addDays(today, -(DAYS - 1));
  const pts = [], segs = [];
  let seg = [];
  for (let i = 0; i < DAYS; i++) {
    const d = C.addDays(start, i);
    const v = daily.get(d);
    if (v != null) pts.push([i, v]);
    const r = C.rolling7(daily, d);
    if (r.n) seg.push([i, r.avg]); else if (seg.length) { segs.push(seg); seg = []; }
  }
  if (seg.length) segs.push(seg);
  if (!pts.length) return '<p class="hint">Log weigh-ins to see the chart.</p>';
  const vals = pts.map((p) => p[1]).concat(segs.flat().map((p) => p[1]));
  let lo = Math.min(...vals) - 0.5, hi = Math.max(...vals) + 0.5;
  const x = (i) => L + (i / (DAYS - 1)) * (W - L - R);
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const grid = [lo, (lo + hi) / 2, hi].map((v) =>
    `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 4}" y="${y(v) + 4}" text-anchor="end">${v.toFixed(1)}</text>`).join('');
  const xl = [0, Math.round((DAYS - 1) / 2), DAYS - 1].map((i) => `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === DAYS - 1 ? 'end' : 'middle'}">${C.prettyDate(C.addDays(start, i)).slice(4)}</text>`).join('');
  const lines = segs.map((s) => `<polyline class="avg" points="${s.map(([i, v]) => `${x(i)},${y(v)}`).join(' ')}"/>`).join('');
  const dots = pts.map(([i, v]) => `<circle class="pt" cx="${x(i)}" cy="${y(v)}" r="2.6"/>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Weight, last ${DAYS} days" data-start="${start}" data-days="${DAYS}">${grid}${xl}${lines}${dots}<line id="cur" class="cur" y1="${T}" y2="${H - B}" x1="-9" x2="-9"/></svg>
    <p class="readout" id="readout">Tap the chart to read a day.</p>
    <p class="legend"><span class="k-pt"></span>daily weigh-in <span class="k-avg"></span>7-day average</p>`;
}
function bindChart(el, daily) {
  const svg = $('svg.chart', el);
  if (!svg) return;
  const pick = (e) => {
    const box = svg.getBoundingClientRect(), days = Number(svg.dataset.days);
    const vx = ((e.clientX - box.left) / box.width) * 340;
    const i = Math.max(0, Math.min(days - 1, Math.round(((vx - 34) / (340 - 34 - 8)) * (days - 1))));
    const d = C.addDays(svg.dataset.start, i), v = daily.get(d), avg = C.rolling7(daily, d).avg;
    const px = 34 + (i / (days - 1)) * (340 - 34 - 8);
    $('#cur', svg).setAttribute('x1', px);
    $('#cur', svg).setAttribute('x2', px);
    $('#readout', el).textContent = `${C.prettyDate(d)}: ${v != null ? v.toFixed(1) + ' kg' : 'no weigh-in'}${avg != null ? `, 7-day average ${avg.toFixed(2)} kg` : ''}`;
  };
  svg.onpointerdown = pick;
  svg.onpointermove = (e) => { if (e.pointerType === 'mouse' || e.buttons) pick(e); };
}

// Calendar weeks, newest first, with the change from the week before.
function weeklyTable(daily, today) {
  const rows = [];
  for (let i = 0, ws = C.weekStart(today); i < 9; i++, ws = C.addDays(ws, -7)) {
    const r = C.rolling7(daily, C.addDays(ws, 6));
    rows.push({ ws, ...r });
  }
  const shown = rows.slice(0, 8).filter((r) => r.n);
  if (shown.length < 2) return '<p class="hint">Weekly averages show from your second week.</p>';
  return `<table class="micro"><thead><tr><th>Week of</th><th>Average</th><th>Days</th><th>Change</th></tr></thead><tbody>${rows.slice(0, 8).map((r, i) => {
    if (!r.n) return '';
    const p = rows[i + 1], solid = p?.n >= C.MIN_DAYS_FOR_RATE && r.n >= C.MIN_DAYS_FOR_RATE;
    return `<tr><td>${C.prettyDate(r.ws).slice(4)}</td><td>${r.avg.toFixed(2)} kg</td><td>${r.n}</td><td>${p?.n ? `${signed(r.avg - p.avg, 2)} kg${solid ? '' : ' ?'}` : '–'}</td></tr>`;
  }).join('')}</tbody></table><p class="src">“?” means fewer than ${C.MIN_DAYS_FOR_RATE} weigh-ins in one of the two weeks, so don’t read much into it ${JC}.</p>`;
}

// ---------- Today ----------

async function viewToday(el) {
  const s = await load();
  const today = C.todayISO();
  const cur = C.rolling7(s.daily, today), prev = C.rolling7(s.daily, C.addDays(today, -7));
  const todays = s.weights.filter((w) => w.date === today);
  const rc = C.rateCheck(cur, prev, s.targets);
  const needsSetup = !s.profile.heightCm || s.targets.kcal == null;
  const tips = needsSetup ? [] : coach(s, today, C.nowTime());
  const meals = Object.entries(N.MEALS).map(([m, name]) => [m, name, N.sum(N.entriesOn(s, today).filter((e) => e.meal === m)).n]);
  const lastWeigh = [...s.daily.keys()].pop();
  const stale = lastWeigh && lastWeigh < C.addDays(today, -2);
  const daysSinceBackup = s.lastBackup ? Math.floor((Date.now() - Date.parse(s.lastBackup)) / 864e5) : null;
  const backupDue = (s.weights.length || s.log.length) && (daysSinceBackup == null || daysSinceBackup >= 7);

  let rate;
  if (rc) {
    const cls = { on: 'v-ok', slower: 'v-warn', faster: 'v-bad' }[rc.verdict];
    const txt = { on: 'on target', slower: 'slower than target', faster: 'faster than target: more risk of losing muscle' }[rc.verdict];
    rate = `<p class="verdict ${cls}">${signed(rc.kgDelta, 2)} kg (${signed(rc.pct, 2)}%) vs a week ago: ${txt}</p>`;
  } else {
    rate = `<p class="hint">The weekly rate shows once there are ${C.MIN_DAYS_FOR_RATE}+ weigh-ins in this 7-day window and the one before ${JC}.</p>`;
  }

  el.innerHTML = `
    <header class="top"><h1>Today</h1><span class="muted">${C.prettyDate(today)}</span></header>
    ${needsSetup ? `<section class="card warn"><b>Set up first.</b> Add your height and targets so the numbers mean something. <a href="#profile">Go to Profile →</a></section>` : ''}
    ${tips.length ? `<section class="card coach"><h2>Coach</h2>${tips.map((x) => `<p class="tip ${x.cls}">${x.html}</p>`).join('')}</section>` : ''}
    <section class="card">
      <h2>Food</h2>
      ${macroMeters(s, N.dayTotal(s, today))}
      <div class="mealrow">${meals.map(([m, name, n]) => `<button class="mealbtn" data-meal="${m}"><b>${name}</b><span>${n.kcal ? `${int(n.kcal)} kcal · ${int(n.protein_g)} g P` : '+ Add'}</span></button>`).join('')}</div>
    </section>
    ${waterCard(s, today)}
    <section class="card">
      <h2>Log weight</h2>
      <form id="qw" class="row">
        <input name="kg" type="number" inputmode="decimal" step="any" min="20" max="300" placeholder="Weight in kg" required>
        <button class="btn">Save</button>
      </form>
      <p class="hint">${todays.length ? `Logged today: ${todays.map((w) => w.kg.toFixed(1) + ' kg').join(', ')}` :
        `${stale ? `<span class="v-warn">Last weigh-in was ${C.prettyDate(lastWeigh)}. The trend needs at least 3 a week.</span> ` : ''}Weigh in the morning, after the toilet, before eating or drinking: same conditions every day ${JC}.`}</p>
    </section>
    <section class="card">
      <h2>Weight trend</h2>
      <div class="stats">
        <div><b>${fmt(cur.avg)}</b><span>7-day avg (kg)</span></div>
        <div><b>${cur.n}/7</b><span>days weighed</span></div>
        <div><b>${fmt(prev.avg)}</b><span>avg a week ago</span></div>
      </div>
      ${rate}
      <p class="src">Target: lose ${s.targets.rateMin}–${s.targets.rateMax}% of body weight per week (${SRC.helms.short}); exact rate ${JC}.</p>
    </section>
    <section class="card">
      <h2>Targets</h2>
      ${targetsHTML(s) || '<p class="hint">No targets yet. <a href="#profile">Set them →</a></p>'}
      ${measuredHTML(s)}
      <p class="src">Protein timing: about 20–40 g per meal, every 3–4 hours (${SRC.issn.short}).</p>
    </section>
    ${backupDue ? `<section class="card warn"><b>Back up your data.</b> ${daysSinceBackup == null ? 'No backup yet.' : `Last backup ${daysSinceBackup} days ago.`} Weekly is a sensible habit ${JC}. <a href="#data">Back up →</a></section>` : ''}`;
  bindWater(el, s, today);
  $$('[data-meal]', el).forEach((b) => { b.onclick = () => { Object.assign(ctx, { date: today, meal: b.dataset.meal, mode: 'log' }); location.hash = '#food/add'; }; });

  $('#qw', el).onsubmit = async (e) => {
    e.preventDefault();
    const kg = parseFloat(String(e.target.kg.value).replace(',', '.'));
    if (!(kg >= 20 && kg <= 300)) return toast('Enter a weight between 20 and 300 kg', true);
    await db.add('weights', { date: today, time: C.nowTime(), kg: Math.round(kg * 100) / 100, source: 'manual' });
    toast('Saved');
    route();
  };
}

// ---------- Weight ----------

let chartDays = 60;
async function viewWeight(el) {
  const s = await load();
  const today = C.todayISO();
  const list = [...s.weights].sort((a, b) => `${b.date}${b.time || ''}`.localeCompare(`${a.date}${a.time || ''}`));
  el.innerHTML = `
    <header class="top"><h1>Weight</h1></header>
    <section class="card">
      <h2>Add a weigh-in</h2>
      <form id="wf" class="grid2">
        <label>Date<input name="date" type="date" value="${today}" max="${today}" required></label>
        <label>Weight (kg)<input name="kg" type="number" inputmode="decimal" step="any" min="20" max="300" required></label>
        <button class="btn span2">Save</button>
      </form>
    </section>
    <section class="card"><div class="mealhead"><h2>Trend</h2><span></span><div class="seg">${[30, 60, 180].map((d) => `<button data-days="${d}" class="${d === chartDays ? 'on' : ''}">${d}d</button>`).join('')}</div></div>${chartSVG(s.daily, today, chartDays)}
      <p class="src">7-day average = mean of the days weighed in the last 7 calendar days. It smooths out day-to-day water swings.</p></section>
    <section class="card"><h2>Week by week</h2>${weeklyTable(s.daily, today)}</section>
    <section class="card">
      <h2>All weigh-ins (${list.length})</h2>
      ${list.length ? `<ul class="list" id="wl">${list.map((w) => `<li>
          <span>${C.prettyDate(w.date)} <small class="muted">${esc(w.time || '')}${w.source === 'import' ? ' · imported' : ''}</small></span>
          <b>${w.kg.toFixed(1)} kg</b><button class="x" data-id="${w.id}" aria-label="Delete">×</button></li>`).join('')}</ul>`
        : '<p class="hint">No weigh-ins yet.</p>'}
    </section>`;

  bindChart(el, s.daily);
  $$('[data-days]', el).forEach((b) => { if (b.tagName === 'BUTTON') b.onclick = () => { chartDays = Number(b.dataset.days); route(); }; });
  $('#wf', el).onsubmit = async (e) => {
    e.preventDefault();
    const date = e.target.date.value;
    const kg = parseFloat(String(e.target.kg.value).replace(',', '.'));
    if (!C.isValidISO(date) || date > today) return toast('Pick a date up to today', true);
    if (!(kg >= 20 && kg <= 300)) return toast('Enter a weight between 20 and 300 kg', true);
    await db.add('weights', { date, time: date === today ? C.nowTime() : null, kg: Math.round(kg * 100) / 100, source: 'manual' });
    toast('Saved');
    route();
  };
  $('#wl', el)?.addEventListener('click', async (e) => {
    const b = e.target.closest('.x');
    if (!b || !confirm('Delete this weigh-in?')) return;
    await db.del('weights', Number(b.dataset.id));
    toast('Deleted');
    route();
  });
}

// ---------- Data: import, export, backup ----------

// Links PLAN, LOG and RECIPE lines to the food list. Lines that do not fit move to the errors.
function linkRecords(s, res) {
  const names = new Set(res.records.filter((r) => r.type === 'FOOD' || r.type === 'RECIPE').map((r) => N.norm(r.f.name)));
  res.records = res.records.filter((r) => {
    const fail = (msg) => { res.errors.push({ n: r.n, type: r.type, line: r.f.item || r.f.name, msg }); return false; };
    if (r.type === 'RECIPE') {
      const bad = r.f.items.find(([id]) => !s.cat.get(id)?.perG);
      return bad ? fail(`"${bad[0]}" is not an ingredient id in the food list`) : true;
    }
    if (r.type !== 'PLAN' && r.type !== 'LOG') return true;
    const x = N.resolveLine(s.cat, r.f);
    if (x.error) return fail(names.has(N.norm(r.f.item)) ? 'Save the new food or recipe first, then import this line again' : x.error);
    r.f.rec = x.rec;
    return true;
  });
  // Half a plan would quietly replace a whole one.
  if (res.errors.some((e) => e.type === 'PLAN')) {
    const n = res.records.length;
    res.records = res.records.filter((r) => r.type !== 'PLAN');
    if (n !== res.records.length) res.warnings.push({ n: '–', msg: 'The plan is not saved until every PLAN line is right. Your current plan stays.' });
  }
  return res;
}

async function applyRecords(records) {
  const s = await load();
  let added = 0, updated = 0, skipped = 0;
  const plan = records.filter((r) => r.type === 'PLAN').map(({ f }) => ({ ...f.rec, meal: f.meal, days: f.days }));
  if (plan.length) { await db.replaceAll('plan', plan); added += plan.length; }
  for (const { type, f } of records) {
    if (type === 'WEIGHT') {
      const dup = s.weights.some((w) => w.date === f.date && Math.abs(w.kg - f.kg) < 0.001 && (w.time || '') === (f.time || ''));
      if (dup) { skipped++; continue; }
      const rec = { date: f.date, time: f.time || null, kg: f.kg, source: 'import', note: f.note || null };
      rec.id = await db.add('weights', rec);
      s.weights.push(rec);
      added++;
    } else if (type === 'TARGET') {
      const t = { ...s.targets };
      if (f.kcal != null) t.kcal = Math.round(f.kcal);
      if (f.protein_min != null) { t.protein_min = f.protein_min; t.protein_max = f.protein_max; }
      if (f.water_ml != null) t.waterMl = f.water_ml;
      if (f.src) t.src = f.src;
      t.setOn = C.todayISO();
      await db.setSetting('targets', t);
      s.targets = t;
      updated++;
    } else if (type === 'FOOD') {
      const key = F.foodKey(f);
      const existing = s.foods.find((x) => x.key === key);
      const rec = { ...f, key, savedOn: C.todayISO() };
      if (existing) { rec.id = existing.id; await db.put('foods', rec); updated++; }
      else { rec.id = await db.add('foods', rec); s.foods.push(rec); added++; }
    } else if (type === 'LOG') {
      const dup = s.log.some((e) => e.date === f.date && e.meal === f.meal && e.name === f.rec.name && Math.abs(e.n.kcal - f.rec.n.kcal) < 0.5);
      if (dup) { skipped++; continue; }
      const rec = { ...f.rec, date: f.date, time: f.time || null, meal: f.meal };
      rec.id = await db.add('log', rec);
      s.log.push(rec);
      added++;
    } else if (type === 'RECIPE') {
      const old = s.recipes.find((x) => N.norm(x.name) === N.norm(f.name));
      const rec = { name: f.name, servings: f.servings, cooked_g: f.cooked_g || null, items: f.items, from: 'Claude import' };
      if (old) { await db.put('recipes', { ...rec, id: old.id }); updated++; }
      else { rec.id = await db.add('recipes', rec); s.recipes.push(rec); added++; }
    }
  }
  return [added && `${added} added`, updated && `${updated} updated`, skipped && `${skipped} already there`].filter(Boolean).join(', ') || 'Nothing to save';
}

async function viewData(el) {
  const s = await load();
  const today = C.todayISO();
  const ws = C.weekStart(today);
  const weeks = Array.from({ length: 8 }, (_, i) => C.addDays(ws, -7 * i));
  const backupFile = await makeBackupFile();
  const lastB = s.lastBackup ? `Last backup: ${C.prettyDate(s.lastBackup.slice(0, 10), true)}.` : 'No backup yet.';

  el.innerHTML = `
    <header class="top"><h1>Data</h1></header>
    <section class="card">
      <h2>Import from Claude</h2>
      <p class="hint">Paste Claude's whole reply. Only lines starting with <code>FC1|</code> are read; the rest is ignored.</p>
      <textarea id="imp" rows="5" placeholder="FC1|WEIGHT|date=${today}|kg=94.6" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea>
      <div class="row"><button id="paste" class="btn ghost">Paste</button><button id="check" class="btn grow">Check</button></div>
      <div id="impres"></div>
    </section>
    <section class="card">
      <h2>Export week for Claude</h2>
      <select id="wk">${weeks.map((w, i) => `<option value="${w}">${i === 0 ? 'This week' : i === 1 ? 'Last week' : `${i} weeks ago`}: ${C.prettyDate(w)} – ${C.prettyDate(C.addDays(w, 6))}</option>`).join('')}</select>
      <textarea id="exp" rows="9" readonly></textarea>
      <div class="row"><button id="copy" class="btn grow">Copy</button>${navigator.share ? '<button id="share" class="btn ghost">Share…</button>' : ''}</div>
    </section>
    <section class="card">
      <h2>Backup</h2>
      <p>Your data lives only on this phone. If the app is removed from the Home Screen, its data goes with it. ${lastB}</p>
      <div class="row">
        <button id="bk" class="btn grow">Save backup file</button>
        <label class="btn ghost">Restore…<input id="rs" type="file" accept="application/json,.json" hidden></label>
      </div>
      <p id="persist" class="hint"></p>
    </section>
    <section class="card">
      <h2>Saved foods (${s.foods.length})</h2>
      ${s.foods.length ? `<ul class="list" id="fl">${[...s.foods].sort((a, b) => a.name.localeCompare(b.name)).map((f) => `<li>
          <a class="entry" href="#food/label/${f.id}"><span>${esc(f.name)}${f.brand ? ` <small class="muted">${esc(f.brand)}</small>` : ''}<br>
          <small class="muted">per 100 ${esc(f.unit)}: ${int(f.kcal)} kcal · ${Number(fmt(f.protein_g, 1))} g protein · ${esc(f.src)}</small></span></a>
          <button class="x" data-id="${f.id}" aria-label="Delete">×</button></li>`).join('')}</ul>`
        : '<p class="hint">Type in a label here, or send a photo of it to your Fitness Coach chat and import the FOOD line you get back.</p>'}
      <a class="btn ghost wide" href="#food/label/new">Add from label</a>
    </section>
    <section class="card">
      <h2>Food list for Claude</h2>
      <p class="hint">Copies every food and dish in the app with its id and values. Paste it once into your Fitness Coach project so meal plans use exact names and numbers.</p>
      <button id="fcopy" class="btn ghost wide">Copy food list (${s.cat.all().length} items)</button>
    </section>`;
  $('#fcopy', el).onclick = async () => { await copyText(N.foodListText(s.cat)); toast('Food list copied'); };

  // Import
  const imp = $('#imp', el), box = $('#impres', el);
  $('#paste', el).onclick = async () => {
    try { imp.value = await navigator.clipboard.readText(); $('#check', el).click(); }
    catch { toast('Tap and hold in the box, then Paste', true); }
  };
  $('#check', el).onclick = () => {
    const res = linkRecords(s, F.parseImport(imp.value));
    if (!res.records.length && !res.errors.length) {
      box.innerHTML = '<p class="err">No FC1 lines found. Paste the line(s) starting with FC1|</p>';
      return;
    }
    box.innerHTML = `
      ${res.records.length ? `<ul class="list preview">${res.records.map((r) => `<li><span>✓ ${esc(F.describe(r))}</span></li>`).join('')}</ul>` : ''}
      ${res.errors.map((e) => `<p class="err">Line ${e.n}: ${esc(e.msg)}<br><code>${esc(e.line.slice(0, 90))}</code></p>`).join('')}
      ${res.warnings.map((w) => `<p class="hint">Line ${w.n}: ${esc(w.msg)}</p>`).join('')}
      ${s.plan.length && res.records.some((r) => r.type === 'PLAN') ? `<p class="hint v-warn">The PLAN lines replace your current plan (${s.plan.length} items).</p>` : ''}
      ${res.records.length ? `${res.errors.length ? '<p class="hint">Lines with errors will be skipped.</p>' : ''}
        <button id="impsave" class="btn wide">Save ${res.records.length} item${res.records.length > 1 ? 's' : ''}</button>` : ''}`;
    const save = $('#impsave', el);
    if (save) save.onclick = async () => { save.disabled = true; toast(await applyRecords(res.records)); route(); };
  };

  // Export
  const wk = $('#wk', el), exp = $('#exp', el);
  const fill = () => { exp.value = F.weekExport(s, wk.value, VERSION); };
  wk.onchange = fill;
  fill();
  $('#copy', el).onclick = async () => { await copyText(exp.value); toast('Copied. Paste it into your Fitness Coach chat'); };
  const sh = $('#share', el);
  if (sh) sh.onclick = () => navigator.share({ text: exp.value }).catch(() => {});

  // Backup. The file is prepared before the tap: iPhone only allows sharing straight from a tap.
  $('#bk', el).onclick = async () => {
    if (navigator.canShare?.({ files: [backupFile] })) {
      try { await navigator.share({ files: [backupFile] }); }
      catch (err) { if (err.name !== 'AbortError') toast('Could not share: ' + err.message, true); return; }
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(backupFile);
      a.download = backupFile.name;
      document.body.append(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }
    await db.setSetting('lastBackup', new Date().toISOString());
    toast('Backup made. Keep it in Files → iCloud Drive');
    route();
  };
  $('#rs', el).onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const j = JSON.parse(await file.text());
      if (j.app !== 'fitness-coach' || !j.data) throw new Error('This is not a Fitness Coach backup file');
      if (j.schema > 2) throw new Error('This backup is from a newer app version. Update the app first');
      const n = (j.data.weights || []).length;
      if (!confirm(`Replace ALL data on this phone with the backup from ${String(j.exported || '').slice(0, 10)} (${n} weigh-ins, ${(j.data.log || []).length} food entries)? Current data will be deleted.`)) return;
      await db.restore(j.data);
      toast('Restored');
      route();
    } catch (err) {
      toast(err.message, true);
    } finally {
      e.target.value = '';
    }
  };

  // Ask the browser not to evict our storage.
  const pe = $('#persist', el);
  if (navigator.storage?.persisted) {
    const ok = await navigator.storage.persisted();
    pe.innerHTML = ok ? 'Storage is marked as persistent on this device.' :
      'Storage is not marked persistent yet. <button id="pp" class="linkbtn">Ask to keep data</button>';
    const pp = $('#pp', el);
    if (pp) pp.onclick = async () => { const r = await navigator.storage.persist(); toast(r ? 'Storage marked persistent' : 'Not granted. Keep regular backups', !r); route(); };
  }

  $('#fl', el)?.addEventListener('click', async (e) => {
    const b = e.target.closest('.x');
    if (!b) return;
    const used = s.recipes.filter((x) => x.items.some(([id]) => id === 'L' + b.dataset.id)).map((x) => x.name);
    if (!confirm(`Delete this saved food?${used.length ? ` It is used in: ${used.join(', ')}. Those recipes will miss it.` : ''} Meals already logged stay.`)) return;
    await db.del('foods', Number(b.dataset.id));
    toast('Deleted');
    route();
  });
}

async function makeBackupFile() {
  const data = await db.dump();
  const body = JSON.stringify({ app: 'fitness-coach', schema: 2, version: VERSION, exported: new Date().toISOString(), data });
  return new File([body], `fitness-coach-backup-${C.todayISO()}.json`, { type: 'application/json' });
}

// ---------- Profile & targets ----------

async function viewProfile(el) {
  const s = await load();
  const p = s.profile, t = s.targets;
  const sel = (a, b) => (a === b ? 'selected' : '');
  el.innerHTML = `
    <header class="top"><h1>Profile</h1></header>
    <form id="pf">
      <section class="card">
        <h2>You</h2>
        <p class="hint">Stored only on this phone. Used for the energy estimate.</p>
        <div class="grid2">
          <label>Date of birth<input name="dob" type="date" value="${esc(p.dob || '')}"></label>
          <label>Sex (for the equation)<select name="sex"><option value="">Choose</option>
            <option value="male" ${sel(p.sex, 'male')}>Male</option><option value="female" ${sel(p.sex, 'female')}>Female</option></select></label>
          <label>Height (cm)<input name="heightCm" type="number" inputmode="decimal" step="any" min="100" max="250" value="${p.heightCm ?? ''}"><small>6 ft 0 in = 182.9 cm</small></label>
          <label>Activity level<select name="activity"><option value="">Choose</option>
            ${Object.entries(C.ACTIVITY).map(([k, a]) => `<option value="${k}" ${sel(p.activity, k)}>${a.label}</option>`).join('')}</select></label>
        </div>
      </section>
      <section class="card">
        <h2>Daily targets</h2>
        <div class="grid2">
          <label class="span2">Calories (kcal/day)<input name="kcal" type="number" inputmode="numeric" min="1000" max="5000" value="${t.kcal ?? ''}"></label>
          <label>Protein from (g)<input name="protein_min" type="number" inputmode="numeric" min="20" max="400" value="${t.protein_min ?? ''}"></label>
          <label>Protein to (g)<input name="protein_max" type="number" inputmode="numeric" min="20" max="400" value="${t.protein_max ?? ''}"></label>
          <label>Water, drinks (ml/day)<input name="waterMl" type="number" inputmode="numeric" min="500" max="6000" value="${t.waterMl}"></label>
          <label>Goal weight (kg)<input name="goalKg" type="number" inputmode="decimal" step="any" min="40" max="200" value="${t.goalKg ?? ''}" placeholder="optional"></label>
          <label class="span2">Where these targets came from<input name="src" type="text" value="${esc(t.src || '')}" placeholder="e.g. agreed with coach, Dec 2026"></label>
        </div>
        <p class="src">Water: ${SRC.efsa.short} gives 2.5 L a day for men, counting the water in food. ${N.WATER_DEFAULT} ml from drinks is a ${JC}; drink more on hot or training days.</p>
        <div id="est" class="est"></div>
      </section>
      <button class="btn wide">Save</button>
    </form>
    <section class="card">
      <h2>Sources used in this app</h2>
      <ul class="srcs">${Object.values(SRC).map((x) => `<li>${esc(x.full)}</li>`).join('')}</ul>
      <p class="hint">The <span class="tag est">estimate</span> and <span class="tag jc">judgment call</span> tags mark numbers that are not a direct value from a source.</p>
      <p class="hint">Fitness Coach ${VERSION}</p>
    </section>`;

  const form = $('#pf', el);
  const read = () => {
    const d = Object.fromEntries(new FormData(form));
    let lo = num(d.protein_min), hi = num(d.protein_max);
    lo ??= hi; hi ??= lo;
    return {
      profile: { dob: d.dob || null, sex: d.sex || null, heightCm: num(d.heightCm), activity: d.activity || null },
      targets: { ...t, kcal: num(d.kcal), protein_min: lo, protein_max: hi, waterMl: num(d.waterMl) ?? N.WATER_DEFAULT, goalKg: num(d.goalKg), src: d.src.trim() || null },
    };
  };
  const update = () => {
    const d = read();
    $('#est', el).innerHTML = targetsHTML({ ...s, ...d }) || '<p class="hint">Fill in the fields to see the estimate.</p>';
  };
  form.oninput = update;
  update();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const { profile, targets } = read();
    if (profile.dob && (!C.isValidISO(profile.dob) || profile.dob > C.todayISO())) return toast('Check the date of birth', true);
    if (profile.heightCm != null && !(profile.heightCm >= 100 && profile.heightCm <= 250)) return toast('Height must be 100–250 cm', true);
    if (targets.kcal != null && !(targets.kcal >= 1000 && targets.kcal <= 5000)) return toast('Calories must be 1000–5000', true);
    if (targets.protein_min != null && (targets.protein_min < 20 || targets.protein_max > 400 || targets.protein_min > targets.protein_max)) return toast('Check the protein range', true);
    if (!(targets.waterMl >= 500 && targets.waterMl <= 6000)) return toast('Water must be 500–6000 ml', true);
    if (targets.goalKg != null && !(targets.goalKg >= 40 && targets.goalKg <= 200)) return toast('Goal weight must be 40–200 kg', true);
    const changed = targets.kcal !== t.kcal || targets.protein_min !== t.protein_min || targets.protein_max !== t.protein_max;
    if (changed) targets.setOn = C.todayISO();
    await db.setSetting('profile', profile);
    await db.setSetting('targets', targets);
    toast('Saved');
    location.hash = '#today';
  };
}

// ---------- routing & app shell ----------

const VIEWS = { today: viewToday, food: viewFood, weight: viewWeight, data: viewData, profile: viewProfile };

async function route() {
  const [first, ...args] = location.hash.slice(1).split('/');
  const name = VIEWS[first] ? first : 'today', key = [name, ...args].join('/');
  $$('.tabs a').forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#' + name));
  const main = $('#main');
  const scroll = main.dataset.view === key ? window.scrollY : 0;
  main.dataset.view = key;
  try {
    await VIEWS[name](main, args);
  } catch (err) {
    console.error(err);
    main.innerHTML = `<section class="card warn"><b>Something went wrong.</b><p class="err">${esc(err.message)}</p></section>`;
  }
  window.scrollTo(0, scroll);
}
setRefresh(route);

document.addEventListener('click', async (e) => {
  const day = e.target.closest('a[data-date]'), use = e.target.closest('[data-usekcal]');
  if (day) ctx.date = day.dataset.date;
  else if (e.target.closest('.tabs a[href="#food"]')) ctx.date = C.todayISO();
  else if (use) {
    const kcal = Number(use.dataset.usekcal);
    if (!confirm(`Change your calorie target to ${kcal} kcal a day?`)) return;
    const s = await load();
    await db.setSetting('targets', { ...s.targets, kcal, src: 'measured maintenance from my own log', setOn: C.todayISO() });
    toast('Target updated');
    route();
  }
});

function banner(html, onAction) {
  const b = $('#banner');
  b.innerHTML = `<div class="bar">${html}</div>`;
  b.querySelector('[data-act]')?.addEventListener('click', onAction);
  b.querySelector('[data-close]')?.addEventListener('click', () => (b.innerHTML = ''));
}

function setupServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    const offer = (worker) => banner('<span>A new version is ready.</span><button class="btn small" data-act>Update</button>',
      () => worker.postMessage('skipWaiting'));
    if (reg.waiting && hadController) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
    });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch((err) => console.warn('Service worker failed', err));
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
}

function installHint() {
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  if (ios && !standalone && !sessionStorage.getItem('hideInstall')) {
    banner('<span>Install: tap <b>Share</b> → <b>Add to Home Screen</b>, then open it from there.</span><button class="linkbtn" data-close>Hide</button>');
    $('#banner [data-close]').addEventListener('click', () => sessionStorage.setItem('hideInstall', '1'));
  }
  if (standalone) navigator.storage?.persist?.().catch(() => {});
}

window.addEventListener('hashchange', route);
window.addEventListener('unhandledrejection', (e) => toast(e.reason?.message || 'Something went wrong', true));
setupServiceWorker();
installHint();
route();
