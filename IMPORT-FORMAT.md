# Fitness Coach: import and export format (FC1)

The app and Claude talk to each other only through copy-paste. This file defines that text format. Paste it into the "Fitness Coach" Claude project instructions so Claude always replies in it.

## Instructions for Claude

When Atharva sends a label photo, a smart-scale reading, a weight, or agrees on new targets, end your reply with the import line(s) inside one code block, so he can copy them in one tap. Rules:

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
| src | where the target comes from, e.g. `Mifflin-St Jeor estimate minus 500 kcal, agreed 2026-12-15` |

`FC1|TARGET|kcal=2300|protein_min=95|protein_max=100|src=agreed with coach 2026-12-15`

### FOOD (saved now; used for logging from Phase 2)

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

### Not yet supported

* `SCALE`: smart-scale readings. Fields are defined once the scale model is known (Phase 4).
* `PLAN`: meal-plan items (Phase 2).

The app rejects these lines with a message for now.

## Export week (app → Claude)

On the Data tab, "Export week" produces plain text starting with `FC1 WEEK EXPORT`: the week's dates, the targets with their sources, each day's weight, the 7-day average, the change compared with the week before, and the target rate. As each phase lands, food, water, workouts and smart-scale readings are added to it. Paste it into a Fitness Coach chat and ask for the Sunday review.
