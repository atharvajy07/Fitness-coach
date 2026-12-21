// Every number the app recommends points to one of these. Short form inline, full form on the Profile tab.
export const SRC = {
  mifflin: {
    short: 'Mifflin-St Jeor (Am J Clin Nutr 1990)',
    full: 'Mifflin MD, St Jeor ST, Hill LA, Scott BJ, Daugherty SA, Koh YO. A new predictive equation for resting energy expenditure in healthy individuals. Am J Clin Nutr 1990;51(2):241–247.',
  },
  activity: {
    short: 'conventional activity multipliers',
    full: 'Activity multipliers 1.2 / 1.375 / 1.55 / 1.725: conventional factors in wide use, not from a single trial. Treat the result as an estimate.',
  },
  issn: {
    short: 'ISSN, Jäger et al. 2017',
    full: 'Jäger R, Kerksick CM, Campbell BI, et al. International Society of Sports Nutrition Position Stand: protein and exercise. J Int Soc Sports Nutr 2017;14:20.',
  },
  helms: {
    short: 'Helms et al., JISSN 2014',
    full: 'Helms ER, Aragon AA, Fitschen PJ. Evidence-based recommendations for natural bodybuilding contest preparation: nutrition and supplementation. J Int Soc Sports Nutr 2014;11:20.',
  },
};
Object.assign(SRC, {
  ifct: { short: 'IFCT 2017', full: 'Longvah T, Ananthan R, Bhaskarachary K, Venkaiah K. Indian Food Composition Tables 2017. ICMR-National Institute of Nutrition, Hyderabad. Values via the open dataset @ifct2017/compositions, checked against the printed tables.' },
  usda: { short: 'USDA', full: 'USDA FoodData Central: SR Legacy (April 2018) and FNDDS survey foods (October 2024). Secondary source, used for foods IFCT does not list, for household portion weights, and for vitamin B12 in milk, paneer and eggs (IFCT does not report B12).' },
  indb: { short: 'INDB 2024', full: 'Vijayakumar A, Dubasi HB, Awasthi A, Jaacks LM. Development of an Indian Food Composition Database. Curr Dev Nutr 2024. Source of the dish recipes and servings; this app recomputes their nutrients from the foods above.' },
  rda: { short: 'ICMR-NIN RDA 2020', full: 'ICMR-NIN. Nutrient Requirements for Indians: Recommended Dietary Allowances and Estimated Average Requirements, 2020. Men: calcium 1000 mg, iron 19 mg, zinc 17 mg, vitamin B12 2.2 µg a day. Fibre: about 30 g per 2,000 kcal.' },
  dgi: { short: 'ICMR-NIN Dietary Guidelines 2024', full: 'ICMR-NIN. Dietary Guidelines for Indians, 2024. Added sugar below 5% of daily energy for adults.' },
  who: { short: 'WHO', full: 'World Health Organization. Sodium reduction fact sheet. Adults: less than 2,000 mg sodium a day (just under a teaspoon of salt).' },
  amdr: { short: 'IOM 2005', full: 'Institute of Medicine. Dietary Reference Intakes for Energy, Carbohydrate, Fiber, Fat, Fatty Acids, Cholesterol, Protein, and Amino Acids, 2005. Fat: 20–35% of energy for adults.' },
  efsa: { short: 'EFSA 2010', full: 'EFSA Panel on Dietetic Products, Nutrition and Allergies. Scientific Opinion on Dietary Reference Values for water. EFSA Journal 2010;8(3):1459. Men: 2.5 L a day of total water, food moisture included.' },
  hall: { short: 'Hall 2008', full: 'Hall KD. What is the required energy deficit per unit weight loss? Int J Obes 2008;32(3):573–576. The usual 32.2 MJ (about 7,700 kcal) per kg is a rule of thumb: it fits people with more body fat and overstates the deficit needed by leaner people.' },
});
