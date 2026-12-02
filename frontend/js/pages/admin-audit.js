'use strict';

(function () {
  const state = { page: 0, size: 20, totalPages: 0 };

  async function boot() {
    const user = await Api.ensureAuth({ requireAdmin: true });
    if (!user) return;
    App.renderNav('audit');
    await loadAudit();
  }

  async function loadAudit() {
    const err = document.getElementById('auditError');
    err.textContent = '';
    const tbody = document.getElementById('auditRows');
    tbody.innerHTML = '<tr><td colspan="5" class="muted">Загрузка…</td></tr>';
    try {
      const q = document.getElementById('auditQ').value.trim();
      const sort = document.getElementById('auditSort').value;
      const data = await Api.request('GET',
        `/api/admin/audit?q=${encodeURIComponent(q)}&page=${state.page}&size=${state.size}&sort=${encodeURIComponent(sort)}`);
      state.totalPages = data.totalPages;
      document.getElementById('pageLabel').textContent =
        `Стр. ${data.page + 1} / ${Math.max(data.totalPages, 1)} · всего ${data.totalElements}`;
      document.getElementById('prevPage').disabled = data.page <= 0;
      document.getElementById('nextPage').disabled = data.page + 1 >= data.totalPages;

      tbody.innerHTML = (data.content || []).map((a) => {
        const entity = [a.entityType || '—', a.entityUuid || ''].filter(Boolean).join(' · ');
        const corr = a.correlationId
          ? `<button type="button" class="secondary" data-corr="${App.escapeHtml(a.correlationId)}">ID</button>`
          : '';
        return `
      <tr>
        <td class="mono">${App.when(a.createdAt)}</td>
        <td>${App.escapeHtml(a.actorEmail || '—')}</td>
        <td>${App.escapeHtml(a.eventType)}</td>
        <td class="mono">${App.escapeHtml(entity)} ${corr}</td>
        <td>${App.escapeHtml(a.description || '—')}</td>
      </tr>`;
      }).join('') || '<tr><td colspan="5" class="muted">Записей нет</td></tr>';

      tbody.querySelectorAll('[data-corr]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-corr');
          try {
            await navigator.clipboard.writeText(id);
            App.showToast(`Скопировано: ${id}`);
          } catch {
            App.showToast(id);
          }
        });
      });
    } catch (e) {
      tbody.innerHTML = '';
      App.handleApiError(e, err);
    }
  }

  document.getElementById('auditSearchBtn').addEventListener('click', async () => {
    state.page = 0;
    await loadAudit();
  });
  document.getElementById('auditQ').addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') {
      state.page = 0;
      await loadAudit();
    }
  });
  document.getElementById('auditSort').addEventListener('change', async () => {
    state.page = 0;
    await loadAudit();
  });
  document.getElementById('pageSize').addEventListener('change', async (e) => {
    state.size = Number(e.target.value);
    state.page = 0;
    await loadAudit();
  });
  document.getElementById('prevPage').addEventListener('click', async () => {
    if (state.page > 0) {
      state.page--;
      await loadAudit();
    }
  });
  document.getElementById('nextPage').addEventListener('click', async () => {
    if (state.page + 1 < state.totalPages) {
      state.page++;
      await loadAudit();
    }
  });

  boot();
})();