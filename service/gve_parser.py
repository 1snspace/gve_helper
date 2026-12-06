import re
from openpyxl import load_workbook

def text(value):
    return '' if value is None else str(value).strip()

def find_date(values):
    for value in values:
        match = re.search(r'(\d{2}\.\d{2}\.\d{4})', text(value))
        if match:
            return match.group(1)
    return ''

def is_header(row):
    values = [text(v).lower() for v in row]
    return any('идент' in v for v in values) and 'пол' in values and 'возраст' in values

def owner_from_title(rows, header_index):
    for i in range(header_index - 1, max(-1, header_index - 10), -1):
        for value in rows[i]:
            value = text(value)
            if re.search(r'(КФХ|ЧОХ|СПК|ООО|ИП|ГКФХ|МУП|ТОО|АО)', value, re.I):
                return value
    return ''

def owner_from_vertical(rows, first_data_index):
    parts = []
    for i in range(first_data_index, min(len(rows), first_data_index + 4)):
        value = text(rows[i][1]) if len(rows[i]) > 1 else ''
        if value and value.lower() != 'сев. олень':
            parts.append(value)
    return ' '.join(parts)

def parse_inventory(path):
    wb = load_workbook(path, data_only=True, read_only=True)
    groups = []

    for sheet in wb.worksheets:
        rows = list(sheet.iter_rows(values_only=True))
        headers = [i for i, row in enumerate(rows) if is_header(row)]
        if not headers:
            continue

        sheet_owner = owner_from_title(rows, headers[0])
        sheet_date = ''
        for i in range(min(6, len(rows))):
            found = find_date(rows[i])
            if found:
                sheet_date = found
                break

        for block, header_index in enumerate(headers):
            next_header = headers[block + 1] if block + 1 < len(headers) else len(rows)
            header = [text(v).lower() for v in rows[header_index]]

            sex_index = header.index('пол')
            age_index = header.index('возраст')
            weight_index = -1
            for i in range(max(0, header_index - 5), min(len(rows), header_index + 4)):
                candidate = [text(v).lower() for v in rows[i]]
                for j, value in enumerate(candidate):
                    if value.startswith('вес'):
                        weight_index = j
                        break
                if weight_index >= 0:
                    break
            ident_index = next(i for i, value in enumerate(header) if 'идент' in value)

            first_data = None
            for i in range(header_index + 1, next_header):
                if len(rows[i]) > sex_index and text(rows[i][sex_index]).lower() in ('м', 'ж'):
                    first_data = i
                    break
            if first_data is None:
                continue

            owner = sheet_owner or owner_from_vertical(rows, first_data)
            date = sheet_date or find_date(rows[header_index - 2]) or find_date(rows[header_index - 1])
            animals = []

            for i in range(first_data, next_header):
                values = rows[i]
                max_index = max(sex_index, weight_index if weight_index >= 0 else 0)
                if len(values) <= max_index:
                    continue
                sex = text(values[sex_index]).lower()
                if sex not in ('м', 'ж'):
                    continue

                tag = ''
                for j in range(ident_index, sex_index):
                    value = text(values[j])
                    if value:
                        tag = value
                        break
                tag = re.sub(r'\s+', '', tag)

                weight = 0.0
                if weight_index >= 0:
                    try:
                        weight = float(text(values[weight_index]).replace(',', '.'))
                    except ValueError:
                        weight = 0.0

                animals.append({
                    'row_number': len(animals) + 1,
                    'tag': tag,
                    'sex': sex,
                    'age': text(values[age_index]),
                    'weight': weight
                })

            if not animals:
                continue

            key = (sheet.title, owner, date)
            existing = next((g for g in groups if
                             (g['sheet_name'], g['owner'], g['inventory_date']) == key), None)

            if existing:
                start = len(existing['animals'])
                for animal in animals:
                    animal['row_number'] = start + animal['row_number']
                    existing['animals'].append(animal)
                existing['page_count'] += 1
            else:
                groups.append({
                    'sheet_name': sheet.title,
                    'owner': owner or '(владелец не найден)',
                    'inventory_date': date,
                    'page_count': 1,
                    'animals': animals
                })

    return groups
