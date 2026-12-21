// "Add from label": type in a package's Nutrition Facts per serving. Stored per 100 g/ml, like imported FOOD lines.
import * as db from './db.js';
import { todayISO } from './calc.js';
import { TYPES, foodKey } from './format.js';
import { $, esc, num, toast } from './ui.js';
import { go, top } from './food-ui.js';

// In the order of a US Nutrition Facts panel: [field, label, unit, required, highest sane value per serving]
const FACTS = [
  ['kcal', 'Calories', 'kcal', true, 3000], ['fat_g', 'Total fat', 'g', true, 500], ['sodium_mg', 'Sodium', 'mg', false, 20000],
  ['carb_g', 'Total carbohydrate', 'g', true, 1000], ['fibre_g', 'Dietary fiber', 'g', false, 200], ['sugar_total_g', 'Total sugars', 'g', false, 1000],
  ['sugar_added_g', 'Added sugars', 'g', false, 1000], ['protein_g', 'Protein', 'g', true, 300],
  ['calcium_mg', 'Calcium', 'mg', false, 5000], ['iron_mg', 'Iron', 'mg', false, 200], ['zinc_mg', 'Zinc', 'mg', false, 200], ['b12_ug', 'Vitamin B12', 'µg (mcg)', false, 5000],
];

// Calories should roughly match 4/4/9 kcal per gram of protein, carbs and fat. Fibre may count for less.
export function energyMismatch(v) {
  const high = 4 * v.protein_g + 4 * v.carb_g + 9 * v.fat_g, low = high - 4 * (v.fibre_g || 0);
  return v.kcal > high * 1.2 + 15 || v.kcal < low * 0.8 - 15 ? Math.round(high) : null;
}
export const toPer100 = (v, serving) => (v == null ? null : Number(((v * 100) / serving).toPrecision(8)));

export function viewLabel(el, s, id) {
  const old = s.foods.find((f) => f.id === Number(id));
  if (id !== 'new' && !old) { go('#food/add'); return; }
  // Without a serving weight (older imports) the values are shown per 100.
  const size = old?.serving_g || (old ? 100 : null);
  const show = (k) => (old?.[k] == null ? '' : Math.round(((old[k] * size) / 100) * 100) / 100);
  el.innerHTML = `${top(old ? 'Edit label' : 'Add from label', old ? `#food/item/L${old.id}` : '#food/add')}
    <form id="f" novalidate>
      <section class="card"><div class="grid2">
        <label class="span2">Product<input name="name" type="text" maxlength="100" value="${esc(old?.name || '')}" placeholder="e.g. Greek yogurt, plain, 0%"></label>
        <label class="span2">Brand (optional)<input name="brand" type="text" maxlength="60" value="${esc(old?.brand || '')}" placeholder="e.g. Chobani"></label>
        <label class="span2">Serving size, as printed<input name="serving" type="text" maxlength="60" value="${esc(old?.serving || '')}" placeholder="e.g. 1 container"></label>
        <label>Serving weight<input name="size" type="text" inputmode="decimal" autocomplete="off" value="${size ?? ''}" placeholder="e.g. 150"></label>
        <label>Unit<select name="unit"><option value="g" ${old?.unit === 'ml' ? '' : 'selected'}>g</option><option value="ml" ${old?.unit === 'ml' ? 'selected' : ''}>ml</option></select></label>
      </div><p class="src">The weight is in brackets on the label, e.g. “1 container (150g)” or “1 cup (240mL)”.</p></section>
      <section class="card"><h2>Amount per serving</h2>
        <div class="facts">${FACTS.map(([k, label, unit, req]) => `<label><span>${label}${req ? ' *' : ''}</span><input name="${k}" type="text" inputmode="decimal" autocomplete="off" value="${show(k)}"><small>${unit}</small></label>`).join('')}</div>
        <p class="src">Fields with * are needed. Use the amounts, not the % Daily Value. Leave a line blank if the label doesn’t list it: the app shows it as unknown, not zero.</p>
        <div id="live"></div>
        <button class="btn wide">${old ? 'Save changes' : 'Save food'}</button></section>
    </form>`;
  const f = $('#f', el).elements;
  const read = () => {
    const v = Object.fromEntries(FACTS.map(([k]) => [k, num(f.namedItem(k).value)]));
    return { v, size: num(f.namedItem('size').value) };
  };
  const ready = ({ v, size: g }) => g > 0 && FACTS.every(([k, , , req]) => !req || v[k] != null);
  const mismatchText = (v) => {
    const m = energyMismatch(v);
    return m == null ? '' : `The protein, carbs and fat add up to about ${m} kcal, but you entered ${v.kcal}. Check for a typo.`;
  };
  const live = () => {
    const r = read();
    if (!ready(r)) { $('#live', el).innerHTML = ''; return; }
    const p = (k) => Math.round(toPer100(r.v[k], r.size) * 10) / 10;
    const warn = mismatchText(r.v);
    $('#live', el).innerHTML = `<p class="mt">Per 100 ${f.namedItem('unit').value}: <b>${Math.round(p('kcal'))} kcal</b>, <b>${p('protein_g')} g</b> protein</p>${warn ? `<p class="v-warn">${esc(warn)}</p>` : ''}`;
  };
  $('#f', el).oninput = live;
  live();

  $('#f', el).onsubmit = async (e) => {
    e.preventDefault();
    const text = (k) => f.namedItem(k).value.replace(/\s+/g, ' ').trim();
    const r = read();
    if (!text('name')) return toast('Enter the product name', true);
    if (!(r.size > 0 && r.size <= 5000)) return toast('Enter the serving weight in g or ml', true);
    for (const [k, label, , req, max] of FACTS) {
      if (text(k) && r.v[k] == null) return toast(`${label} must be a number`, true);
      if (req && r.v[k] == null) return toast(`Enter ${label.toLowerCase()}`, true);
      if (r.v[k] != null && !(r.v[k] >= 0 && r.v[k] <= max)) return toast(`Check ${label.toLowerCase()}`, true);
    }
    const rec = { ...(old || {}), name: text('name'), brand: text('brand') || null, unit: text('unit'), serving: text('serving') || 'serving', serving_g: r.size,
      src: `label ${todayISO()}`, savedOn: todayISO() };
    for (const [k] of FACTS) rec[k] = toPer100(r.v[k], r.size);
    const bad = TYPES.FOOD.check(rec); // the same sanity checks as an imported line
    if (bad) return toast(bad.charAt(0).toUpperCase() + bad.slice(1), true);
    const warn = mismatchText(r.v);
    if (warn && !confirm(`${warn}\n\nSave anyway?`)) return;
    rec.key = foodKey(rec);
    const twin = s.foods.find((x) => x.key === rec.key && x.id !== old?.id);
    if (twin) {
      if (old) return toast('Another saved food already has this name and brand', true);
      if (!confirm(`You already saved ${twin.name}${twin.brand ? ` (${twin.brand})` : ''}. Replace its values?`)) return;
      rec.id = twin.id;
    }
    const savedId = await db.put('foods', rec);
    toast(old || twin ? 'Label updated' : 'Saved. Now log it or go back');
    return go(`#food/item/L${savedId}`);
  };
}
