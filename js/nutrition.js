// Food catalogue, search and nutrient maths. No screen code here.
import { KEYS, FOODS, DISHES } from './fooddata.js';
import { addDays, weekday, rolling7 } from './calc.js';

export { KEYS };
export const NUTR = {
  kcal: ['Calories', 'kcal', 0], protein_g: ['Protein', 'g', 1], carb_g: ['Carbs', 'g', 1], fat_g: ['Fat', 'g', 1], fibre_g: ['Fibre', 'g', 1],
  sugar_added_g: ['Added sugar', 'g', 1], sodium_mg: ['Sodium', 'mg', 0], calcium_mg: ['Calcium', 'mg', 0], iron_mg: ['Iron', 'mg', 1],
  zinc_mg: ['Zinc', 'mg', 1], b12_ug: ['Vitamin B12', 'µg', 1],
};
export const MEALS = { breakfast: 'Breakfast', lunch: 'Lunch', snack: 'Snacks', dinner: 'Dinner' };
export function mealForTime(hhmm) {
  const h = Number(hhmm.slice(0, 2));
  return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 19 ? 'snack' : 'dinner';
}

// ---------- nutrient sums ----------
// A sum is { n: {key: number|null}, part: [keys] }. `part` lists nutrients where some item had no value,
// so the total is a minimum ("at least"). null means nothing at all is known.
export function sum(parts) {
  const n = {}, part = [];
  for (const k of KEYS) {
    let total = 0, known = 0, unknown = 0;
    for (const p of parts) {
      const v = p.n[k];
      if (v == null) unknown++;
      else { total += v; known++; if (p.part?.includes(k)) unknown++; }
    }
    n[k] = known || !parts.length ? total : null;
    if (unknown) part.push(k);
  }
  return { n, part };
}
export const scale = (x, f) => ({ n: Object.fromEntries(KEYS.map((k) => [k, x.n[k] == null ? null : x.n[k] * f])), part: x.part || [] });

// ---------- catalogue ----------
const portion = ([label, g]) => { // "0.5 cup arils" 87 g -> "cup arils" 174 g
  const m = /^([\d.]+)\s+(.*)$/.exec(label);
  if (!m) return { label, g };
  return m[1] === '0.33' ? { label: `⅓ ${m[2]}`, g } : { label: m[2], g: g / Number(m[1]) };
};
const SRC_TEXT = { I: 'IFCT 2017', U: 'USDA', F: 'USDA survey foods', D: 'INDB recipe' };
const base = new Map();
for (const [id, name, alias, v, por] of FOODS) {
  const kind = id[0] === 'F' ? 'ready' : 'base';
  base.set(id, {
    id, name, alias, kind, est: kind === 'ready', unit: 'g',
    src: `${SRC_TEXT[id[0]]} ${id[0] === 'I' ? id.slice(1) : '#' + id.slice(1)}`,
    per: { n: Object.fromEntries(KEYS.map((k, i) => [k, v[i]])), part: [] }, perG: 100,
    units: [...por.map(portion), { label: 'g', g: 1 }],
  });
}

// Nutrients of one serving of a recipe. Returns null for ingredients that no longer exist.
export function recipePer(items, servings, get) {
  const parts = [], missing = [];
  for (const [id, g] of items) {
    const f = get(id);
    if (!f || !f.perG) { missing.push(id); continue; }
    parts.push(scale(f.per, g / f.perG));
  }
  return { ...scale(sum(parts), 1 / servings), missing };
}

const dishes = new Map();
for (const [id, name, unit, servings, ing] of DISHES) {
  const items = Object.entries(ing);
  dishes.set(id, {
    id, name, alias: '', kind: 'dish', est: true, src: `INDB recipe ${id.slice(1)}`, items, servings,
    per: recipePer(items, servings, (i) => base.get(i)), units: [{ label: unit, sv: 1 }],
  });
}

// Everything that can be logged: own recipes and label foods first, then the built-in lists.
export function catalog(state) {
  const m = new Map();
  for (const f of state.foods) {
    const n = Object.fromEntries(KEYS.map((k) => [k, f[k] ?? null]));
    m.set('L' + f.id, {
      id: 'L' + f.id, name: f.name, alias: f.brand || '', brand: f.brand, kind: 'label', est: false, unit: f.unit, src: f.src,
      per: { n, part: [] }, perG: 100,
      units: [...(f.serving_g ? [{ label: (f.serving || 'serving').replace(/^1\s+/, ''), g: f.serving_g }] : []), { label: f.unit, g: 1 }],
    });
  }
  const get = (id) => m.get(id) || base.get(id);
  for (const r of state.recipes) {
    const per = recipePer(r.items, r.servings, get);
    m.set('R' + r.id, {
      id: 'R' + r.id, name: r.name, alias: 'my recipe', kind: 'recipe', est: false, src: 'My recipe', items: r.items, servings: r.servings, per,
      units: [{ label: 'serving', sv: 1 }, ...(r.cooked_g ? [{ label: 'g cooked', sv: r.servings / r.cooked_g }] : [])],
    });
  }
  return {
    get: (id) => m.get(id) || base.get(id) || dishes.get(id),
    all: () => [...m.values(), ...dishes.values(), ...base.values()],
  };
}

export const unitFactor = (item, u) => (u.sv != null ? u.sv : u.g / item.perG);
export const amountOf = (item, qty, u) => scale(item.per, qty * unitFactor(item, u));
export const isGram = (u) => u.g === 1 || u.label === 'g cooked';
export function defaultAmount(item) {
  const u = item.units[0];
  return { qty: isGram(u) ? 100 : 1, u: 0 };
}
export const qtyText = (qty, u) => {
  const q = Number.isInteger(qty) ? String(qty) : String(Math.round(qty * 100) / 100);
  if (u.g === 1) return `${q} ${u.label}`;
  return `${q} × ${u.label}${u.g ? ` (${Math.round(u.g * qty)} g)` : ''}`;
};
// Short per-portion line for lists.
export function glance(item) {
  const a = defaultAmount(item), u = item.units[a.u], x = amountOf(item, a.qty, u);
  return { text: isGram(u) ? `100 ${item.unit || 'g'}` : `1 ${u.label}`, kcal: x.n.kcal, protein: x.n.protein_g };
}

// ---------- search ----------
// Hindi words are spelled many ways, so both sides are reduced to the same rough spelling.
export function norm(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/parantha/g, 'paratha').replace(/rajmah/g, 'rajma').replace(/sabji|subji/g, 'sabzi').replace(/yoghurt/g, 'yogurt').replace(/biriyani/g, 'biryani')
    .replace(/[^a-z0-9]+/g, ' ').replace(/ph/g, 'f').replace(/([bdgk])h/g, '$1').replace(/ee/g, 'i').replace(/oo/g, 'u')
    .replace(/([a-z])\1+/g, '$1').trim();
}
const words = (s) => norm(s).split(' ').filter(Boolean).map((w) => (w.length > 2 ? w.replace(/s$/, '') : w));
const hayCache = new Map();
function hay(item) {
  const key = item.id + item.name + item.alias;
  let h = hayCache.get(key);
  if (!h) { h = { name: ' ' + norm(item.name), all: ' ' + norm(`${item.name} ${item.alias}`) }; hayCache.set(key, h); }
  return h;
}
// Everyday foods come first when several match: roti, boiled rice, curd, paneer, eggs, milk, oats, banana, plain dals...
const STAPLES = new Set(['DASC096', 'U169757', 'U171284', 'IL003', 'U173424', 'U171287', 'IL002', 'U173904', 'IE012', 'IE001', 'DASC151', 'DASC155', 'DASC165', 'DASC162', 'DASC171', 'DBFP269',
  'DBFP044', 'DASC001', 'DASC059', 'DBFP148', 'DASC097', 'DBFP144', 'IT013', 'IT012', 'IH001', 'IH012', 'IG017', 'ID075', 'IF006', 'U170894', 'F2707451', 'DASC215']);
const KIND_BONUS = { recipe: 40, label: 35, dish: 12, base: 10, ready: 6 };
export function search(cat, q, { uses = new Map(), only = null, limit = 40 } = {}) {
  const ws = words(q);
  if (!ws.length) return [];
  const out = [];
  for (const item of cat.all()) {
    if (only && !only(item)) continue;
    const h = hay(item);
    const same = h.name === ' ' + norm(q);
    let score = KIND_BONUS[item.kind] + Math.min(30, 6 * (uses.get(item.id) || 0)) - h.name.length / 12 + (same ? 30 : 0), ok = true, inner = false;
    for (const w of ws) {
      if (h.name.startsWith(' ' + w)) score += 30;
      else if (h.name.includes(' ' + w)) score += 20;
      else if (h.all.includes(' ' + w)) score += 16;
      else if (w.length > 2 && h.all.includes(w)) { score += 4; inner = true; }
      else { ok = false; break; }
    }
    if (ok) out.push([score + (STAPLES.has(item.id) && !inner ? 25 : 0), item]);
  }
  return out.sort((a, b) => b[0] - a[0]).slice(0, limit).map((x) => x[1]);
}
// Exact match for plan import: an id, or a name that is the same after rough spelling.
export function findExact(cat, text) {
  const byId = cat.get(text);
  if (byId) return byId;
  const t = norm(text);
  return cat.all().find((i) => norm(i.name) === t || (i.brand && norm(`${i.brand} ${i.name}`) === t)) || null;
}

// ---------- day totals and limits ----------
export const entriesOn = (state, date) => state.log.filter((e) => e.date === date);
export const dayTotal = (state, date) => sum(entriesOn(state, date));
export const isDone = (state, date) => !!state.days.find((d) => d.date === date)?.done;
export const planFor = (state, date) => state.plan.filter((p) => !p.days || p.days.includes(weekday(date)));

// The plan that applied on a day. Closing a day keeps a copy, so a later plan doesn't rewrite the past.
export const planOf = (state, date) => state.days.find((d) => d.date === date)?.plan ?? planFor(state, date);

// Ids of the plan items that were eaten: ticked off with "Ate it", or the same food logged by hand at that meal.
export function eatenPlan(plan, entries) {
  const got = new Set(), used = new Set();
  for (const p of plan) if (entries.some((e) => e.planId === p.id)) got.add(p.id);
  for (const p of plan) {
    if (got.has(p.id)) continue;
    const e = entries.find((x) => !used.has(x) && !plan.some((q) => q.id === x.planId) && x.meal === p.meal && (p.foodId ? x.foodId === p.foodId : x.name === p.name));
    if (e) { used.add(e); got.add(p.id); }
  }
  return got;
}

// Daily reference amounts. `min` = reach it, `max` = stay under it.
export function limits(targets, profile) {
  const k = targets.kcal || 2000;
  const L = {
    fibre_g: { min: Math.round((k * 15) / 1000), src: 'rda' },
    sugar_added_g: { max: Math.round((k * 0.05) / 4), src: 'dgi' },
    sodium_mg: { max: 2000, src: 'who' },
  };
  if (profile.sex === 'male') { // the figures checked for this app are the men's ones
    L.calcium_mg = { min: 1000, src: 'rda' };
    L.iron_mg = { min: 19, src: 'rda' };
    L.zinc_mg = { min: 17, src: 'rda' };
    L.b12_ug = { min: 2.2, src: 'rda' };
  }
  return L;
}

// Averages over the days marked complete within [from, to].
export function periodStats(state, from, to) {
  const days = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const es = entriesOn(state, d);
    if (es.length) days.push({ date: d, ...sum(es), done: isDone(state, d) });
  }
  const full = days.filter((d) => d.done);
  const avg = full.length ? scale(sum(full), 1 / full.length) : null;
  return { days, full, avg };
}

// ---------- measured maintenance ----------
// Average intake over two weeks minus the energy in the weight change over the same time.
export const KCAL_PER_KG = 7700; // Hall 2008: 32.2 MJ per kg, a rule of thumb
export const MEASURE_MIN_DAYS = 10; // judgment call, stated in the UI
export function measuredMaintenance(state, today) {
  const cur = rolling7(state.daily, today), prev = rolling7(state.daily, addDays(today, -14));
  // The averages are centred on 3 and 17 days ago, so that is the span of intake that explains the change.
  const { full } = periodStats(state, addDays(today, -17), addDays(today, -4));
  const need = { food: Math.max(0, MEASURE_MIN_DAYS - full.length), weigh: cur.n < 3 || prev.n < 3 };
  if (need.food || need.weigh) return { need, foodDays: full.length };
  const intake = full.reduce((s, d) => s + d.n.kcal, 0) / full.length;
  const kgPerDay = (cur.avg - prev.avg) / 14;
  return { intake, kgPerWeek: kgPerDay * 7, tdee: intake - kgPerDay * KCAL_PER_KG, foodDays: full.length };
}
export const deficitFor = (kg, pctPerWeek) => (kg * (pctPerWeek / 100) * KCAL_PER_KG) / 7;

// ---------- records for the log and the plan ----------
export function makeRecord(item, qty, u) {
  const x = amountOf(item, qty, u);
  return { foodId: item.id, name: item.name + (item.brand ? ` (${item.brand})` : ''), qty, u: u.label, g: u.g ? Math.round(u.g * qty * 10) / 10 : null,
    text: qtyText(qty, u), n: x.n, part: x.part, est: item.est, src: item.src };
}
const lineNutrients = (f) => Object.fromEntries(KEYS.map((k) => [k, f[k] ?? null]));

// Turns an imported PLAN or LOG line into a record. Returns { rec } or { error }.
export function resolveLine(cat, f) {
  if (f.kcal != null) { // the line carries its own numbers, for the whole amount
    const n = lineNutrients(f);
    return { rec: { foodId: null, name: f.item, qty: null, u: null, g: null, text: f.amount || [f.qty, f.unit].filter(Boolean).join(' ') || '1 serving',
      n, part: KEYS.filter((k) => n[k] == null), est: !/^label/i.test(f.src || ''), src: f.src } };
  }
  const item = findExact(cat, f.item);
  if (!item) return { error: `"${f.item}" is not in the food list. Use an exact name or id from the food list, or give kcal, protein_g and src` };
  const want = f.unit && norm(f.unit);
  const u = want ? item.units.find((x) => norm(x.label) === want) || item.units.find((x) => norm(x.label).startsWith(want + ' ')) : item.units[0];
  if (!u) return { error: `${item.name} has no unit "${f.unit}". It has: ${item.units.map((x) => x.label).join(', ')}` };
  return { rec: makeRecord(item, f.qty ?? (isGram(u) ? 100 : 1), u) };
}

// The whole food list as text, so Claude can plan with exact names and values.
export function foodListText(cat) {
  const one = (i) => {
    const per = i.perG ? `per 100 ${i.unit}` : `per ${i.units[0].label}`;
    const u = i.units.map((x) => (x.g && x.g !== 1 ? `${x.label}=${Math.round(x.g * 10) / 10}${i.unit}` : x.label)).join(', ');
    return `${i.id} | ${i.name}${i.brand ? ` (${i.brand})` : ''} | ${per}: ${int0(i.per.n.kcal)} kcal, P ${r1(i.per.n.protein_g)}, C ${r1(i.per.n.carb_g)}, F ${r1(i.per.n.fat_g)} | units: ${u}`;
  };
  return ['FITNESS COACH FOOD LIST', 'id | name | nutrients | units. Ids: I = IFCT 2017, U = USDA, F = USDA ready-made (estimate), D = INDB home recipe (estimate), L = label food, R = own recipe.',
    ...cat.all().map(one)].join('\n');
}
const int0 = (v) => (v == null ? '?' : Math.round(v));
const r1 = (v) => (v == null ? '?' : Math.round(v * 10) / 10);
