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

  /* JALALI-UTILS-START */
  // --- Jalali (Shamsi) calendar utilities ----------------------------------
  // Gregorian -> Jalali uses the platform Persian calendar (Intl); the
  // reverse direction is derived by iterating against Intl, so the two
  // always stay in sync with the official calendar (leap years included).
  const Jalali = (() => {
    const MONTH_DAYS = [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, 30, 29];
    const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
    const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
    const fmt = new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn', {
      timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric',
    });
    const pad2 = (n) => String(n).padStart(2, '0');
    const faDigits = (s) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
    const serial = (y, m, d) => {
      let s = y * 365 + d;
      for (let i = 1; i < m; i += 1) s += MONTH_DAYS[i - 1];
      return s;
    };

    const toParts = (input) => {
      const d = input instanceof Date ? input : new Date(input);
      if (Number.isNaN(d.getTime())) return null;
      const utc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
      const parts = {};
      fmt.formatToParts(utc).forEach((p) => {
        if (p.type === 'year') parts.jy = parseInt(p.value.replace(/\D/g, ''), 10);
        else if (p.type === 'month') parts.jm = parseInt(p.value.replace(/\D/g, ''), 10);
        else if (p.type === 'day') parts.jd = parseInt(p.value.replace(/\D/g, ''), 10);
      });
      return parts;
    };

    const fromParts = (jy, jm, jd) => {
      const g = new Date(jy + 621, 2, 21 + (serial(jy, jm, jd) - serial(jy, 1, 1)));
      for (let k = 0; k < 8; k += 1) {
        const p = toParts(g);
        if (p.jy === jy && p.jm === jm && p.jd === jd) break;
        let diff = serial(jy, jm, jd) - serial(p.jy, p.jm, p.jd);
        // Serials collide across the year boundary in leap years
        // (Esfand 30 vs next Farvardin 1): nudge by a day toward the target.
        if (diff === 0) {
          const ahead = p.jy > jy || (p.jy === jy && (p.jm > jm || (p.jm === jm && p.jd > jd)));
          diff = ahead ? -1 : 1;
        }
        g.setDate(g.getDate() + diff);
      }
      g.setHours(0, 0, 0, 0);
      return g;
    };

    const daysInMonth = (jy, jm) => {
      if (jm !== 12) return MONTH_DAYS[jm - 1];
      return Math.round((fromParts(jy + 1, 1, 1).getTime() - fromParts(jy, 12, 1).getTime()) / 86400000);
    };

    const todayParts = () => toParts(new Date());
    const weekdayIndex = (date) => (date.getDay() + 1) % 7; // 0 = Saturday

    const format = (input, withTime = true) => {
      const d = input instanceof Date ? input : new Date(input);
      if (Number.isNaN(d.getTime())) return '—';
      const p = toParts(d);
      const base = `${p.jy}/${pad2(p.jm)}/${pad2(p.jd)}`;
      return faDigits(withTime ? `${base}  ${pad2(d.getHours())}:${pad2(d.getMinutes())}` : base);
    };

    const toInputValue = (jy, jm, jd, hh, mm) => {
      const g = fromParts(jy, jm, jd);
      return `${g.getFullYear()}-${pad2(g.getMonth() + 1)}-${pad2(g.getDate())}T${pad2(hh)}:${pad2(mm)}`;
    };

    return { MONTHS, WEEKDAYS, toParts, fromParts, daysInMonth, todayParts, weekdayIndex, format, toInputValue };
  })();
  /* JALALI-UTILS-END */

  const persianDate = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return Jalali.format(d);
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

  return { api, notify, ready, escapeHtml, toFaDigits, SOURCE_LABELS, persianDate, Jalali, getToken, setToken };
})();
