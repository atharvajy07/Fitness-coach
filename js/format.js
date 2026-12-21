// FC1 text format: see IMPORT-FORMAT.md. Keep the two in step.
import { todayISO, nowTime, isValidISO, prettyDate, addDays, rolling7, rateCheck, refWeight, MIN_DAYS_FOR_RATE } from './calc.js';
import { SRC } from './sources.js';
import * as N from './nutrition.js';

const NUTRIENTS = ['kcal', 'protein_g', 'carb_g', 'fat_g', 'fibre_g', 'sugar_total_g', 'sugar_added_g',
  'sodium_mg', 'calcium_mg', 'iron_mg', 'zinc_mg', 'b12_ug'];

const MEAL_KEYS = Object.keys(N.MEALS);
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const own = Object.fromEntries(NUTRIENTS.map((k) => [k, 'num']));

// Checks shared by PLAN and LOG: a meal, and either a food-list item or a full set of numbers.
function checkEaten(f) {
  f.meal = f.meal.toLowerCase().replace(/^snacks$/, 'snack');
  if (!MEAL_KEYS.includes(f.meal)) return `meal must be one of ${MEAL_KEYS.join(', ')}`;
  if (f.qty === 0) return 'qty must be above 0';
  if (f.kcal != null) {
    if (f.protein_g == null || !f.src) return 'a line with its own kcal also needs protein_g and src';
    if (f.kcal > 5000 || f.protein_g > 400) return 'kcal or protein_g is too high for one item';
  }
}

export const TYPES = {
  WEIGHT: {
    fields: { date: 'date', time: 'time', kg: 'num', note: 'text' },
    required: ['kg'],
    defaults: (f) => { f.date ??= todayISO(); },
    check: (f) => {
      if (f.kg < 20 || f.kg > 300) return 'kg must be between 20 and 300';
      if (f.date > todayISO()) return 'date is in the future';
    },
  },
  TARGET: {
    fields: { kcal: 'num', protein_min: 'num', protein_max: 'num', water_ml: 'num', src: 'text', note: 'text' },
    required: [],
    defaults: (f) => { f.protein_min ??= f.protein_max; f.protein_max ??= f.protein_min; },
    check: (f) => {
      if (f.kcal == null && f.protein_min == null && f.water_ml == null) return 'needs kcal, protein_min / protein_max or water_ml';
      if (f.water_ml != null && (f.water_ml < 500 || f.water_ml > 6000)) return 'water_ml must be between 500 and 6000';
      if (f.kcal != null && (f.kcal < 1000 || f.kcal > 5000)) return 'kcal must be between 1000 and 5000';
      if (f.protein_min != null && (f.protein_min < 20 || f.protein_max > 400)) return 'protein must be between 20 and 400 g';
      if (f.protein_min > f.protein_max) return 'protein_min is bigger than protein_max';
    },
  },
  FOOD: {
    fields: { name: 'text', brand: 'text', unit: 'text', serving: 'text', serving_g: 'num',
      ...Object.fromEntries(NUTRIENTS.map((k) => [k, 'num'])), src: 'text', note: 'text' },
    required: ['name', 'kcal', 'protein_g', 'carb_g', 'fat_g', 'src'],
    defaults: (f) => { f.unit = (f.unit || 'g').toLowerCase(); },
    check: (f) => {
      if (!['g', 'ml'].includes(f.unit)) return 'unit must be g or ml';
      if (f.kcal > 950) return 'kcal per 100 is above 950: check the label';
      if (f.protein_g + f.carb_g + f.fat_g > 105) return 'protein + carbs + fat is over 100 per 100: check the label';
      if (f.sugar_added_g != null && f.sugar_total_g != null && f.sugar_added_g > f.sugar_total_g + 0.5) return 'added sugar is more than total sugar';
    },
  },
  SCALE: { reserved: 'Smart-scale lines are not supported yet (they come once the scale model is known).' },
  PLAN: {
    fields: { meal: 'text', days: 'text', item: 'text', qty: 'num', unit: 'text', amount: 'text', ...own, src: 'text', note: 'text' },
    required: ['meal', 'item'],
    check: (f) => {
      const d = (f.days || 'daily').toLowerCase();
      if (d === 'daily') f.days = null;
      else if (d === 'weekdays') f.days = [1, 2, 3, 4, 5];
      else if (d === 'weekend') f.days = [6, 0];
      else {
        f.days = d.split(/[\s,]+/).filter(Boolean).map((x) => DAY_KEYS.indexOf(x.slice(0, 3)));
        if (f.days.includes(-1)) return 'days must be daily, weekdays, weekend, or a list like mon,wed,fri';
      }
      return checkEaten(f);
    },
  },
  LOG: {
    fields: { date: 'date', time: 'time', meal: 'text', item: 'text', qty: 'num', unit: 'text', amount: 'text', ...own, src: 'text', note: 'text' },
    required: ['meal', 'item'],
    defaults: (f) => { f.date ??= todayISO(); },
    check: (f) => (f.date > todayISO() ? 'date is in the future' : checkEaten(f)),
  },
  RECIPE: {
    fields: { name: 'text', servings: 'num', cooked_g: 'num', items: 'long', note: 'text' },
    required: ['name', 'servings', 'items'],
    check: (f) => {
      if (!(f.servings > 0 && f.servings <= 100)) return 'servings must be between 0 and 100';
      if (f.cooked_g === 0) return 'cooked_g must be above 0';
      const items = [];
      for (const x of f.items.split(',').map((y) => y.trim()).filter(Boolean)) {
        const m = /^([A-Za-z]\w*)\s*:\s*([\d.]+)$/.exec(x);
        if (!m || !(Number(m[2]) > 0)) return `"${x}" must look like IA019:80 (food id, then grams)`;
        items.push([m[1], Number(m[2])]);
      }
      if (!items.length) return 'items is empty';
      f.items = items;
    },
  },
};

export const foodKey = (f) => `${f.name}|${f.brand || ''}`.toLowerCase().replace(/\s+/g, ' ').trim();

export function parseImport(text) {
  const records = [], errors = [], warnings = [];
  let ignored = 0;
  text.split(/\r?\n/).forEach((raw, i) => {
    const n = i + 1;
    // Tolerate markdown around the line: bullets, quotes, backticks.
    const line = raw.trim().replace(/^[`>*\s-]+/, '').replace(/[`\s]+$/, '');
    if (!/^FC\d+\s*\|/i.test(line)) { if (line) ignored++; return; }
    let type = '';
    const fail = (msg) => errors.push({ n, line, msg, type });
    const parts = line.split('|').map((p) => p.trim());
    if (parts[0].toUpperCase() !== 'FC1') return fail(`format "${parts[0]}" is not supported by this app version (expects FC1)`);
    type = (parts[1] || '').toUpperCase();
    const def = TYPES[type];
    if (!def) return fail(`unknown line type "${parts[1] || ''}"`);
    if (def.reserved) return fail(def.reserved);
    const f = {};
    for (const p of parts.slice(2)) {
      if (!p) continue;
      const eq = p.indexOf('=');
      if (eq < 1) return fail(`"${p}" is not key=value`);
      const key = p.slice(0, eq).trim().toLowerCase();
      const val = p.slice(eq + 1).trim();
      const kind = def.fields[key];
      if (!kind) { warnings.push({ n, msg: `unknown field "${key}" ignored` }); continue; }
      if (val === '') return fail(`${key} is empty`);
      if (kind === 'num') {
        const v = Number(val.replace(',', '.'));
        if (!Number.isFinite(v) || v < 0) return fail(`${key} must be a number`);
        f[key] = v;
      } else if (kind === 'date') {
        if (!isValidISO(val)) return fail(`${key} must be a date like 2026-12-15`);
        f[key] = val;
      } else if (kind === 'time') {
        if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(val)) return fail(`${key} must be a time like 07:30`);
        f[key] = val.padStart(5, '0');
      } else {
        f[key] = val.slice(0, kind === 'long' ? 4000 : 200);
      }
    }
    for (const r of def.required) if (f[r] == null) return fail(`missing ${r}`);
    def.defaults?.(f);
    const bad = def.check?.(f);
    if (bad) return fail(bad);
    records.push({ type, f, n });
  });
  return { records, errors, warnings, ignored };
}

const range = (a, b, d = 0) => (a === b ? a.toFixed(d) : `${a.toFixed(d)}–${b.toFixed(d)}`);

export function describe({ type, f }) {
  if (type === 'WEIGHT') return `Weight ${f.kg} kg on ${prettyDate(f.date)}${f.time ? ' at ' + f.time : ''}`;
  if (type === 'TARGET') {
    const bits = [];
    if (f.kcal != null) bits.push(`${f.kcal} kcal/day`);
    if (f.protein_min != null) bits.push(`protein ${range(f.protein_min, f.protein_max)} g/day`);
    if (f.water_ml != null) bits.push(`water ${f.water_ml} ml/day`);
    return `New targets: ${bits.join(', ')}${f.src ? ` (${f.src})` : ''}`;
  }
  if (type === 'FOOD') {
    return `Food: ${f.name}${f.brand ? ` (${f.brand})` : ''}. Per 100 ${f.unit}: ${f.kcal} kcal, ${f.protein_g} g protein. Source: ${f.src}`;
  }
  if (type === 'RECIPE') return `Recipe: ${f.name}, makes ${f.servings}, ${f.items.length} ingredients`;
  if (type === 'PLAN' || type === 'LOG') {
    const e = f.rec || {}, n = e.n || {};
    const when = type === 'LOG' ? prettyDate(f.date) : f.days ? f.days.map((d) => DAY_KEYS[d]).join(', ') : 'every day';
    return `${type === 'PLAN' ? 'Plan' : 'Log'} ${N.MEALS[f.meal].toLowerCase()}, ${when}: ${e.name || f.item}, ${e.text || ''}: ${Math.round(n.kcal)} kcal, ${n.protein_g == null ? '?' : Math.round(n.protein_g)} g protein${e.est ? ' (estimate)' : ''}`;
  }
  return type;
}

export function proteinText(targets, ref) {
  const { protein_min: lo, protein_max: hi } = targets;
  if (lo == null) return null;
  let s = `Protein: ${range(lo, hi)} g/day`;
  if (ref) {
    s += ` = ${range(lo / ref.kg, hi / ref.kg, 2)} g/kg at ${ref.kg.toFixed(1)} kg (${ref.how}).`;
    s += ` ISSN range for people who train: 1.4–2.0 g/kg = ${Math.round(1.4 * ref.kg)}–${Math.round(2 * ref.kg)} g/day (${SRC.issn.short}).`;
    if (hi < 1.4 * ref.kg) s += ' Current target is BELOW the ISSN range: agreed starting point (judgment call).';
  }
  return s;
}

// Food part of the week export: every day with its items, then averages, plan and water.
function foodWeek(L, state, start, asOf) {
  const { targets: t, profile } = state;
  const line = (n, part = []) => `${Math.round(n.kcal)} kcal, protein ${Math.round(n.protein_g ?? 0)} g, carbs ${part.includes('carb_g') ? '≥' : ''}${Math.round(n.carb_g ?? 0)} g, fat ${part.includes('fat_g') ? '≥' : ''}${Math.round(n.fat_g ?? 0)} g, fibre ${part.includes('fibre_g') ? '≥' : ''}${Math.round(n.fibre_g ?? 0)} g`;
  L.push('FOOD (est = estimate; "open" days may be incomplete and are left out of the averages)');
  let anyLog = false;
  for (let i = 0; i < 7; i++) {
    const d = addDays(start, i);
    if (d > asOf) break;
    const es = N.entriesOn(state, d), day = state.days.find((x) => x.date === d);
    const w = N.waterOn(state, d);
    if (!es.length) {
      L.push(`${prettyDate(d, true)}: nothing logged${w ? `, water ${w} ml` : ''}${day?.note ? `. Note: ${day.note}` : ''}`);
      continue;
    }
    anyLog = true;
    const x = N.sum(es);
    L.push(`${prettyDate(d, true)} (${day?.done ? 'closed' : 'open'}): ${line(x.n, x.part)}, water ${w} ml${day?.note ? `. Note: ${day.note}` : ''}`);
    for (const [m, label] of Object.entries(N.MEALS)) {
      const me = es.filter((e) => e.meal === m);
      if (!me.length) continue;
      L.push(`  ${label}: ${me.map((e) => `${e.name}, ${e.text} [${Math.round(e.n.kcal)} kcal, ${e.n.protein_g == null ? '?' : Math.round(e.n.protein_g)} g P${e.est ? ', est' : ''}]`).join('; ')}`);
    }
    const plan = N.planFor(state, d);
    if (plan.length) {
      const got = N.eatenPlan(plan, es);
      const missed = plan.filter((p) => !got.has(p.id)).map((p) => p.name);
      L.push(`  Current plan: ${plan.length - missed.length} of ${plan.length} items eaten${missed.length ? `; not eaten: ${missed.join(', ')}` : ''}`);
    }
  }
  if (!anyLog) return;
  const p = N.periodStats(state, start, asOf);
  L.push('');
  if (!p.avg) { L.push('Daily average: no closed days this week.'); return; }
  L.push(`DAILY AVERAGE over ${p.full.length} closed day(s)`);
  L.push(line(p.avg.n, p.avg.part));
  if (t.kcal != null) L.push(`Calories vs target: ${Math.round(p.avg.n.kcal - t.kcal)} kcal/day`);
  if (t.protein_min != null) L.push(`Protein target reached on ${p.full.filter((d) => d.n.protein_g >= t.protein_min - 0.5).length} of ${p.full.length} closed days`);
  L.push(`Water: ${Math.round(p.full.reduce((a, d) => a + d.water, 0) / p.full.length)} ml/day (target ${t.waterMl})`);
  for (const [k, l] of Object.entries(N.limits(t, profile))) {
    const [name, unit, dp] = N.NUTR[k], v = p.avg.n[k];
    L.push(`${name}: ${v == null ? 'unknown' : `${p.avg.part.includes(k) ? 'at least ' : ''}${v.toFixed(dp)} ${unit}`} (${l.max != null ? 'limit' : 'aim'} ${l.max ?? l.min} ${unit}, ${SRC[l.src].short})`);
  }
  const mm = N.measuredMaintenance(state, asOf);
  if (mm.tdee) L.push(`Measured maintenance (estimate): ${Math.round(mm.tdee)} kcal/day, from ${Math.round(mm.intake)} kcal average intake and ${mm.kgPerWeek.toFixed(2)} kg/week change at 7,700 kcal per kg (${SRC.hall.short}).`);
}

// Plain-text week summary for pasting into Claude.
export function weekExport(state, start, version) {
  const { daily, weights, targets } = state;
  const today = todayISO();
  const end = addDays(start, 6);
  const asOf = end > today ? today : end;
  const L = [];
  L.push('FC1 WEEK EXPORT');
  L.push(`Week: Mon ${start} to Sun ${end}${asOf < end ? ` (in progress, up to ${asOf})` : ''}`);
  L.push(`Exported: ${today} ${nowTime()} · Fitness Coach app ${version}`);
  L.push('Tracked so far: weight, targets, food, water, meal plan. Not tracked yet: workouts, smart scale.');
  L.push('');
  L.push('TARGETS');
  const ref = refWeight(daily, asOf);
  L.push(targets.kcal != null ? `Calories: ${targets.kcal} kcal/day` : 'Calories: not set');
  L.push(proteinText(targets, ref) || 'Protein: not set');
  if (targets.src) L.push(`Targets source: ${targets.src}${targets.setOn ? ` (set ${targets.setOn})` : ''}`);
  L.push(`Target rate of loss: ${targets.rateMin}–${targets.rateMax}% of body weight per week (${SRC.helms.short}; exact rate is a judgment call).`);
  L.push('');
  L.push('WEIGHT (kg; daily mean if several weigh-ins)');
  let days = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(start, i);
    if (d > asOf) break;
    const v = daily.get(d);
    if (v != null) days++;
    const n = weights.filter((w) => w.date === d).length;
    L.push(`${prettyDate(d, true)}: ${v != null ? v.toFixed(1) + (n > 1 ? ` (mean of ${n})` : '') : 'no weigh-in'}`);
  }
  const cur = rolling7(daily, asOf), prev = rolling7(daily, addDays(asOf, -7));
  L.push(`Weigh-ins this week: ${days} day(s)`);
  L.push(`7-day average on ${asOf}: ${cur.avg != null ? cur.avg.toFixed(2) + ` kg (from ${cur.n} day(s))` : 'no data'}`);
  L.push(`7-day average a week earlier: ${prev.avg != null ? prev.avg.toFixed(2) + ` kg (from ${prev.n} day(s))` : 'no data'}`);
  const rc = rateCheck(cur, prev, targets);
  if (rc) {
    const sign = rc.kgDelta > 0 ? '+' : '';
    const word = { on: 'within target', slower: 'slower than target', faster: 'faster than target' }[rc.verdict];
    L.push(`Change: ${sign}${rc.kgDelta.toFixed(2)} kg (${sign}${rc.pct.toFixed(2)}% per week): ${word}`);
  } else {
    L.push(`Change: not enough data (needs ${MIN_DAYS_FOR_RATE}+ weigh-ins in each 7-day window)`);
  }
  L.push('');
  foodWeek(L, state, start, asOf);
  L.push('');
  L.push('Coach: review this week strictly against the Fitness Coach spec. Call out misses, then give next week\'s focus.');
  return L.join('\n');
}
