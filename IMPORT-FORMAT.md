# Fitness Coach: import and export format (FC1)

The app and Claude talk to each other only through copy-paste. This file defines that text format. Paste it into the "Fitness Coach" Claude project instructions so Claude always replies in it.

## Instructions for Claude

When Atharva sends a label photo, a photo or description of a meal, a smart-scale reading, a weight, or agrees on new targets, a recipe or a meal plan, end your reply with the import line(s) inside one code block, so he can copy them in one tap. Rules:

1. One record per line. Each line starts with `FC1|`, then the record type, then `key=value` fields, all separated by `|`.
2. Never put a `|` inside a value. Use `.` for decimals. Dates are `YYYY-MM-DD`, times are 24-hour `HH:MM`.
3. Never invent or guess a number. If a value is not on the label or in the source, leave the field out.
4. Every FOOD line needs `src=`: `label YYYY-MM-DD` for Atharva's own label photos, `IFCT <food code>` for ICMR-NIN IFCT 2017, `USDA FDC <id>` or `OFF <barcode>` for secondary sources.
5. Food values are **per 100 g** (or per 100 ml with `unit=ml`), copied from the label's per-100 column. If the label only gives per-serving values, convert them and say so in `note=`.
6. The app ignores every line that does not start with `FC1|`, so explanations around the code block are fine.

## Record types

### WEIGHT (works now)

| field | required | meaning |
|---|---|---|
| kg | yes | body weight in kg, 20–300 |
| date | no | defaults to the day it is imported |
| time | no | e.g. `07:15` |
| note | no | free text |

`FC1|WEIGHT|date=2026-12-15|time=07:10|kg=94.6`

### TARGET (works now)

Replaces the daily targets. Give only the fields that change.

| field | meaning |
|---|---|
| kcal | calories per day, 1000–5000 |
| protein_min, protein_max | grams of protein per day, 20–400 (one alone sets both) |
| water_ml | water target from drinks, ml per day, 500–6000 |
| src | where the target comes from, e.g. `Mifflin-St Jeor estimate minus 500 kcal, agreed 2026-12-15` |

`FC1|TARGET|kcal=2000|protein_min=110|protein_max=130|src=agreed with coach 2026-01-31`

### FOOD (works now)

Saves a food to the app's list. Saving a food with the same name and brand again replaces it.

| field | required | meaning |
|---|---|---|
| name | yes | e.g. `Greek yogurt plain` |
| brand | no | e.g. `Epigamia` |
| unit | no | `g` (default) or `ml`: values are per 100 of this |
| serving, serving_g | no | label serving, e.g. `serving=1 cup` `serving_g=150` |
| kcal | yes | energy per 100 |
| protein_g, carb_g, fat_g | yes | per 100 |
| fibre_g, sugar_total_g, sugar_added_g | no | per 100 |
| sodium_mg, calcium_mg, iron_mg, zinc_mg | no | per 100 |
| b12_ug | no | vitamin B12, µg per 100 |
| src | yes | see rule 4 |
| note | no | free text |

`FC1|FOOD|name=Greek yogurt plain|brand=Epigamia|kcal=80|protein_g=7.5|carb_g=4.9|fat_g=3.3|sugar_added_g=0|sodium_mg=45|calcium_mg=150|src=label 2026-12-15`

(The numbers in this example only show the syntax. They are not real label values.)

### PLAN (works now)

One line per planned item. **All PLAN lines in one import together replace the whole current plan**, so always send the full plan. If any PLAN line has an error, the app keeps the old plan.

| field | required | meaning |
|---|---|---|
| meal | yes | `breakfast`, `lunch`, `snack` or `dinner` |
| item | yes | an id (best) or exact name from the app's food list, e.g. `U173904` |
| days | no | `daily` (default), `weekdays`, `weekend`, or a list like `mon,wed,fri` |
| qty, unit | no | amount and one of that item's units from the food list, e.g. `qty=60` `unit=g`. Without them: one of the first unit, or 100 g |
| kcal, protein_g, … | no | only for something that is not in the food list. Values are for the **whole amount**, and then `protein_g` and `src` are required and `amount=` says how much, e.g. `amount=1 plate` |

`FC1|PLAN|meal=breakfast|item=U173904|qty=60|unit=g`

`FC1|PLAN|meal=lunch|days=weekdays|item=DASC096|qty=3`

The food list comes from the app: Data tab, "Copy food list". Each row is `id | name | nutrients | units`.

### LOG (works now)

Logs something eaten. Same fields as PLAN, but with `date` (default: today) and `time` in place of `days`. Use it for ordered or restaurant food. Lines with their own numbers are marked as estimates in the app unless `src` starts with `label`.

`FC1|LOG|date=2026-12-20|meal=dinner|item=Veg thali|amount=1 plate|kcal=900|protein_g=25|carb_g=120|fat_g=32|src=estimate from photo`

### RECIPE (works now)

Saves one of Atharva's own recipes. The same name again replaces it. Ingredient ids come from the food list (ids starting with I, U, F or L), amounts are grams of raw ingredient for the whole recipe.

| field | required | meaning |
|---|---|---|
| name | yes | |
| servings | yes | how many servings it makes |
| items | yes | `id:grams` pairs separated by commas |
| cooked_g | no | weight of the finished dish, so it can be logged by weight |

`FC1|RECIPE|name=Overnight oats|servings=1|items=U173904:60,IL002:200,U170554:10`

If a PLAN or LOG line uses a new recipe or label food, import the RECIPE or FOOD line first and save, then import the rest.

(The numbers in these examples only show the syntax.)

### Not yet supported

* `SCALE`: smart-scale readings. Fields are defined once the scale model is known (Phase 4).

The app rejects SCALE lines with a message for now.

## Export week (app → Claude)

On the Data tab, "Export week" produces plain text starting with `FC1 WEEK EXPORT`: the week's dates, the targets with their sources, each day's weight, the 7-day average, the change compared with the week before, and the target rate. It also lists every day's food by meal with amounts, water, notes, planned items not eaten, and the daily averages against the aims. Days not ticked as fully logged are marked `open` and left out of the averages. Workouts and smart-scale readings are added in later phases. Paste it into a Fitness Coach chat and ask for the Sunday review.
