import json
import random
import re
from pathlib import Path
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

import db
from gve_parser import parse_inventory

app = FastAPI(title='Помощник-ГВЭ')

from fastapi.middleware.cors import CORSMiddleware

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


UPLOAD_DIR = Path(__file__).with_name('uploads')
UPLOAD_DIR.mkdir(exist_ok=True)
db.init_db()

class FillStatus(BaseModel):
    animal_ids: list[int]
    filled: bool = True

@app.get('/')
def home():
    return {'status': 'ok', 'service': 'Помощник-ГВЭ'}

@app.post('/gve/upload')
async def upload(file: UploadFile = File(...)):
    if not file.filename.lower().endswith('.xlsx'):
        raise HTTPException(400, 'Нужен файл Excel (.xlsx)')

    path = UPLOAD_DIR / file.filename
    with path.open('wb') as out:
        out.write(await file.read())

    try:
        groups = parse_inventory(path)
    except Exception as error:
        raise HTTPException(400, f'Не удалось разобрать файл: {error}')

    if not groups:
        raise HTTPException(400, 'В файле не найдены животные')

    db.clear_all()
    con = db.connect()
    cursor = con.execute('INSERT INTO inventories (file_name) VALUES (?)', (file.filename,))
    inventory_id = cursor.lastrowid

    result = []
    for group in groups:
        cursor = con.execute('''
            INSERT INTO animal_groups
            (inventory_id, sheet_name, owner, inventory_date, page_count)
            VALUES (?, ?, ?, ?, ?)
        ''', (inventory_id, group['sheet_name'], group['owner'],
              group['inventory_date'], group['page_count']))
        group_id = cursor.lastrowid

        con.executemany('''
            INSERT INTO animals
            (group_id, row_number, tag, sex, age, weight)
            VALUES (?, ?, ?, ?, ?, ?)
        ''', [(group_id, a['row_number'], a['tag'], a['sex'], a['age'], a['weight'])
              for a in group['animals']])

        result.append({
            'id': group_id,
            'sheet_name': group['sheet_name'],
            'owner': group['owner'],
            'inventory_date': group['inventory_date'],
            'page_count': group['page_count'],
            'animal_count': len(group['animals']),
            'male_count': sum(a['sex'] == 'м' for a in group['animals']),
            'female_count': sum(a['sex'] == 'ж' for a in group['animals']),
            'total_weight': round(sum(a['weight'] for a in group['animals']), 2)
        })

    con.commit()
    con.close()
    return {'file': file.filename, 'groups': result}

@app.get('/gve/groups')
def groups():
    con = db.connect()
    rows = con.execute('''
        SELECT g.id, g.sheet_name, g.owner, g.inventory_date, g.page_count,
               COUNT(a.id) AS animal_count,
               SUM(CASE WHEN a.sex = 'м' THEN 1 ELSE 0 END) AS male_count,
               SUM(CASE WHEN a.sex = 'ж' THEN 1 ELSE 0 END) AS female_count,
               ROUND(SUM(a.weight), 2) AS total_weight,
               SUM(a.filled) AS filled_count
        FROM animal_groups g
        LEFT JOIN animals a ON a.group_id = g.id
        GROUP BY g.id
        ORDER BY g.id
    ''').fetchall()
    con.close()
    return {'groups': [dict(row) for row in rows]}

@app.get('/gve/animals/{group_id}')
def animals(group_id: int):
    con = db.connect()
    group = con.execute('SELECT * FROM animal_groups WHERE id = ?', (group_id,)).fetchone()
    if not group:
        raise HTTPException(404, 'Группа не найдена')
    rows = con.execute('''
        SELECT id, row_number, tag, sex, age, weight, filled
        FROM animals WHERE group_id = ?
        ORDER BY row_number
    ''', (group_id,)).fetchall()
    con.close()
    return {'group': dict(group), 'animals': [dict(row) for row in rows]}

@app.post('/gve/status')
def set_status(payload: FillStatus):
    con = db.connect()
    con.executemany('UPDATE animals SET filled = ? WHERE id = ?',
                    [(1 if payload.filled else 0, animal_id) for animal_id in payload.animal_ids])
    con.commit()
    con.close()
    return {'updated': len(payload.animal_ids)}


class WeightRequest(BaseModel):
    group_id: int
    total_weight: float


def parse_age_months(age):
    if not age:
        return 0

    text = str(age).lower().replace(',', '.')
    years = re.search(r'(\d+(?:\.\d+)?)\s*(?:год|года|лет|г\.)', text)
    months = re.search(r'(\d+(?:\.\d+)?)\s*(?:мес|месяц|месяцев|м\.)', text)

    total = 0
    if years:
        total += float(years.group(1)) * 12
    if months:
        total += float(months.group(1))

    return total


def weight_range(sex, age_months):
    if age_months <= 7:
        return 35, 45

    if sex == 'м':
        return 90, 125

    return 60, 80


@app.post('/gve/calculate-weights')
def calculate_weights(payload: WeightRequest):
    con = db.connect()

    group = con.execute(
        'SELECT * FROM animal_groups WHERE id = ?',
        (payload.group_id,)
    ).fetchone()

    if not group:
        con.close()
        raise HTTPException(404, 'Группа не найдена')

    animals = con.execute(
        'SELECT id, sex, age FROM animals WHERE group_id = ? ORDER BY row_number',
        (payload.group_id,)
    ).fetchall()

    if not animals:
        con.close()
        raise HTTPException(400, 'В группе нет животных')

    if payload.total_weight <= 0:
        con.close()
        raise HTTPException(400, 'Вес по акту должен быть больше нуля')

    total = int(round(payload.total_weight))

    base_weights = {
        'calf': 40,
        'female': 70,
        'male': 105
    }

    animals_data = []

    for animal in animals:
        age_months = parse_age_months(animal['age'])
        sex = (animal['sex'] or '').strip().lower()

        low, high = weight_range(sex, age_months)

        if age_months <= 7:
            category = 'calf'
        elif sex == 'м':
            category = 'male'
        else:
            category = 'female'

        base = base_weights[category]

        desired = total * base / len(animals) / (
            sum(base_weights.values()) / len(animals)
        )

        variation = random.uniform(-0.08, 0.08)
        weight = desired * (1 + variation)

        animals_data.append({
            'id': animal['id'],
            'category': category,
            'low': int(low),
            'high': int(high),
            'base': base,
            'weight': weight
        })

    current_total = sum(item['weight'] for item in animals_data)

    if current_total <= 0:
        con.close()
        raise HTTPException(400, 'Не удалось рассчитать веса животных')

    coefficient = total / current_total

    for item in animals_data:
        item['weight'] = item['weight'] * coefficient

    weights = {}

    for item in animals_data:
        weights[item['id']] = int(round(item['weight']))

    difference = total - sum(weights.values())

    sorted_items = sorted(
        animals_data,
        key=lambda item: item['base'],
        reverse=True
    )

    step = 1 if difference > 0 else -1

    index = 0

    while difference != 0 and sorted_items:
        item = sorted_items[index % len(sorted_items)]
        animal_id = item['id']

        new_weight = weights[animal_id] + step

        if new_weight >= 1:
            weights[animal_id] = new_weight
            difference -= step

        index += 1

    for animal_id, weight in weights.items():
        con.execute(
            'UPDATE animals SET weight = ? WHERE id = ?',
            (weight, animal_id)
        )

    con.commit()
    con.close()

    calculated_total = sum(weights.values())

    deviation = round(
        (calculated_total - payload.total_weight) / payload.total_weight * 100,
        2
    ) if payload.total_weight else 0

    return {
        'group_id': payload.group_id,
        'animal_count': len(animals),
        'total_weight_by_act': payload.total_weight,
        'calculated_total_weight': calculated_total,
        'deviation_percent': deviation,
        'warning': abs(deviation) > 10,
        'weights': [
            weights[item['id']]
            for item in animals_data
        ]
    }
