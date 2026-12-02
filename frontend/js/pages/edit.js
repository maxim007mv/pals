'use strict';

(function () {
  const params = new URLSearchParams(location.search);
  const uuid = params.get('uuid');
  let vacancy = null;
  let tagEditor = null;
  let validateAll = () => true;
  let loaded = false;
  let dirty = false;

  function setDirty() {
    dirty = true;
  }

  async function boot() {
    const user = await Api.ensureAuth({ requireEditor: true });
    if (!user) return;
    App.renderNav('vacancies');
    tagEditor = App.createTagEditor(document.getElementById('tagEditor'), []);
    tagEditor.onMessage((m) => App.showToast(m, 'warn'));
    document.getElementById('saveBtn').disabled = true;
    setupValidation();
    if (uuid) {
      document.getElementById('cancelLink').href = `vacancy.html?uuid=${encodeURIComponent(uuid)}`;
      await loadVacancy();
    } else {
      document.getElementById('cancelLink').href = 'vacancies.html';
      await loadEmployers();
      loaded = true;
      document.getElementById('saveBtn').disabled = false;
    }
    document.querySelectorAll('#vacancyForm input, #vacancyForm select, #vacancyForm textarea')
      .forEach((el) => el.addEventListener('input', setDirty));
  }

  async function loadEmployers() {
    const onlyEnabled = !uuid;
    const list = await Api.request('GET', `/api/employers?onlyEnabled=${onlyEnabled}`);
    const sel = document.getElementById('vEmployer');
    const disabledHint = document.getElementById('employerDisabledHint');
    disabledHint.classList.add('hidden');
    disabledHint.textContent = '';

    if (uuid && vacancy) {
      const all = await Api.request('GET', '/api/employers?onlyEnabled=false');
      const current = all.find((e) => e.uuid === vacancy.employerUuid);
      const enabled = list.filter((e) => e.enabled);
      let html = enabled.map((e) =>
        `<option value="${e.uuid}">${App.escapeHtml(e.name)}</option>`).join('');
      if (current && !current.enabled) {
        html = `<option value="" disabled selected>${App.escapeHtml(current.name)} (отключён)</option>` + html;
        disabledHint.textContent =
          'Текущий работодатель отключён. Выберите действующего для сохранения.';
        disabledHint.classList.remove('hidden');
        sel.value = '';
      }
      sel.innerHTML = html || '<option value="">Нет действующих работодателей</option>';
      if (current && current.enabled) sel.value = vacancy.employerUuid;
    } else {
      sel.innerHTML = list.map((e) =>
        `<option value="${e.uuid}">${App.escapeHtml(e.name)}</option>`).join('')
        || '<option value="">Нет работодателей</option>';
      if (!list.length) {
        document.getElementById('formError').textContent =
          'Нет активных работодателей. Администратор может добавить их в разделе «Работодатели».';
      }
    }
  }

  function setupValidation() {
    const titleRun = App.bindLiveValidation(document.getElementById('vTitle'), App.validateTitle);
    const salaryHint = (() => {
      const minEl = document.getElementById('vSalaryMin');
      const maxEl = document.getElementById('vSalaryMax');
      const wrap = maxEl.closest('.field');
      let hint = wrap.querySelector('.field-hint');
      if (!hint) {
        hint = document.createElement('div');
        hint.className = 'field-hint';
        wrap.appendChild(hint);
      }
      const run = () => {
        const result = App.validateSalary(minEl, maxEl);
        const ok = result === true;
        minEl.classList.toggle('is-invalid', !ok);
        maxEl.classList.toggle('is-invalid', !ok);
        hint.textContent = ok ? '' : result;
        return ok;
      };
      minEl.addEventListener('input', run);
      maxEl.addEventListener('input', run);
      return run;
    })();
    validateAll = () => {
      titleRun();
      const titleOk = App.validateTitle(document.getElementById('vTitle').value) === true;
      const salaryOk = salaryHint();
      const employerOk = !!document.getElementById('vEmployer').value;
      const err = document.getElementById('formError');
      if (!employerOk) err.textContent = 'Выберите действующего работодателя';
      else err.textContent = '';
      return titleOk && salaryOk && employerOk;
    };
  }

  async function loadVacancy() {
    const err = document.getElementById('formError');
    err.textContent = '';
    try {
      vacancy = await Api.request('GET', `/api/vacancies/${uuid}`);
      loaded = true;
      document.getElementById('pageTitle').textContent = `Изменение · ${vacancy.code}`;
      document.getElementById('vTitle').value = vacancy.title;
      document.getElementById('vStatus').value = vacancy.status;
      document.getElementById('vSalaryMin').value = vacancy.salaryMin ?? '';
      document.getElementById('vSalaryMax').value = vacancy.salaryMax ?? '';
      document.getElementById('vRemote').value = String(vacancy.remote);
      document.getElementById('vDescription').value = vacancy.description || '';
      tagEditor.set(vacancy.tags || []);
      await loadEmployers();
      document.getElementById('saveBtn').disabled = false;
      dirty = false;
    } catch (e) {
      loaded = false;
      document.getElementById('saveBtn').disabled = true;
      if (e.status === 404) {
        err.textContent = 'Вакансия не найдена';
      } else {
        App.handleApiError(e, err);
      }
    }
  }

  function bodyFromForm() {
    const body = {
      title: document.getElementById('vTitle').value.trim(),
      description: document.getElementById('vDescription').value || null,
      employerUuid: document.getElementById('vEmployer').value,
      status: document.getElementById('vStatus').value,
      remote: document.getElementById('vRemote').value === 'true',
      tags: tagEditor.values()
    };
    const minVal = document.getElementById('vSalaryMin').value;
    const maxVal = document.getElementById('vSalaryMax').value;
    body.salaryMin = minVal === '' ? null : Number(minVal);
    body.salaryMax = maxVal === '' ? null : Number(maxVal);
    if (vacancy) body.version = vacancy.version;
    return body;
  }

  document.getElementById('saveBtn').addEventListener('click', async () => {
    if (!loaded) return;
    const err = document.getElementById('formError');
    err.textContent = '';
    document.getElementById('conflictBanner').classList.add('hidden');
    if (!validateAll()) return;
    const btn = document.getElementById('saveBtn');
    btn.disabled = true;
    const body = bodyFromForm();
    try {
      if (vacancy) {
        const updated = await Api.request('PUT', `/api/vacancies/${uuid}`, body);
        dirty = false;
        window.location.href = `vacancy.html?uuid=${encodeURIComponent(updated.uuid)}`;
      } else {
        body.status = body.status || 'DRAFT';
        const created = await Api.request('POST', '/api/vacancies', body);
        dirty = false;
        window.location.href = `vacancy.html?uuid=${encodeURIComponent(created.uuid)}`;
      }
    } catch (e) {
      if (e.conflict) document.getElementById('conflictBanner').classList.remove('hidden');
      if (e.data && e.data.fields) {
        App.applyFieldErrors(e.data.fields, {
          title: 'vTitle',
          employerUuid: 'vEmployer',
          salaryMin: 'vSalaryMin',
          salaryMax: 'vSalaryMax'
        });
      }
      App.handleApiError(e, err);
      btn.disabled = false;
    }
  });

  document.getElementById('conflictReload').addEventListener('click', async () => {
    if (!uuid) return;
    if (dirty && !App.confirmAction('Несохранённые изменения будут потеряны. Перечитать с сервера?')) return;
    await loadVacancy();
    document.getElementById('conflictBanner').classList.add('hidden');
    App.showToast('Данные перечитаны с сервера');
  });

  document.getElementById('cancelLink').addEventListener('click', (e) => {
    if (dirty && !App.confirmAction('Есть несохранённые изменения. Продолжить?')) {
      e.preventDefault();
    }
  });

  boot();
})();