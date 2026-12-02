'use strict';

(function () {
  let employers = [];
  let editingUuid = null;

  async function boot() {
    const user = await Api.ensureAuth({ requireAdmin: true });
    if (!user) return;
    App.renderNav('employers');
    await loadEmployers();
  }

  function clientFilter() {
    const q = document.getElementById('empQ').value.trim().toLowerCase();
    const enabled = document.getElementById('empEnabled').value;
    return employers.filter((e) => {
      if (enabled === 'true' && !e.enabled) return false;
      if (enabled === 'false' && e.enabled) return false;
      if (!q) return true;
      const hay = `${e.name} ${e.code || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }

  function renderTable() {
    const rows = clientFilter();
    document.getElementById('employerRows').innerHTML = rows.map((e) => {
      const site = e.website ? App.safeUrl(e.website) : null;
      const siteCell = site
        ? `<a href="${App.escapeHtml(site)}" target="_blank" rel="noopener noreferrer">${App.escapeHtml(e.website)}</a>`
        : App.escapeHtml(e.website || '—');
      return `
      <tr>
        <td>${App.escapeHtml(e.name)}</td>
        <td class="mono">${App.escapeHtml(e.code || '—')}</td>
        <td>${App.escapeHtml(e.industry || '—')}</td>
        <td>${siteCell}</td>
        <td>${e.enabled ? 'Да' : 'Нет'}</td>
        <td class="toolbar" style="margin:0">
          <button type="button" data-edit="${e.uuid}">Изменить</button>
          <button type="button" data-toggle="${e.uuid}">${e.enabled ? 'Отключить' : 'Включить'}</button>
        </td>
      </tr>`;
    }).join('') || '<tr><td colspan="6" class="muted">Записей нет</td></tr>';

    document.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => openForm(employers.find((x) => x.uuid === btn.dataset.edit)));
    });
    document.querySelectorAll('[data-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => toggleEnabled(btn.dataset.toggle));
    });
  }

  async function loadEmployers() {
    const err = document.getElementById('employersError');
    err.textContent = '';
    try {
      employers = await Api.request('GET', '/api/employers?onlyEnabled=false');
      renderTable();
    } catch (e) {
      App.handleApiError(e, err);
    }
  }

  function openForm(employer) {
    editingUuid = employer ? employer.uuid : null;
    document.getElementById('empFormTitle').textContent = employer ? 'Изменить работодателя' : 'Новый работодатель';
    document.getElementById('empUuid').value = employer ? employer.uuid : '';
    document.getElementById('empName').value = employer ? employer.name : '';
    document.getElementById('empCode').value = employer ? (employer.code || '') : '';
    document.getElementById('empIndustry').value = employer ? (employer.industry || '') : '';
    document.getElementById('empWebsite').value = employer ? (employer.website || '') : '';
    document.getElementById('empEnabledFlag').checked = employer ? employer.enabled : true;
    document.getElementById('empFormError').textContent = '';
    App.openDialog(document.getElementById('employerModal'), document.getElementById('createEmployerBtn'));
  }

  function bodyFromForm() {
    const name = document.getElementById('empName').value.trim();
    const code = document.getElementById('empCode').value.trim();
    const industry = document.getElementById('empIndustry').value.trim();
    const website = document.getElementById('empWebsite').value.trim();
    const enabled = document.getElementById('empEnabledFlag').checked;
    const body = { name, enabled };
    if (code) body.code = code;
    if (industry) body.industry = industry;
    if (website) body.website = website;
    return body;
  }

  async function toggleEnabled(uuid) {
    const emp = employers.find((e) => e.uuid === uuid);
    if (!emp) return;
    const body = {
      name: emp.name,
      code: emp.code,
      industry: emp.industry,
      website: emp.website,
      enabled: !emp.enabled
    };
    try {
      await Api.request('PUT', `/api/employers/${uuid}`, body);
      await loadEmployers();
      App.showToast(emp.enabled ? 'Работодатель отключён' : 'Работодатель включён');
    } catch (e) {
      App.handleApiError(e, document.getElementById('employersError'));
    }
  }

  document.getElementById('createEmployerBtn').addEventListener('click', () => openForm(null));
  document.getElementById('empSearchBtn').addEventListener('click', renderTable);
  document.getElementById('empQ').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') renderTable();
  });
  document.getElementById('empEnabled').addEventListener('change', renderTable);

  document.getElementById('employerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('empFormError');
    errEl.textContent = '';
    const name = document.getElementById('empName').value.trim();
    if (name.length < 2 || name.length > 150) {
      errEl.textContent = 'Название: 2–150 символов';
      return;
    }
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const body = bodyFromForm();
      if (editingUuid) {
        await Api.request('PUT', `/api/employers/${editingUuid}`, body);
      } else {
        await Api.request('POST', '/api/employers', body);
      }
      App.closeDialog(document.getElementById('employerModal'));
      await loadEmployers();
      App.showToast('Сохранено');
    } catch (err) {
      if (err.data && err.data.fields) {
        App.applyFieldErrors(err.data.fields, { name: 'empName', code: 'empCode' });
      }
      App.handleApiError(err, errEl);
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('empFormCancel').addEventListener('click', () => {
    App.closeDialog(document.getElementById('employerModal'));
  });

  boot();
})();