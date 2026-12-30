const invoke = window.__TAURI__.core.invoke;

function isImagePath(val) {
  return val && (val.includes(".") || val.includes("\\") || val.includes("/"));
}

const _iconCache = {};
async function loadIcon(relPath) {
  if (_iconCache[relPath]) return _iconCache[relPath];
  try {
    const dataUri = await invoke("read_icon_file", { path: relPath });
    _iconCache[relPath] = dataUri;
    return dataUri;
  } catch {
    return null;
  }
}

function iconHtml(val, fallback) {
  if (!val) return escapeHtml(fallback);
  return escapeHtml(val);
}

let state = {
  config: {
    password_hash: "",
    app_name: "LAUNCHER",
    app_logo: "L",
    minimize_on_launch: true,
    groups: [],
  },
  activeGroupId: null,
  editing: false,
  searchQuery: "",
};

// ---------- Утилиты ----------

function uid(prefix) {
  const rnd =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 10)
      : Math.random().toString(36).slice(2, 10);
  return prefix + "_" + rnd;
}

let _toastTimer = null;
function hideToast() {
  clearTimeout(_toastTimer);
  document.getElementById("toast").classList.remove("show");
}
function showToast(msg, type = "info", action = null) {
  const t = document.getElementById("toast");
  t.innerHTML = "";
  const span = document.createElement("span");
  span.textContent = msg;
  t.appendChild(span);
  if (action && action.label && typeof action.onClick === "function") {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "toast-action";
    b.textContent = action.label;
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      hideToast();
      action.onClick();
    });
    t.appendChild(b);
  }
  t.classList.remove("success", "error");
  if (type === "success" || type === "error") t.classList.add(type);
  t.classList.add("show");
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => t.classList.remove("show"), action ? 6000 : 2400);
}

const FORM_MODALS = new Set(["buttonModal", "groupModal", "settingsModal", "changePasswordModal"]);

function openModal(id) {
  document.getElementById(id).classList.add("open");
}
function closeModal(id) {
  document.getElementById(id).classList.remove("open");
  if (id === "buttonModal") {
    const picker = document.getElementById("emojiPicker");
    if (picker) picker.classList.remove("open");
  }
}

document.querySelectorAll("[data-close]").forEach((el) => {
  el.addEventListener("click", () => closeModal(el.dataset.close));
});

document.querySelectorAll(".modal-overlay").forEach((overlay) => {
  overlay.addEventListener("mousedown", (e) => {
    if (e.target !== overlay) return;
    if (overlay.id === "confirmModal") {
      document.getElementById("confirmCancel").click();
      return;
    }
    // Формы не закрываем кликом мимо — чтобы не потерять введённое
    if (FORM_MODALS.has(overlay.id)) return;
    closeModal(overlay.id);
  });
});

// ---------- Кастомный confirm ----------
let confirmResolve = null;

function showConfirm(title, message, opts = {}) {
  return new Promise((resolve) => {
    document.getElementById("confirmTitle").textContent = title;
    document.getElementById("confirmMessage").textContent = message;
    const okBtn = document.getElementById("confirmOk");
    const cancelBtn = document.getElementById("confirmCancel");
    okBtn.textContent = opts.okText || "Да";
    okBtn.classList.toggle("btn-danger", !!opts.danger);
    confirmResolve = resolve;
    openModal("confirmModal");
    (opts.danger ? cancelBtn : okBtn).focus();
  });
}

document.getElementById("confirmOk").addEventListener("click", () => {
  closeModal("confirmModal");
  if (confirmResolve) confirmResolve(true);
  confirmResolve = null;
});

document.getElementById("confirmCancel").addEventListener("click", () => {
  closeModal("confirmModal");
  if (confirmResolve) confirmResolve(false);
  confirmResolve = null;
});

async function persist() {
  await invoke("save_config", { config: state.config });
}

// ---------- Выбор файла иконки ----------
document.getElementById("btnIconBrowse").addEventListener("click", async () => {
  try {
    const path = await invoke("pick_and_copy_icon", {
      name: document.getElementById("btnNameInput").value || "button",
    });
    if (!path) return;
    document.getElementById("btnIconInput").value = path;
  } catch (err) {
    showToast("Ошибка: " + err);
  }
});

document.getElementById("appLogoBrowse").addEventListener("click", async () => {
  try {
    const path = await invoke("pick_and_copy_icon", {
      name: document.getElementById("appNameInput").value || "logo",
    });
    if (!path) return;
    document.getElementById("appLogoInput").value = path;
  } catch (err) {
    showToast("Ошибка: " + err);
  }
});

// ---------- Загрузка конфигурации ----------
async function loadConfig() {
  state.config = await invoke("get_config");
  if (!state.activeGroupId && state.config.groups.length > 0) {
    state.activeGroupId = state.config.groups[0].id;
  }
  applyBranding();
  applyTheme();
  render();
}

async function applyBranding() {
  const name = state.config.app_name || "LAUNCHER";
  const logo = state.config.app_logo || "L";
  document.getElementById("brandText").textContent = name;
  const brandMark = document.getElementById("brandMark");
  if (isImagePath(logo)) {
    const dataUri = await loadIcon(logo);
    brandMark.innerHTML = dataUri ? `<img src="${dataUri}" alt="" />` : "L";
  } else {
    brandMark.innerHTML = iconHtml(logo, "L");
  }
  document.title = name;
  try {
    const { getCurrentWindow } = window.__TAURI__.window;
    await getCurrentWindow().setTitle(name);
  } catch (e) {}
}

// ---------- Рендер ----------
function render() {
  renderGroupList();
  renderMain();
  document.body.classList.toggle("editing", state.editing);
}

function renderGroupList() {
  const list = document.getElementById("groupList");
  list.innerHTML = "";
  const groups = state.config.groups;
  groups.forEach((g, idx) => {
    const item = document.createElement("div");
    item.className = "group-item" + (g.id === state.activeGroupId ? " active" : "");
    item.innerHTML = `
      <span class="dot"></span>
      <span class="group-name">${escapeHtml(g.name)}</span>
      <span class="group-count">${g.buttons.length}</span>
      <span class="group-toolbar">
        <button class="mini-btn" data-action="up" title="Переместить вверх" ${idx === 0 ? "disabled" : ""}>▲</button>
        <button class="mini-btn" data-action="down" title="Переместить вниз" ${idx === groups.length - 1 ? "disabled" : ""}>▼</button>
        <button class="mini-btn" data-action="rename" title="Переименовать">✎</button>
      </span>
    `;
    item.addEventListener("click", (e) => {
      if (e.target.closest(".group-toolbar")) return;
      state.activeGroupId = g.id;
      render();
    });
    item.querySelector('[data-action="up"]').addEventListener("click", (e) => {
      e.stopPropagation();
      moveGroup(g, -1);
    });
    item.querySelector('[data-action="down"]').addEventListener("click", (e) => {
      e.stopPropagation();
      moveGroup(g, 1);
    });
    item.querySelector('[data-action="rename"]').addEventListener("click", (e) => {
      e.stopPropagation();
      openGroupEditor(g);
    });

    item.dataset.groupId = g.id;
    item.title = g.name;
    item.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || !state.editing || e.target.closest("button")) return;
      startDrag("group", g.id, null, e.clientX, e.clientY, item, groupGhostHtml(g));
    });

    list.appendChild(item);
  });
}

function moveGroup(group, direction) {
  const arr = state.config.groups;
  const idx = arr.findIndex((g) => g.id === group.id);
  const newIdx = idx + direction;
  if (newIdx < 0 || newIdx >= arr.length) return;
  [arr[idx], arr[newIdx]] = [arr[newIdx], arr[idx]];
  persist();
  render();
}

function activeGroup() {
  return state.config.groups.find((g) => g.id === state.activeGroupId) || null;
}

function renderMain() {
  const query = state.searchQuery.trim().toLowerCase();
  if (query) {
    renderSearchResults(query);
    return;
  }

  const group = activeGroup();
  const groupTitleEl = document.getElementById("groupTitle");
  groupTitleEl.textContent = group ? group.name : "Нет групп";
  groupTitleEl.title = group ? group.name : "";
  const groupCount = document.getElementById("groupCount");
  if (groupCount) groupCount.textContent = group ? `· ${group.buttons.length}` : "";
  const grid = document.getElementById("buttonGrid");
  const empty = document.getElementById("emptyState");
  grid.innerHTML = "";

  if (!group) {
    empty.style.display = "block";
    empty.textContent = state.editing
      ? "Создайте первую группу — нажмите «+ Группа» слева."
      : "Групп пока нет. Нажмите «Заблокировано» внизу слева, чтобы войти в режим редактирования.";
    return;
  }

  if (group.buttons.length === 0) {
    empty.style.display = "block";
    empty.textContent = state.editing
      ? "В этой группе пока нет кнопок — нажмите «+ Кнопка»."
      : "В этой группе пока нет кнопок. Нажмите «Заблокировано» внизу слева, чтобы войти в режим редактирования.";
  } else {
    empty.style.display = "none";
  }

  group.buttons.forEach((btn, idx) => {
    const tile = createTile(btn, group, {
      showMove: true,
      moveIdx: idx,
      moveTotal: group.buttons.length,
      showGroupTag: false,
    });
    grid.appendChild(tile);
  });
}

function renderSearchResults(query) {
  const q = state.searchQuery.trim();
  const grid = document.getElementById("buttonGrid");
  const empty = document.getElementById("emptyState");
  grid.innerHTML = "";

  const matches = [];
  state.config.groups.forEach((g) => {
    g.buttons.forEach((b) => {
      const hay = (b.name + " " + (b.command || "") + " " + (b.comment || "")).toLowerCase();
      if (hay.includes(query)) matches.push({ group: g, button: b });
    });
  });

  const gc = document.getElementById("groupCount");
  if (gc) gc.textContent = "";
  document.getElementById("groupTitle").textContent = `Поиск: «${q}» — найдено: ${matches.length}`;
  document.getElementById("groupTitle").title = `Поиск: «${q}»`;

  if (matches.length === 0) {
    empty.style.display = "block";
    empty.textContent = "Ничего не найдено. Нажмите Esc, чтобы сбросить поиск.";
    return;
  }
  empty.style.display = "none";

  matches.forEach(({ group, button }) => {
    const tile = createTile(button, group, {
      showMove: false,
      showGroupTag: true,
      searchQuery: query,
    });
    grid.appendChild(tile);
  });
}

function highlightText(text, query) {
  const raw = String(text ?? "");
  if (!query) return escapeHtml(raw);
  const lower = raw.toLowerCase();
  const q = query.toLowerCase();
  if (!q) return escapeHtml(raw);
  let out = "";
  let pos = 0;
  let idx;
  while ((idx = lower.indexOf(q, pos)) !== -1) {
    out += escapeHtml(raw.slice(pos, idx));
    out += `<mark class="search-hit">${escapeHtml(raw.slice(idx, idx + q.length))}</mark>`;
    pos = idx + q.length;
  }
  out += escapeHtml(raw.slice(pos));
  return out;
}

const BADGE_ICONS = {
  console: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9l3 3-3 3"/><path d="M13 15h4"/></svg>',
  admin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.4-3 7.4-7 9-4-1.6-7-4.6-7-9V6l7-3z"/><path d="M9 12l2 2 4-4"/></svg>',
  progress: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v10"/><path d="M8 10l4 4 4-4"/><path d="M5 19h14"/></svg>',
};

function tileBadgesHtml(btn) {
  const items = [];
  if (btn.console) items.push(`<span class="tile-badge console" title="Открывает окно консоли">${BADGE_ICONS.console}</span>`);
  if (btn.admin) items.push(`<span class="tile-badge admin" title="Запуск от имени администратора (UAC)">${BADGE_ICONS.admin}</span>`);
  if (btn.progress) items.push(`<span class="tile-badge progress" title="Копирование установщика с прогрессом">${BADGE_ICONS.progress}</span>`);
  return items.length ? `<div class="tile-badges">${items.join("")}</div>` : "";
}

function createTile(btn, group, opts) {
  const desc = btn.comment || "";
  const query = opts.searchQuery || "";
  const badges = tileBadgesHtml(btn);

  const isImgIcon = btn.icon && isImagePath(btn.icon);
  const tile = document.createElement("div");
  tile.className = "tile" + (btn.console ? " console" : "");
  tile.title = desc ? `${btn.name} — ${desc}` : btn.name;

  const iconContent = isImgIcon
    ? '<div class="tile-icon"><img class="tile-icon-img" alt="" /></div>'
    : `<div class="tile-icon">${iconHtml(btn.icon, "▶")}</div>`;

  tile.innerHTML = `
    ${badges}
    ${iconContent}
    <div class="tile-name">${highlightText(btn.name, query)}</div>
    ${desc ? `<div class="tile-cmd">${highlightText(desc, query)}</div>` : ""}
    <div class="tile-footer">
      <div class="tile-footer-left">
        ${
          opts.showMove
            ? `<div class="tile-move">
                 <button data-action="up" title="Переместить раньше" ${opts.moveIdx === 0 ? "disabled" : ""}>◀</button>
                 <button data-action="down" title="Переместить позже" ${opts.moveIdx === opts.moveTotal - 1 ? "disabled" : ""}>▶</button>
               </div>`
            : ""
        }
        ${opts.showGroupTag ? `<div class="tile-group-tag">${highlightText(group.name, query)}</div>` : ""}
      </div>
      <div class="tile-actions">
        <button class="tile-duplicate" title="Дублировать">⧉</button>
        <button class="tile-delete" title="Удалить">✕</button>
      </div>
    </div>
  `;

  tile.addEventListener("click", (e) => {
    if (e.target.closest(".tile-actions") || e.target.closest(".tile-move")) return;
    if (state.editing) {
      openButtonEditor(group, btn);
    } else if (btn.action === "sysinfo") {
      openSysinfo();
    } else {
      tile.classList.add("pressed");
      setTimeout(() => tile.classList.remove("pressed"), 160);
      launchButton(btn);
    }
  });

  tile.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || !state.editing || e.target.closest("button")) return;
    startDrag("button", btn.id, group.id, e.clientX, e.clientY, tile, tileGhostHtml(btn));
  });

  tile.querySelector(".tile-delete").addEventListener("click", async (e) => {
    e.stopPropagation();
    try {
      const confirmed = await showConfirm("Удаление кнопки", `Удалить кнопку «${btn.name}»?`, { danger: true, okText: "Удалить" });
      if (!confirmed) return;
      const groupId = group.id;
      const idx = group.buttons.findIndex((b) => b.id === btn.id);
      if (idx === -1) return;
      const removed = group.buttons[idx];
      group.buttons.splice(idx, 1);
      await persist();
      render();
      showToast("Кнопка удалена", "success", {
        label: "Отменить",
        onClick: async () => {
          const g = state.config.groups.find((gg) => gg.id === groupId);
          if (!g) return;
          const pos = Math.min(idx, g.buttons.length);
          g.buttons.splice(pos, 0, removed);
          state.activeGroupId = g.id;
          await persist();
          render();
          showToast("Кнопка восстановлена", "success");
        },
      });
    } catch (err) {
      showToast("Ошибка: " + err.message, "error");
    }
  });

  tile.querySelector(".tile-duplicate").addEventListener("click", async (e) => {
    e.stopPropagation();
    const copy = { ...btn, id: uid("btn"), name: btn.name + " (копия)" };
    const idx = group.buttons.findIndex((b) => b.id === btn.id);
    group.buttons.splice(idx + 1, 0, copy);
    await persist();
    render();
    showToast("Кнопка продублирована", "success");
  });

  if (opts.showMove) {
    const upBtn = tile.querySelector('[data-action="up"]');
    const downBtn = tile.querySelector('[data-action="down"]');
    upBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      moveButton(group, btn, -1);
    });
    downBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      moveButton(group, btn, 1);
    });
  }

  if (isImgIcon) {
    loadIcon(btn.icon).then((dataUri) => {
      const img = tile.querySelector(".tile-icon-img");
      if (img && dataUri) img.src = dataUri;
    });
  }

  return tile;
}

function moveButton(group, button, direction) {
  const arr = group.buttons;
  const idx = arr.findIndex((b) => b.id === button.id);
  const newIdx = idx + direction;
  if (newIdx < 0 || newIdx >= arr.length) return;
  [arr[idx], arr[newIdx]] = [arr[newIdx], arr[idx]];
  persist();
  render();
}

let searchTimer = null;
const searchInput = document.getElementById("searchInput");
searchInput.addEventListener("input", (e) => {
  state.searchQuery = e.target.value;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => render(), 150);
});

searchInput.addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  if (!state.searchQuery.trim()) return;
  const first = document.querySelector("#buttonGrid .tile");
  if (first) {
    e.preventDefault();
    first.click();
  }
});

function focusSearch() {
  searchInput.focus();
  searchInput.select();
}

function clearSearch() {
  searchInput.value = "";
  state.searchQuery = "";
  clearTimeout(searchTimer);
  render();
  searchInput.blur();
}

const _escDiv = document.createElement("div");
function escapeHtml(str) {
  _escDiv.textContent = str ?? "";
  return _escDiv.innerHTML;
}

// ---------- Запуск ----------
let _lastLaunch = { id: null, at: 0 };

async function launchButton(btn) {
  const now = Date.now();
  if (_lastLaunch.id === btn.id && now - _lastLaunch.at < 1200) return;
  _lastLaunch = { id: btn.id, at: now };
  showToast(`Запуск: ${btn.name}`);
  try {
    await invoke("launch_program", {
      command: btn.command,
      console: !!btn.console,
      powershell: !!btn.powershell,
      admin: !!btn.admin,
      progress: !!btn.progress,
    });
  } catch (err) {
    showToast("Ошибка запуска: " + err, "error");
  }
}

// ---------- Сведения о компьютере ----------

let _sysinfoCache = null;

async function loadSysinfo() {
  const body = document.getElementById("sysinfoBody");
  body.innerHTML = '<div class="sysinfo-loading">Собираю сведения…</div>';
  try {
    const raw = await invoke("get_system_info");
    const data = JSON.parse(raw);
    _sysinfoCache = data;
    body.innerHTML = renderSysinfo(data);
  } catch (err) {
    _sysinfoCache = null;
    body.innerHTML = `<div class="sysinfo-error">Не удалось получить сведения.<br><br>${escapeHtml(String(err))}</div>`;
  }
}

function renderSysinfo(data) {
  const parts = [];

  const host = data.hostname || "—";
  parts.push(`
    <div class="sysinfo-block">
      <div class="sysinfo-label">Имя компьютера</div>
      <div class="sysinfo-value sysinfo-hl">${escapeHtml(host)}</div>
    </div>
  `);

  const nets = Array.isArray(data.networks) ? data.networks : [];
  if (nets.length === 0) {
    parts.push(`
      <div class="sysinfo-block">
        <div class="sysinfo-label">Сеть</div>
        <div class="sysinfo-value sysinfo-dim">Активных интерфейсов не найдено</div>
      </div>
    `);
  }

  nets.forEach((n) => {
    parts.push(`
      <div class="sysinfo-block">
        <div class="sysinfo-label">${escapeHtml(n.name || "Интерфейс")} · ${escapeHtml(n.type || "")}</div>
        <div class="sysinfo-row">
          <span class="sysinfo-key">IP</span>
          <span class="sysinfo-value sysinfo-hl">${escapeHtml(n.ip || "—")}</span>
        </div>
        <div class="sysinfo-row">
          <span class="sysinfo-key">MAC</span>
          <span class="sysinfo-value">${escapeHtml(n.mac || "—")}</span>
        </div>
      </div>
    `);
  });

  return parts.join("");
}

async function openSysinfo() {
  openModal("sysinfoModal");
  await loadSysinfo();
}

document.getElementById("sysinfoBtn").addEventListener("click", () => openSysinfo());

document.getElementById("sysinfoRefresh").addEventListener("click", () => loadSysinfo());

document.getElementById("sysinfoCopy").addEventListener("click", async () => {
  if (!_sysinfoCache) {
    showToast("Нечего копировать");
    return;
  }
  const d = _sysinfoCache;
  const lines = [`Компьютер: ${d.hostname || "—"}`];
  (d.networks || []).forEach((n) => {
    lines.push(`${n.name || "Интерфейс"} (${n.type || ""}): IP ${n.ip || "—"}, MAC ${n.mac || "—"}`);
  });
  const text = lines.join("\n");
  try {
    await navigator.clipboard.writeText(text);
    showToast("Скопировано", "success");
  } catch {
    // Запасной путь для старых WebView
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    showToast("Скопировано", "success");
  }
});

// ---------- Режим редактирования ----------
const lockBtn = document.getElementById("lockBtn");
const lockLabel = document.getElementById("lockLabel");

function setEditing(v) {
  state.editing = v;
  updateLockUI();
  render();
}

lockBtn.addEventListener("click", async () => {
  if (state.editing) {
    setEditing(false);
    return;
  }
  const hasPw = await invoke("has_password");
  if (!hasPw) {
    setEditing(true);
    showToast("Пароль не задан. Рекомендуем установить его в настройках.");
    return;
  }
  document.getElementById("passwordModalTitle").textContent = "Введите пароль редактирования";
  document.getElementById("passwordInput").value = "";
  document.getElementById("passwordError").textContent = "";
  openModal("passwordModal");
  document.getElementById("passwordInput").focus();
});

document.getElementById("editDoneBtn").addEventListener("click", () => setEditing(false));

function updateLockUI() {
  lockBtn.classList.toggle("unlocked", state.editing);
  lockLabel.textContent = state.editing ? "Редактирование" : "Заблокировано";
  lockBtn.title = state.editing ? "Выйти из режима редактирования" : "Включить режим редактирования";
  lockBtn.setAttribute("aria-pressed", state.editing ? "true" : "false");
  const shackle = document.getElementById("lockShackle");
  if (shackle) shackle.setAttribute("d", state.editing ? "M8 11V7a4 4 0 0 1 7.5-2" : "M8 11V7a4 4 0 0 1 8 0V11");
}

// ---------- Тема ----------
function applyTheme() {
  const theme = state.config.theme || "dark";
  const isLight = theme === "light";
  document.documentElement.setAttribute("data-theme", isLight ? "light" : "");
  const label = document.getElementById("themeLabel");
  if (label) label.textContent = isLight ? "Светлая" : "Тёмная";
  const btn = document.getElementById("themeBtn");
  if (btn) btn.title = isLight ? "Тема: светлая (переключить на тёмную)" : "Тема: тёмная (переключить на светлую)";
}

document.getElementById("themeBtn").addEventListener("click", async () => {
  state.config.theme = state.config.theme === "light" ? "dark" : "light";
  applyTheme();
  await persist();
});

document.getElementById("passwordSubmit").addEventListener("click", async () => {
  const pw = document.getElementById("passwordInput").value;
  const ok = await invoke("verify_password", { password: pw });
  if (ok) {
    closeModal("passwordModal");
    setEditing(true);
  } else {
    document.getElementById("passwordError").textContent = "Неверный пароль";
  }
});

document.getElementById("passwordInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") document.getElementById("passwordSubmit").click();
});

// ---------- Группы ----------
let editingGroupRef = null;

function openGroupEditor(group) {
  editingGroupRef = group;
  document.getElementById("groupModalTitle").textContent = group ? "Переименовать группу" : "Новая группа";
  document.getElementById("groupNameInput").value = group ? group.name : "";
  openModal("groupModal");
  document.getElementById("groupNameInput").focus();
}

document.getElementById("addGroupBtn").addEventListener("click", () => {
  openGroupEditor(null);
});

document.getElementById("groupSubmit").addEventListener("click", async () => {
  const name = document.getElementById("groupNameInput").value.trim();
  if (!name) return;
  if (editingGroupRef) {
    editingGroupRef.name = name;
  } else {
    const g = { id: uid("group"), name, buttons: [] };
    state.config.groups.push(g);
    state.activeGroupId = g.id;
  }
  await persist();
  closeModal("groupModal");
  render();
});

document.getElementById("deleteGroupBtn").addEventListener("click", async () => {
  const group = activeGroup();
  if (!group) return;
  const confirmed = await showConfirm("Удаление группы", `Удалить группу «${group.name}» со всеми кнопками?`, { danger: true, okText: "Удалить" });
  if (!confirmed) return;
  state.config.groups = state.config.groups.filter((g) => g.id !== group.id);
  state.activeGroupId = state.config.groups[0]?.id || null;
  await persist();
  render();
  showToast("Группа удалена", "success");
});

// ---------- Кнопки ----------
let editingButtonRef = null;

function populateGroupSelect(selectedGroupId) {
  const select = document.getElementById("btnGroupSelect");
  select.innerHTML = "";
  state.config.groups.forEach((g) => {
    const opt = document.createElement("option");
    opt.value = g.id;
    opt.textContent = g.name;
    if (g.id === selectedGroupId) opt.selected = true;
    select.appendChild(opt);
  });
}

const EMOJI_LIST = ["📁","📄","📊","📈","🖥️","💾","🔐","🔒","🌐","🖨️","✉️","📝","🧮","⚙️","🔧","🔎","📌","🚀","☕","⏰","📞","🗂️","🛠️","📦","🖼️","🎵","▶️","✅","🏢","🔑","🧩","📋","📎","💬","📅","👤","🛡️","📉","📑","🗄️","📇","✏️","🔔","💡","🧾","📤","📥","🔄","❓","ℹ️","⭐","🏷️","🎯","🧰","📠","📧","🗒️","🖊️","📐","🧭","🗺️","💳","🔢","🔤","🆘","🛑","⛔","🚫","✔️"];

function initEmojiPicker() {
  const picker = document.getElementById("emojiPicker");
  if (!picker) return;
  picker.innerHTML = "";
  EMOJI_LIST.forEach((em) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = em;
    b.title = em;
    b.addEventListener("click", () => {
      document.getElementById("btnIconInput").value = em;
      picker.classList.remove("open");
      updateButtonPreview();
    });
    picker.appendChild(b);
  });
}

function isProgressApplicable(cmd) {
  const s = String(cmd || "").trim();
  if (!s) return false;
  if (/\bwinget(\.exe)?\b/i.test(s)) return false;
  return /\.(msi|exe)(["'\s]|$)/i.test(s);
}

function updateProgressOption() {
  const cmd = document.getElementById("btnCommandInput").value;
  const row = document.getElementById("progressOption");
  const input = document.getElementById("btnProgressInput");
  if (!row || !input) return;
  const applicable = isProgressApplicable(cmd);
  row.style.display = applicable ? "" : "none";
  if (!applicable) input.checked = false;
}

function updateButtonPreview() {
  const el = document.getElementById("btnTilePreview");
  if (!el) return;
  const name = document.getElementById("btnNameInput").value.trim() || "Название кнопки";
  const desc = document.getElementById("btnCommentInput").value.trim();
  const iconVal = document.getElementById("btnIconInput").value.trim();
  const btn = {
    name,
    comment: desc,
    icon: iconVal,
    console: document.getElementById("btnConsoleInput").checked,
    admin: document.getElementById("btnAdminInput").checked,
    progress: document.getElementById("btnProgressInput").checked,
  };
  el.className = "tile tile-preview-tile" + (btn.console ? " console" : "");
  const isImg = iconVal && isImagePath(iconVal);
  el.innerHTML = `
    ${tileBadgesHtml(btn)}
    ${isImg ? '<div class="tile-icon"><img class="tile-icon-img" alt="" /></div>' : `<div class="tile-icon">${iconHtml(iconVal, "▶")}</div>`}
    <div class="tile-name">${escapeHtml(name)}</div>
    ${desc ? `<div class="tile-cmd">${escapeHtml(desc)}</div>` : ""}
  `;
  if (isImg) {
    loadIcon(iconVal).then((uri) => {
      const img = el.querySelector(".tile-icon-img");
      if (img && uri) img.src = uri;
    });
  }
}

function openButtonEditor(group, button) {
  editingButtonRef = { group, button };
  document.getElementById("buttonModalTitle").textContent = button ? "Редактировать кнопку" : "Новая кнопка";
  document.getElementById("btnNameInput").value = button?.name || "";
  populateGroupSelect(group.id);
  document.getElementById("btnCommentInput").value = button?.comment || "";
  document.getElementById("btnIconInput").value = button?.icon || "";
  document.getElementById("btnCommandInput").value = button?.command || "";
  document.getElementById("btnConsoleInput").checked = !!button?.console;
  document.getElementById("btnPowershellInput").checked = !!button?.powershell;
  document.getElementById("btnAdminInput").checked = !!button?.admin;
  document.getElementById("btnProgressInput").checked = !!button?.progress;
  document.getElementById("emojiPicker").classList.remove("open");
  updateProgressOption();
  updateButtonPreview();
  openModal("buttonModal");
  document.getElementById("btnNameInput").focus();
}

initEmojiPicker();
["btnNameInput", "btnCommentInput", "btnIconInput"].forEach((id) => {
  document.getElementById(id).addEventListener("input", updateButtonPreview);
});
["btnConsoleInput", "btnAdminInput"].forEach((id) => {
  document.getElementById(id).addEventListener("change", updateButtonPreview);
});
document.getElementById("btnProgressInput").addEventListener("change", updateButtonPreview);
document.getElementById("btnPowershellInput").addEventListener("change", () => {
  updateProgressOption();
  updateButtonPreview();
});
document.getElementById("btnCommandInput").addEventListener("input", () => {
  updateProgressOption();
  updateButtonPreview();
});
document.getElementById("btnEmojiToggle").addEventListener("click", () => {
  document.getElementById("emojiPicker").classList.toggle("open");
});

document.getElementById("addButtonBtn").addEventListener("click", () => {
  const group = activeGroup();
  if (!group) {
    showToast("Сначала создайте группу");
    return;
  }
  openButtonEditor(group, null);
});

document.getElementById("btnBrowseFile").addEventListener("click", async () => {
  try {
    const path = await invoke("pick_file");
    if (!path) return;
    const textarea = document.getElementById("btnCommandInput");
    const isPowershell = document.getElementById("btnPowershellInput").checked;
    const line = isPowershell
      ? `Start-Process "${path}"`
      : `start "" "${path}"`;
    textarea.value = textarea.value ? `${textarea.value}\n${line}` : line;
    updateProgressOption();
    updateButtonPreview();
    textarea.focus();
  } catch (err) {
    showToast("Не удалось открыть диалог выбора файла: " + err, "error");
  }
});

// ---------- Шаблон «Ярлык на рабочем столе» ----------
// Готовый самодостаточный PowerShell-сниппет: использует $LDIR (абсолютный путь
// к папке лаунчера), поэтому работает и с флешки, и из сети (\\server\share\...),
// и с сетевого диска — без внешних файлов. Нужно лишь заполнить 3 переменные.
function iconFileNameForTemplate(val) {
  if (!val) return "icon.ico";
  const file = String(val).split(/[\\/]/).pop();
  return file && file.includes(".") ? file : "icon.ico";
}

function shortcutTemplate(name, icon) {
  return `$target = "<путь к файлу, папке или URL>"
$shortcutName = "${name}"
$iconName = "${icon}"

$scriptDir = $LDIR
$desktop = [Environment]::GetFolderPath("Desktop")
$scPath = Join-Path $desktop "$shortcutName.lnk"
$iconSource = Join-Path (Join-Path $scriptDir "icons") $iconName
$iconDestDir = Join-Path $env:USERPROFILE "Pictures\\icons"
$iconDest = Join-Path $iconDestDir $iconName
# Только -LiteralPath: обычный Test-Path и Copy-Item считают [ ] шаблоном,
# и путь с папкой вида «Общая [2026]» не находится, хотя файл существует.
if (Test-Path -LiteralPath $iconSource) {
    if (-not (Test-Path -LiteralPath $iconDestDir)) { New-Item -ItemType Directory -Path $iconDestDir -Force | Out-Null }
    Copy-Item -LiteralPath $iconSource -Destination $iconDest -Force
} else {
    Write-Host "Иконка не найдена: $iconSource — ярлык будет без иконки." -ForegroundColor Yellow
    Write-Host "Проверьте имя файла в папке icons; если лаунчер запущен от админа, сетевой диск может быть недоступен." -ForegroundColor DarkGray
}
$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($scPath)
$sc.TargetPath = $target
if ($target -notmatch "^[a-z]+://") { $sc.WorkingDirectory = Split-Path $target -Parent }
if (Test-Path -LiteralPath $iconDest) { $sc.IconLocation = "$iconDest,0" }
$sc.Save()
Write-Host "Ярлык создан: $scPath" -ForegroundColor Green`;
}

document.getElementById("btnShortcutTemplate").addEventListener("click", () => {
  const textarea = document.getElementById("btnCommandInput");
  const name = (document.getElementById("btnNameInput").value || "Мой ярлык").replace(/"/g, '`"');
  const icon = iconFileNameForTemplate(document.getElementById("btnIconInput").value);
  const tpl = shortcutTemplate(name, icon);
  textarea.value = textarea.value.trim() ? textarea.value.trim() + "\n" + tpl : tpl;
  // Шаблон — это PowerShell, и админ для ярлыка на своём рабочем столе не нужен
  // (при запуске от админа ярлык попал бы на рабочий стол админа).
  document.getElementById("btnPowershellInput").checked = true;
  document.getElementById("btnAdminInput").checked = false;
  updateProgressOption();
  updateButtonPreview();
  textarea.focus();
});

document.getElementById("buttonSubmit").addEventListener("click", async () => {
  const name = document.getElementById("btnNameInput").value.trim();
  const command = document.getElementById("btnCommandInput").value.trim();
  if (!name || !command) {
    showToast("Укажите название и команду", "error");
    return;
  }
  const comment = document.getElementById("btnCommentInput").value.trim();
  const icon = document.getElementById("btnIconInput").value.trim();
  const isConsole = document.getElementById("btnConsoleInput").checked;
  const isPowershell = document.getElementById("btnPowershellInput").checked;
  const isAdmin = document.getElementById("btnAdminInput").checked;
  const isProgress = document.getElementById("btnProgressInput").checked;
  const targetGroupId = document.getElementById("btnGroupSelect").value;
  const targetGroup = state.config.groups.find((g) => g.id === targetGroupId) || editingButtonRef.group;

  if (editingButtonRef.button) {
    Object.assign(editingButtonRef.button, {
      name,
      command,
      comment,
      console: isConsole,
      powershell: isPowershell,
      admin: isAdmin,
      progress: isProgress,
      icon,
    });
    if (targetGroup.id !== editingButtonRef.group.id) {
      editingButtonRef.group.buttons = editingButtonRef.group.buttons.filter(
        (b) => b.id !== editingButtonRef.button.id
      );
      targetGroup.buttons.push(editingButtonRef.button);
      state.activeGroupId = targetGroup.id;
    }
  } else {
    targetGroup.buttons.push({
      id: uid("btn"),
      name,
      command,
      comment,
      console: isConsole,
      powershell: isPowershell,
      admin: isAdmin,
      progress: isProgress,
      icon,
    });
    state.activeGroupId = targetGroup.id;
  }
  await persist();
  closeModal("buttonModal");
  render();
});

// ---------- Смена пароля ----------
document.getElementById("passwordSettingsBtn").addEventListener("click", () => {
  document.getElementById("oldPasswordInput").value = "";
  document.getElementById("newPasswordInput").value = "";
  document.getElementById("changePasswordError").textContent = "";
  openModal("changePasswordModal");
});

document.getElementById("changePasswordSubmit").addEventListener("click", async () => {
  const oldPw = document.getElementById("oldPasswordInput").value;
  const newPw = document.getElementById("newPasswordInput").value;
  try {
    await invoke("set_password", { oldPassword: oldPw, newPassword: newPw });
    closeModal("changePasswordModal");
    showToast(newPw ? "Пароль обновлён" : "Защита паролем отключена", "success");
  } catch (err) {
    document.getElementById("changePasswordError").textContent = String(err);
  }
});

// ---------- Настройки ----------
document.getElementById("settingsBtn").addEventListener("click", () => {
  document.getElementById("appNameInput").value = state.config.app_name || "LAUNCHER";
  document.getElementById("appLogoInput").value = state.config.app_logo || "L";
  document.getElementById("minimizeToggleInput").checked = state.config.minimize_on_launch !== false;
  openModal("settingsModal");
});

document.getElementById("settingsSubmit").addEventListener("click", async () => {
  const name = document.getElementById("appNameInput").value.trim() || "LAUNCHER";
  const logo = document.getElementById("appLogoInput").value.trim() || "L";
  const minimize = document.getElementById("minimizeToggleInput").checked;

  state.config.app_name = name;
  state.config.app_logo = logo;
  state.config.minimize_on_launch = minimize;

  await persist();
  await applyBranding();
  closeModal("settingsModal");
  showToast("Настройки сохранены", "success");
});

// ---------- Экспорт/Импорт ----------
document.getElementById("exportConfigBtn").addEventListener("click", async () => {
  try {
    const path = await invoke("export_config");
    showToast("Конфигурация экспортирована: " + path, "success");
  } catch (err) {
    showToast("Ошибка экспорта: " + err, "error");
  }
});

document.getElementById("importConfigBtn").addEventListener("click", async () => {
  try {
    await invoke("import_config");
    await loadConfig();
    showToast("Конфигурация импортирована", "success");
  } catch (err) {
    showToast("Ошибка импорта: " + err, "error");
  }
});

// ---------- Drag & Drop (мышь, pointer-based) ----------
let dragState = null;
let dropIndex = -1;
let suppressNextClick = 0;

function clearDropMarkers() {
  dropIndex = -1;
  document.querySelectorAll(".tile.drop-before, .tile.drop-after").forEach((el) =>
    el.classList.remove("drop-before", "drop-after")
  );
  document.getElementById("buttonGrid").classList.remove("drop-here");
  document.querySelectorAll(".group-item.drop-target").forEach((el) =>
    el.classList.remove("drop-target")
  );
}

function getDropIndex(grid, x, y) {
  const tiles = [...grid.querySelectorAll(".tile:not(.dragging)")];
  for (let i = 0; i < tiles.length; i++) {
    const r = tiles[i].getBoundingClientRect();
    if (y >= r.top && y <= r.bottom) {
      if (x < r.left + r.width / 2) return i;
    } else if (y < r.top) {
      return i;
    }
  }
  return tiles.length;
}

function markDropIndex(grid, idx) {
  if (idx === dropIndex) return;
  clearDropMarkers();
  dropIndex = idx;
  const tiles = [...grid.querySelectorAll(".tile:not(.dragging)")];
  if (tiles.length === 0) {
    grid.classList.add("drop-here");
  } else if (idx === 0) {
    tiles[0].classList.add("drop-before");
  } else if (idx >= tiles.length) {
    tiles[tiles.length - 1].classList.add("drop-after");
  } else {
    tiles[idx].classList.add("drop-before");
  }
}

function tileGhostHtml(btn) {
  const icon = btn.icon && !isImagePath(btn.icon) ? btn.icon : "▶";
  return `<span class="drag-ghost-icon">${escapeHtml(icon)}</span><span class="drag-ghost-name">${escapeHtml(btn.name)}</span>`;
}

function groupGhostHtml(g) {
  return `<span class="drag-ghost-icon">${escapeHtml((g.name || "G").slice(0, 1))}</span><span class="drag-ghost-name">${escapeHtml(g.name)}</span>`;
}

function startDrag(type, id, fromGroupId, x, y, sourceEl, ghostHtml) {
  cancelDrag();
  dragState = { type, id, fromGroupId, x, y, active: false, sourceEl, ghost: null, ghostHtml };
}

function ensureGhost(d) {
  if (d.ghost) return;
  const ghost = document.createElement("div");
  ghost.className = "drag-ghost";
  ghost.innerHTML = d.ghostHtml;
  document.body.appendChild(ghost);
  d.ghost = ghost;
}

function cancelDrag() {
  const d = dragState;
  if (!d) return;
  if (d.ghost) d.ghost.remove();
  if (d.sourceEl) d.sourceEl.classList.remove("dragging");
  document.body.classList.remove("dragging");
  clearDropMarkers();
  dragState = null;
}

function updateDrag(x, y) {
  const d = dragState;
  if (!d) return;
  if (!d.active) {
    if (Math.hypot(x - d.x, y - d.y) < 5) return;
    d.active = true;
    ensureGhost(d);
    if (d.sourceEl) d.sourceEl.classList.add("dragging");
    document.body.classList.add("dragging");
  }
  const gw = d.ghost.offsetWidth;
  const gh = d.ghost.offsetHeight;
  d.ghost.style.left = Math.round(x - gw / 2) + "px";
  d.ghost.style.top = Math.round(y - gh - 14) + "px";
  highlightDropTarget(x, y);
}

function highlightDropTarget(x, y) {
  clearDropMarkers();
  const el = document.elementFromPoint(x, y);
  if (!el || !dragState || !dragState.active) return;
  if (dragState.type === "button") {
    const groupItem = el.closest(".group-item");
    if (groupItem && groupItem.dataset.groupId !== dragState.fromGroupId) {
      groupItem.classList.add("drop-target");
      return;
    }
    const grid = document.getElementById("buttonGrid");
    if (grid && grid.contains(el) && !state.searchQuery.trim()) {
      markDropIndex(grid, getDropIndex(grid, x, y));
    }
  } else if (dragState.type === "group") {
    const groupItem = el.closest(".group-item");
    if (groupItem && groupItem.dataset.groupId !== dragState.id) {
      groupItem.classList.add("drop-target");
    }
  }
}

async function finishDrag(x, y) {
  const d = dragState;
  if (!d) return;
  let didDrop = false;
  if (d.active) {
    const el = document.elementFromPoint(x, y);
    if (el) {
      const groups = state.config.groups;
      if (d.type === "button") {
        const groupItem = el.closest(".group-item");
        if (groupItem) {
          const fromGroup = groups.find((gg) => gg.id === d.fromGroupId);
          const btn = fromGroup && fromGroup.buttons.find((b) => b.id === d.id);
          const targetGroup = groups.find((gg) => gg.id === groupItem.dataset.groupId);
          if (btn && fromGroup && targetGroup) {
            fromGroup.buttons = fromGroup.buttons.filter((b) => b.id !== btn.id);
            targetGroup.buttons.push(btn);
            state.activeGroupId = targetGroup.id;
            didDrop = true;
          }
        } else {
          const grid = document.getElementById("buttonGrid");
          if (grid && grid.contains(el) && !state.searchQuery.trim()) {
            const fromGroup = groups.find((gg) => gg.id === d.fromGroupId);
            const btn = fromGroup && fromGroup.buttons.find((b) => b.id === d.id);
            const targetGroup = activeGroup();
            if (btn && fromGroup && targetGroup) {
              const oldIdx = fromGroup.buttons.indexOf(btn);
              fromGroup.buttons.splice(oldIdx, 1);
              const insertIdx = Math.min(getDropIndex(grid, x, y), targetGroup.buttons.length);
              targetGroup.buttons.splice(insertIdx, 0, btn);
              state.activeGroupId = targetGroup.id;
              didDrop = true;
            }
          }
        }
      } else if (d.type === "group") {
        const groupItem = el.closest(".group-item");
        if (groupItem && groupItem.dataset.groupId !== d.id) {
          const dragGroup = groups.find((gg) => gg.id === d.id);
          const target = groups.find((gg) => gg.id === groupItem.dataset.groupId);
          if (dragGroup && target) {
            const dragIdx = groups.findIndex((gg) => gg.id === d.id);
            const targetIdx = groups.findIndex((gg) => gg.id === target.id);
            const rect = groupItem.getBoundingClientRect();
            const before = y < rect.top + rect.height / 2;
            groups.splice(dragIdx, 1);
            const newTargetIdx = dragIdx < targetIdx ? targetIdx - 1 : targetIdx;
            groups.splice(newTargetIdx + (before ? 0 : 1), 0, dragGroup);
            didDrop = true;
          }
        }
      }
    }
  }
  cancelDrag();
  if (d.active) suppressNextClick = Date.now();
  if (didDrop) {
    await persist();
    render();
  }
}

document.addEventListener("mousemove", (e) => {
  updateDrag(e.clientX, e.clientY);
});
document.addEventListener("mouseup", (e) => {
  finishDrag(e.clientX, e.clientY);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && dragState) {
    cancelDrag();
    return;
  }
  const tag = (e.target && e.target.tagName ? e.target.tagName : "").toLowerCase();
  const typing = tag === "input" || tag === "textarea" || tag === "select";
  const openModals = [...document.querySelectorAll(".modal-overlay.open")];

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
    if (openModals.length === 0) {
      e.preventDefault();
      focusSearch();
    }
    return;
  }
  if (e.key === "/" && !typing && openModals.length === 0) {
    e.preventDefault();
    focusSearch();
    return;
  }
  if (e.key === "Escape") {
    if (openModals.length > 0) {
      const top = openModals[openModals.length - 1];
      if (top.id === "confirmModal") document.getElementById("confirmCancel").click();
      else closeModal(top.id);
      e.preventDefault();
      return;
    }
    if (document.activeElement === searchInput) searchInput.blur();
    if (state.searchQuery) {
      clearSearch();
      e.preventDefault();
    }
    return;
  }
  if (e.key === "Enter") {
    if (document.getElementById("confirmModal").classList.contains("open")) {
      if (tag === "button") return; // пусть нажатая кнопка обработает Enter сама
      e.preventDefault();
      document.getElementById("confirmOk").click();
      return;
    }
    if (document.getElementById("groupModal").classList.contains("open") && e.target.id === "groupNameInput") {
      e.preventDefault();
      document.getElementById("groupSubmit").click();
      return;
    }
    if (document.getElementById("settingsModal").classList.contains("open") && (e.target.id === "appNameInput" || e.target.id === "appLogoInput")) {
      e.preventDefault();
      document.getElementById("settingsSubmit").click();
      return;
    }
    if (document.getElementById("changePasswordModal").classList.contains("open") && (e.target.id === "oldPasswordInput" || e.target.id === "newPasswordInput")) {
      e.preventDefault();
      document.getElementById("changePasswordSubmit").click();
      return;
    }
  }
});
document.addEventListener("click", (e) => {
  if (Date.now() - suppressNextClick < 500) {
    suppressNextClick = 0;
    e.stopPropagation();
    e.preventDefault();
  }
}, true);

// ---------- Инициализация ----------
async function initVersionLabel() {
  const el = document.getElementById("versionLabel");
  try {
    const v = await window.__TAURI__.app.getVersion();
    const parts = String(v).split(".");
    el.textContent = `Версия ${parts[0]}.${parts[1]}`;
  } catch {
    el.textContent = "";
  }
}

updateLockUI();
initVersionLabel();
loadConfig();
