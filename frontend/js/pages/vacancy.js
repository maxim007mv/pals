'use strict';

(function () {
  const params = new URLSearchParams(location.search);
  const uuid = params.get('uuid');
  const backUrl = params.get('back') ? decodeURIComponent(params.get('back')) : 'vacancies.html';
  let vacancy = null;

  async function boot() {
    if (!uuid) {
      window.location.href = 'vacancies.html';
      return;
    }
    const user = await Api.ensureAuth();
    if (!user) return;
    App.renderNav('vacancies');
    const back = document.getElementById('backLink');
    if (back) back.href = backUrl;
    document.getElementById('editLink').href = `edit.html?uuid=${encodeURIComponent(uuid)}`;
    await loadAll();
  }

  async function loadVacancy() {
    document.getElementById('conflictBanner').classList.add('hidden');
    document.getElementById('cardError').textContent = '';
    document.getElementById('notFound').classList.add('hidden');
    document.getElementById('vacancyContent').classList.remove('hidden');
    try {
      vacancy = await Api.request('GET', `/api/vacancies/${uuid}`);
      renderVacancy();
      return true;
    } catch (err) {
      if (err.status === 404) {
        document.getElementById('vacancyContent').classList.add('hidden');
        document.getElementById('notFound').classList.remove('hidden');
        return false;
      }
      App.handleApiError(err, document.getElementById('cardError'));
      return false;
    }
  }

  function renderVacancy() {
    const v = vacancy;
    document.getElementById('pageTitle').textContent = `${v.code} · ${v.title}`;
    document.getElementById('details').innerHTML = `
    <div><div class="label">Код</div><div class="value mono">${App.escapeHtml(v.code)}</div></div>
    <div><div class="label">Статус</div><div class="value">${App.STATUS_LABEL[v.status] || App.escapeHtml(v.status)}</div></div>
    <div><div class="label">Работодатель</div><div class="value">${App.escapeHtml(v.employerName)}</div></div>
    <div><div class="label">Приоритет</div><div class="value"><span class="stamp ${String(v.priority).toLowerCase()}">${App.PRIORITY_LABEL[v.priority] || ''}</span></div></div>
    <div><div class="label">Зарплата</div><div class="value mono">${App.moneyRange(v.salaryMin, v.salaryMax)}</div></div>
    <div><div class="label">Удалёнка</div><div class="value">${v.remote ? 'Да' : 'Нет'}</div></div>
    <div><div class="label">Архив</div><div class="value">${v.archived ? 'Да · ' + App.when(v.archivedAt) : 'Нет'}</div></div>
    <div><div class="label">Версия</div><div class="value mono">${v.version}</div></div>
    <div><div class="label">Создано</div><div class="value mono">${App.when(v.createdAt)}</div></div>
    <div><div class="label">Обновлено</div><div class="value mono">${App.when(v.updatedAt)}</div></div>
    <div class="span-2" style="grid-column:1/-1"><div class="label">Описание</div><div class="value">${App.escapeHtml(v.description || '—')}</div></div>`;
    document.getElementById('tags').innerHTML = [...(v.tags || [])]
      .map((t) => `<span class="tag">${App.escapeHtml(t)}</span>`).join('') || '<span class="muted">Без тегов</span>';
    document.getElementById('archiveBtn').classList.toggle('hidden', v.archived || !Api.canEdit());
    document.getElementById('restoreBtn').classList.toggle('hidden', !v.archived || !Api.canEdit());
    document.getElementById('editLink').classList.toggle('hidden', !Api.canEdit());
  }

  async function loadNotes() {
    const wrap = document.getElementById('notesList');
    const errEl = document.getElementById('notesError');
    errEl.textContent = '';
    try {
      const notes = await Api.request('GET', `/api/vacancies/${uuid}/notes`);
      const sorted = [...notes].sort((a, b) => {
        const pin = Number(b.pinned) - Number(a.pinned);
        if (pin !== 0) return pin;
        return new Date(b.createdAt) - new Date(a.createdAt);
      });
      wrap.innerHTML = sorted.map((n) => `
    <div class="note" data-note="${n.uuid}">
      <div class="note-head">
        <strong>${App.escapeHtml(n.authorName)}</strong>
        ${n.pinned ? '<span class="pin">Закреплена</span>' : ''}
        <span class="muted">${App.when(n.createdAt)}</span>
        <div class="note-actions editor-only ${Api.canEdit() ? '' : 'hidden'}">
          <button type="button" data-pin="${n.uuid}">${n.pinned ? 'Открепить' : 'Закрепить'}</button>
          <button type="button" data-edit="${n.uuid}">Изменить</button>
          <button type="button" class="danger" data-del="${n.uuid}">Удалить</button>
        </div>
      </div>
      <div>${App.escapeHtml(n.content)}</div>
    </div>`).join('') || '<div class="muted">Заметок нет</div>';

      sorted.forEach((n) => {
        wrap.querySelector(`[data-del="${n.uuid}"]`)?.addEventListener('click', () => deleteNote(n));
        wrap.querySelector(`[data-pin="${n.uuid}"]`)?.addEventListener('click', () => togglePin(n));
        wrap.querySelector(`[data-edit="${n.uuid}"]`)?.addEventListener('click', () => openNoteDialog(n));
      });
    } catch (err) {
      wrap.innerHTML = '<div class="muted">Не удалось загрузить заметки</div>';
      App.handleApiError(err, errEl);
    }
  }

  function showConflict() {
    document.getElementById('conflictBanner').classList.remove('hidden');
  }

  function openNoteDialog(note) {
    document.getElementById('noteEditUuid').value = note ? note.uuid : '';
    document.getElementById('noteEditContent').value = note ? note.content : '';
    document.getElementById('noteEditPinned').checked = note ? note.pinned : false;
    document.getElementById('noteEditVersion').value = note ? note.version : '';
    document.getElementById('noteEditTitle').textContent = note ? 'Изменить заметку' : 'Новая заметка';
    document.getElementById('noteEditError').textContent = '';
    App.openDialog(document.getElementById('noteEditModal'), document.activeElement);
  }

  async function deleteNote(note) {
    if (!App.confirmAction('Удалить заметку?')) return;
    try {
      await Api.request('DELETE', `/api/vacancies/${uuid}/notes/${note.uuid}`);
      await loadNotes();
    } catch (err) {
      if (err.conflict) showConflict();
      App.handleApiError(err, document.getElementById('cardError'));
    }
  }

  async function togglePin(note) {
    try {
      await Api.request('PUT', `/api/vacancies/${uuid}/notes/${note.uuid}`, {
        content: note.content,
        pinned: !note.pinned,
        version: note.version
      });
      await loadNotes();
    } catch (err) {
      if (err.conflict) showConflict();
      App.handleApiError(err, document.getElementById('cardError'));
    }
  }

  async function loadAll() {
    const ok = await loadVacancy();
    if (ok) await loadNotes();
  }

  document.getElementById('noteForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const content = document.getElementById('noteContent').value.trim();
    if (!content || content.length > 4000) {
      App.showToast('Текст заметки обязателен (до 4000 символов)', 'warn');
      return;
    }
    try {
      await Api.request('POST', `/api/vacancies/${uuid}/notes`, {
        content,
        pinned: document.getElementById('notePinned').checked
      });
      document.getElementById('noteContent').value = '';
      document.getElementById('notePinned').checked = false;
      await loadNotes();
    } catch (err) {
      if (err.conflict) showConflict();
      App.handleApiError(err, document.getElementById('cardError'));
    }
  });

  const noteEditForm = document.getElementById('noteEditForm');
  noteEditForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const content = document.getElementById('noteEditContent').value.trim();
    const pinned = document.getElementById('noteEditPinned').checked;
    const noteUuid = document.getElementById('noteEditUuid').value;
    const version = document.getElementById('noteEditVersion').value;
    const errEl = document.getElementById('noteEditError');
    errEl.textContent = '';
    if (!content || content.length > 4000) {
      errEl.textContent = 'Текст обязателен, до 4000 символов';
      return;
    }
    try {
      if (noteUuid) {
        await Api.request('PUT', `/api/vacancies/${uuid}/notes/${noteUuid}`, {
          content,
          pinned,
          version: Number(version)
        });
      } else {
        await Api.request('POST', `/api/vacancies/${uuid}/notes`, { content, pinned });
        document.getElementById('noteContent').value = '';
        document.getElementById('notePinned').checked = false;
      }
      App.closeDialog(document.getElementById('noteEditModal'));
      await loadNotes();
    } catch (err) {
      if (err.conflict) showConflict();
      App.handleApiError(err, errEl);
    }
  });

  document.getElementById('noteEditCancel').addEventListener('click', () => {
    App.closeDialog(document.getElementById('noteEditModal'));
  });

  document.getElementById('addNoteBtn')?.addEventListener('click', () => openNoteDialog(null));

  document.getElementById('archiveBtn').addEventListener('click', async () => {
    try {
      vacancy = await Api.request('DELETE', `/api/vacancies/${uuid}`);
      renderVacancy();
      App.showToast('Вакансия в архиве');
    } catch (err) {
      if (err.conflict) showConflict();
      App.handleApiError(err, document.getElementById('cardError'));
    }
  });

  document.getElementById('restoreBtn').addEventListener('click', async () => {
    try {
      vacancy = await Api.request('POST', `/api/vacancies/${uuid}/restore`);
      renderVacancy();
      App.showToast('Вакансия восстановлена');
    } catch (err) {
      if (err.conflict) showConflict();
      App.handleApiError(err, document.getElementById('cardError'));
    }
  });

  document.getElementById('permanentBtn').addEventListener('click', async () => {
    if (!vacancy) return;
    if (!App.confirmAction(`Безвозвратно удалить «${vacancy.code} · ${vacancy.title}»?`)) return;
    try {
      await Api.request('DELETE', `/api/vacancies/${uuid}/permanent`, null, {
        headers: { 'X-Confirm-Delete': 'PERMANENTLY_DELETE' }
      });
      window.location.href = backUrl;
    } catch (err) {
      App.handleApiError(err, document.getElementById('cardError'));
    }
  });

  document.getElementById('reloadBtn').addEventListener('click', loadAll);
  document.getElementById('reloadNotesBtn').addEventListener('click', loadNotes);
  document.getElementById('conflictReload').addEventListener('click', loadAll);

  boot();
})();