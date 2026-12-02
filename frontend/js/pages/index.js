'use strict';

(function () {
  const loginCard = document.getElementById('loginCard');
  const passwordCard = document.getElementById('passwordCard');
  let pendingNewPassword = null;

  function showLoginForm() {
    loginCard.classList.remove('hidden');
    passwordCard.classList.add('hidden');
  }

  function showPasswordForm(prefillCurrent) {
    loginCard.classList.add('hidden');
    passwordCard.classList.remove('hidden');
    if (prefillCurrent != null) {
      document.getElementById('currentPassword').value = prefillCurrent;
    }
  }

  function goToApp() {
    window.location.href = 'vacancies.html';
  }

  async function bootstrap() {
    if (location.hash === '#change-password') {
      if (Api.getToken()) {
        try {
          const user = await Api.me();
          if (user) showPasswordForm('');
          return;
        } catch {
          Api.clearSession();
        }
      }
      showPasswordForm('');
      return;
    }
    if (!Api.getToken()) {
      const ok = await Api.tryRefresh();
      if (!ok) return;
    }
    try {
      const user = await Api.me();
      if (user.mustChangePassword) {
        showPasswordForm('');
        return;
      }
      await goToApp();
    } catch {
      Api.clearSession();
    }
  }

  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('loginError');
    const btn = e.target.querySelector('button[type=submit]');
    errEl.textContent = '';
    btn.disabled = true;
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    try {
      const data = await Api.login(email, password);
      if (data.mustChangePassword || data.user?.mustChangePassword) {
        showPasswordForm(password);
        return;
      }
      goToApp();
    } catch (err) {
      const status = err.status;
      const msg = String(err.message || '');
      if (status === 401) {
        errEl.textContent = msg || 'Неверный email или пароль';
      } else if (status === 429 || status === 423 || /слишком много|заблок/i.test(msg)) {
        errEl.textContent = 'Слишком много попыток, попробуйте позже';
      } else {
        errEl.textContent = msg || 'Не удалось войти';
      }
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('passwordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('passwordError');
    const btn = e.target.querySelector('button[type=submit]');
    errEl.textContent = '';
    const current = document.getElementById('currentPassword').value;
    const next = document.getElementById('newPassword').value;
    const confirm = document.getElementById('confirmPassword').value;
    if (next !== confirm) {
      errEl.textContent = 'Пароли не совпадают';
      return;
    }
    const pwdCheck = App.validatePassword(next);
    if (pwdCheck !== true) {
      errEl.textContent = pwdCheck;
      return;
    }
    btn.disabled = true;
    pendingNewPassword = next;
    try {
      const user = await Api.changePassword(current, next);
      const email = user.email || document.getElementById('loginEmail').value.trim();
      document.getElementById('passwordForm').reset();
      try {
        await Api.login(email, pendingNewPassword);
        pendingNewPassword = null;
        goToApp();
      } catch {
        pendingNewPassword = null;
        Api.clearSession();
        showLoginForm();
        document.getElementById('loginError').textContent =
          'Пароль изменён. Войдите с новым паролем.';
      }
    } catch (err) {
      App.handleApiError(err, errEl);
    } finally {
      btn.disabled = false;
    }
  });

  bootstrap();
})();