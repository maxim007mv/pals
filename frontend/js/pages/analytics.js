'use strict';

(function () {
  async function boot() {
    const user = await Api.ensureAuth();
    if (!user) return;
    App.renderNav('analytics');
    await loadAnalytics();
  }

  async function loadAnalytics() {
    const err = document.getElementById('analyticsError');
    const wrap = document.getElementById('analyticsCards');
    err.textContent = '';
    wrap.innerHTML = '<div class="muted">Загрузка…</div>';
    try {
      const data = await Api.request('GET', '/api/analytics/summary');
      const figures = [
        ['Всего', data.total, false],
        ['Активные', data.active, false],
        ['Архивные', data.archived, false],
        ['Удалённо', data.remoteCount, false],
        ['Средняя зарплата (нижняя граница)', App.money(data.averageSalaryMin), true]
      ];
      wrap.innerHTML = figures.map(([label, value, accent]) => `
      <div class="stat">
        <div class="label">${label}</div>
        <div class="metric${accent ? ' accent' : ''}">${value}</div>
      </div>`).join('');

      const employers = data.byEmployer || [];
      const maxEmployer = Math.max(1, ...employers.map((r) => r.count));
      const lead = employers.reduce((best, row) => (row.count > (best?.count || 0) ? row : best), null);
      document.getElementById('byEmployer').innerHTML = employers.map((r) => `
      <div class="bar-row">
        <div>
          <div>${App.escapeHtml(r.name)}</div>
          <div class="bar-track"><div class="bar-fill${lead && r.name === lead.name ? ' lead' : ''}" style="width:${Math.round(r.count / maxEmployer * 100)}%"></div></div>
        </div>
        <span class="count">${r.count}</span>
      </div>`).join('') || '<div class="muted">Нет данных</div>';

      const quiet = (rows, labels) => (rows || []).map((r) => `
      <div class="quiet-row"><span>${App.escapeHtml(labels[r.name] || r.name)}</span><span class="count">${r.count}</span></div>`
      ).join('') || '<div class="muted">Нет данных</div>';
      document.getElementById('byStatus').innerHTML = quiet(data.byStatus, App.STATUS_LABEL);
      document.getElementById('byPriority').innerHTML = quiet(data.byPriority, App.PRIORITY_LABEL);
    } catch (e) {
      wrap.innerHTML = '';
      App.handleApiError(e, err);
    }
  }

  document.getElementById('reloadBtn').addEventListener('click', loadAnalytics);
  boot();
})();