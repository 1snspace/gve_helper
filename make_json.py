import openpyxl, sys, os, json
p = sys.argv[1] if len(sys.argv) > 1 else None
if not p or not os.path.exists(p):
    print("Укажи путь к файлу описи")
    sys.exit(1)
wb = openpyxl.load_workbook(p, data_only=True)
animals = []
for ws in wb.worksheets:
    if not ws.title.lower().startswith("отбор"):
        continue
    for row in ws.iter_rows(min_row=12, values_only=True):
        # колонки: 0=№, 1=вид, 2=бирка, 3=внутр1, 4=внутр2, 5=пол, 6=возраст, 7=вес
        num, vid, birka, v1, v2, pol, vozr, ves = row[0], row[1], row[2], row[3], row[4], row[5], row[6], row[7]
        if not vid or str(vid).strip().lower() != "сев. олень":
            continue
        ident = str(birka).strip() if birka else (str(v2).strip() if v2 else None)
        if not ident:
            continue
        animals.append({"num": num, "ident": ident, "pol": pol, "vozr": str(vozr).strip() if vozr else "", "ves": ves})
print(f"Всего животных: {len(animals)}")
with open("animals.json", "w", encoding="utf-8") as f:
    json.dump(animals, f, ensure_ascii=False, indent=2)
print("Сохранено в animals.json")
