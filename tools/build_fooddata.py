"""Builds js/fooddata.js from the published sources.
Run: python -I tools/build_fooddata.py <sources folder> [-v]

The sources folder holds (downloaded once, not kept in this repo):
  ifct/index.csv    IFCT 2017 values, npm @ifct2017/compositions 2.0.9 (checked against the ICMR-NIN book PDF)
  usda/sr.zip       USDA FoodData Central, SR Legacy (2018-04), CSV
  fndds/s.zip       USDA FoodData Central, FNDDS survey foods (2024-10-31), CSV
  indb/*.csv        Indian Nutrient Databank (Vijayakumar et al. 2024): INDB, recipes, recipes_servingsize, saved as csv
"""
import collections
import csv
import io
import json
import os
import re
import sys
import zipfile

S = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'js', 'fooddata.js')
KEYS = ['kcal', 'protein_g', 'carb_g', 'fat_g', 'fibre_g', 'sugar_added_g', 'sodium_mg', 'calcium_mg', 'iron_mg', 'zinc_mg', 'b12_ug']


def num(x):
    return float(x) if x not in ('', 'NA', None) else None


def rnd(v):
    if v is None:
        return None
    return int(round(v)) if abs(v) >= 100 else round(v, 1 if abs(v) >= 10 else 2)


# ---------- USDA ----------
NUT = {'1008': 'kcal', '1003': 'protein_g', '1005': 'carb_g', '1004': 'fat_g', '1079': 'fibre_g', '1093': 'sodium_mg',
       '1087': 'calcium_mg', '1089': 'iron_mg', '1095': 'zinc_mg', '1178': 'b12_ug',
       # the FNDDS file uses the legacy nutrient numbers
       '208': 'kcal', '203': 'protein_g', '205': 'carb_g', '204': 'fat_g', '291': 'fibre_g', '307': 'sodium_mg',
       '301': 'calcium_mg', '303': 'iron_mg', '309': 'zinc_mg', '418': 'b12_ug'}


def usda(path):
    z = zipfile.ZipFile(path)
    n = {x.split('/')[-1]: x for x in z.namelist()}

    def rd(f):
        return csv.DictReader(io.TextIOWrapper(z.open(n[f]), encoding='utf-8'))
    out = {r['fdc_id']: {'desc': r['description'], 'v': {}, 'por': []} for r in rd('food.csv')}
    for r in rd('food_nutrient.csv'):
        k = NUT.get(r['nutrient_id'])
        if k and r['fdc_id'] in out:
            out[r['fdc_id']]['v'][k] = num(r['amount'])
    for r in rd('food_portion.csv'):
        if r['fdc_id'] in out and num(r['gram_weight']):
            out[r['fdc_id']]['por'].append((num(r['amount']) or 1, (r['portion_description'] or r['modifier']).strip(), num(r['gram_weight'])))
    return out


SR = usda(f'{S}/usda/sr.zip')
FN = usda(f'{S}/fndds/s.zip')
foods = {}


def add(fid, name, alias, v, por):
    foods[fid] = {'name': name, 'alias': alias, 'v': [rnd(v.get(k)) for k in KEYS], 'raw': v, 'por': por}


def portions(src, words):
    out = []
    for w in words:
        for a, d, g in src['por']:
            if d.startswith(w):
                d = re.sub(r'\s*\(.*', '', d).replace('Potato ', '').replace(' whole', '').strip().lower()
                out.append([f'{a:g} {d}', rnd(g)])
                break
    return out


# ---------- IFCT 2017 ----------
# code: (display name or '', search words)
I_INFO = {
    'A003': ('', 'pearl millet'), 'A005': ('', 'sorghum'), 'A010': ('', 'nachni finger millet'),
    'A011': ('Rice flakes (poha), dry', 'chivda flattened rice aval'), 'A012': ('', 'murmura kurmura'),
    'A013': ('Rice, brown, raw', 'chawal'), 'A014': ('Rice, parboiled, raw', 'sela chawal'), 'A015': ('Rice, white, raw', 'chawal basmati'),
    'A018': ('Refined flour (maida)', ''), 'A019': ('Whole wheat flour (atta)', 'gehu chapati'), 'A021': ('Broken wheat (dalia)', 'daliya bulgur'),
    'A022': ('Semolina (suji)', 'sooji rava'), 'A023': ('', 'semiya seviyan'), 'A024': ('', 'semiya seviyan'),
    'B001': ('Chana dal, raw', 'bengal gram'), 'B002': ('Black chickpeas (kala chana), raw', 'bengal gram whole'), 'B003': ('Urad dal, raw', 'black gram'),
    'B004': ('Urad, whole, raw', 'sabut black gram'), 'B005': ('', 'lobia chawli'), 'B006': ('', 'lobia chawli black eyed peas'),
    'B010': ('Moong dal, raw', 'mung green gram'), 'B011': ('Moong, whole, raw', 'mung sabut green gram'), 'B012': ('', 'kulthi'),
    'B013': ('Masoor dal, raw', 'red lentil'), 'B014': ('Masoor, whole, raw', 'sabut lentil'), 'B016': ('', 'matki moth'), 'B017': ('', 'matar vatana'),
    'B018': ('', 'kidney beans rajma'), 'B019': ('', 'kidney beans rajma'), 'B020': ('Rajma, red, raw', 'kidney beans'),
    'B021': ('Toor dal, raw', 'arhar tur red gram pigeon pea'), 'B022': ('Toor, whole, raw', 'arhar red gram'),
    'C002': ('', 'chaulai'), 'C015': ('', 'patta gobi'), 'C019': ('', 'moringa'), 'C020': ('Fenugreek leaves (methi)', ''), 'C026': ('', 'sarson'),
    'C033': ('Spinach (palak)', ''), 'D004': ('', 'karela'), 'D005': ('', 'karela'), 'D007': ('', 'lauki ghiya dudhi'), 'D008': ('', 'lauki ghiya dudhi'),
    'D031': ('Brinjal (baingan)', 'eggplant aubergine'), 'D033': ('', 'shimla mirch bell pepper'), 'D034': ('', 'bell pepper'), 'D035': ('', 'bell pepper'),
    'D036': ('Cauliflower (gobi)', 'phool gobhi'), 'D043': ('Cucumber', 'kheera kakdi'), 'D050': ('', 'green beans'), 'D056': ('Okra (bhindi)', 'ladies finger'),
    'D058': ('', 'spring onion hara pyaaz'), 'D060': ('', 'pointed gourd'), 'D061': ('Green peas, fresh', 'matar'), 'D063': ('', 'raw banana kaccha kela'),
    'D066': ('', 'kaddu'), 'D068': ('', 'turai tori'), 'D075': ('Tomato', 'tamatar'), 'D076': ('', 'tamatar'),
    'E001': ('Apple', 'seb'), 'E012': ('Banana', 'kela'), 'E017': ('', 'khajur'), 'E019': ('Dates', 'khajur'), 'E020': ('', 'anjeer'), 'E021': ('', 'amla gooseberry'),
    'E026': ('Grapes, green, seedless', 'angoor'), 'E028': ('', 'amrud'), 'E029': ('', 'amrud'), 'E033': ('Lemon juice', 'nimbu'), 'E034': ('', 'mosambi'),
    'E036': ('', 'aam'), 'E039': ('', 'aam'), 'E045': ('', 'kharbuja'), 'E047': ('Orange', 'santra'), 'E049': ('Papaya', 'papita'), 'E053': ('', 'ananas'),
    'E055': ('Pomegranate', 'anar'), 'E057': ('', 'kishmish'), 'E058': ('Raisins', 'kishmish'), 'E060': ('', 'chikoo'), 'E065': ('Watermelon', 'tarbooz'),
    'F001': ('', 'chukandar'), 'F002': ('Carrot', 'gajar'), 'F003': ('', 'gajar'), 'F004': ('', 'arbi'), 'F006': ('Potato, raw', 'aloo'), 'F007': ('', 'aloo'),
    'F010': ('Radish', 'mooli'), 'F013': ('Sweet potato', 'shakarkandi'), 'F014': ('', 'shakarkandi'), 'F017': ('', 'suran jimikand'),
    'G008': ('Green chilli', 'hari mirch'), 'G009': ('', 'dhaniya cilantro'), 'G010': ('', 'kadi patta'), 'G011': ('Garlic', 'lahsun'), 'G012': ('', 'lahsun'),
    'G014': ('Ginger', 'adrak'), 'G016': ('', 'pudina'), 'G017': ('Onion', 'pyaaz pyaz kanda'), 'G018': ('', 'pyaaz shallot'), 'G019': ('', 'hing'), 'G020': ('', 'elaichi'),
    'G022': ('Red chilli, dry or powder', 'lal mirch'), 'G024': ('', 'dhaniya powder'), 'G025': ('', 'jeera'), 'G026': ('', 'methi dana'), 'G029': ('', 'ajwain carom'),
    'G031': ('', 'kali mirch'), 'G033': ('', 'haldi'), 'H001': ('Almonds', 'badam'), 'H005': ('Cashews', 'kaju'), 'H006': ('Coconut, dry', 'nariyal kernel'),
    'H007': ('Coconut, fresh', 'nariyal kernel'), 'H009': ('Sesame seeds, black', 'til gingelly'), 'H010': ('Sesame seeds, brown', 'til gingelly'),
    'H011': ('Sesame seeds, white', 'til gingelly'), 'H012': ('Peanuts', 'groundnut moongfali'), 'H013': ('', 'rai sarson'), 'H014': ('Flaxseed', 'linseed alsi'),
    'H018': ('Pistachios', 'pista'), 'H021': ('Walnuts', 'akhrot'), 'I001': ('Jaggery (gur)', 'gud'), 'J001': ('', 'khumb'),
    'L001': ('Milk, whole, buffalo', 'doodh'), 'L002': ('Milk, whole, cow', 'doodh'), 'L004': ('', 'mawa khoya'),
    # The USDA eggs below are the default, so these carry a suffix.
    'M001': ('Egg, raw (Indian values)', 'anda whole'), 'M002': ('Egg white, raw (Indian values)', 'anda'), 'M003': ('Egg yolk, raw (Indian values)', 'anda'), 'M004': ('Egg, boiled (Indian values)', 'anda whole'),
    'M005': ('Egg white, boiled', 'anda'), 'M006': ('Egg yolk, boiled', 'anda'), 'M007': ('Egg omelette, plain (Indian values)', 'omlet anda'),
    'T001': ('', 'nariyal tel'), 'T004': ('Sesame oil', 'til gingelly'), 'T005': ('Peanut oil', 'groundnut'), 'T006': ('', 'sarson tel'),
    'T011': ('Soybean oil', 'vegetable oil'), 'T012': ('', 'refined oil cooking oil'), 'T013': ('', 'desi clarified butter'), 'T014': ('', 'dalda'),
}
# household portions borrowed from the matching USDA SR Legacy food
OIL = ('171017', ['tsp', 'tbsp'])
I_POR = {
    'E012': ('173944', ['small (6', 'medium (7', 'large (8']), 'E001': ('171688', ['small (2', 'medium', 'large']), 'E047': ('169097', ['fruit (2']),
    'E036': ('169910', ['cup pieces', 'fruit']), 'E039': ('169910', ['cup pieces', 'fruit']), 'E049': ('169926', ['cup 1"']), 'E028': ('173044', ['fruit']),
    'E026': ('174683', ['grapes', 'cup']), 'E055': ('169134', ['cup arils']), 'E065': ('167765', ['cup, diced']), 'H001': ('170567', ['almond', 'oz']),
    'H021': ('170187', ['oz (14']), 'H018': ('170184', ['kernel', 'oz']), 'H012': ('172430', ['oz', 'cup']), 'H005': ('170162', ['oz']), 'E058': ('168165', ['raisins', 'cup (not']),
    'E019': ('171726', ['date']), 'T001': OIL, 'T004': OIL, 'T005': OIL, 'T006': OIL, 'T008': OIL, 'T011': OIL, 'T012': OIL, 'T013': ('173412', ['tbsp']),
    'L002': ('171265', ['cup']), 'L001': ('171280', ['cup']), 'M001': ('171287', ['large']), 'M004': ('173424', ['large']),
    'G017': ('170000', ['medium (2', 'cup, chopped']), 'D075': ('170457', ['medium whole', 'cup, chopped']), 'F006': ('170026', ['Potato small', 'Potato medium']),
    'F002': ('170393', ['medium', 'cup grated']), 'D043': ('168409', ['cup slices', 'cucumber']), 'D033': ('170427', ['medium']), 'C033': ('168462', ['cup']),
    'J001': ('169251', ['medium', 'cup, pieces']), 'E007': ('171705', ['avocado']),
}
# IFCT does not report B12. Animal foods take it from USDA; plant foods contain none naturally.
b12 = lambda i: SR[i]['v'].get('b12_ug')
paneer_us = next(f for f in FN.values() if f['desc'] == 'Cheese, paneer')
I_B12 = {'L002': b12('171265'), 'L001': b12('171280'), 'L003': paneer_us['v'].get('b12_ug'), 'M001': b12('171287'), 'M002': b12('172183'),
         'M003': b12('172184'), 'M004': b12('173424'), 'M007': b12('172185')}
SKIP = {'H002', 'H003', 'H004', 'K001', 'C010', 'C011'} | {f'M{i:03d}' for i in range(8, 16)}

rows = list(csv.reader(open(f'{S}/ifct/index.csv', encoding='utf-8')))
ix = {h.split('; ')[1]: i for i, h in enumerate(rows[0])}
for q in rows[1:]:
    c = q[0]
    if c[0] not in 'ABCDEFGHIJKLMT' or c in SKIP:
        continue
    g = lambda k: num(q[ix[k]]) or 0.0
    v = {'kcal': g('enerc') / 4.184, 'protein_g': g('protcnt'), 'carb_g': g('choavldf'), 'fat_g': min(100, g('fatce')), 'fibre_g': g('fibtg'),
         'sugar_added_g': 0.0, 'sodium_mg': g('na') * 1000, 'calcium_mg': g('ca') * 1000, 'iron_mg': g('fe') * 1000, 'zinc_mg': g('zn') * 1000,
         'b12_ug': I_B12.get(c) if c[0] in 'LM' else 0.0}
    if c == 'L003':  # the open dataset has a typo here; these are the printed book's values
        v.update(kcal=1278 / 4.184, fat_g=24.78, carb_g=2.41)
    if c[0] == 'T':  # the table gives fat only for oils; IFCT's own energy factor for fat is 37 kJ/g
        v['kcal'] = v['fat_g'] * 37 / 4.184
    if c == 'I001':
        v['sugar_added_g'] = g('fsugar')
    name, alias = I_INFO.get(c, ('', ''))
    add('I' + c, name or q[1], alias, v, portions(SR[I_POR[c][0]], I_POR[c][1]) if c in I_POR else [])

# ---------- USDA SR Legacy: foods IFCT does not have ----------
U_INFO = {
    '171287': ('Egg, raw', 'anda whole', ['large', 'medium', 'extra large', 'jumbo']), '173424': ('Egg, boiled', 'anda whole hard-boiled', ['large']),
    '173423': ('Egg, fried', 'anda sunny side', ['large']), '172187': ('Egg, scrambled', 'anda bhurji', ['large', 'cup']), '172186': ('Egg, poached', 'anda', ['large']),
    '172185': ('Egg omelette, plain', 'omlet omelet anda', ['large']), '172183': ('Egg white, raw', 'anda liquid', ['large', 'cup']), '172184': ('Egg yolk, raw', 'anda', ['large']),
    '171284': ('Curd / yogurt, plain, whole milk', 'dahi yoghurt', ['cup (8']), '170886': ('Yogurt, plain, low fat', 'dahi curd', ['cup (8']),
    '170887': ('Yogurt, plain, fat free', 'dahi curd skim', ['cup (8']), '171304': ('Greek yogurt, plain, whole milk', 'hung curd', []),
    '170903': ('Greek yogurt, plain, low fat', 'hung curd', []), '170894': ('Greek yogurt, plain, fat free', 'nonfat', ['container']),
    '173904': ('Oats, rolled or quick, dry', 'overnight oats oatmeal', ['cup']), '169655': ('Sugar, white', 'cheeni shakkar', ['tsp']),
    '169640': ('Honey', 'shahad', ['tbsp']), '169661': ('Maple syrup', '', ['tbsp']), '173468': ('Salt', 'namak', ['tsp']),
    '171265': ('Milk, whole (US)', 'doodh', ['cup']), '171267': ('Milk, 2%', 'doodh reduced fat', ['cup']), '170872': ('Milk, 1%', 'doodh low fat', ['cup']),
    '171269': ('Milk, skim', 'doodh fat free nonfat', ['cup']), '173410': ('Butter, salted', 'makhan', ['tbsp']), '173430': ('Butter, unsalted', 'makhan', ['tbsp']),
    '173414': ('Cheddar cheese', '', ['slice']), '170845': ('Mozzarella, whole milk', '', []), '172182': ('Cottage cheese, 2%', '', ['cup']),
    '170853': ('Cheese slice, processed', 'amul cheese american', ['slice']), '169098': ('Orange juice, fresh', '', ['cup']), '173420': ('Feta', '', ['cup']), '173418': ('Cream cheese', '', ['tbsp']), '171247': ('Parmesan, grated', '', ['tbsp']),
    '170857': ('Cream, light', 'malai', ['tbsp']), '170859': ('Cream, heavy', 'malai whipping', ['tbsp']), '171275': ('Condensed milk, sweetened', 'milkmaid', ['fl oz']),
    '172688': ('Bread, whole wheat', 'brown bread toast', ['slice']), '174924': ('Bread, white', 'toast', ['slice']), '168013': ('Bread, multigrain', 'toast', ['slice']),
    '174081': ('Tortilla, whole wheat', 'wrap', ['tortilla']), '172475': ('Tofu, firm', '', []), '172476': ('Tofu, regular', '', []),
    '170554': ('Chia seeds', '', ['oz']), '172470': ('Peanut butter, unsalted', '', ['tbsp']), '174288': ('Gram flour (besan)', 'chickpea flour', ['cup']),
    '173756': ('Chickpeas (kabuli chana), dry', 'chole safed garbanzo', ['cup']), '173757': ('Chickpeas, boiled', 'chole kabuli chana garbanzo', ['cup']),
    '173801': ('Chickpeas, canned, rinsed', 'chole kabuli chana garbanzo', ['cup']), '175194': ('Kidney beans, boiled', 'rajma', ['cup']),
    '175243': ('Kidney beans, canned, rinsed', 'rajma', ['cup']), '172421': ('Lentils, boiled, plain', 'dal masoor', ['cup']),
    '169757': ('Rice, white, cooked', 'chawal bhaat steamed', ['cup']), '169704': ('Rice, brown, cooked', 'chawal', ['cup']), '168917': ('Quinoa, cooked', '', ['cup']),
    '168927': ('Pasta, dry', 'spaghetti macaroni', ['oz']), '168928': ('Pasta, cooked', 'spaghetti macaroni', ['cup penne', 'cup spaghetti packed']),
    '169698': ('Cornflour (cornstarch)', '', ['cup']), '169714': ('Rice flour', '', ['cup']), '173180': ('Whey protein powder, generic', 'shake', ['cup']),
    '172446': ('Soy milk, unfortified', '', ['cup']), '171890': ('Coffee, black', '', ['cup']), '173227': ('Tea, black, no milk', 'chai', ['cup']),
    '169593': ('Cocoa powder, unsweetened', '', ['tbsp']), '170273': ('Dark chocolate, 70–85%', '', ['oz']), '171711': ('Blueberries', '', ['cup']),
    '167762': ('Strawberries', '', ['cup, halves', 'medium']), '168153': ('Kiwi', '', ['fruit']), '168556': ('Tomato ketchup', 'sauce', ['tbsp']),
    '171009': ('Mayonnaise', '', ['tbsp']), '174277': ('Soy sauce', '', ['tbsp']), '169641': ('Jam', '', ['tbsp']), '171413': ('Olive oil', '', ['tsp', 'tablespoon']),
    '172336': ('Canola oil', 'vegetable oil', ['tsp', 'tbsp']), '170379': ('Broccoli, raw', '', ['cup chopped']), '169247': ('Lettuce, romaine', 'salad', ['cup']),
    '169999': ('Sweet corn, boiled', 'makai bhutta', ['cup', 'ear medium']), '170438': ('Potato, boiled', 'aloo', ['potato', 'cup']),
    '168411': ('Edamame, cooked', '', ['cup']), '170173': ('Coconut milk, canned', '', ['cup']), '170460': ('Tomato puree', '', ['cup']),
    '167959': ('Popcorn, air-popped', '', ['cup']), '171646': ('Granola, homemade', 'muesli', ['cup']), '174289': ('Hummus', '', ['tbsp']),
}
U_UNKNOWN_SUGAR = {'172688', '174924', '168013', '174081', '170273', '168556', '171009', '171646', '171275', '169641', '173180', '172446', '174277', '174289', '172470'}
U_SUGAR = {'169655': 99.8, '169640': 82.12, '169661': 60.46}
for i, (name, alias, pw) in U_INFO.items():
    f = SR.get(i)
    if not f:
        print('MISSING in SR Legacy:', i, name)
        continue
    v = dict(f['v'])
    v['sugar_added_g'] = U_SUGAR.get(i, None if i in U_UNKNOWN_SUGAR else 0.0)
    p = portions(f, pw)
    if len(p) < len(pw):
        print('portion?', name, [x[1] for x in f['por']][:6])
    print('  check', name, '=', f['desc'][:70]) if '-v' in sys.argv else None
    add('U' + i, name, alias, v, p)

# ---------- USDA FNDDS: restaurant and ready-made foods ----------
F_INFO = {
    'Samosa': ('', ''), 'Pakora': ('', 'bhajiya pakoda'), 'Bread, naan': ('Naan', ''), 'Bread, puri': ('Puri', 'poori'), 'Bread, paratha': ('Paratha', ''),
    'Bread, chappatti or roti': ('Roti, restaurant or packaged', 'chapati'), 'Idli': ('', ''), 'Dosa, plain': ('', ''), 'Dosa, with filling': ('', 'masala dosa'),
    'Biryani with vegetables': ('', 'veg biriyani'), 'Palak Paneer': ('Palak paneer', 'saag'), 'Vegetable curry': ('', 'sabzi'), 'Vegetable curry with rice': ('', 'sabzi'),
    'Dal': ('Dal, ready-made', 'daal'), 'Lentil curry': ('', 'dal'), 'Lentil curry with rice': ('', 'dal chawal'), 'Chutney': ('', ''), 'Curry sauce': ('', 'gravy'),
    'Barfi or Burfi, Indian dessert': ('Barfi', 'burfi mithai'), 'Firni, Indian pudding': ('Phirni', 'kheer firni'),
    'Pizza, cheese, from restaurant or fast food, medium crust': ('Pizza, cheese, medium crust', ''), 'Pizza, cheese, from restaurant or fast food, thin crust': ('Pizza, cheese, thin crust', ''),
    'Pizza, cheese, with vegetables, from restaurant or fast food, medium crust': ('Pizza, veg, medium crust', ''), 'Potato, french fries, fast food': ('French fries, fast food', 'chips'),
    'Potato, french fries, restaurant': ('French fries, restaurant', 'chips'), 'Veggie burger, on bun': ('', ''), 'Veggie burger, on bun, with cheese': ('', ''),
    'Falafel sandwich': ('', 'pita'), 'Falafel': ('', ''), 'Burrito, with beans, cheese': ('', ''), 'Burrito, with beans and rice, cheese': ('', ''),
    'Burrito bowl, with beans': ('', ''), 'Quesadilla, with vegetables': ('', ''), 'Quesadilla, cheese only': ('', ''), 'Taco, corn tortilla, with beans, cheese': ('', ''),
    'Lo mein, meatless': ('Noodles, veg (lo mein)', 'hakka chow mein'), 'Pad Thai, meatless': ('', 'noodles'), 'Egg roll, meatless': ('Spring roll, veg', 'egg roll'),
    'Macaroni or noodles with cheese': ('Mac and cheese', 'macaroni'), 'Garlic bread, from fast food / restaurant': ('Garlic bread', ''),
    'Grilled cheese sandwich, cheddar cheese, on wheat bread': ('Grilled cheese sandwich', 'toast'), 'Vegetable sandwich on wheat, with cheese': ('', ''),
    'Vegetable sandwich wrap': ('', ''), 'Bagel': ('', ''), 'Doughnut, NFS': ('Doughnut', 'donut'), 'Ice cream, vanilla': ('', ''), 'Coffee, Latte': ('', ''),
    'Coffee, Cappuccino': ('', ''), 'Beer': ('', ''), 'Wine, red': ('', ''), 'Textured vegetable protein, dry': ('Soya chunks, dry', 'soy nutrela'),
    'Nutritional powder mix (EAS Whey Protein Powder)': ('Whey protein powder (EAS)', 'shake'), 
    'Potato chips, plain': ('', 'crisps'), 'Cookie, chocolate chip': ('', 'biscuit'), 'Soft drink, cola': ('Cola', 'coke pepsi'), 'Soft drink, cola, diet': ('Diet cola', 'coke zero'),
    'Egg sandwich on bagel': ('', ''), 'Nutrition bar (Clif Bar)': ('', ''), 'Cereal or granola bar (KIND Fruit and Nut Bar)': ('KIND fruit and nut bar', ''),
    'Orange juice, 100%, NFS': ('Orange juice', ''), 'Pancakes, plain': ('', ''), 
}
by = {f['desc']: (i, f) for i, f in FN.items()}
for d, (name, alias) in F_INFO.items():
    if d not in by or by[d][1]['v'].get('kcal') is None:
        print('MISSING in FNDDS:', d, [x for x in by if d.split(',')[0].lower() in x.lower()][:12])
        continue
    i, f = by[d]
    por = [[t.lower().replace(', nfs', ''), rnd(g)] for a, t, g in f['por'] if t and not re.search('not specified|guideline|surface inch|cubic inch', t, re.I)]
    add('F' + i, name or d, alias, {**f['v'], 'sugar_added_g': None}, por[:4])

# ---------- INDB: published recipes, nutrients recomputed from the foods above ----------
MAP = {'T508': 'IT012', 'T501': 'U173430', 'T500': 'U173410', 'T506': 'IT013', 'T502': 'U171413', 'T510': 'IT006', 'T507': 'IT001', 'T509': 'IT004',
       'I502': 'U169655', 'I503': 'U169655', 'I504': 'U169655', 'I507': 'U169640', 'L520': 'U171284', 'L519': 'U170857', 'L515': 'U170857', 'L512': 'U170859',
       'U511': 'U174924', 'U501': 'U172688', 'G528': 'U173468', 'G540': 'U173468', 'G516': 'IG022', 'E520': 'IE033', 'A503': 'U169698', 'A504': 'U174288',
       'A505': 'U169714', 'A507': 'U168927', 'A508': 'U173904', 'A510': 'IA021', 'B500': 'U173756', 'B509': 'U173756', 'B506': 'U172476', 'C500': 'U170379',
       'X504': 'U170460', 'X503': 'U168556', 'X501': 'U174277', 'G547': 'ID058', 'L508': 'U171275', 'H501': 'U170173', 'L507': 'U171009', 'L500': 'U173414',
       'L503': 'U170845', 'L502': 'U172182', 'L501': 'U173418', 'D503': 'U169999', 'G513': 'IH011', 'E506': 'IE058', 'V501': 'U169593', 'L505': 'U170853', 'W504': 'U169641', 'E518': 'U169098'}
# grams per teaspoon / cup: USDA portions and INDB's own units table
TSP = {'I502': 4.2, 'I503': 4.2, 'I504': 3, 'I507': 7, 'G528': 6, 'G540': 6, 'T508': 4.5, 'T502': 4.5, 'T510': 4.5, 'T507': 4.5, 'T509': 4.5,
       'T501': 4.7, 'T500': 4.7, 'T506': 4.3, 'L520': 5.1, 'L519': 5, 'L515': 5, 'L512': 5, 'L002': 5.1}
CUP = {'A018': 120, 'A019': 130, 'A504': 92, 'A503': 128, 'A505': 120, 'A022': 167, 'A011': 55, 'A012': 30, 'A015': 160, 'A014': 160, 'A508': 81,
       'I502': 200, 'I503': 200, 'I504': 144, 'I001': 200, 'L520': 245, 'L002': 244, 'L519': 240, 'L512': 240, 'L507': 220, 'L508': 304, 'L500': 132, 'L501': 240,
       'B001': 200, 'B003': 175, 'B010': 175, 'B011': 175, 'B013': 175, 'B021': 175, 'B500': 200, 'T508': 218, 'T510': 218, 'T502': 216, 'T509': 218, 'T507': 218,
       'T506': 205, 'E033': 244, 'E520': 244, 'E036': 165, 'E064': 120, 'E057': 145, 'E506': 145, 'H005': 137, 'H007': 80, 'H501': 244, 'C020': 16, 'C028': 60,
       'U511': 160, 'V501': 86, 'X501': 255, 'X503': 272, 'X504': 250, 'D075': 180, 'D033': 149, 'E055': 174, 'E047': 180, 'H001': 143, 'H018': 123}
# INDB takes curd from the UK tables (whole-milk yogurt, 79 kcal and 5.7 g protein per 100 g). This app uses USDA curd,
# so the cross-check below compares like with like by allowing for that known difference.
UK_CURD = {'kcal': 79 - 61, 'protein_g': 5.7 - 3.47}


def read(f):
    return csv.DictReader(open(f'{S}/indb/{f}.csv', encoding='utf-8'))


rec = collections.defaultdict(list)
for r in read('recipes'):
    rec[r['recipe_code']].append(r)
siz = {r['recipe_code']: r for r in read('recipes_servingsize')}


def ingredients(code):
    """Returns ([(food id, grams)], reason it cannot be used)."""
    out, oil = [], 0
    for i in rec[code]:
        c, a, u = i['food_code'], num(i['amount']), i['unit']
        if c[:1] in 'NOPQRS' and c or c == 'K504':
            return None, 'meat, fish or gelatine'
        if c == 'K505':
            continue  # water
        spice = c[:1] == 'G'
        t = TSP.get(c, 3.3 if c == 'H013' else 2.2 if spice else None)
        g = None
        if a is not None:
            if u == 'g':
                g = a
            elif u == 'ml':
                g = a * (.92 if c[:1] == 'T' else 1)
            elif u in ('tsp', 'tbsp') and t:
                g = a * t * (3 if u == 'tbsp' else 1)
            elif u == 'sprig':
                g = a * 2
            elif u in ('C', 'tbsp', 'tsp') and c in CUP:
                g = a * CUP[c] / {'C': 1, 'tbsp': 16, 'tsp': 48}[u]
        fid = 'I' + c if 'I' + c in foods else MAP.get(c)
        if not fid:
            if c == '' or (c[:1] in 'GKV' and (g is None or g <= 6)):
                continue  # essences, raising agents, spices the tables lack: tiny amounts
            return None, 'ingredient not in list'
        if g is None:
            if spice:
                continue
            return None, 'unit not convertible'
        if c[:1] == 'T':
            oil += g
        out.append((fid, g))
    return (None, 'deep-fried (all frying oil counted)') if oil >= 100 else (out, None)


dishes, why = [], collections.Counter()
for r in read('INDB'):
    code = r['food_code']
    ings, bad = ingredients(code)
    n = (num(siz[code]['no_of_servings']) or 0) * (num(siz[code]['size_of_servings']) or 1)
    pk, pp = num(r['unit_serving_energy_kcal']), num(r['unit_serving_protein_g'])
    if not bad and not (r['servings_unit'] and pk and n):
        bad = 'no serving size'
    if not bad:
        tot = lambda k: sum((foods[f]['raw'].get(k) or 0) * g / 100 for f, g in ings) / n
        k, p = tot('kcal'), tot('protein_g')
        curd = sum(g for f, g in ings if f == 'U171284') / 100 / n
        pk, pp = pk - curd * UK_CURD['kcal'], pp - curd * UK_CURD['protein_g']
        if abs(k - pk) > max(.15 * pk, 12) or abs(p - pp) > max(.2 * pp, 1):
            bad = 'failed the cross-check'
            if '-v' in sys.argv:
                print('  XCHECK', code, r['food_name'][:40], round(k), 'vs', round(pk), 'protein', round(p, 1), 'vs', round(pp, 1), 'n', n)
    if bad:
        why[bad] += 1
        continue
    m = {}
    for f, g in ings:
        m[f] = round(m.get(f, 0) + g, 1)
    dishes.append((code, r['food_name'].strip(), r['servings_unit'], n, m, k, pk))

print('foods', len(foods), '| dishes', len(dishes), '| left out', dict(why))
err = sorted(abs(d[5] - d[6]) / d[6] for d in dishes)
print('kcal vs published: median %.1f%%, 90th percentile %.1f%%' % (100 * err[len(err) // 2], 100 * err[int(len(err) * .9)]))

J = lambda x: json.dumps(x, ensure_ascii=False, separators=(',', ':'))
js = ['// GENERATED by tools/build_fooddata.py. Do not edit by hand.',
      '// Values are per 100 g in the order of KEYS. null = the source does not report it.',
      '// Id prefix: I = IFCT 2017 (ICMR-NIN), U = USDA SR Legacy, F = USDA FNDDS, D = Indian Nutrient Databank recipe.',
      'export const KEYS = ' + J(KEYS) + ';', '// [id, name, search words, values, [[household portion, grams]]]', 'export const FOODS = [']
js += [J([fid, f['name'], f['alias'], f['v'], f['por']]) + ',' for fid, f in foods.items()]
js += ['];', '// [id, name, serving unit, servings the recipe makes, {food id: grams}]', 'export const DISHES = [']
js += [J(['D' + d[0], d[1], d[2], int(d[3]) if d[3] == int(d[3]) else d[3], d[4]]) + ',' for d in dishes]
js.append('];')
with open(OUT, 'w', encoding='utf-8', newline='\n') as fh:
    fh.write('\n'.join(js) + '\n')
print('bytes', os.path.getsize(OUT))
if '-v' in sys.argv:
    for d in dishes:
        print('DISH', d[0], d[1][:50], '|', d[2], d[3], '|', round(d[5]), 'vs', round(d[6]))
