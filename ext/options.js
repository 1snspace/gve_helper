const API = "http://127.0.0.1:8000";

const el = id => document.getElementById(id);

async function api(path, options = {}) {
  const response = await fetch(API + path, options);
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  if (!response.ok) throw new Error(typeof data === "string" ? data : JSON.stringify(data));
  return data;
}

async function checkService() {
  const status = el("service-status");
  const diag = el("diagnostics");
  try {
    const groups = await api("/gve/groups");
    status.textContent = "Сервис работает";
    status.className = "status ok";
    renderGroups(groups.groups || []);
    diag.textContent = `Сервис отвечает.\nНайдено групп: ${(groups.groups || []).length}\nВремя проверки: ${new Date().toLocaleString()}`;
  } catch (error) {
    status.textContent = "Сервис не отвечает";
    status.className = "status bad";
    renderGroups([]);
    diag.textContent = `Ошибка соединения с ${API}\n\n${error.message}\n\nПроверьте, запущен ли сервис кнопкой «ГВЭ сервис».`;
  }
}

function renderGroups(groups) {
  const box = el("groups");
  if (!groups.length) {
    box.innerHTML = '<div class="muted">Группы не найдены. Загрузите опись Excel.</div>';
    return;
  }

  const rows = groups.map(group => `
    <tr class="group-row" data-id="${group.id}">
      <td>${group.sheet_name || ""}</td>
      <td>${group.owner || ""}</td>
      <td>${group.inventory_date || ""}</td>
      <td>${group.animal_count ?? ""}</td>
      <td>${group.total_weight ?? 0} кг</td>
      <td>${group.filled_count ?? 0} / ${group.animal_count ?? 0}</td>
    </tr>
  `).join("");

  box.innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Лист</th><th>Владелец</th><th>Дата</th>
          <th>Животных</th><th>Вес</th><th>Заполнено</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;

  box.querySelectorAll(".group-row").forEach(row => {
    row.addEventListener("click", () => openGroup(row.dataset.id));
  });
}

async function openGroup(id) {
  const card = el("group-card");
  const info = el("group-info");
  const animals = el("animals");
  const weight = el("weight-result");

  card.hidden = false;
  el("group-title").textContent = `Группа №${id}`;
  info.textContent = "Загрузка…";
  animals.innerHTML = "";
  weight.textContent = "";

  try {
    const group = await api(`/gve/animals/${id}`);
    const list = group.animals || group.animal_list || [];
    info.textContent = `${group.sheet_name || ""} · ${group.owner || ""} · ${group.animal_count ?? list.length} гол.`;

    if (!list.length) {
      animals.innerHTML = '<div class="muted">Животные не найдены.</div>';
      return;
    }

    animals.innerHTML = `
      <table>
        <thead><tr><th>Бирка</th><th>Пол</th><th>Вес</th></tr></thead>
        <tbody>
          ${list.map(a => `
            <tr>
              <td>${a.tag ?? a.ear_tag ?? a.number ?? ""}</td>
              <td>${a.sex ?? a.gender ?? ""}</td>
              <td>${a.weight ?? ""}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `;
  } catch (error) {
    info.textContent = "Не удалось загрузить группу.";
    animals.innerHTML = `<div class="muted">${error.message}</div>`;
  }
}

async function uploadFile() {
  const input = el("file-input");
  const result = el("upload-result");

  if (!input.files.length) {
    result.textContent = "Выберите файл Excel.";
    return;
  }

  const form = new FormData();
  form.append("file", input.files[0]);
  result.textContent = "Загрузка…";

  try {
    const data = await api("/gve/upload", { method: "POST", body: form });
    result.textContent = `Файл загружен. Найдено групп: ${data.group_count ?? (data.groups ? data.groups.length : "—")}`;
    await checkService();
  } catch (error) {
    result.textContent = `Ошибка загрузки: ${error.message}`;
  }
}

async function checkWeight() {
  const id = el("group-title").textContent.replace(/\D+/g, "");
  const value = el("actual-weight").value;
  const result = el("weight-result");

  if (!id || !value) {
    result.textContent = "Выберите группу и укажите общий вес.";
    return;
  }

  result.textContent = "Проверка…";

  try {
    const data = await api(`/gve/animals/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actual_weight: Number(value) })
    });
    result.textContent = typeof data === "string" ? data : JSON.stringify(data, null, 2);
  } catch (error) {
    result.textContent = `Ошибка: ${error.message}`;
  }
}

el("refresh-btn").addEventListener("click", checkService);
el("upload-btn").addEventListener("click", uploadFile);
el("check-weight").addEventListener("click", checkWeight);
el("diag-btn").addEventListener("click", checkService);

checkService();
