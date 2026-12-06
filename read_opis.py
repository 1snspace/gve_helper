import openpyxl, sys, os, json
p = sys.argv[1] if len(sys.argv) > 1 else None
if not p or not os.path.exists(p):
    print("Укажи путь к файлу описи, например: python3 read_opis.py opisi/Описи\\ 30.11.2026\\ -\\ расчётный\\ вес.xlsx")
    sys.exit(1)
wb = openpyxl.load_workbook(p, data_only=True)
for ws in wb.worksheets:
    print(f"=== Лист: {ws.title} (строк: {ws.max_row}, колонок: {ws.max_column})")
    for i, row in enumerate(ws.iter_rows(min_row=1, max_row=min(ws.max_row, 15), values_only=True), 1):
        print(i, row)
