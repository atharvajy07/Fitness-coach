// FC1 text format: see IMPORT-FORMAT.md. Keep the two in step.
import { todayISO, nowTime, isValidISO, prettyDate, addDays, rolling7, rateCheck, refWeight, MIN_DAYS_FOR_RATE } from './calc.js';
import { SRC } from './sources.js';

const NUTRIENTS = ['kcal', 'protein_g', 'carb_g', 'fat_g', 'fibre_g', 'sugar_total_g', 'sugar_added_g',
  'sodium_mg', 'calcium_mg', 'iron_mg', 'zinc_mg', 'b12_ug'];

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
    fields: { kcal: 'num', protein_min: 'num', protein_max: 'num', src: 'text', note: 'text' },
    required: [],
    defaults: (f) => { f.protein_min ??= f.protein_max; f.protein_max ??= f.protein_min; },
    check: (f) => {
      if (f.kcal == null && f.protein_min == null) return 'needs kcal and/or protein_min / protein_max';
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
  PLAN: { reserved: 'Meal-plan lines are not supported yet (Phase 2).' },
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
    const fail = (msg) => errors.push({ n, line, msg });
    const parts = line.split('|').map((p) => p.trim());
    if (parts[0].toUpperCase() !== 'FC1') return fail(`format "${parts[0]}" is not supported by this app version (expects FC1)`);
    const type = (parts[1] || '').toUpperCase();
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
        f[key] = val.slice(0, 200);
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
    return `New targets: ${bits.join(', ')}${f.src ? ` (${f.src})` : ''}`;
  }
  if (type === 'FOOD') {
    return `Food: ${f.name}${f.brand ? ` (${f.brand})` : ''}. Per 100 ${f.unit}: ${f.kcal} kcal, ${f.protein_g} g protein. Source: ${f.src}`;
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
  L.push('Tracked so far: weight, targets. Not tracked yet: food, water, workouts, smart scale.');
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
  L.push('Coach: review this week strictly against the Fitness Coach spec. Call out misses, then give next week\'s focus.');
  return L.join('\n');
}
