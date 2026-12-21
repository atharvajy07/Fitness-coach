import * as db from './db.js';
import { dailyMeans } from './calc.js';
import { catalog, WATER_DEFAULT } from './nutrition.js';

// Reads everything the screens need. The data is small enough to load whole each time.
export async function load() {
  const [settings, weights, foods, log, recipes, water, plan, days] = await Promise.all(
    [db.getSettings(), ...['weights', 'foods', 'log', 'recipes', 'water', 'plan', 'days'].map((st) => db.getAll(st))]);
  const s = {
    weights, foods, log, recipes, water, plan, days,
    daily: dailyMeans(weights),
    profile: settings.profile || {},
    targets: { rateMin: 0.5, rateMax: 1.0, waterMl: WATER_DEFAULT, ...(settings.targets || {}) },
    lastBackup: settings.lastBackup || null,
  };
  s.cat = catalog(s);
  return s;
}
