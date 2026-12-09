function createPanel() {
  if (document.getElementById('gve-panel')) return;
  const panel = document.createElement('div');
  panel.id = 'gve-panel';
  panel.style.cssText = 'position:fixed;top:10px;right:10px;width:300px;background:#fff;border:1px solid #ccc;border-radius:8px;padding:10px;font-family:Arial,sans-serif;font-size:12px;z-index:9999;box-shadow:0 2px 8px rgba(0,0,0,.2)';
  panel.innerHTML = '<b>ГВЭ Помощник</b><div id="gve-panel-info">Данные не загружены</div>';
  document.body.appendChild(panel);
}
createPanel();

function updatePanel(html) {
  const el = document.getElementById('gve-panel-info');
  if (el) el.innerHTML = html;
}
function setStatus(text) {
  updatePanel('<div>' + text + '</div>');
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

const ROW_SELECTORS = [
  '#tbodyAnimalList tr.animal-list-row',
  '#tbodyAnimalList tr'
];

function findRows() {
  for (const selector of ROW_SELECTORS) {
    const all = Array.from(document.querySelectorAll(selector));
    const rows = all.filter(r => r.querySelector('input, select, textarea'));
    if (rows.length) return rows;
  }
  return [];
}

function findField(row, keys) {
  const fields = Array.from(row.querySelectorAll('input, select, textarea'));
  for (const key of keys) {
    const found = fields.find(el =>
      ((el.name || '') + ' ' + (el.id || '') + ' ' + (el.className || '') + ' ' + (el.placeholder || ''))
        .toLowerCase().includes(key)
    );
    if (found) return found;
  }
  return null;
}

function getFields(row) {
  return {
    num: findField(row, ['animalmarkingnumber', 'markingnumber', 'номер см', 'marking']),
    sex: findField(row, ['animalsex', 'animal_sex', 'пол', 'sex']),
    age: findField(row, ['animalage', 'animal_age', 'возраст', 'age']),
    weight: findField(row, ['animalweight', 'animal_weight', 'вес', 'weight'])
  };
}

function mercuryRows() {
  return findRows().map(row => {
    const f = getFields(row);
    return {
      ident: f.num ? f.num.value.trim() : '',
      ves: f.weight ? (parseFloat(f.weight.value.replace(',', '.')) || 0) : 0
    };
  }).filter(r => r.ident || r.ves);
}

function showInfo(animals, cfg) {
  const rows = mercuryRows();
  const males = animals.filter(a => (a.pol !== undefined ? a.pol : a.sex) === 'м').length;
  const females = animals.filter(a => (a.pol !== undefined ? a.pol : a.sex) === 'ж').length;
  const fileSum = animals.reduce((s, a) => s + (parseFloat(a.ves !== undefined ? a.ves : a.weight) || 0), 0);
  const pageSum = rows.reduce((s, r) => s + r.ves, 0);
  const target = parseFloat(cfg.total) || 0;
  const hasWeights = animals.length > 0 && animals.every(a => parseFloat(a.ves !== undefined ? a.ves : a.weight) > 0);
  const planned = hasWeights ? fileSum : target;
  const problems = [];

  if (rows.length !== animals.length)
    problems.push('строк в Меркурии ' + rows.length + ', в описи ' + animals.length);
  else if (!animals.every((a, i) => rows[i].ident === a.ident))
    problems.push('номера бирок не совпадают');

  if (planned && Math.abs(pageSum - planned) >= 0.5)
    problems.push('вес в Меркурии ' + pageSum + ' кг, ожидается ' + planned + ' кг');

  updatePanel(
    '<div>Дата описи: ' + (cfg.date || '—') + '</div>' +
    '<div>Владелец: ' + (cfg.owner || '—') + '</div>' +
    '<div>Лист Excel: ' + (cfg.sheet || '—') + '</div>' +
    '<div>Количество оленей: <b>' + animals.length + '</b></div>' +
    '<div>Самцов: ' + males + ' / Самок: ' + females + '</div>' +
    '<div>Вес по описи: ' + (hasWeights ? fileSum + ' кг' : (target ? 'цель ' + target + ' кг' : 'не задан')) + '</div>' +
    '<div>Заполнено в Меркурии: ' + rows.length + ' шт., ' + pageSum + ' кг</div>' +
    '<div style="color:' + (problems.length ? 'crimson' : 'green') + '">Соответствие: ' +
    (problems.length ? 'нет — ' + problems.join('; ') : 'да') + '</div>'
  );
}

function setValue(el, value) {
  if (!el) return;

  const proto = el instanceof HTMLSelectElement
    ? HTMLSelectElement.prototype
    : HTMLInputElement.prototype;

  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor && descriptor.set) {
    descriptor.set.call(el, value);
  } else {
    el.value = value;
  }

  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.dispatchEvent(new Event('blur', { bubbles: true }));
}

let running = false;

async function addMissingRows(need, addBtn) {
  for (let i = 0; i < need; i++) {
    const before = findRows().length;
    addBtn.click();
    await sleep(900);
    const after = findRows().length;

    if (after <= before) {
      setStatus('Остановлено: строка не добавилась. Добавлено ' + i + ' из ' + need +
        '. Вероятно, селектор строк или кнопки не совпадает.');
      return false;
    }
    if (i % 5 === 0 || i === need - 1)
      setStatus('Добавляю строки: ' + (i + 1) + ' из ' + need);
  }
  return true;
}

async function fillOneAnimal(animal) {
  const rows = findRows();
  if (!rows.length) {
    setStatus('В таблице нет строк. Добавь одну строку вручную и повтори тест.');
    return;
  }

  const row = rows[0];
  const fields = getFields(row);

  setStatus(
    'Найдены поля: ' +
    'номер СМ: ' + (fields.num ? 'да' : 'нет') + ', ' +
    'пол: ' + (fields.sex ? 'да' : 'нет') + ', ' +
    'возраст: ' + (fields.age ? 'да' : 'нет') + ', ' +
    'вес: ' + (fields.weight ? 'да' : 'нет')
  );

  if (!fields.num || !fields.weight) {
    setStatus('Не найдены «Номер СМ» или «Вес». Заполнение остановлено.');
    return;
  }

  setValue(fields.num, animal.tag);
  if (fields.sex) setValue(fields.sex, animal.sex === 'м' ? '1' : '2');
  if (fields.age) setValue(fields.age, animal.age);
  setValue(fields.weight, animal.weight);

  setStatus('Тест: заполнена первая строка. Проверь столбцы и значения.');
}

async function fillAnimals(animals, cfg) {
  if (running) { setStatus('Заполнение уже идёт'); return; }
  running = true;

  try {
    const addBtn = document.querySelector('a.manual-add.animal-list-action-link');
    let rows = findRows();
    const need = animals.length - rows.length;

    if (need > 0) {
      if (!addBtn) {
        setStatus('Кнопка добавления строки не найдена. Заполнение остановлено.');
        return;
      }
      setStatus('Нужно добавить строк: ' + need);
      const ok = await addMissingRows(need, addBtn);
      if (!ok) return;

      rows = findRows();
      if (rows.length < animals.length) {
        setStatus('После добавления строк меньше, чем животных: ' + rows.length + ' из ' + animals.length);
        return;
      }
    }

    const fillSum = animals.reduce((sum, a) => sum + (parseFloat(a.ves !== undefined ? a.ves : a.weight) || 0), 0);
    setStatus('Подготовка: ' + animals.length + ' строк, сумма к заполнению: ' + fillSum + ' кг');

    let filled = 0;
    for (let i = 0; i < animals.length; i++) {
      const a = animals[i];
      const row = rows[i];
      if (!row) {
        setStatus('Строка ' + (i + 1) + ' не найдена. Заполнено ' + filled + ' из ' + animals.length);
        return;
      }

      const f = getFields(row);
      if (!f.num || !f.weight) {
        setStatus('В строке ' + (i + 1) + ' не найдены поля номера или веса. Заполнение остановлено.');
        return;
      }

      setValue(f.num, a.ident !== undefined ? a.ident : a.tag);
      if (f.sex) setValue(f.sex, (a.pol !== undefined ? a.pol : a.sex) === 'м' ? '1' : '2');
      if (f.age) setValue(f.age, a.vozr !== undefined ? a.vozr : a.age);
      setValue(f.weight, a.ves !== undefined ? a.ves : a.weight);

      filled++;
      if (filled % 10 === 0 || filled === animals.length)
        setStatus('Заполнено: ' + filled + ' из ' + animals.length);
      await sleep(120);
    }

    setStatus('Заполнено строк: ' + filled + '. Нажми «Проверить».');
    showInfo(animals, cfg);
  } finally {
    running = false;
  }
}

function checkAnimals(animals, cfg) {
  const rows = findRows();
  let errors = 0;

  rows.forEach((row, i) => {
    const a = animals[i];
    if (!a) return;
    const f = getFields(row);
    const ident = f.num ? f.num.value.trim() : '';
    const ves = f.weight ? (parseFloat(f.weight.value.replace(',', '.')) || 0) : 0;

    const expectedTag = a.ident !== undefined ? a.ident : a.tag;
    const expectedWeight = parseFloat(a.ves !== undefined ? a.ves : a.weight) || 0;

    if (ident !== expectedTag || Math.abs(ves - expectedWeight) >= 0.01) {
      row.style.backgroundColor = '#ffcccc';
      errors++;
    } else {
      row.style.backgroundColor = '';
    }
  });

  setStatus(errors ? 'Проверка: не совпадает строк: ' + errors : 'Проверка пройдена');
  showInfo(animals, cfg);
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg.animals || !msg.cfg) return;

  if (msg.action === 'fill_one') {
    fillOneAnimal(msg.animals[0]);
    sendResponse({status: 'Тест первой строки запущен'});
  }
  if (msg.action === 'fill') {
    fillAnimals(msg.animals, msg.cfg);
    sendResponse({ status: 'Заполнение запущено' });
  }
  if (msg.action === 'check') {
    checkAnimals(msg.animals, msg.cfg);
    sendResponse({ status: 'Проверка запущена' });
  }
  if (msg.action === 'info') {
    showInfo(msg.animals, msg.cfg);
    sendResponse({ status: 'Информация обновлена' });
  }
  return true;
});
