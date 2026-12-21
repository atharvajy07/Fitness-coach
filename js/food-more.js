// Food tab, second level: recipes, meal plan, last 7 days.
import * as db from './db.js';
import * as C from './calc.js';
import * as N from './nutrition.js';
import { SRC } from './sources.js';
import { $, $$, esc, int, num, JC, toast } from './ui.js';
import { ctx, go, redraw, top, tagFor, kp, DAY, daysText, resultRow, bindSearch, nutriList, macroMeters, microTable } from './food-ui.js';

// ---------- recipes ----------

export function viewRecipes(el, s) {
  const mine = [...s.recipes].sort((a, b) => a.name.localeCompare(b.name));
  el.innerHTML = `${top('Recipes', '#food')}
    <section class="card"><h2>My recipes (${mine.length})</h2>
      ${mine.length ? `<ul class="list">${mine.map((r) => {
        const per = s.cat.get('R' + r.id).per;
        return `<li><a class="entry" href="#food/recipe/${r.id}"><span>${esc(r.name)}<br><small class="muted">makes ${r.servings} · ${kp(per.n)} per serving${per.missing.length ? ' · <span class="v-bad">missing an ingredient</span>' : ''}</small></span></a></li>`;
      }).join('')}</ul>` : '<p class="hint">Build the things you eat often once, with your own amounts. After that they take two taps to log.</p>'}
      <a class="btn wide" href="#food/recipe/new">New recipe</a></section>
    <section class="card"><h2>Start from a book recipe</h2>
      <p class="hint">Pick a dish, then change the amounts to match how you cook it.</p>
      <input id="q" class="mt" type="search" placeholder="e.g. roti, aloo gobi, rajma" autocomplete="off" autocapitalize="off" spellcheck="false"><div id="res"></div></section>`;
  bindSearch($('#q', el), $('#res', el), s, { only: (i) => i.kind === 'dish', row: (i) => resultRow(i, `#food/recipe/from/${i.id}`) });
}

let draft = null; // the recipe being edited, kept while ingredients are searched

function newDraft(s, key, a, b) {
  const own = s.recipes.find((r) => r.id === Number(a));
  if (own) return { key, ...own, items: own.items.map((x) => [...x]) };
  if (a === 'new') return { key, name: '', servings: 1, cooked_g: null, items: [], from: null };
  const dish = a === 'from' && s.cat.get(b);
  if (!dish || dish.kind !== 'dish') return null;
  return { key, name: dish.name.replace(/\s*\(.*$/, ''), servings: dish.servings, cooked_g: null, items: dish.items.map((x) => [...x]),
    from: `${dish.src}: ${dish.name} (1 serving = 1 ${dish.units[0].label})` };
}

export function viewRecipe(el, s, a, b) {
  const key = `${a}/${b || ''}`;
  if (draft?.key !== key) draft = newDraft(s, key, a, b);
  if (!draft) { go('#food/recipes'); return; }
  const d = draft, leave = () => { draft = null; };
  el.innerHTML = `${top(d.id ? 'Edit recipe' : 'New recipe', '#food/recipes')}
    <section class="card"><div class="grid2">
      <label class="span2">Name<input id="rn" type="text" maxlength="80" value="${esc(d.name)}" placeholder="e.g. My overnight oats"></label>
      <label>Servings it makes<input id="rs" type="text" inputmode="decimal" value="${d.servings ?? ''}"></label>
      <label>Cooked weight (g)<input id="rc" type="text" inputmode="decimal" value="${d.cooked_g ?? ''}" placeholder="optional"></label></div>
      <p class="src">Weigh the finished dish if you want to log it by grams instead of servings.${d.from ? ` Started from ${esc(d.from)}.` : ''}</p></section>
    <section class="card"><h2>Ingredients, raw weight</h2>
      <ul class="list" id="ing">${d.items.map(([id, g], i) => {
        const f = s.cat.get(id);
        return `<li><span>${esc(f?.name || 'removed food')}<br><small class="muted">${esc(f?.src || '')}</small></span><input class="g" data-i="${i}" type="text" inputmode="decimal" value="${g ?? ''}" aria-label="Amount of ${esc(f?.name || '')}"><span class="gu">${f?.unit || 'g'}</span><button class="x" data-x="${i}" aria-label="Remove">×</button></li>`;
      }).join('')}</ul>
      <input id="q" type="search" placeholder="Add an ingredient" autocomplete="off" autocapitalize="off" spellcheck="false"><div id="res"></div></section>
    <section class="card"><h2>Per serving</h2><div id="live"></div>
      <button class="btn wide" id="save">Save recipe</button>
      ${d.id ? '<button class="btn ghost wide danger" id="del">Delete recipe</button><p class="hint">Changes apply from now on. Meals already logged keep their numbers.</p>' : ''}</section>`;

  const okItems = () => d.items.length > 0 && d.items.every((x) => x[1] != null && x[1] >= 0 && x[1] <= 10000);
  const live = () => {
    $('#live', el).innerHTML = okItems() && d.servings > 0 ? nutriList(N.recipePer(d.items, d.servings, s.cat.get)) : '<p class="hint">Fill in the ingredients and servings to see the numbers.</p>';
  };
  $('#rn', el).oninput = (e) => { d.name = e.target.value; };
  $('#rs', el).oninput = (e) => { d.servings = num(e.target.value); live(); };
  $('#rc', el).oninput = (e) => { d.cooked_g = num(e.target.value); };
  $('#ing', el).oninput = (e) => { d.items[Number(e.target.dataset.i)][1] = num(e.target.value); live(); };
  $('#ing', el).onclick = (e) => { const x = e.target.closest('[data-x]'); if (x) { d.items.splice(Number(x.dataset.x), 1); redraw(); } };
  bindSearch($('#q', el), $('#res', el), s, {
    only: (i) => i.kind === 'base' || i.kind === 'label',
    row: (i) => `<li><span>${esc(i.name)}<br><small class="muted">${esc(i.src)}</small></span><button class="btn small ghost" data-pick="${i.id}">Add</button></li>`,
  });
  $('#res', el).onclick = (e) => {
    const p = e.target.closest('[data-pick]');
    if (!p) return;
    const u = s.cat.get(p.dataset.pick).units[0];
    d.items.push([p.dataset.pick, u.g === 1 ? 100 : Math.round(u.g * 10) / 10]);
    redraw();
  };
  live();
  $('#save', el).onclick = async () => {
    const name = d.name.trim();
    if (!name) return toast('Give the recipe a name', true);
    if (!(d.servings > 0 && d.servings <= 100)) return toast('Servings must be between 0 and 100', true);
    if (!okItems()) return toast('Check the ingredients and amounts', true);
    if (d.items.some((x) => !s.cat.get(x[0]))) return toast('Remove the missing ingredient first', true);
    if (d.cooked_g != null && !(d.cooked_g > 0)) return toast('Check the cooked weight', true);
    const { key: _, ...rec } = d;
    await db.put('recipes', { ...rec, name });
    leave();
    toast('Recipe saved');
    return go('#food/recipes');
  };
  const del = $('#del', el);
  if (del) del.onclick = async () => {
    if (!confirm('Delete this recipe? Meals already logged stay.')) return;
    await db.del('recipes', d.id);
    leave();
    toast('Deleted');
    go('#food/recipes');
  };
}

// ---------- plan ----------

export function viewPlan(el, s) {
  const t = s.targets, todays = N.entriesOn(s, C.todayISO());
  const week = [1, 2, 3, 4, 5, 6, 0].map((d) => { const p = s.plan.filter((x) => !x.days || x.days.includes(d)); return { d, count: p.length, n: N.sum(p).n }; });
  const same = week.every((w) => w.count === week[0].count && Math.round(w.n.kcal) === Math.round(week[0].n.kcal));
  const check = (n) => {
    const short = t.protein_min != null ? Math.round(t.protein_min - n.protein_g) : 0;
    return `${int(n.kcal)} kcal${t.kcal ? ` (${Math.round((n.kcal / t.kcal) * 100)}% of target)` : ''} · ${int(n.protein_g)} g protein${t.protein_min == null ? '' : short > 0 ? ` <span class="v-warn">${short} g short</span>` : ' <span class="v-ok">✓</span>'}`;
  };
  el.innerHTML = `${top('Meal plan', '#food')}
    <section class="card"><p class="hint">Agree the plan with Claude and paste its PLAN lines on the <a href="#data">Data tab</a>, or build it here. Planned items appear in each day’s log with an “Ate it” button.</p>
      ${!s.plan.length ? '' : same ? `<p class="mt"><b>Every day:</b> ${check(week[0].n)}</p>`
        : `<ul class="list tight mt">${week.map((w) => `<li><b class="dayname">${DAY[w.d]}</b><span>${w.count ? check(w.n) : 'nothing planned'}</span></li>`).join('')}</ul>`}
      ${todays.length ? '<button class="btn ghost wide" id="use">Use today’s log as the plan</button>' : ''}</section>
    ${Object.entries(N.MEALS).map(([m, label]) => `<section class="card meal"><div class="mealhead"><h2>${label}</h2><span></span><button class="btn small ghost" data-add="${m}">+ Add</button></div>
      <ul class="list">${s.plan.filter((p) => p.meal === m).map((p) => `<li><span>${esc(p.name)}${tagFor(p)}<br><small class="muted">${esc(p.text)} · ${daysText(p.days)} · ${kp(p.n)}</small></span><button class="x" data-x="${p.id}" aria-label="Remove">×</button></li>`).join('')}</ul></section>`).join('')}`;
  $$('[data-add]', el).forEach((b) => { b.onclick = () => { ctx.meal = b.dataset.add; go('#food/add'); }; });
  $$('[data-x]', el).forEach((b) => { b.onclick = async () => { await db.del('plan', Number(b.dataset.x)); toast('Removed from plan'); redraw(); }; });
  const use = $('#use', el);
  if (use) use.onclick = async () => {
    if (s.plan.length && !confirm(`Replace the current plan (${s.plan.length} items) with today’s meals?`)) return;
    await db.replaceAll('plan', todays.map(({ id, planId, date, time, ...r }) => ({ ...r, days: null })));
    toast('Plan saved');
    redraw();
  };
}

// ---------- last 7 days ----------

export function viewWeek(el, s) {
  const today = C.todayISO(), t = s.targets, p = N.periodStats(s, C.addDays(today, -6), today);
  const hit = p.full.filter((d) => t.protein_min != null && d.n.protein_g >= t.protein_min - 0.5).length;
  const near = p.full.filter((d) => t.kcal != null && Math.abs(d.n.kcal - t.kcal) <= 0.1 * t.kcal).length;
  const row = (d) => {
    const x = p.days.find((y) => y.date === d), w = N.waterOn(s, d);
    return `<tr><td>${C.prettyDate(d)}</td><td>${x ? int(x.n.kcal) : '–'}</td><td>${x ? int(x.n.protein_g) + ' g' : '–'}</td><td>${w ? (w / 1000).toFixed(1) + ' L' : '–'}</td><td>${!x ? 'no log' : x.done ? '<span class="v-ok">closed</span>' : 'open'}</td></tr>`;
  };
  el.innerHTML = `${top('Last 7 days', '#food')}
    <section class="card"><table class="micro"><thead><tr><th>Day</th><th>kcal</th><th>Protein</th><th>Water</th><th>Log</th></tr></thead><tbody>${Array.from({ length: 7 }, (_, i) => row(C.addDays(today, -i))).join('')}</tbody></table>
      ${p.full.length ? `<p class="mt">Closed days: ${p.full.length}. Calories within 10% of target on <b>${near}</b> ${JC}, protein reached on <b>${hit}</b>.</p>` : ''}</section>
    <section class="card"><h2>Daily average</h2>${p.avg ? `${macroMeters(s, p.avg, true)}${microTable(s, p.avg)}
      <p class="src">Fat: 20–35% of calories is the usual range for adults (${SRC.amdr.short}). For minerals, judge the average over weeks, not one day.</p>`
      : '<p class="hint">Averages use only days you’ve ticked as fully logged. None in the last 7 days.</p>'}</section>`;
}
