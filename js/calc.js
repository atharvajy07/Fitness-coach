// Dates are local calendar days stored as 'YYYY-MM-DD'. Date maths runs in UTC to avoid daylight-saving surprises.
const pad = (n) => String(n).padStart(2, '0');
export const todayISO = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const nowTime = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const toUTC = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const addDays = (iso, n) => new Date(toUTC(iso) + n * 864e5).toISOString().slice(0, 10);
export const isValidISO = (iso) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && addDays(iso, 0) === iso;
export const weekday = (iso) => new Date(toUTC(iso)).getUTCDay(); // 0 = Sunday
export const weekStart = (iso) => addDays(iso, -((weekday(iso) + 6) % 7)); // Monday

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function prettyDate(iso, withYear = false) {
  const d = new Date(toUTC(iso));
  const y = withYear || d.getUTCFullYear() !== new Date().getFullYear() ? ` ${d.getUTCFullYear()}` : '';
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${y}`;
}

// Several weigh-ins on one day count as their mean.
export function dailyMeans(weights) {
  const byDay = new Map();
  for (const w of weights) (byDay.get(w.date) || byDay.set(w.date, []).get(w.date)).push(w.kg);
  const out = new Map();
  for (const day of [...byDay.keys()].sort()) {
    const a = byDay.get(day);
    out.set(day, a.reduce((s, x) => s + x, 0) / a.length);
  }
  return out;
}

// Mean of the days that have a weigh-in among the 7 calendar days ending on `iso`.
export function rolling7(daily, iso) {
  let sum = 0, n = 0;
  for (let i = 0; i < 7; i++) {
    const v = daily.get(addDays(iso, -i));
    if (v != null) { sum += v; n++; }
  }
  return { avg: n ? sum / n : null, n };
}

// Weight used for g/kg and energy maths: 7-day average, else the latest weigh-in.
export function refWeight(daily, iso) {
  const r = rolling7(daily, iso);
  if (r.n) return { kg: r.avg, how: '7-day average' };
  const days = [...daily.keys()].filter((d) => d <= iso);
  if (!days.length) return null;
  const last = days[days.length - 1];
  return { kg: daily.get(last), how: `weigh-in on ${prettyDate(last)}` };
}

// Weekly rate check needs at least 3 weigh-ins in each window (judgment call, stated in the UI).
export const MIN_DAYS_FOR_RATE = 3;
export function rateCheck(cur, prev, targets) {
  if (cur.n < MIN_DAYS_FOR_RATE || prev.n < MIN_DAYS_FOR_RATE) return null;
  const kgDelta = cur.avg - prev.avg;
  const pct = (kgDelta / prev.avg) * 100;
  const loss = Math.round(-pct * 10) / 10, min = targets.rateMin, max = targets.rateMax;
  const verdict = loss < min ? 'slower' : loss > max ? 'faster' : 'on';
  return { kgDelta, pct, verdict, min, max };
}

export function ageOn(dob, iso) {
  const [y1, m1, d1] = dob.split('-').map(Number);
  const [y2, m2, d2] = iso.split('-').map(Number);
  return y2 - y1 - (m2 < m1 || (m2 === m1 && d2 < d1) ? 1 : 0);
}

export const ACTIVITY = {
  sedentary: { f: 1.2, label: 'Desk job, little exercise' },
  light: { f: 1.375, label: 'Light: training 1–3 days/week' },
  moderate: { f: 1.55, label: 'Moderate: training 3–5 days/week' },
  high: { f: 1.725, label: 'Hard: training 6–7 days/week' },
};

// Mifflin-St Jeor resting energy, kcal/day.
export function mifflin({ kg, cm, age, sex }) {
  return 10 * kg + 6.25 * cm - 5 * age + (sex === 'male' ? 5 : -161);
}

export function energyEstimate(profile, ref, iso) {
  const p = profile || {};
  const act = ACTIVITY[p.activity];
  if (!ref || !p.dob || !p.heightCm || !p.sex || !act) return null;
  const bmr = mifflin({ kg: ref.kg, cm: p.heightCm, age: ageOn(p.dob, iso), sex: p.sex });
  return { bmr, f: act.f, label: act.label, tdee: bmr * act.f };
}
