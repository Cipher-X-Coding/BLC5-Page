/* ==========================================================================
   BLC5 Admin — registrants list, search, export & delete
   ========================================================================== */
(() => {
  'use strict';
  const A = window.BLC5Admin;
  const $ = (id) => document.getElementById(id);
  let records = [];
  let visible = 50;

  const todayKey = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const renderStats = async () => {
    try {
      const stats = await A.api('/api/stats');
      const today = records.filter((r) => (r.createdAt || '').slice(0, 10) === todayKey()).length;
      $('stat-total').textContent = A.toFaDigits(stats.registrations);
      $('stat-total-sub').textContent = `از ${A.toFaDigits(stats.capacity)} جایگاه`;
      $('stat-remaining').textContent = A.toFaDigits(stats.remaining);
      $('stat-today').textContent = A.toFaDigits(today);
      $('stat-last').textContent = records.length ? A.persianDate(records[0].createdAt) : '—';
      $('stat-last-sub').textContent = records.length ? records[0].fullname : 'هنوز ثبت نامی نیست';
    } catch (err) {
      A.notify(err.message, 'error');
    }
  };

  const getFiltered = () => {
    const q = $('search').value.trim().toLowerCase();
    const source = $('source-filter').value;
    return records.filter((r) => {
      if (source && r.source !== source) return false;
      if (!q) return true;
      return [r.fullname, r.phone, r.code, r.city, r.email]
        .some((v) => String(v || '').toLowerCase().includes(q));
    });
  };

  const renderRows = () => {
    const tbody = $('rows');
    const filtered = getFiltered();
    const list = filtered.slice(0, visible);

    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="9" class="empty"><strong>ثبت نامی یافت نشد</strong>${records.length ? 'فیلتر یا جستجو را تغییر دهید.' : 'به محض نخستین ثبت نام، اطلاعات فرد اینجا نمایش داده می‌شود.'}</td></tr>`;
      $('load-more').hidden = true;
      return;
    }

    tbody.innerHTML = list.map((r, i) => {
      const source = A.SOURCE_LABELS[r.source] || r.source || '—';
      return `<tr>
        <td data-label="#"><span class="muted">${A.toFaDigits(records.indexOf(r) + 1)}</span></td>
        <td data-label="کد رزرو"><span class="code-chip">${A.escapeHtml(r.code)}</span></td>
        <td data-label="نام"><strong>${A.escapeHtml(r.fullname)}</strong></td>
        <td data-label="موبایل"><a class="phone-link" href="tel:${A.escapeHtml(r.phone)}">${A.escapeHtml(r.phone)}</a></td>
        <td data-label="ایمیل">${r.email ? `<a class="phone-link" href="mailto:${A.escapeHtml(r.email)}">${A.escapeHtml(r.email)}</a>` : '<span class="muted">—</span>'}</td>
        <td data-label="شهر">${r.city ? A.escapeHtml(r.city) : '<span class="muted">—</span>'}</td>
        <td data-label="منبع"><span class="tag">${A.escapeHtml(source)}</span></td>
        <td data-label="تاریخ"><span class="muted">${A.persianDate(r.createdAt)}</span></td>
        <td data-label="عملیات"><button class="btn btn--danger btn--sm" type="button" data-delete="${A.escapeHtml(r.id)}">حذف</button></td>
      </tr>`;
    }).join('');

    $('load-more').hidden = filtered.length <= visible;
    $('more-btn').textContent = `نمایش بیشتر (${A.toFaDigits(filtered.length - visible)} باقی‌مانده)`;
  };

  const load = async () => {
    try {
      const data = await A.api('/api/registrations');
      records = data.records || [];
      renderStats();
      renderRows();
    } catch (err) {
      A.notify(err.message, 'error');
    }
  };

  $('search').addEventListener('input', () => { visible = 50; renderRows(); });
  $('source-filter').addEventListener('change', () => { visible = 50; renderRows(); });
  $('more-btn').addEventListener('click', () => { visible += 50; renderRows(); });
  $('refresh-btn').addEventListener('click', load);

  $('rows').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-delete]');
    if (!btn) return;
    const id = btn.dataset.delete;
    const person = records.find((r) => r.id === id);
    if (!window.confirm(`حذف پیش ثبت نام «${person ? person.fullname : ''}»؟\nاین عملیات قابل بازگشت نیست و ظرفیت یک واحد افزایش می‌یابد.`)) return;
    btn.disabled = true;
    try {
      await A.api('/api/registrations/' + encodeURIComponent(id), { method: 'DELETE' });
      A.notify('ثبت نام حذف شد و ظرفیت به‌روزرسانی گردید');
      await load();
    } catch (err) {
      A.notify(err.message, 'error');
      btn.disabled = false;
    }
  });

  $('export-btn').addEventListener('click', async () => {
    const btn = $('export-btn');
    btn.disabled = true;
    try {
      const csv = await A.api('/api/registrations.csv');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'blc5-registrations.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      A.notify('فایل CSV دانلود شد');
    } catch (err) {
      A.notify(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  A.ready().then((ok) => { if (ok) load(); });
})();
