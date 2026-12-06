const API = 'http://127.0.0.1:8000';

function createPanel() {
  document.getElementById('gve-panel')?.remove();

  let panel = null;

  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'gve-panel';
    panel.style.cssText = `
      position:fixed;top:40px;right:12px;width:340px;
      background:#fdfbf7;border:1px solid #d8cfc0;border-radius:14px;
      padding:14px;font-family:'Segoe UI',Arial,sans-serif;font-size:13px;
      color:#333;z-index:9999;box-shadow:0 6px 20px rgba(0,0,0,.15)`;
    panel.innerHTML = `
      <div id="gve-header" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:6px">
        <span id="gve-title" style="font-size:15px;font-weight:700;color:#4a3f2f;white-space:nowrap">ГВЭ Помощник</span>
        <button id="gve-collapse" style="flex:none;border:none;background:#e7dfd2;border-radius:8px;width:28px;height:28px;cursor:pointer;font-size:14px;line-height:1">—</button>
      </div>
      <div id="gve-panel-info">Данные не загружены</div>`;
    document.body.appendChild(panel);
  }

  if (document.getElementById('gve-file')) return;

  const controls = document.createElement('div');
  controls.id = 'gve-controls';
  controls.innerHTML = `
    <input type="file" id="gve-file" accept=".xlsx" style="width:100%;margin-top:8px;padding:6px;border:1px solid #d8cfc0;border-radius:8px;background:#fff">
    <select id="gve-group" style="width:100%;margin-top:8px;padding:7px;border:1px solid #d8cfc0;border-radius:8px;background:#fff;display:none"></select>
    <label style="display:block;margin-top:8px;font-weight:600">Вес по акту, кг:</label>
    <input type="text" id="gve-act-weight" placeholder="Например: 8543" style="width:100%;margin-top:4px;padding:7px;border:1px solid #d8cfc0;border-radius:8px;background:#fff">
    <div id="gve-msg" style="color:#6b5f4d;margin:8px 0;min-height:18px"></div>
    <div style="display:flex;gap:6px">
      <button id="gve-check" style="flex:1;padding:8px;border:none;border-radius:8px;background:#7d9b76;color:#fff;cursor:pointer">Проверить</button>
      <button id="gve-fill" style="flex:1;padding:8px;border:none;border-radius:8px;background:#b0764a;color:#fff;cursor:pointer">Заполнить</button>
      <button id="gve-clear" style="flex:1;padding:8px;border:none;border-radius:8px;background:#a9a29a;color:#fff;cursor:pointer">Очистить</button>
    </div>
    <hr style="border:none;border-top:1px solid #e3dacc;margin:10px 0">`;

  const info = document.getElementById('gve-panel-info');
  panel.insertBefore(controls, info);

  document.getElementById('gve-collapse').onclick = () => {
    const collapsed = panel.dataset.collapsed === '1';

    const controls = document.getElementById('gve-controls');
    const info = document.getElementById('gve-panel-info');

    if (collapsed) {
      panel.dataset.collapsed = '0';
      panel.style.width = '340px';
      panel.style.height = 'auto';
      panel.style.padding = '14px';
      panel.style.top = '12px';
      panel.style.overflow = 'visible';
      controls.style.display = '';
      info.style.display = '';
      document.getElementById('gve-title').style.display = '';
      document.getElementById('gve-header').style.justifyContent = 'space-between';
      document.getElementById('gve-header').style.marginBottom = '8px';
      document.getElementById('gve-collapse').textContent = '—';
    } else {
      panel.dataset.collapsed = '1';
      panel.style.width = '40px';
      panel.style.height = '40px';
      panel.style.padding = '4px';
      panel.style.top = '90px';
      panel.style.overflow = 'hidden';
      controls.style.display = 'none';
      info.style.display = 'none';
      document.getElementById('gve-title').style.display = 'none';
      document.getElementById('gve-header').style.justifyContent = 'center';
      document.getElementById('gve-header').style.marginBottom = '0';
      document.getElementById('gve-collapse').textContent = '＋';
    }
  };
}

createPanel();

const msg = text => {
  document.getElementById('gve-msg').textContent = text;
};

const getStorage = keys => new Promise(resolve => chrome.storage.local.get(keys, resolve));

function findRows() {
  for (const selector of ['#tbodyAnimalList tr.animal-list-row', '#tbodyAnimalList tr']) {
    const rows = Array.from(document.querySelectorAll(selector))
      .filter(row => row.querySelector('input, select, textarea'));
    if (rows.length) return rows;
  }
  return [];
}

function findField(row, keys) {
  const fields = Array.from(row.querySelectorAll('input, select, textarea'));
  for (const key of keys) {
    const found = fields.find(el =>
      ((el.name || '') + ' ' + (el.id || '') + ' ' + (el.className || '') + ' ' + (el.placeholder || ''))
        .toLowerCase().includes(key));
    if (found) return found;
  }
  return null;
}

function mercuryRows() {
  return findRows().map(row => {
    const num = findField(row, ['animalmarkingnumber', 'markingnumber', 'номер см', 'marking']);
    const weight = findField(row, ['animalweight', 'animal_weight', 'вес', 'weight']);
    return {
      ident: num ? num.value.trim() : '',
      ves: weight ? (parseFloat(weight.value.replace(',', '.')) || 0) : 0
    };
  }).filter(row => row.ident || row.ves);
}

function showInfo(group, animals, actWeight, calcTotal) {
  const rows = mercuryRows();
  const males = animals.filter(a => a.sex === 'м').length;
  const females = animals.filter(a => a.sex === 'ж').length;
  const calculatedSum = animals.reduce((sum, a) => sum + (a.weight || 0), 0);
  const mercurySum = rows.reduce((sum, row) => sum + row.ves, 0);
  const problems = [];

  if (rows.length !== animals.length) {
    problems.push(`строк в Меркурии ${rows.length}, в описи ${animals.length}`);
  } else if (!animals.every((animal, index) => rows[index].ident === animal.tag)) {
    problems.push('номера бирок не совпадают');
  }

  if (calcTotal && Math.abs(mercurySum - calcTotal) >= 0.5) {
    problems.push(`вес в Меркурии ${mercurySum} кг, расчётный ${calcTotal} кг`);
  }

  const deviation = actWeight
    ? ((calculatedSum - actWeight) / actWeight * 100).toFixed(2)
    : null;

  const weightWarning = actWeight && Math.abs(calculatedSum - actWeight) / actWeight > 0.10;

  document.getElementById('gve-panel-info').innerHTML = `
    <div>Дата описи: ${group.inventory_date || '—'}</div>
    <div>Владелец: ${group.owner}</div>
    <div>Лист Excel: ${group.sheet_name}</div>
    <div>Количество оленей: <b>${animals.length}</b></div>
    <div>Самцы: ${males} / Самки: ${females}</div>
    <div>Вес по акту: ${actWeight ? actWeight + ' кг' : 'не указан'}</div>
    <div>Расчётная сумма: ${calculatedSum ? calculatedSum + ' кг' : 'не рассчитана'}</div>
    ${deviation !== null ? `<div>Отклонение: ${deviation}%</div>` : ''}
    <div>Заполнено в Меркурии: ${rows.length} из ${animals.length}, ${mercurySum} кг</div>
    <div style="color:${problems.length ? 'crimson' : 'green'};margin-top:6px">
      Соответствие: ${problems.length ? 'нет — ' + problems.join('; ') : 'да'}
    </div>
    ${weightWarning ? '<div style="color:#b06a00;margin-top:6px">Внимание: отклонение суммы весов от веса по акту превышает 10%.</div>' : ''}`;
}

async function loadGroups() {
  const response = await fetch(API + '/gve/groups');
  const data = await response.json();
  const select = document.getElementById('gve-group');
  select.innerHTML = '';

  data.groups.forEach(group => {
    const option = document.createElement('option');
    option.value = group.id;
    option.textContent = `${group.sheet_name} — ${group.owner} (${group.animal_count})`;
    select.appendChild(option);
  });

  select.style.display = data.groups.length ? 'block' : 'none';
  return data.groups;
}

async function selectGroup(groupId) {
  msg('Загружаю животных…');

  const response = await fetch(`${API}/gve/animals/${groupId}`);
  const data = await response.json();

  const stored = await getStorage(['actWeight', 'calcTotal']);

  chrome.storage.local.set({
    groupId: groupId,
    animals: data.animals,
    group: data.group,
    actWeight: stored.actWeight || null,
    calcTotal: stored.calcTotal || null
  }, () => {
    msg('Выбрано: ' + data.group.owner + ', оленей: ' + data.animals.length);
    showInfo(data.group, data.animals, stored.actWeight, stored.calcTotal);
  });
}

async function checkWeights() {
  const stored = await getStorage(['groupId', 'animals', 'group']);
  const input = document.getElementById('gve-act-weight');
  const total = parseFloat(input.value.replace(',', '.'));

  if (!stored.groupId || !stored.animals || !stored.animals.length) {
    msg('Сначала выбери группу');
    return;
  }

  if (!total || total <= 0) {
    msg('Введи общий вес по акту');
    return;
  }

  msg('Рассчитываю веса…');

  try {
    const response = await fetch(API + '/gve/calculate-weights', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        group_id: stored.groupId,
        total_weight: total
      })
    });

    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || 'Ошибка расчёта веса');

    const animals = stored.animals.map((animal, index) => ({
      ...animal,
      weight: data.weights[index]
    }));

    chrome.storage.local.set({
      animals: animals,
      actWeight: total,
      calcTotal: data.calculated_total_weight
    }, () => {
      showInfo(stored.group, animals, total, data.calculated_total_weight);
      msg(`Веса рассчитаны. Сумма: ${data.calculated_total_weight} кг, отклонение: ${data.deviation_percent}%`);
    });
  } catch (error) {
    msg('Ошибка: ' + error.message);
  }
}

document.getElementById('gve-group').onchange = event => selectGroup(event.target.value);

document.getElementById('gve-file').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;

  msg('Сервер разбирает файл…');

  const form = new FormData();
  form.append('file', file);

  try {
    const response = await fetch(API + '/gve/upload', {method: 'POST', body: form});
    const data = await response.json();

    if (!response.ok) throw new Error(data.detail || 'Ошибка сервера');

    const groups = await loadGroups();
    if (groups.length) {
      await selectGroup(groups[0].id);
    } else {
      msg('В файле не найдено животных');
    }
  } catch (error) {
    msg('Ошибка: ' + error.message);
  }
};

document.getElementById('gve-check').onclick = checkWeights;

document.getElementById('gve-fill').onclick = async () => {
  const stored = await getStorage(['animals', 'group', 'actWeight']);

  if (!stored.animals || !stored.animals.length) {
    msg('Сначала выбери группу');
    return;
  }

  if (!stored.actWeight) {
    msg('Сначала введи вес по акту и нажми «Проверить»');
    return;
  }

  if (typeof fillAnimals !== 'function') {
    msg('Функция заполнения не найдена: проверь content.js');
    return;
  }

  fillAnimals(stored.animals, stored.group);
};

document.getElementById('gve-clear').onclick = () => {
  chrome.storage.local.remove(['groupId', 'animals', 'group', 'actWeight', 'calcTotal'], () => {
    document.getElementById('gve-panel-info').textContent = 'Данные не загружены';
    document.getElementById('gve-act-weight').value = '';
    msg('Выбор сброшен');
  });
};

(async () => {
  try {
    await loadGroups();

    const stored = await getStorage(['groupId', 'actWeight', 'calcTotal']);
    if (stored.groupId) {
      if (stored.actWeight) {
        document.getElementById('gve-act-weight').value = stored.actWeight;
      }
      await selectGroup(stored.groupId);
    }
  } catch (error) {
    msg('Сервис недоступен: запусти uvicorn');
  }
})();
