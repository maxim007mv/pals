'use strict';

(function () {
  const state = { page: 0, size: 20, totalPages: 0, sortField: 'createdAt', sortDir: 'desc' };
  let tempPassword = null;

  async function boot() {
    const user = await Api.ensureAuth({ requireAdmin: true });
    if (!user) return;
    App.renderNav('users');
    await loadUsers();
  }

  function showTempPasswordDialog(password) {
    tempPassword = password;
    document.getElementById('tempPasswordValue').textContent = password;
    App.openDialog(document.getElementById('tempPasswordModal'), document.activeElement);
  }

  function clearTempPassword() {
    tempPassword = null;
    document.getElementById('tempPasswordValue').textContent = '';
    App.closeDialog(document.getElementById('tempPasswordModal'));
  }

  async function loadUsers() {
    const err = document.getElementById('usersError');
    err.textContent = '';
    try {
      const sort = `${state.sortField},${state.sortDir}`;
      const data = await Api.request('GET',
        `/api/admin/users?page=${state.page}&size=${state.size}&sort=${encodeURIComponent(sort)}`);
      state.totalPages = data.totalPages;
      document.getElementById('pageLabel').textContent =
        `Стр. ${data.page + 1} / ${Math.max(data.totalPages, 1)} · всего ${data.totalElements}`;
      document.getElementById('prevPage').disabled = data.page <= 0;
      document.getElementById('nextPage').disabled = data.page + 1 >= data.totalPages;

      document.getElementById('userRows').innerHTML = (data.content || []).map((u) => `
      <tr>
        <td>${App.escapeHtml(u.email)}</td>
        <td>${App.escapeHtml(u.fullName)}</td>
        <td>${App.ROLE_LABEL[u.role] || App.escapeHtml(u.role)}</td>
        <td>${u.enabled ? 'Да' : 'Нет'}</td>
        <td>${u.mustChangePassword ? 'Да' : 'Нет'}</td>
        <td class="toolbar" style="margin:0">
          <button type="button" data-edit='${JSON.stringify(u).replace(/'/g, '&#39;')}'>Изменить</button>
          <button type="button" data-reset='${JSON.stringify({ uuid: u.uuid, email: u.email, enabled: u.enabled }).replace(/'/g, '&#39;')}'>Сброс пароля</button>
        </td>
      </tr>`).join('') || '<tr><td colspan="6" class="muted">Записей нет</td></tr>';

      document.querySelectorAll('[data-reset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const info = JSON.parse(btn.getAttribute('data-reset'));
          let msg = `Сбросить пароль для ${info.email}?`;
          if (!info.enabled) {
            msg += ' Учётная запись будет включена, потребуется смена пароля.';
          } else {
            msg += ' Пользователю потребуется сменить пароль при входе.';
          }
          if (!App.confirmAction(msg)) return;
          resetPassword(info.uuid);
        });
      });

      document.querySelectorAll('[data-edit]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const u = JSON.parse(btn.getAttribute('data-edit'));
          document.getElementById('eUuid').value = u.uuid;
          document.getElementById('eEmail').value = u.email;
          document.getElementById('eName').value = u.fullName;
          document.getElementById('eRole').value = u.role;
          document.getElementById('eEnabled').checked = u.enabled;
          document.getElementById('editError').textContent = '';
          App.openDialog(document.getElementById('editModal'), btn);
        });
      });
    } catch (e) {
      App.handleApiError(e, err);
    }
  }

  async function resetPassword(uuid) {
    try {
      const res = await Api.request('POST', `/api/admin/users/${uuid}/reset-password`);
      showTempPasswordDialog(res.temporaryPassword);
      await loadUsers();
    } catch (e) {
      App.handleApiError(e, document.getElementById('usersError'));
    }
  }

  document.getElementById('createUserForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const res = await Api.request('POST', '/api/admin/users', {
        email: document.getElementById('uEmail').value.trim(),
        fullName: document.getElementById('uName').value.trim(),
        role: document.getElementById('uRole').value
      });
      e.target.reset();
      showTempPasswordDialog(res.temporaryPassword);
      await loadUsers();
    } catch (err) {
      App.handleApiError(err, document.getElementById('usersError'));
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('editCancel').addEventListener('click', () => {
    App.closeDialog(document.getElementById('editModal'));
  });

  document.getElementById('editUserForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const uuid = document.getElementById('eUuid').value;
    const self = Api.currentUser();
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const updated = await Api.request('PUT', `/api/admin/users/${uuid}`, {
        email: document.getElementById('eEmail').value.trim(),
        fullName: document.getElementById('eName').value.trim(),
        role: document.getElementById('eRole').value,
        enabled: document.getElementById('eEnabled').checked
      });
      App.closeDialog(document.getElementById('editModal'));
      App.showToast('Пользователь обновлён');
      if (self && self.uuid === uuid) {
        await Api.me();
        App.applyRoleUi();
        if (!updated.enabled || updated.role !== self.role) {
          App.showToast('Изменены ваши права — обновите страницу при необходимости', 'warn');
        }
      }
      await loadUsers();
    } catch (err) {
      App.handleApiError(err, document.getElementById('editError'));
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('copyTempPassword').addEventListener('click', async () => {
    if (!tempPassword) return;
    try {
      await navigator.clipboard.writeText(tempPassword);
      App.showToast('Скопировано');
    } catch {
      App.showToast('Не удалось скопировать', 'warn');
    }
  });

  document.getElementById('closeTempPassword').addEventListener('click', clearTempPassword);

  document.getElementById('usersSort').addEventListener('change', async (e) => {
    const [f, d] = e.target.value.split(',');
    state.sortField = f;
    state.sortDir = d;
    state.page = 0;
    await loadUsers();
  });

  document.getElementById('prevPage').addEventListener('click', async () => {
    if (state.page > 0) {
      state.page--;
      await loadUsers();
    }
  });
  document.getElementById('nextPage').addEventListener('click', async () => {
    if (state.page + 1 < state.totalPages) {
      state.page++;
      await loadUsers();
    }
  });

  window.addEventListener('beforeunload', clearTempPassword);
  boot();
})();