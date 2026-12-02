'use strict';

(function () {
  const state = {
    page: 0,
    size: 20,
    totalPages: 0,
    totalElements: 0,
    sortField: 'createdAt',
    sortDir: 'desc',
    selected: new Set(),
    rows: [],
    importFile: null,
    importPreviewKey: null,
    listGen: 0
  };

  function canMutate() {
    return Api.canEdit();
  }

  function readFiltersFromUrl() {
    const p = new URLSearchParams(location.search);
    const map = {
      q: 'fQ', employerUuid: 'fEmployer', status: 'fStatus', remote: 'fRemote',
      priority: 'fPriority', tag: 'fTag', archived: 'fArchived',
      salaryFrom: 'fSalaryFrom', salaryTo: 'fSalaryTo'
    };
    Object.entries(map).forEach(([k, id]) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (p.has(k)) el.value = p.get(k);
    });
    if (p.has('page')) state.page = Math.max(0, Number(p.get('page')) || 0);
    if (p.has('size')) state.size = Number(p.get('size')) || 20;
    const sort = p.get('sort');
    if (sort && sort.includes(',')) {
      const [f, d] = sort.split(',');
      state.sortField = f;
      state.sortDir = d;
    }
  }

  function writeFiltersToUrl() {
    const p = filterParams();
    p.delete('page');
    p.delete('size');
    p.delete('sort');
    p.set('page', String(state.page));
    p.set('size', String(state.size));
    p.set('sort', `${state.sortField},${state.sortDir}`);
    const qs = p.toString();
    history.replaceState(null, '', qs ? `${location.pathname}?${qs}` : location.pathname);
  }

  function filterParams() {
    const p = new URLSearchParams();
    const map = {
      q: 'fQ', employerUuid: 'fEmployer', status: 'fStatus', remote: 'fRemote',
      priority: 'fPriority', tag: 'fTag', archived: 'fArchived',
      salaryFrom: 'fSalaryFrom', salaryTo: 'fSalaryTo'
    };
    Object.entries(map).forEach(([k, id]) => {
      const v = document.getElementById(id).value;
      if (v !== '') p.set(k, v);
    });
    p.set('page', String(state.page));
    p.set('size', String(state.size));
    p.set('sort', `${state.sortField},${state.sortDir}`);
    return p;
  }

  function exportParams() {
    const p = filterParams();
    p.delete('page');
    p.delete('size');
    p.delete('sort');
    return p;
  }

  function validateSalaryFilter() {
    const from = document.getElementById('fSalaryFrom').value;
    const to = document.getElementById('fSalaryTo').value;
    const err = document.getElementById('listError');
    if (from !== '' && Number(from) < 0) {
      err.textContent = 'Зарплата «от» не может быть отрицательной';
      return false;
    }
    if (to !== '' && Number(to) < 0) {
      err.textContent = 'Зарплата «до» не может быть отрицательной';
      return false;
    }
    if (from !== '' && to !== '' && Number(to) < Number(from)) {
      err.textContent = '«До» не может быть меньше «от»';
      return false;
    }
    return true;
  }

  function applySelectionColumnVisibility() {
    const show = canMutate();
    document.querySelectorAll('.col-select').forEach((el) => {
      el.classList.toggle('hidden', !show);
    });
    const bulk = document.getElementById('bulkPanel');
    if (bulk) bulk.classList.toggle('hidden', !show);
    if (!show) state.selected.clear();
  }

  async function loadEmployers() {
    const list = await Api.request('GET', '/api/employers?onlyEnabled=false');
    const sel = document.getElementById('fEmployer');
    const current = sel.value;
    sel.innerHTML =
      '<option value="">Все</option>' + list.map((e) =>
        `<option value="${e.uuid}">${App.escapeHtml(e.name)}</option>`).join('');
    if (current) sel.value = current;
  }

  function updateSelectionUi() {
    const countEl = document.getElementById('selectedCount');
    if (countEl) countEl.textContent = `Выбрано: ${state.selected.size}`;
    const clearBtn = document.getElementById('clearSelectionBtn');
    if (clearBtn) clearBtn.classList.toggle('hidden', state.selected.size === 0);
    const has = state.selected.size > 0;
    const editBtn = document.getElementById('editSelectedBtn');
    if (editBtn) editBtn.disabled = state.selected.size !== 1;
    const arch = document.getElementById('archiveSelectedBtn');
    if (arch) arch.disabled = !has;
    const rest = document.getElementById('restoreSelectedBtn');
    if (rest) rest.disabled = !has;
    const allOnPage = state.rows.length > 0 && state.rows.every((r) => state.selected.has(r.uuid));
    const someOnPage = state.rows.some((r) => state.selected.has(r.uuid));
    const selectAll = document.getElementById('selectAll');
    if (selectAll) {
      selectAll.checked = allOnPage && state.rows.length > 0;
      selectAll.indeterminate = someOnPage && !allOnPage;
    }
  }

  function vacancyListUrl(uuid) {
    const back = location.search ? `vacancies.html${location.search}` : 'vacancies.html';
    return `vacancy.html?uuid=${encodeURIComponent(uuid)}&back=${encodeURIComponent(back)}`;
  }

  function updateSortMarks() {
    document.querySelectorAll('th.sortable').forEach((th) => {
      const field = th.dataset.sort;
      const active = field === state.sortField;
      th.classList.toggle('is-active', active);
      th.setAttribute('aria-sort', active ? (state.sortDir === 'asc' ? 'ascending' : 'descending') : 'none');
      const mark = th.querySelector('.sort-mark');
      if (mark) mark.textContent = active ? (state.sortDir === 'asc' ? '↑' : '↓') : '';
    });
  }

  async function loadVacancies() {
    if (!validateSalaryFilter()) return;
    const gen = ++state.listGen;
    const err = document.getElementById('listError');
    err.textContent = '';
    const tbody = document.getElementById('vacancyRows');
    if (tbody) tbody.innerHTML = '<tr><td colspan="10" class="muted">Загрузка…</td></tr>';
    try {
      const data = await Api.request('GET', `/api/vacancies?${filterParams()}`);
      if (gen !== state.listGen) return;
      state.rows = data.content || [];
      state.totalPages = data.totalPages;
      state.totalElements = data.totalElements;
      if (state.page > 0 && state.page >= state.totalPages && state.totalPages > 0) {
        state.page = state.totalPages - 1;
        await loadVacancies();
        return;
      }
      writeFiltersToUrl();
      const meta = document.getElementById('vacancyMeta');
      if (meta) {
        const from = data.page * data.size + (state.rows.length ? 1 : 0);
        const to = data.page * data.size + state.rows.length;
        meta.textContent = state.rows.length
          ? `Показано ${from}–${to} из ${data.totalElements}`
          : 'Записей нет';
      }
      document.getElementById('pageLabel').textContent =
        `Стр. ${data.page + 1} / ${Math.max(data.totalPages, 1)}`;
      document.getElementById('prevPage').disabled = data.page <= 0;
      document.getElementById('nextPage').disabled = data.page + 1 >= data.totalPages;

      const colSpan = canMutate() ? 10 : 9;
      if (!state.rows.length) {
        const filtersActive = [...document.querySelectorAll('.filters input, .filters select')]
          .some((el) => el.id !== 'fArchived' && el.value !== ''
            || (el.id === 'fArchived' && el.value !== 'false'));
        tbody.innerHTML =
          `<tr><td colspan="${colSpan}" class="muted">${filtersActive ? 'Ничего не найдено по фильтрам' : 'Список пуст'}</td></tr>`;
      } else {
        tbody.innerHTML = state.rows.map((v) => {
          const arch = v.archived ? ' <span class="stamp">В архиве</span>' : '';
          const selectCell = canMutate()
            ? `<td class="col-select"><input type="checkbox" data-id="${v.uuid}" aria-label="Выбрать" ${state.selected.has(v.uuid) ? 'checked' : ''}/></td>`
            : '';
          return `
      <tr class="${state.selected.has(v.uuid) ? 'is-selected' : ''}" data-uuid="${v.uuid}">
        ${selectCell}
        <td><a class="code" href="${vacancyListUrl(v.uuid)}">${App.escapeHtml(v.code)}</a></td>
        <td><a href="${vacancyListUrl(v.uuid)}">${App.escapeHtml(v.title)}</a>${arch}</td>
        <td>${App.escapeHtml(v.employerName)}</td>
        <td>${App.STATUS_LABEL[v.status] || App.escapeHtml(v.status)}</td>
        <td class="num mono">${App.moneyRange(v.salaryMin, v.salaryMax)}</td>
        <td>${[...(v.tags || [])].map((t) => `<span class="tag">${App.escapeHtml(t)}</span>`).join('')}</td>
        <td>${v.remote ? 'Да' : 'Нет'}</td>
        <td><span class="stamp ${String(v.priority).toLowerCase()}">${App.PRIORITY_LABEL[v.priority] || App.escapeHtml(v.priority)}</span></td>
        <td class="mono">${App.when(v.createdAt)}</td>
      </tr>`;
        }).join('');
      }

      tbody.querySelectorAll('input[type=checkbox]').forEach((cb) => {
        cb.addEventListener('change', () => {
          if (cb.checked) state.selected.add(cb.dataset.id);
          else state.selected.delete(cb.dataset.id);
          const tr = cb.closest('tr');
          if (tr) tr.classList.toggle('is-selected', cb.checked);
          updateSelectionUi();
        });
      });
      updateSortMarks();
      updateSelectionUi();
    } catch (e) {
      if (gen !== state.listGen) return;
      const colSpan = canMutate() ? 10 : 9;
      tbody.innerHTML = `<tr><td colspan="${colSpan}" class="error">Не удалось загрузить список</td></tr>`;
      App.handleApiError(e, err);
    }
  }

  function resetImportPreview() {
    state.importPreviewKey = null;
    document.getElementById('importSummary').textContent = '';
    document.getElementById('importIssues').innerHTML = '';
    document.getElementById('importApplyIssues').innerHTML = '';
    document.getElementById('importApplyBtn').disabled = true;
  }

  async function runImportPreview() {
    if (!state.importFile) return;
    const mode = document.getElementById('importMode').value;
    const form = new FormData();
    form.append('file', state.importFile);
    const errEl = document.getElementById('importError');
    errEl.textContent = '';
    try {
      const preview = await Api.request('POST', `/api/vacancies/import/preview?mode=${mode}`, form);
      state.importPreviewKey = `${state.importFile.name}:${state.importFile.size}:${mode}`;
      document.getElementById('importSummary').textContent =
        `Всего строк: ${preview.totalRows}, корректных: ${preview.validRows}, с ошибками: ${preview.invalidRows}`;
      document.getElementById('importIssues').innerHTML = (preview.issues || [])
        .map((i) => `<div>Строка ${i.row}: ${App.escapeHtml(i.message)}</div>`).join('')
        || '<div class="ok">Ошибок разбора нет</div>';
      document.getElementById('importApplyIssues').innerHTML = '';
      document.getElementById('importApplyBtn').disabled = !(preview.validRows > 0);
    } catch (err) {
      resetImportPreview();
      App.handleApiError(err, errEl);
    }
  }

  async function boot() {
    const user = await Api.ensureAuth();
    if (!user) return;
    App.renderNav('vacancies');
    applySelectionColumnVisibility();
    readFiltersFromUrl();
    document.getElementById('pageSize').value = String(state.size);
    await loadEmployers();
    await loadVacancies();
  }

  document.getElementById('searchBtn').addEventListener('click', async () => {
    state.page = 0;
    state.selected.clear();
    await loadVacancies();
  });

  document.querySelectorAll('.filters input').forEach((input) => {
    input.addEventListener('keydown', async (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        state.page = 0;
        state.selected.clear();
        await loadVacancies();
      }
    });
  });

  document.getElementById('resetBtn').addEventListener('click', async () => {
    ['fQ', 'fEmployer', 'fStatus', 'fRemote', 'fPriority', 'fTag', 'fSalaryFrom', 'fSalaryTo'].forEach((id) => {
      document.getElementById(id).value = '';
    });
    document.getElementById('fArchived').value = 'false';
    state.page = 0;
    state.selected.clear();
    await loadVacancies();
  });

  document.getElementById('prevPage').addEventListener('click', async () => {
    if (state.page > 0) {
      state.page--;
      await loadVacancies();
    }
  });

  document.getElementById('nextPage').addEventListener('click', async () => {
    if (state.page + 1 < state.totalPages) {
      state.page++;
      await loadVacancies();
    }
  });

  document.getElementById('pageSize').addEventListener('change', async (e) => {
    state.size = Number(e.target.value);
    state.page = 0;
    await loadVacancies();
  });

  document.querySelectorAll('th.sortable').forEach((th) => {
    th.addEventListener('click', async () => {
      const field = th.dataset.sort;
      if (state.sortField === field) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      else {
        state.sortField = field;
        state.sortDir = field === 'title' ? 'asc' : 'desc';
      }
      state.page = 0;
      await loadVacancies();
    });
  });

  document.getElementById('selectAll').addEventListener('change', (e) => {
    state.rows.forEach((r) => {
      if (e.target.checked) state.selected.add(r.uuid);
      else state.selected.delete(r.uuid);
    });
    loadVacancies();
  });

  document.getElementById('clearSelectionBtn').addEventListener('click', () => {
    state.selected.clear();
    loadVacancies();
  });

  document.getElementById('editSelectedBtn').addEventListener('click', () => {
    const uuid = [...state.selected][0];
    if (uuid) location.href = `edit.html?uuid=${encodeURIComponent(uuid)}`;
  });

  async function bulk(action, extra = {}, confirmMsg) {
    if (!state.selected.size) {
      App.showToast('Сначала отметьте вакансии в таблице', 'warn');
      return;
    }
    if (confirmMsg && !App.confirmAction(confirmMsg.replace('{n}', state.selected.size))) return;
    const uuids = [...state.selected];
    try {
      const result = await Api.request('POST', '/api/vacancies/bulk', { action, uuids, ...extra });
      const failed = result.failed || [];
      const okSet = new Set(result.successful || []);
      failed.forEach((f) => state.selected.add(f.uuid));
      okSet.forEach((id) => state.selected.delete(id));
      let msg = `Обработано: ${result.processed ?? okSet.size}`;
      if (failed.length) {
        msg += `, ошибок: ${failed.length}`;
        const list = document.getElementById('bulkFailures');
        if (list) {
          list.classList.remove('hidden');
          list.innerHTML = failed.map((f) =>
            `<div>${App.escapeHtml(f.uuid)}: ${App.escapeHtml(f.error)}</div>`).join('');
        }
      } else {
        document.getElementById('bulkFailures')?.classList.add('hidden');
      }
      App.showToast(msg, failed.length ? 'warn' : '');
      await loadVacancies();
    } catch (e) {
      App.handleApiError(e, document.getElementById('listError'));
    }
  }

  document.getElementById('bulkArchive').addEventListener('click', () =>
    bulk('ARCHIVE', {}, 'Архивировать {n} вакансий?'));
  document.getElementById('bulkRestore').addEventListener('click', () =>
    bulk('RESTORE', {}, 'Восстановить {n} вакансий?'));
  document.getElementById('archiveSelectedBtn').addEventListener('click', () =>
    bulk('ARCHIVE', {}, 'Архивировать {n} вакансий?'));
  document.getElementById('restoreSelectedBtn').addEventListener('click', () =>
    bulk('RESTORE', {}, 'Восстановить {n} вакансий?'));
  document.getElementById('bulkStatusBtn').addEventListener('click', () => {
    const status = document.getElementById('bulkStatus').value;
    if (!status) {
      App.showToast('Выберите статус', 'warn');
      return;
    }
    bulk('CHANGE_STATUS', { status });
  });
  document.getElementById('bulkAddTag').addEventListener('click', () => {
    const tag = document.getElementById('bulkTag').value.trim();
    if (!tag) {
      App.showToast('Укажите тег', 'warn');
      return;
    }
    if (tag.length > 50) {
      App.showToast('Тег до 50 символов', 'warn');
      return;
    }
    bulk('ADD_TAG', { tag });
  });
  document.getElementById('bulkRemoveTag').addEventListener('click', () => {
    const tag = document.getElementById('bulkTag').value.trim();
    if (!tag) {
      App.showToast('Укажите тег', 'warn');
      return;
    }
    bulk('REMOVE_TAG', { tag });
  });

  document.getElementById('exportBtn').addEventListener('click', async () => {
    try {
      await Api.download(`/api/vacancies/export?${exportParams()}`, 'vacancies.csv');
    } catch (e) {
      App.showToast(App.formatApiError(e), 'warn');
    }
  });

  document.getElementById('importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    state.importFile = file;
    resetImportPreview();
    document.getElementById('importModal').classList.remove('hidden');
    await runImportPreview();
  });

  document.getElementById('importMode').addEventListener('change', async () => {
    if (state.importFile) {
      resetImportPreview();
      await runImportPreview();
    }
  });

  document.getElementById('importCancelBtn').addEventListener('click', () => {
    App.closeDialog(document.getElementById('importModal'));
    state.importFile = null;
    resetImportPreview();
  });

  document.getElementById('importApplyBtn').addEventListener('click', async () => {
    if (!state.importFile) return;
    const mode = document.getElementById('importMode').value;
    const key = `${state.importFile.name}:${state.importFile.size}:${mode}`;
    if (state.importPreviewKey !== key) {
      App.showToast('Сначала получите предпросмотр для этой пары файл/режим', 'warn');
      return;
    }
    const form = new FormData();
    form.append('file', state.importFile);
    const btn = document.getElementById('importApplyBtn');
    const modal = document.getElementById('importModal');
    modal.dataset.busy = '1';
    btn.disabled = true;
    try {
      const result = await Api.request('POST', `/api/vacancies/import/apply?mode=${mode}`, form);
      document.getElementById('importApplyIssues').innerHTML = (result.issues || [])
        .map((i) => `<div>Строка ${i.row}: ${App.escapeHtml(i.message)}</div>`).join('')
        || '<div class="ok">Ошибок применения нет</div>';
      App.showToast(`Применено: ${result.applied}, пропущено: ${result.skipped}`);
      state.importFile = null;
      state.importPreviewKey = null;
      App.closeDialog(modal);
      resetImportPreview();
      await loadVacancies();
    } catch (err) {
      App.handleApiError(err, document.getElementById('importError'));
    } finally {
      delete modal.dataset.busy;
      btn.disabled = false;
    }
  });

  document.getElementById('retryListBtn')?.addEventListener('click', loadVacancies);

  boot();
})();