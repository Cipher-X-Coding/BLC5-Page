/* ==========================================================================
   BLC5 Admin — shared helpers, optional token gate & notifications
   ========================================================================== */
window.BLC5Admin = (() => {
  'use strict';

  const TOKEN_KEY = 'blc5_admin_token';
  const getToken = () => sessionStorage.getItem(TOKEN_KEY) || '';
  const setToken = (t) => {
    if (t) sessionStorage.setItem(TOKEN_KEY, t);
    else sessionStorage.removeItem(TOKEN_KEY);
  };

  const escapeHtml = (str) => String(str == null ? '' : str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const toFaDigits = (str) => String(str == null ? '' : str)
    .replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

  const SOURCE_LABELS = {
    '': 'تعیین نشده',
    instagram: 'اینستاگرام',
    telegram: 'تلگرام',
    youtube: 'یوتیوب',
    friend: 'معرفی دوستان',
    other: 'سایر',
  };

  const persianDate = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    const pad = (n) => String(n).padStart(2, '0');
    return toFaDigits(`${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}  ${pad(d.getHours())}:${pad(d.getMinutes())}`);
  };

  async function api(url, options = {}) {
    const headers = { ...(options.headers || {}) };
    const token = getToken();
    if (token) headers['x-admin-token'] = token;
    if (options.body && typeof options.body === 'string' && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(url, { ...options, headers, cache: 'no-store' });
    const isJson = (res.headers.get('content-type') || '').includes('json');
    const data = isJson ? await res.json().catch(() => ({})) : await res.text();
    if (!res.ok) {
      const msg = (data && data.message) || `خطا در ارتباط با سرور (${res.status})`;
      throw new Error(msg);
    }
    return data;
  }

  function notify(message, type = 'success') {
    let host = document.getElementById('toast-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'toast-host';
      document.body.appendChild(host);
    }
    const el = document.createElement('div');
    el.className = `toast toast--${type}`;
    el.textContent = message;
    host.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 320);
    }, 3200);
  }

  function renderGate() {
    const gate = document.createElement('div');
    gate.className = 'gate';
    gate.id = 'admin-gate';
    gate.innerHTML = `
      <div class="gate-card">
        <div class="gate-logo" dir="ltr">
          <img src="/assets/img/blc5-wordmark.webp" alt="BLC5" width="86" height="auto">
        </div>
        <h2>ورود به پنل مدیریت</h2>
        <p>این پنل با کد دسترسی محافظت می‌شود. کد را وارد کنید تا ادامه دهید.</p>
        <form id="gate-form">
          <input id="gate-token" type="password" placeholder="رمز پنل مدیریت" autocomplete="current-password" required>
          <button class="btn btn--gold" type="submit">ورود</button>
        </form>
        <small id="gate-error"></small>
      </div>`;
    document.body.appendChild(gate);
    const form = gate.querySelector('#gate-form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const value = gate.querySelector('#gate-token').value.trim();
      if (!value) return;
      setToken(value);
      api('/api/auth-status').then((auth) => {
        if (auth.protected && !auth.authorized) {
          setToken('');
          gate.querySelector('#gate-error').textContent = 'رمز معتبر نیست؛ دوباره تلاش کنید';
          return;
        }
        location.reload();
      }).catch(() => {
        setToken('');
        gate.querySelector('#gate-error').textContent = 'رمز معتبر نیست؛ دوباره تلاش کنید';
      });
    });
  }

  async function ready() {
    try {
      const auth = await api('/api/auth-status');
      if (auth.protected && !auth.authorized) {
        renderGate();
        return false;
      }
      const logout = document.getElementById('logout-btn');
      if (logout) {
        if (auth.protected) logout.hidden = false;
        logout.addEventListener('click', () => { setToken(''); location.reload(); });
      }
      return true;
    } catch (_) {
      notify('ارتباط با سرور برقرار نشد', 'error');
      return false;
    }
  }

  return { api, notify, ready, escapeHtml, toFaDigits, SOURCE_LABELS, persianDate, getToken, setToken };
})();
