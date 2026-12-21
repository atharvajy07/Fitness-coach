// Food tab: the day's log and the add / edit screens. Recipes, plan and week live in food-more.js.
import * as db from './db.js';
import * as C from './calc.js';
import * as N from './nutrition.js';
import { load } from './state.js';
import { SRC } from './sources.js';
import { $, $$, esc, int, fmt, num, EST, toast, meter } from './ui.js';
import { viewLabel } from './label-ui.js';
import { viewRecipes, viewRecipe, viewPlan, viewWeek } from './food-more.js';

// What the add screens are working on. `mode` is 'log' or 'plan'.
export const ctx = { date: null, meal: null, mode: 'log', preset: null };
let refresh = () => {};
export const setRefresh = (fn) => { refresh = fn; };
export const redraw = () => refresh();
export const go = (hash) => { if (location.hash === hash) refresh(); else location.hash = hash; };
export const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const daysText = (days) => (!days || days.length === 7 ? 'every day' : days.map((d) => DAY[d]).join(', '));
export const top = (title, back) => `<header class="top"><a class="back" href="${back}">‹ Back</a><h1>${esc(title)}</h1></header>`;
export const tagFor = (x) => (x.est ? ` ${EST}` : '');
export const kp = (n) => `${int(n.kcal)} kcal · ${n.protein_g == null ? '–' : Math.round(n.protein_g)} g protein`;
const nums = (n) => `<span class="nums">${int(n.kcal)}<small>${n.protein_g == null ? '–' : Math.round(n.protein_g)} g P</small></span>`;

export async function viewFood(el, [sub, a, b]) {
  ctx.date ??= C.todayISO();
  ctx.meal ??= N.mealForTime(C.nowTime());
  const s = await load();
  if (sub === 'add') return viewAdd(el, s);
  if (sub === 'item') return viewItem(el, s, s.cat.get(a), null);
  if (sub === 'edit') return viewEdit(el, s, s.log.find((e) => e.id === Number(a)));
  if (sub === 'quick') return viewQuick(el, s, null);
  if (sub === 'label') return viewLabel(el, s, a);
  if (sub === 'recipes') return viewRecipes(el, s);
  if (sub === 'recipe') return viewRecipe(el, s, a, b);
  if (sub === 'plan') { ctx.mode = 'plan'; return viewPlan(el, s); }
  if (sub === 'week') return viewWeek(el, s);
  ctx.mode = 'log';
  return viewDay(el, s);
}

// ---------- pieces also used on Today ----------

export function macroMeters(s, tot, isAverage = false) {
  const t = s.targets, n = tot.n, L = N.limits(t, s.profile);
  const out = [];
  if (t.kcal != null) {
    const left = t.kcal - n.kcal;
    out.push(meter({ label: '<b>Calories</b>', value: n.kcal, max: t.kcal, cls: left < -0.05 * t.kcal ? 'over' : '',
      text: `<b>${int(n.kcal)}</b> / ${int(t.kcal)} · ${left >= 0 ? `${int(left)} ${isAverage ? 'under' : 'left'}` : `${int(-left)} over`}` }));
  } else out.push(`<p><b>${int(n.kcal)} kcal</b> <a href="#profile">Set a target →</a></p>`);
  if (t.protein_min != null) {
    const range = t.protein_max > t.protein_min ? `${t.protein_min}–${t.protein_max}` : t.protein_min;
    out.push(meter({ label: '<b>Protein</b>', value: n.protein_g, max: t.protein_min,
      text: `<b>${Math.round(n.protein_g)}</b> / ${range} g${n.protein_g >= t.protein_min - 0.5 ? ' · reached ✓' : ''}` }));
  }
  const least = (k) => (tot.part.includes(k) ? '≥ ' : '');
  const fatPct = n.kcal > 0 && n.fat_g != null && !least('fat_g') ? ((n.fat_g * 9) / n.kcal) * 100 : null;
  out.push(`<div class="stats small">
    <div><b>${least('carb_g')}${int(n.carb_g)} g</b><span>carbs</span></div>
    <div><b>${least('fat_g')}${int(n.fat_g)} g</b><span>fat${fatPct != null ? ` · ${Math.round(fatPct)}% of kcal` : ''}</span></div>
    <div><b>${least('fibre_g')}${int(n.fibre_g)} g</b><span>fibre · aim ${L.fibre_g.min}</span></div></div>`);
  return out.join('');
}

const MICROS = ['fibre_g', 'sugar_added_g', 'sodium_mg', 'calcium_mg', 'iron_mg', 'zinc_mg', 'b12_ug'];
export function microTable(s, tot) {
  const L = N.limits(s.targets, s.profile);
  const rows = MICROS.map((k) => {
    const [name, unit, d] = N.NUTR[k], v = tot.n[k], l = L[k], least = tot.part.includes(k);
    let verdict = '';
    if (l && v != null) {
      if (l.max != null) verdict = v > l.max ? '<span class="v-bad">over</span>' : least ? 'not sure' : '<span class="v-ok">ok</span>';
      else verdict = v >= l.min ? '<span class="v-ok">reached</span>' : `${Math.round((v / l.min) * 100)}%`;
    }
    const aim = !l ? '–' : `${l.max != null ? 'under ' : ''}${(l.max ?? l.min).toLocaleString('en-US')} ${unit}`;
    return `<tr><td>${name}</td><td>${v == null ? 'unknown' : `${least ? '≥ ' : ''}${v >= 1000 ? int(v) : fmt(v, d)} ${unit}`}</td><td>${aim}</td><td>${verdict}</td></tr>`;
  });
  return `<table class="micro"><thead><tr><th>Nutrient</th><th>Amount</th><th>Aim</th><th></th></tr></thead><tbody>${rows.join('')}</tbody></table>
  <p class="src">“≥” means some foods have no published value, so the real amount is at least this. Aims: ${SRC.rda.short} (fibre, minerals, B12), ${SRC.dgi.short} (added sugar), ${SRC.who.short} (sodium).${L.iron_mg ? '' : ' Mineral aims appear when your profile says male, because only the men’s figures were checked for this app.'}</p>`;
}

export function waterCard(s, date) {
  const ml = N.waterOn(s, date), t = s.targets.waterMl;
  return `<section class="card" id="water">
    ${meter({ label: '<b>Water</b>', value: ml, max: t, text: `<b>${int(ml)}</b> / ${int(t)} ml${ml >= t ? ' ✓' : ''}` })}
    <div class="row"><button class="btn ghost small grow" data-ml="250">+ 250</button><button class="btn ghost small grow" data-ml="500">+ 500</button>
    <button class="btn ghost small grow" data-ml="ask">Other</button><button class="btn ghost small" data-ml="undo" aria-label="Undo last drink" ${ml ? '' : 'disabled'}>Undo</button></div></section>`;
}
export function bindWater(el, s, date) {
  $('#water', el).onclick = async (e) => {
    const b = e.target.closest('[data-ml]');
    if (!b) return;
    if (b.dataset.ml === 'undo') {
      const last = s.water.filter((w) => w.date === date).pop();
      if (last) await db.del('water', last.id);
    } else {
      const ml = b.dataset.ml === 'ask' ? num(prompt('How many ml?')) : Number(b.dataset.ml);
      if (ml == null) return;
      if (!(ml > 0 && ml <= 3000)) return toast('Enter 1–3000 ml', true);
      await db.add('water', { date, time: C.nowTime(), ml: Math.round(ml) });
    }
    refresh();
  };
}

// ---------- the day ----------

function mealCard(m, label, es, plan, eaten) {
  const me = es.filter((e) => e.meal === m), todo = plan.filter((p) => p.meal === m && !eaten.has(p.id));
  const rows = [
    ...me.map((e) => `<li><a class="entry" href="#food/edit/${e.id}"><span>${esc(e.name)}${tagFor(e)}<br><small class="muted">${esc(e.text)}</small></span>${nums(e.n)}</a></li>`),
    ...todo.map((p) => `<li class="todo"><span>${esc(p.name)}<br><small class="muted">planned · ${esc(p.text)} · ${kp(p.n)}</small></span><button class="btn small" data-eat="${p.id}">Ate it</button></li>`),
  ];
  return `<section class="card meal"><div class="mealhead"><h2>${label}</h2><span class="muted">${me.length ? kp(N.sum(me).n) : ''}</span><button class="btn small ghost" data-add="${m}">+ Add</button></div>
    ${rows.length ? `<ul class="list">${rows.join('')}</ul>` : ''}</section>`;
}

function viewDay(el, s) {
  const date = ctx.date, today = C.todayISO();
  const es = N.entriesOn(s, date), tot = N.sum(es), plan = N.planFor(s, date), planned = N.sum(plan).n;
  const day = s.days.find((d) => d.date === date) || { date };
  const name = date === today ? 'Today' : date === C.addDays(today, -1) ? 'Yesterday' : C.prettyDate(date);
  const eaten = N.eatenPlan(plan, es);

  el.innerHTML = `
    <header class="top"><h1>Food</h1><nav class="subnav"><a href="#food/recipes">Recipes</a><a href="#food/plan">Plan</a><a href="#food/week">7 days</a></nav></header>
    <div class="daynav"><button data-go="-1" aria-label="Previous day">‹</button><label>${esc(name)}<input type="date" value="${date}" max="${today}" aria-label="Pick a day"></label><button data-go="1" aria-label="Next day" ${date >= today ? 'disabled' : ''}>›</button></div>
    <section class="card">${macroMeters(s, tot)}
      ${plan.length ? `<p class="src">Plan for the day: ${kp(planned)}. ${eaten.size} of ${plan.length} planned items eaten.</p>` : ''}
      <details><summary>Fibre, sugar and minerals</summary>${microTable(s, tot)}</details></section>
    ${Object.entries(N.MEALS).map(([m, label]) => mealCard(m, label, es, plan, eaten)).join('')}
    ${waterCard(s, date)}
    <section class="card">
      <label class="check"><input type="checkbox" id="done" ${day.done ? 'checked' : ''} ${es.length ? '' : 'disabled'}><span><b>Everything is logged for this day</b><br><small>Only closed days count in your averages and measured maintenance.</small></span></label>
      <label class="mt">Note for the Sunday review<input id="note" type="text" maxlength="200" value="${esc(day.note || '')}" placeholder="e.g. ate out, travelling, poor sleep"></label>
    </section>`;

  const setDate = (d) => { if (C.isValidISO(d) && d <= today) { ctx.date = d; refresh(); } };
  $$('[data-go]', el).forEach((b) => { b.onclick = () => setDate(C.addDays(date, Number(b.dataset.go))); });
  $('.daynav input', el).onchange = (e) => setDate(e.target.value);
  $$('[data-add]', el).forEach((b) => { b.onclick = () => { ctx.meal = b.dataset.add; go('#food/add'); }; });
  $$('[data-eat]', el).forEach((b) => {
    b.onclick = async () => {
      b.disabled = true;
      const { id, days, ...rest } = s.plan.find((x) => x.id === Number(b.dataset.eat));
      await db.add('log', { ...rest, date, time: date === today ? C.nowTime() : null, planId: id });
      refresh();
    };
  });
  bindWater(el, s, date);
  // The note may be saved while this screen stays open, so both controls write the same `day` object.
  $('#done', el).onchange = async (e) => { day.done = e.target.checked; await db.put('days', day); toast(day.done ? 'Day closed' : 'Day reopened'); refresh(); };
  $('#note', el).onchange = async (e) => { day.note = e.target.value.trim() || null; await db.put('days', day); toast('Note saved'); };
}

// ---------- add ----------

export const resultRow = (i, href) => {
  const g = N.glance(i);
  return `<li><a class="entry" href="${href}"><span>${esc(i.name)}${i.brand ? ` <small class="muted">${esc(i.brand)}</small>` : ''}${tagFor(i)}<br><small class="muted">${esc(g.text)} · ${esc(i.src)}</small></span>${nums({ kcal: g.kcal, protein_g: g.protein })}</a></li>`;
};
// Wires a search box to a result list. `row` draws one hit, `idle` fills the box when nothing is typed.
export function bindSearch(input, box, s, { only = null, row, idle = '' }) {
  const from = C.addDays(C.todayISO(), -45), uses = new Map();
  for (const e of s.log) if (e.foodId && e.date >= from) uses.set(e.foodId, (uses.get(e.foodId) || 0) + 1);
  const draw = () => {
    const q = input.value.trim();
    if (q.length < 2) { box.innerHTML = idle; return; }
    const hits = N.search(s.cat, q, { uses, only });
    box.innerHTML = hits.length ? `<ul class="list">${hits.map(row).join('')}</ul>` : '<p class="hint">No match. Try another spelling or a simpler word. For a packaged food, <a href="#food/label/new">add it from its label</a>.</p>';
  };
  input.oninput = draw;
  draw();
}

function recentEntries(s, meal) {
  const seen = new Set(), out = [];
  const stamp = (e) => `${e.date} ${e.time || ''}`;
  for (const e of [...s.log].sort((a, b) => stamp(b).localeCompare(stamp(a)) || b.id - a.id)) {
    const key = e.foodId || e.name;
    if (seen.has(key) || (e.foodId && !s.cat.get(e.foodId))) continue;
    seen.add(key);
    out.push(e);
    if (out.length >= 12) break;
  }
  return out.sort((a, b) => (b.meal === meal) - (a.meal === meal)); // stable: this meal's foods first
}

function viewAdd(el, s) {
  const { date, meal, mode } = ctx, today = C.todayISO();
  const recent = recentEntries(s, meal);
  const prevDay = C.addDays(date, -1), prev = N.entriesOn(s, prevDay).filter((e) => e.meal === meal);
  const prevName = date === today ? 'yesterday' : C.prettyDate(prevDay);
  const idle = `
    ${mode === 'log' && prev.length ? `<button class="btn ghost wide" id="copyprev">Copy ${N.MEALS[meal].toLowerCase()} from ${prevName} (${int(N.sum(prev).n.kcal)} kcal)</button>` : ''}
    ${recent.length ? `<h2 class="mt">Recent</h2><ul class="list">${recent.map((e) => `<li><a class="entry" href="${e.foodId ? `#food/item/${e.foodId}` : '#food/quick'}" data-re="${e.id}"><span>${esc(e.name)}${tagFor(e)}<br><small class="muted">${esc(e.text)}</small></span>${nums(e.n)}</a><button class="btn small ghost" data-again="${e.id}" aria-label="Add ${esc(e.name)} again">+</button></li>`).join('')}</ul>`
      : '<p class="hint">Type at least two letters: roti, dal, dahi, oats, paneer… Hindi and English names both work. Foods you log will show up here.</p>'}`;
  el.innerHTML = `${top(mode === 'plan' ? 'Add to plan' : `Add to ${N.MEALS[meal].toLowerCase()}`, mode === 'plan' ? '#food/plan' : '#food')}
    <section class="card">
      <input id="q" type="search" placeholder="Search foods and dishes" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
      <div class="row"><a class="btn ghost small grow" href="#food/label/new">From label</a><a class="btn ghost small grow" href="#food/quick">Ate out</a><a class="btn ghost small grow" href="#food/recipe/new">Recipe</a></div>
      <div id="res"></div></section>`;
  const box = $('#res', el);
  bindSearch($('#q', el), box, s, { row: (i) => resultRow(i, `#food/item/${i.id}`), idle });
  box.onclick = async (e) => {
    const again = e.target.closest('[data-again]'), re = e.target.closest('[data-re]'), copy = e.target.closest('#copyprev');
    if (copy) {
      copy.disabled = true;
      for (const { id, planId, ...r } of prev) await db.add('log', { ...r, date, time: date === today ? C.nowTime() : null });
      toast('Copied');
      go('#food');
    } else if (again) {
      again.disabled = true;
      await save(s.log.find((x) => x.id === Number(again.dataset.again)));
    } else if (re) {
      const src = s.log.find((x) => x.id === Number(re.dataset.re));
      ctx.preset = src.foodId ? { qty: src.qty, u: src.u } : { quick: src };
    }
  };
  if (matchMedia('(hover: hover)').matches) $('#q', el).focus();
}

// Stores a log entry or a plan item, depending on ctx.mode.
async function save(rec, days = null) {
  const { id, planId, date, time, days: _, meal, ...body } = rec;
  if (ctx.mode === 'plan') {
    await db.add('plan', { ...body, meal: ctx.meal, days });
    toast('Added to plan');
    return go('#food/plan');
  }
  await db.add('log', { ...body, meal: ctx.meal, date: ctx.date, time: ctx.date === C.todayISO() ? C.nowTime() : null });
  toast('Logged');
  return go('#food');
}

const mealSelect = (v) => `<label>Meal<select name="meal">${Object.entries(N.MEALS).map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
const dayPicker = () => `<fieldset class="days span2"><legend>On these days</legend>${[1, 2, 3, 4, 5, 6, 0].map((d) => `<label><input type="checkbox" name="d" value="${d}" checked><span>${DAY[d]}</span></label>`).join('')}</fieldset>`;
const readDays = (form) => { const d = $$('[name=d]:checked', form).map((x) => Number(x.value)); return d.length === 7 ? null : d; };

export const nutriList = (x) => `<div class="stats"><div><b>${int(x.n.kcal)}</b><span>kcal</span></div><div><b>${fmt(x.n.protein_g, 1)} g</b><span>protein</span></div><div><b>${int(x.n.carb_g)} / ${int(x.n.fat_g)} g</b><span>carbs / fat</span></div></div>
  <p class="src">${MICROS.map((k) => { const [n, u, d] = N.NUTR[k], v = x.n[k]; return `${n} ${v == null ? 'unknown' : `${x.part?.includes(k) ? '≥ ' : ''}${fmt(v, d)} ${u}`}`; }).join(' · ')}</p>`;

const KIND_NOTE = {
  ready: `Typical restaurant or shop version from US survey data. Portions and oil vary a lot, so this is an ${EST}.`,
  dish: `Published home recipe, one serving as the book portions it. Yours will differ, so this is an ${EST}.`,
  label: 'Your saved label food.', base: '', recipe: '',
};

function viewItem(el, s, item, entry) {
  const back = entry ? '#food' : '#food/add';
  if (!item) { el.innerHTML = `${top('Food not found', back)}<section class="card"><p>This food is no longer in your list.</p></section>`; return; }
  const planMode = !entry && ctx.mode === 'plan', today = C.todayISO();
  const pre = entry || (ctx.preset?.u ? ctx.preset : null);
  ctx.preset = null;
  let { qty, u: ui } = N.defaultAmount(item);
  const had = pre ? item.units.findIndex((u) => u.label === pre.u) : -1;
  if (had >= 0) { ui = had; qty = pre.qty; }
  const makes = item.items && `${item.servings} ${item.kind === 'dish' ? item.units[0].label : 'serving'}${item.servings === 1 ? '' : 's'}`;
  el.innerHTML = `${top(item.name, back)}
    <form class="card" id="f">
      <div class="grid2">
        <label>Amount<input name="qty" type="text" inputmode="decimal" value="${qty}" autocomplete="off"></label>
        <label>Unit<select name="u">${item.units.map((u, i) => `<option value="${i}" ${i === ui ? 'selected' : ''}>${esc(u.label)}${u.g && u.g !== 1 ? ` (${Math.round(u.g * 10) / 10} ${item.unit})` : ''}</option>`).join('')}</select></label>
        ${mealSelect(entry ? entry.meal : ctx.meal)}
        ${planMode ? dayPicker() : `<label>Day<input name="date" type="date" max="${today}" value="${entry ? entry.date : ctx.date}"></label>`}
      </div>
      <div class="chips">${[0.5, 1, 1.5, 2, 3].map((x) => `<button type="button" class="chip" data-q="${x}"></button>`).join('')}</div>
      <div id="live" class="mt"></div>
      <button class="btn wide">${entry ? 'Save changes' : planMode ? 'Add to plan' : 'Log it'}</button>
      ${entry ? '<button type="button" class="btn ghost wide danger" id="del">Delete</button>' : ''}
    </form>
    <section class="card"><p class="src">Source: ${esc(item.src)}. ${KIND_NOTE[item.kind]}</p>
      ${item.kind === 'label' ? `<a class="btn ghost wide" href="#food/label/${item.id.slice(1)}">Edit label</a>` : ''}
      ${item.items ? `<details><summary>What’s in it (makes ${esc(makes)})</summary><ul class="list tight">${item.items.map(([id, g]) => `<li><span>${esc(s.cat.get(id)?.name || 'removed food')}</span><span class="muted">${g} g</span></li>`).join('')}</ul></details>
        <a class="btn ghost wide" href="#food/recipe/${item.kind === 'dish' ? 'from/' + item.id : item.id.slice(1)}">${item.kind === 'dish' ? 'Make it mine: change the amounts' : 'Edit recipe'}</a>` : ''}
    </section>`;
  const f = $('#f', el);
  const read = () => ({ qty: num(f.elements.qty.value), u: item.units[Number(f.elements.u.value)] });
  const live = () => {
    const r = read(), step = N.isGram(r.u) ? 100 : 1;
    $$('.chip', f).forEach((b) => { b.textContent = Number(b.dataset.q) * step; });
    $('#live', el).innerHTML = r.qty > 0 ? nutriList(N.amountOf(item, r.qty, r.u)) : '<p class="hint">Enter an amount.</p>';
  };
  f.elements.qty.oninput = live;
  f.elements.u.onchange = () => { // a jump between grams and pieces needs a sensible new amount
    const q = num(f.elements.qty.value), g = N.isGram(read().u);
    if (g && q <= 10) f.elements.qty.value = 100;
    else if (!g && q > 20) f.elements.qty.value = 1;
    live();
  };
  $('.chips', f).onclick = (e) => { const b = e.target.closest('.chip'); if (b) { f.elements.qty.value = b.textContent; live(); } };
  live();
  f.onsubmit = async (e) => {
    e.preventDefault();
    const r = read(), date = f.elements.date?.value, meal = f.elements.meal.value;
    if (!(r.qty > 0) || r.qty * (r.u.g || 1) > 5000) return toast('Check the amount', true);
    if (!planMode && (!C.isValidISO(date) || date > today)) return toast('Pick a day up to today', true);
    const rec = N.makeRecord(item, r.qty, r.u);
    if (entry) {
      await db.put('log', { ...entry, ...rec, meal, date });
      toast('Saved');
      return go('#food');
    }
    ctx.meal = meal;
    if (!planMode) { ctx.date = date; return save(rec); }
    const days = readDays(f);
    if (days && !days.length) return toast('Pick at least one day', true);
    return save(rec, days);
  };
  bindDelete(el, entry);
}

function bindDelete(el, entry) {
  const b = $('#del', el);
  if (b) b.onclick = async () => { if (!confirm('Delete this entry?')) return; await db.del('log', entry.id); toast('Deleted'); go('#food'); };
}

function viewEdit(el, s, entry) {
  if (!entry) { go('#food'); return; }
  const item = entry.foodId && s.cat.get(entry.foodId);
  if (item && item.units.some((u) => u.label === entry.u)) viewItem(el, s, item, entry);
  else viewQuick(el, s, entry);
}

// Free-form entry for food that is not in any list, and for editing imported or orphaned entries.
function viewQuick(el, s, entry) {
  const v = entry || ctx.preset?.quick || { n: {} };
  ctx.preset = null;
  const planMode = !entry && ctx.mode === 'plan';
  const field = (k, label, req) => `<label>${label}<input name="${k}" type="text" inputmode="decimal" autocomplete="off" value="${v.n[k] == null ? '' : Math.round(v.n[k] * 10) / 10}" ${req ? 'required' : ''}></label>`;
  el.innerHTML = `${top(entry ? 'Edit entry' : 'Quick estimate', entry ? '#food' : '#food/add')}
    <form class="card" id="f">
      <p class="hint">For food you ordered that isn’t in the list. Use the restaurant’s own numbers if it publishes them, or send a photo to your Fitness Coach chat and import the LOG line it gives you.</p>
      <div class="grid2 mt">
        <label class="span2">What was it?<input name="name" type="text" maxlength="100" value="${esc(v.name || '')}" required></label>
        <label class="span2">Amount<input name="text" type="text" maxlength="60" value="${esc(v.text || '')}" placeholder="e.g. 1 plate"></label>
        ${field('kcal', 'Calories (kcal)', true)}${field('protein_g', 'Protein (g)', true)}${field('carb_g', 'Carbs (g)')}${field('fat_g', 'Fat (g)')}
        <label class="span2">Where the numbers come from<input name="src" type="text" maxlength="120" value="${esc(v.src || '')}" placeholder="e.g. restaurant website, my guess"></label>
        ${mealSelect(entry ? entry.meal : ctx.meal)}${planMode ? dayPicker() : ''}
      </div>
      <button class="btn wide">${entry ? 'Save changes' : planMode ? 'Add to plan' : 'Log it'}</button>
      ${entry ? '<button type="button" class="btn ghost wide danger" id="del">Delete</button>' : ''}
    </form>`;
  const f = $('#f', el);
  f.onsubmit = async (e) => {
    e.preventDefault();
    const val = (k) => f.elements[k].value.trim();
    const n = { ...Object.fromEntries(N.KEYS.map((k) => [k, null])), ...v.n };
    for (const k of ['kcal', 'protein_g', 'carb_g', 'fat_g']) n[k] = num(val(k));
    if (!val('name')) return toast('Give it a name', true);
    if (!(n.kcal >= 0 && n.kcal <= 5000) || n.kcal == null) return toast('Calories must be 0–5000', true);
    if (!(n.protein_g >= 0 && n.protein_g <= 400) || n.protein_g == null) return toast('Check the protein', true);
    if (n.carb_g < 0 || n.fat_g < 0 || n.carb_g > 1000 || n.fat_g > 500) return toast('Check carbs and fat', true);
    const rec = { name: val('name'), text: val('text') || '1 serving', n, part: N.KEYS.filter((k) => n[k] == null || v.part?.includes(k)), src: val('src') || 'my own estimate' };
    const meal = val('meal');
    if (entry) {
      await db.put('log', { ...entry, ...rec, meal });
      toast('Saved');
      return go('#food');
    }
    ctx.meal = meal;
    const days = planMode ? readDays(f) : null;
    if (days && !days.length) return toast('Pick at least one day', true);
    return save({ foodId: null, qty: null, u: null, g: null, est: true, ...rec }, days);
  };
  bindDelete(el, entry);
}
