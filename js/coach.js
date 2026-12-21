// Rule-based coaching for the day. Strict on the facts, no guilt. Thresholds without a source are judgment calls.
import * as N from './nutrition.js';
import { addDays } from './calc.js';
import { SRC } from './sources.js';
import { esc, int } from './ui.js';

// Protein-dense foods to suggest: [food id, grams, wording]. Portions are judgment calls, nutrients come from the food list.
const PROTEIN_PICKS = [
  ['U170894', 170, 'fat-free Greek yogurt, 170 g'], ['IL003', 80, 'paneer, 80 g'], ['U173424', 100, '2 large boiled eggs'],
  ['U172475', 150, 'firm tofu, 150 g'], ['F2707451', 40, 'soya chunks, 40 g dry'], ['U173801', 152, 'canned chickpeas, 1 cup'],
  ['U172421', 198, 'plain boiled lentils, 1 cup'], ['U171284', 245, 'plain curd, 1 cup'], ['U171269', 245, 'skim milk, 1 cup'],
];

export function proteinIdeas(state, kcalLeft, need) {
  const c = [];
  for (const [id, g, text] of PROTEIN_PICKS) {
    const f = state.cat.get(id);
    if (f) c.push({ id, text, x: N.scale(f.per, g / 100).n, w: 1 });
  }
  for (const f of state.cat.all()) { // his own foods and recipes get a head start
    if (f.kind !== 'label' && f.kind !== 'recipe') continue;
    c.push({ id: f.id, text: `${f.name}, ${N.glance(f).text}`, x: N.amountOf(f, N.defaultAmount(f).qty, f.units[0]).n, w: 1.3 });
  }
  const density = (i) => (i.w * i.x.protein_g) / Math.max(1, i.x.kcal);
  return c.filter((i) => i.x.protein_g >= Math.min(8, need) && i.x.kcal <= Math.max(kcalLeft, 150))
    .sort((a, b) => density(b) - density(a)).slice(0, 3);
}
const ideasText = (ideas) => ideas.map((i) => `<a href="#food/item/${i.id}">${esc(i.text)}</a> (${Math.round(i.x.protein_g)} g)`).join(', ');

export function coach(state, today, time) {
  const h = Number(time.slice(0, 2)) + Number(time.slice(3)) / 60;
  const t = state.targets, es = N.entriesOn(state, today), d = N.sum(es).n, done = N.isDone(state, today);
  const L = N.limits(t, state.profile), out = [];
  const say = (rank, cls, html) => out.push({ rank, cls, html });
  const kcalLeft = t.kcal != null ? t.kcal - d.kcal : null;
  const need = t.protein_min != null ? t.protein_min - d.protein_g : null;

  if (!es.length) {
    if (h >= 11) say(1, 'bad', `Nothing logged and it’s ${time}. <a href="#food">Log what you’ve had so far</a> while you still remember it.`);
    else say(5, 'info', `Aim for 20–40 g protein at breakfast (${SRC.issn.short}). For example ${ideasText(proteinIdeas(state, 500, 20))}.`);
  }
  if (kcalLeft != null && es.length) {
    if (kcalLeft < -0.05 * t.kcal) say(1, 'bad', `${int(-kcalLeft)} kcal over target. Don’t skip meals to pay it back. Go back to the plan at the next meal.`);
    else if (h >= 21 && d.kcal < 0.7 * t.kcal) say(1, 'warn', `Only ${int(d.kcal)} of ${int(t.kcal)} kcal logged. Either the log isn’t finished, or you’re eating too little to hold on to muscle.`);
  }
  if (need != null && es.length) {
    if (need <= 0.5) say(6, 'ok', 'Protein target reached.');
    else if (done) say(2, 'bad', `Protein missed by ${Math.round(need)} g. Fix it at breakfast tomorrow.`);
    else if (h >= 11) {
      const ideas = proteinIdeas(state, kcalLeft ?? 400, need);
      say(2, 'warn', `<b>${Math.round(need)} g protein to go</b>${kcalLeft > 0 ? ` with ${int(kcalLeft)} kcal left` : ''}.${ideas.length ? ` Good value: ${ideasText(ideas)}.` : ''}`);
    }
    for (const [m, name] of Object.entries(N.MEALS)) {
      if (m === 'snack') continue;
      const x = N.sum(es.filter((e) => e.meal === m)).n;
      if (x.kcal >= 300 && x.protein_g < 20) say(4, 'warn', `${name} had ${Math.round(x.protein_g)} g protein. Get each main meal to 20–40 g (${SRC.issn.short}).`);
    }
  }
  if (d.sugar_added_g > L.sugar_added_g.max) say(3, 'warn', `Added sugar is ${Math.round(d.sugar_added_g)} g. Stay under ${L.sugar_added_g.max} g, 5% of your calories (${SRC.dgi.short}).`);
  if (d.sodium_mg > L.sodium_mg.max) say(3, 'warn', `Sodium is ${int(d.sodium_mg)} mg, over the ${int(L.sodium_mg.max)} mg limit (${SRC.who.short}). If tomorrow’s weigh-in jumps, that’s likely water, not fat.`);

  const w = N.waterOn(state, today), pace = t.waterMl * Math.min(1, Math.max(0, (h - 7) / 14));
  if (w < pace - 500) say(4, 'warn', `Water: ${int(w)} of ${int(t.waterMl)} ml. Drink a glass now.`);

  const y = addDays(today, -1);
  if (state.log.some((e) => e.date <= y) && !N.isDone(state, y)) {
    if (N.entriesOn(state, y).length) say(3, 'warn', `Yesterday isn’t closed. <a href="#food" data-date="${y}">Check it and tick “Everything is logged”</a>. Open days don’t count in your averages.`);
    else say(3, 'warn', `Nothing logged yesterday. <a href="#food" data-date="${y}">Fill in what you remember</a>. A rough estimate beats a blank.`);
  }
  if (h >= 20.5 && es.length && !done) say(3, 'info', 'Finished eating? <a href="#food">Close the day</a> so it counts.');
  return out.sort((a, b) => a.rank - b.rank).slice(0, 3);
}
