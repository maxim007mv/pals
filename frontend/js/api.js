'use strict';

const Api = (() => {
  const TOKEN_KEY = 'hr_access_token';
  let refreshPromise = null;
  let cachedUser = null;

  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  function setToken(token) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  }

  function clearSession() {
    setToken(null);
    cachedUser = null;
  }

  function currentUser() {
    return cachedUser;
  }

  function setUser(user) {
    cachedUser = user;
  }

  function hasRole(...roles) {
    return cachedUser != null && roles.includes(cachedUser.role);
  }

  function canEdit() {
    return hasRole('EDITOR', 'ADMIN');
  }

  function isAdmin() {
    return hasRole('ADMIN');
  }

  function parseJson(text) {
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return { message: text };
    }
  }

  function buildError(response, data) {
    const message = (data && (data.message || data.error)) || `Ошибка ${response.status}`;
    const err = new Error(message);
    err.status = response.status;
    err.data = data;
    if (response.status === 403 && data && /PASSWORD_CHANGE_REQUIRED/i.test(String(data.message))) {
      err.passwordChangeRequired = true;
    }
    if (response.status === 403 && data && /ACCESS_DENIED/i.test(String(data.error || data.message))) {
      err.accessDenied = true;
    }
    if (response.status === 409) {
      err.conflict = true;
      err.message = 'Запись изменил другой пользователь. Обновите данные и повторите.';
    }
    const corr = (data && data.correlationId) || response.headers.get('X-Correlation-Id');
    if (corr) err.correlationId = corr;
    return err;
  }

  async function rawFetch(method, url, body, headers, skipCredentials) {
    const isForm = body instanceof FormData;
    const opts = {
      method,
      headers: Object.assign({}, headers),
      credentials: skipCredentials ? 'same-origin' : 'include',
      body: body == null ? undefined : (isForm ? body : JSON.stringify(body))
    };
    if (body != null && !isForm && !opts.headers['Content-Type']) {
      opts.headers['Content-Type'] = 'application/json';
    }
    return fetch(url, opts);
  }

  async function request(method, url, body, options = {}) {
    const headers = Object.assign({}, options.headers || {});
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const authSkip = String(url).includes('/api/auth/login');

    let response = await rawFetch(method, url, body, headers, authSkip);

    if (response.status === 401 && !authSkip && !options._retried) {
      const ok = await tryRefresh();
      if (ok) {
        return request(method, url, body, Object.assign({}, options, { _retried: true }));
      }
      clearSession();
      if (!options.skipRedirect) window.location.href = 'index.html';
      const err = new Error('Требуется вход');
      err.status = 401;
      throw err;
    }

    if (response.status === 403 && !options.skipRedirect) {
      const data = parseJson(await response.clone().text());
      if (data && /PASSWORD_CHANGE_REQUIRED/i.test(String(data.message))) {
        window.location.href = 'index.html#change-password';
        const err = buildError(response, data);
        throw err;
      }
    }

    if (response.status === 204) return null;

    const text = await response.text();
    const data = parseJson(text);

    if (!response.ok) throw buildError(response, data);
    return data;
  }

  async function requestBlob(method, url, body, options = {}) {
    const headers = Object.assign({}, options.headers || {});
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    let response = await rawFetch(method, url, body, headers, false);

    if (response.status === 401 && !options._retried) {
      const ok = await tryRefresh();
      if (ok) {
        return requestBlob(method, url, body, Object.assign({}, options, { _retried: true }));
      }
      clearSession();
      if (!options.skipRedirect) window.location.href = 'index.html';
      throw new Error('Требуется вход');
    }

    if (!response.ok) {
      const data = parseJson(await response.text());
      throw buildError(response, data);
    }
    return response.blob();
  }

  async function download(url, filename) {
    const blob = await requestBlob('GET', url);
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename || 'download';
    a.click();
    URL.revokeObjectURL(objectUrl);
  }

  async function tryRefresh() {
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
      try {
        const response = await fetch('/api/auth/refresh', {
          method: 'POST',
          credentials: 'include'
        });
        if (!response.ok) return false;
        const data = await response.json();
        setToken(data.accessToken);
        cachedUser = data.user || cachedUser;
        return true;
      } catch {
        return false;
      } finally {
        refreshPromise = null;
      }
    })();
    return refreshPromise;
  }

  async function login(email, password) {
    const data = await request('POST', '/api/auth/login', { email, password }, { skipRedirect: true });
    setToken(data.accessToken);
    cachedUser = data.user;
    return data;
  }

  async function logout() {
    try {
      await request('POST', '/api/auth/logout', null, { skipRedirect: true });
    } catch (_) { /* ignore */ }
    clearSession();
  }

  async function me() {
    cachedUser = await request('GET', '/api/auth/me');
    return cachedUser;
  }

  async function changePassword(currentPassword, newPassword) {
    const user = await request('POST', '/api/auth/change-password', { currentPassword, newPassword });
    setUser(user);
    return user;
  }

  async function ensureAuth(options = {}) {
    if (!getToken()) {
      const refreshed = await tryRefresh();
      if (!refreshed) {
        window.location.href = 'index.html';
        return null;
      }
    }
    try {
      const user = await me();
      if (options.requireAdmin && user.role !== 'ADMIN') {
        App.showToast('Недостаточно прав', 'warn');
        window.location.href = 'vacancies.html';
        return null;
      }
      if (options.requireEditor && !canEdit()) {
        App.showToast('Недостаточно прав', 'warn');
        window.location.href = 'vacancies.html';
        return null;
      }
      if (user.mustChangePassword && !options.allowMustChange) {
        window.location.href = 'index.html#change-password';
        return null;
      }
      return user;
    } catch (err) {
      if (err.passwordChangeRequired) {
        window.location.href = 'index.html#change-password';
        return null;
      }
      clearSession();
      window.location.href = 'index.html';
      return null;
    }
  }

  return {
    request,
    requestBlob,
    download,
    login,
    logout,
    me,
    changePassword,
    ensureAuth,
    tryRefresh,
    getToken,
    setToken,
    clearSession,
    currentUser,
    setUser,
    hasRole,
    canEdit,
    isAdmin
  };
})();