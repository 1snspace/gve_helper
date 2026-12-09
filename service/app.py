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

app.add_middleware(
    CORSMiddleware,
    allow_origins=['*'],
    allow_methods=['*'],
    allow_headers=['*'],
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

    years = age_months / 12

    if sex == 'м':
        points = [
            (7, 35, 45),
            (12, 60, 75),
            (24, 75, 90),
            (36, 90, 105),
            (48, 95, 125),
        ]
    else:
        points = [
            (7, 35, 45),
            (12, 45, 55),
            (24, 60, 70),
            (36, 60, 80),
        ]

    if years <= points[0][0] / 12:
        return points[0][1], points[0][2]

    for index in range(len(points) - 1):
        age1, low1, high1 = points[index]
        age2, low2, high2 = points[index + 1]

        if age_months <= age2:
            share = (age_months - age1) / (age2 - age1)
            low = low1 + (low2 - low1) * share
            high = high1 + (high2 - high1) * share
            return low, high

    return points[-1][1], points[-1][2]


def random_weight(sex, age_months):
    low, high = weight_range(sex, age_months)
    low = max(1, round(low))
    high = max(low, round(high))
    return random.randint(low, high)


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

    weights = []

    for animal in animals:
        age_months = parse_age_months(animal['age'])
        sex = (animal['sex'] or '').strip().lower()

        if age_months <= 7:
            low, high = 35, 45
        elif sex == 'м':
            if age_months <= 12:
                low, high = 55, 70
            elif age_months <= 24:
                low, high = 70, 85
            elif age_months <= 36:
                low, high = 80, 95
            elif age_months <= 48:
                low, high = 90, 105
            elif age_months <= 60:
                low, high = 100, 110
            else:
                low, high = 100, 115
        else:
            if age_months <= 12:
                low, high = 45, 55
            elif age_months <= 24:
                low, high = 55, 65
            elif age_months <= 36:
                low, high = 60, 72
            elif age_months <= 48:
                low, high = 65, 78
            else:
                low, high = 60, 80

        weight = random.randint(low, high)
        weights.append(weight)

        con.execute(
            'UPDATE animals SET weight = ? WHERE id = ?',
            (weight, animal['id'])
        )

    con.commit()
    con.close()

    total = sum(weights)
    deviation = round((total - payload.total_weight) / payload.total_weight * 100, 2) if payload.total_weight else 0

    return {
        'group_id': payload.group_id,
        'animal_count': len(animals),
        'total_weight_by_act': payload.total_weight,
        'calculated_total_weight': total,
        'deviation_percent': deviation,
        'warning': abs(deviation) > 10,
        'weights': weights
    }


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

    years = age_months / 12

    if sex == 'м':
        points = [
            (7, 35, 45),
            (12, 60, 75),
            (24, 75, 90),
            (36, 90, 105),
            (48, 95, 125),
        ]
    else:
        points = [
            (7, 35, 45),
            (12, 45, 55),
            (24, 60, 70),
            (36, 60, 80),
        ]

    if years <= points[0][0] / 12:
        return points[0][1], points[0][2]

    for index in range(len(points) - 1):
        age1, low1, high1 = points[index]
        age2, low2, high2 = points[index + 1]

        if age_months <= age2:
            share = (age_months - age1) / (age2 - age1)
            low = low1 + (low2 - low1) * share
            high = high1 + (high2 - high1) * share
            return low, high

    return points[-1][1], points[-1][2]


def random_weight(sex, age_months):
    low, high = weight_range(sex, age_months)
    low = max(1, round(low))
    high = max(low, round(high))
    return random.randint(low, high)
