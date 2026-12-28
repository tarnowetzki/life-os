"""Makes src/modules/diet/plain-foods.json from the USDA's "SR Legacy" list, which is in the public domain.

usage: python scripts/plain-foods.py <folder with the CSV files>
Download: https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip
Everyday names come from everyday-foods.txt and are first in the list, with the same values.
Each food: [id, name, kcal, protein, carbs, fat, [[portion, grams], ...]], all for 100 g.
"""
import csv
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

folder = Path(sys.argv[1])
rows = lambda name: csv.DictReader(open(folder / name, encoding="utf-8"))

# Baby food, fast food, regional and restaurant food, and lab samples.
SKIP = {"3", "21", "24", "25", "26", "27"}
WANTED = {"1008": 0, "1003": 1, "1005": 2, "1004": 3}

name_of = lambda text: text.replace(" (Includes foods for USDA's Food Distribution Program)", "")
foods = {r["fdc_id"]: name_of(r["description"]) for r in rows("food.csv") if r["food_category_id"] not in SKIP}
# Brand names are in capitals. Those products are American and often gone by now.
foods = {k: v for k, v in foods.items() if not re.search(r"\b[A-Z]{4,}\b", v)}

values = defaultdict(dict)
for r in rows("food_nutrient.csv"):
    if r["fdc_id"] in foods and r["nutrient_id"] in WANTED:
        values[r["fdc_id"]][WANTED[r["nutrient_id"]]] = float(r["amount"])

portions = defaultdict(list)
for r in sorted(rows("food_portion.csv"), key=lambda r: int(r["seq_num"] or 0)):
    name = re.sub(r"\s*\(.*?\)|,? *approx.*$", "", r["modifier"]).strip()
    if r["fdc_id"] not in foods or not name or re.match(r"(fl )?oz|lb|cubic inch|serving|unit", name):
        continue
    amount = float(r["amount"] or 0) or 1
    grams = round(float(r["gram_weight"]) / amount, 1)
    if grams > 0 and len(name) <= 24:
        portions[r["fdc_id"]].append([name, int(grams) if grams == int(grams) else grams])

# The everyday sizes first.
first = lambda p: sorted(p, key=lambda x: 0 if x[0].startswith("medium") else 1 if x[0].startswith(("large", "slice")) else 2)[:4]
short = lambda n: int(n) if n == int(n) else round(n, 1)
out = []
for k, name in foods.items():
    v = values[k]
    if len(v) == 4:
        out.append([int(k), name, round(v[0]), *(short(round(v[i], 1)) for i in (1, 2, 3)), first(portions[k])])
out.sort(key=lambda f: f[1])
by_name = {f[1]: f for f in reversed(out)}
everyday = []
for line in (Path(__file__).parent / "everyday-foods.txt").read_text(encoding="utf-8").splitlines():
    name, original = line.split(" = ")
    if original not in by_name:
        sys.exit(f"Not in the list: {original}")
    everyday.append([by_name[original][0], name, *by_name[original][2:], 1])
used = {f[0] for f in everyday}
out = everyday + [f for f in out if f[0] not in used]
target = Path(__file__).parent.parent / "src/modules/diet/plain-foods.json"
target.parent.mkdir(parents=True, exist_ok=True)
target.write_text("[\n" + ",\n".join(json.dumps(f, ensure_ascii=False, separators=(",", ":")) for f in out) + "\n]\n", encoding="utf-8", newline="\n")
print(len(out), "foods,", target.stat().st_size, "bytes")
