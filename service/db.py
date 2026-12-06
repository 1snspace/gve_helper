import sqlite3
from pathlib import Path

DB_PATH = Path(__file__).with_name('gve.db')

def connect():
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    return con

def init_db():
    con = connect()
    con.executescript('''
CREATE TABLE IF NOT EXISTS inventories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    file_name TEXT NOT NULL,
    uploaded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS animal_groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    inventory_id INTEGER NOT NULL REFERENCES inventories(id) ON DELETE CASCADE,
    sheet_name TEXT NOT NULL,
    owner TEXT NOT NULL,
    inventory_date TEXT,
    page_count INTEGER NOT NULL DEFAULT 0,
    UNIQUE(inventory_id, sheet_name, owner)
);

CREATE TABLE IF NOT EXISTS animals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id INTEGER NOT NULL REFERENCES animal_groups(id) ON DELETE CASCADE,
    row_number INTEGER NOT NULL,
    tag TEXT NOT NULL,
    sex TEXT NOT NULL,
    age TEXT,
    weight REAL NOT NULL DEFAULT 0,
    filled INTEGER NOT NULL DEFAULT 0,
    UNIQUE(group_id, row_number)
);
''')
    con.commit()
    con.close()

def clear_all():
    con = connect()
    con.executescript('DELETE FROM animals; DELETE FROM animal_groups; DELETE FROM inventories;')
    con.commit()
    con.close()
