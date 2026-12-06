const API = 'http://127.0.0.1:8000';
const statusEl = document.getElementById('status');
const totalEl = document.getElementById('total');

async function renderStatus() {
  const stored = await new Promise(resolve =>
    chrome.storage.local.get(['groupId'], resolve));

  if (!stored.groupId) {
    statusEl.textContent = 'Группа не выбрана. Выбери файл и владельца в панели на странице Меркурия.';
    return;
  }

  const response = await fetch(`${API}/gve/animals/${stored.groupId}`);
  const data = await response.json();
  const sum = data.animals.reduce((total, animal) => total + (animal.weight || 0), 0);

  statusEl.textContent =
    'Владелец: ' + data.group.owner + '\n' +
    'Лист: ' + data.group.sheet_name + '\n' +
    'Дата: ' + (data.group.inventory_date || '—') + '\n' +
    'Оленей: ' + data.animals.length + '\n' +
    'Вес по описи: ' + sum + ' кг';
}

chrome.storage.local.get(['cfg'], stored => {
  totalEl.value = (stored.cfg && stored.cfg.total) || '';
});

totalEl.oninput = () => {
  chrome.storage.local.get(['cfg'], stored => {
    chrome.storage.local.set({
      cfg: Object.assign({}, stored.cfg, { total: totalEl.value })
    });
  });
};

renderStatus();

document.getElementById('fill').onclick = async () => {
  const stored = await new Promise(resolve =>
    chrome.storage.local.get(['groupId', 'cfg'], resolve));

  if (!stored.groupId) {
    statusEl.textContent = 'Сначала выбери группу в панели на странице Меркурия.';
    return;
  }

  const response = await fetch(`${API}/gve/animals/${stored.groupId}`);
  const data = await response.json();

  const animals = data.animals.map(animal => ({
    ident: animal.tag,
    pol: animal.sex,
    vozr: animal.age,
    ves: animal.weight
  }));

  const cfg = Object.assign({}, stored.cfg, data.group, {
    total: totalEl.value
  });

  chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
    chrome.tabs.sendMessage(tabs[0].id, {
      animals,
      cfg,
      action: 'fill'
    }, response => {
      if (chrome.runtime.lastError || !response)
        statusEl.textContent = 'Нет связи со страницей: обнови Меркурий (F5)';
      else
        statusEl.textContent = response.status;
    });
  });
};

document.getElementById('check').onclick = async () => {
  const stored = await new Promise(resolve =>
    chrome.storage.local.get(['groupId', 'cfg'], resolve));

  if (!stored.groupId) {
    statusEl.textContent = 'Сначала выбери группу в панели на странице Меркурия.';
    return;
  }

  const response = await fetch(`${API}/gve/animals/${stored.groupId}`);
  const data = await response.json();

  const animals = data.animals.map(animal => ({
    ident: animal.tag,
    pol: animal.sex,
    vozr: animal.age,
    ves: animal.weight
  }));

  const cfg = Object.assign({}, stored.cfg, data.group, {
    total: totalEl.value
  });

  chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
    chrome.tabs.sendMessage(tabs[0].id, {
      animals,
      cfg,
      action: 'check'
    }, response => {
      if (chrome.runtime.lastError || !response)
        statusEl.textContent = 'Нет связи со страницей: обнови Меркурий (F5)';
      else
        statusEl.textContent = response.status;
    });
  });
};
