'use strict';

const App = (() => {
  const STATUS_LABEL = { DRAFT: 'Черновик', OPEN: 'Открыта', PAUSED: 'Пауза', CLOSED: 'Закрыта' };
  const PRIORITY_LABEL = { HIGH: 'Высокий', MEDIUM: 'Средний', LOW: 'Низкий' };
  const ROLE_LABEL = { ADMIN: 'Админ', EDITOR: 'Редактор', VIEWER: 'Просмотр' };

  const $ = (id) => document.getElementById(id);

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>'"]/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
    }[ch]));
  }

  function money(value) {
    if (value == null || value === '') return '—';
    return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(Number(value));
  }

  function moneyRange(min, max) {
    const hasMin = min != null && min !== '';
    const hasMax = max != null && max !== '';
    if (!hasMin && !hasMax) return '—';
    if (hasMin && !hasMax) return `от ${money(min)}`;
    if (!hasMin && hasMax) return `до ${money(max)}`;
    if (Number(min) === 0 && Number(max) === 0) return money(0);
    return `${money(min)} – ${money(max)}`;
  }

  function when(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat('ru-RU', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    }).format(date);
  }

  function safeUrl(url) {
    const s = String(url || '').trim();
    if (/^https?:\/\//i.test(s)) return s;
    return null;
  }

  function showToast(message, kind) {
    let el = document.getElementById('appToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'appToast';
      el.className = 'toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.className = 'toast' + (kind ? ` toast-${kind}` : '');
    el.classList.add('is-visible');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('is-visible'), 4200);
  }

  function formatApiError(err) {
    if (!err) return 'Ошибка запроса';
    let msg = err.message || 'Ошибка запроса';
    if (err.data && err.data.fields) {
      const extra = Object.values(err.data.fields).join('; ');
      if (extra) msg = `${msg}: ${extra}`;
    }
    if (err.correlationId) msg += ` (ID: ${err.correlationId})`;
    return msg;
  }

  function handleApiError(err, targetEl) {
    const msg = formatApiError(err);
    if (targetEl) {
      targetEl.textContent = msg;
      if (err && err.conflict) showToast(msg, 'warn');
    } else {
      showToast(msg, 'warn');
    }
    return msg;
  }

  function applyFieldErrors(fields, idMap) {
    if (!fields) return;
    Object.entries(fields).forEach(([key, text]) => {
      const id = idMap[key];
      if (!id) return;
      const input = document.getElementById(id);
      if (!input) return;
      const wrap = input.closest('.field') || input.parentElement;
      let hint = wrap.querySelector('.field-hint');
      if (!hint) {
        hint = document.createElement('div');
        hint.className = 'field-hint';
        wrap.appendChild(hint);
      }
      input.classList.add('is-invalid');
      hint.textContent = text;
    });
  }

  function applyRoleUi() {
    const canEdit = Api.canEdit();
    const admin = Api.isAdmin();
    document.querySelectorAll('.editor-only').forEach((el) => {
      el.classList.toggle('hidden', !canEdit);
    });
    document.querySelectorAll('.admin-only').forEach((el) => {
      el.classList.toggle('hidden', !admin);
    });
    const label = document.getElementById('userLabel');
    const user = Api.currentUser();
    if (label && user) {
      label.textContent = `${user.fullName} · ${ROLE_LABEL[user.role] || user.role}`;
    }
  }

  function renderNav(active) {
    const header = document.getElementById('topbar');
    if (!header) return;
    header.innerHTML = `
      <a class="brand" href="vacancies.html"><span class="mark" aria-hidden="true"></span>найм</a>
      <a class="link${active === 'vacancies' ? ' is-active' : ''}" href="vacancies.html">Вакансии</a>
      <a class="link${active === 'analytics' ? ' is-active' : ''}" href="analytics.html">Аналитика</a>
      <a class="link admin-only hidden${active === 'employers' ? ' is-active' : ''}" href="admin-employers.html">Работодатели</a>
      <a class="link admin-only hidden${active === 'users' ? ' is-active' : ''}" href="admin-users.html">Пользователи</a>
      <a class="link admin-only hidden${active === 'audit' ? ' is-active' : ''}" href="admin-audit.html">Аудит</a>
      <span id="userLabel"></span>
      <button type="button" class="secondary" id="logoutBtn">Выход</button>
    `;
    document.getElementById('logoutBtn').addEventListener('click', async () => {
      await Api.logout();
      window.location.href = 'index.html';
    });
    applyRoleUi();
  }

  function bindLiveValidation(input, validateFn) {
    const wrap = input.closest('.field') || input.parentElement;
    let hint = wrap.querySelector('.field-hint');
    if (!hint) {
      hint = document.createElement('div');
      hint.className = 'field-hint';
      wrap.appendChild(hint);
    }
    const run = () => {
      const result = validateFn(input.value);
      const ok = result === true;
      input.classList.toggle('is-invalid', !ok);
      input.classList.toggle('is-valid', ok && String(input.value).trim() !== '');
      hint.textContent = ok ? '' : result;
    };
    input.addEventListener('input', run);
    input.addEventListener('blur', run);
    return run;
  }

  function validateTitle(value) {
    const v = String(value || '').trim();
    if (v.length < 3) return 'Минимум 3 символа';
    if (v.length > 150) return 'Максимум 150 символов';
    return true;
  }

  function validatePassword(value) {
    const v = String(value || '');
    if (v.length < 8 || v.length > 100) return 'От 8 до 100 символов';
    if (!/[A-Za-zА-Яа-я]/.test(v) || !/\d/.test(v)) {
      return 'Нужна хотя бы одна буква и цифра';
    }
    return true;
  }

  function validateSalary(minEl, maxEl) {
    const min = minEl.value === '' ? null : Number(minEl.value);
    const max = maxEl.value === '' ? null : Number(maxEl.value);
    if (min != null && min < 0) return 'Зарплата не может быть отрицательной';
    if (max != null && max < 0) return 'Зарплата не может быть отрицательной';
    if (min != null && max != null && max < min) return 'Максимум должен быть не меньше минимума';
    return true;
  }

  function createTagEditor(container, initial) {
    const state = new Set([...(initial || [])].map((t) => String(t).trim().toLowerCase()).filter(Boolean));
    let onMessage = () => {};

    const render = () => {
      container.innerHTML = `
        <div class="tag-chips">${[...state].map((t) => `
          <span class="tag-chip">${escapeHtml(t)}
            <button type="button" data-tag="${escapeHtml(t)}" aria-label="Удалить тег">×</button>
          </span>`).join('')}</div>
        <div class="tag-input-row">
          <input type="text" class="tag-input" placeholder="тег и Enter"/>
        </div>`;
      container.querySelectorAll('[data-tag]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.delete(btn.getAttribute('data-tag'));
          render();
        });
      });
      const input = container.querySelector('.tag-input');
      const addTag = (raw) => {
        const v = String(raw).replace(/,/g, '').trim().toLowerCase();
        if (!v) return;
        if (v.length > 50) {
          onMessage('Тег до 50 символов');
          return;
        }
        if (state.has(v)) {
          onMessage('Такой тег уже есть');
          return;
        }
        state.add(v);
        render();
        container.querySelector('.tag-input').focus();
      };
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ',') {
          e.preventDefault();
          addTag(input.value);
          input.value = '';
        }
      });
    };
    render();
    return {
      values: () => [...state],
      set: (tags) => {
        state.clear();
        (tags || []).forEach((t) => {
          const v = String(t).trim().toLowerCase();
          if (v && v.length <= 50) state.add(v);
        });
        render();
      },
      onMessage: (fn) => { onMessage = fn; }
    };
  }

  function openDialog(dialogEl, triggerEl) {
    if (!dialogEl) return;
    dialogEl.classList.remove('hidden');
    dialogEl._returnFocus = triggerEl || document.activeElement;
    const focusable = dialogEl.querySelector('input, button, select, textarea');
    if (focusable) focusable.focus();
    const onKey = (e) => {
      if (e.key === 'Escape' && !dialogEl.dataset.busy) closeDialog(dialogEl);
    };
    dialogEl._keyHandler = onKey;
    document.addEventListener('keydown', onKey);
  }

  function closeDialog(dialogEl) {
    if (!dialogEl) return;
    dialogEl.classList.add('hidden');
    document.removeEventListener('keydown', dialogEl._keyHandler);
    const back = dialogEl._returnFocus;
    if (back && typeof back.focus === 'function') back.focus();
  }

  function confirmAction(message) {
    return window.confirm(message);
  }

  return {
    $,
    escapeHtml,
    money,
    moneyRange,
    when,
    safeUrl,
    showToast,
    formatApiError,
    handleApiError,
    applyFieldErrors,
    applyRoleUi,
    renderNav,
    bindLiveValidation,
    validateTitle,
    validatePassword,
    validateSalary,
    createTagEditor,
    openDialog,
    closeDialog,
    confirmAction,
    STATUS_LABEL,
    PRIORITY_LABEL,
    ROLE_LABEL
  };
})();