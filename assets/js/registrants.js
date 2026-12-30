/* ==========================================================================
   BLC5 Admin — registrants list, search, export & delete
   ========================================================================== */
(() => {
  'use strict';
  const A = window.BLC5Admin;
  const $ = (id) => document.getElementById(id);
  let records = [];
  let visible = 50;

  const FOLLOW_STATUSES = [
    ['new', 'جدید'],
    ['in_progress', 'در حال پیگیری'],
    ['contacted', 'تماس گرفته شد'],
    ['interview', 'مصاحبه هماهنگ شد'],
    ['accepted', 'قبول شد'],
    ['rejected', 'رد شد'],
    ['no_answer', 'بی‌پاسخ'],
    ['invalid', 'نامعتبر'],
  ];
  const TERMINAL_STATUSES = ['accepted', 'rejected', 'invalid'];
  const statusOf = (r) => (FOLLOW_STATUSES.some(([k]) => k === r.followStatus) ? r.followStatus : 'new');
  const statusLabel = (k) => (FOLLOW_STATUSES.find(([key]) => key === k) || [])[1] || 'جدید';
  const isOverdue = (r) => Boolean(r.nextFollowAt)
    && !TERMINAL_STATUSES.includes(statusOf(r))
    && new Date(r.nextFollowAt).getTime() < Date.now();
  const toLocalInput = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };

  const CAL_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>';
  const dateChip = (iso, extraClass = '') => `<span class="date-chip${extraClass ? ' ' + extraClass : ''}">${CAL_ICON}${A.escapeHtml(A.persianDate(iso))}</span>`;

  const todayKey = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const renderStats = async () => {
    try {
      const stats = await A.api('/api/stats');
      const today = records.filter((r) => (r.createdAt || '').slice(0, 10) === todayKey()).length;
      $('stat-total').textContent = A.toFaDigits(stats.realRegistrations ?? stats.registrations);
      $('stat-total-sub').textContent = `از ${A.toFaDigits(stats.capacity)} جایگاه`;
      $('stat-remaining').textContent = A.toFaDigits(stats.remaining);
      $('stat-today').textContent = A.toFaDigits(today);
      $('stat-last').innerHTML = records.length ? dateChip(records[0].createdAt, 'date-chip--lg') : '—';
      $('stat-last-sub').textContent = records.length ? records[0].fullname : 'هنوز ثبت نامی نیست';
    } catch (err) {
      A.notify(err.message, 'error');
    }
  };

  const getFiltered = () => {
    const q = $('search').value.trim().toLowerCase();
    const source = $('source-filter').value;
    const status = $('status-filter').value;
    return records.filter((r) => {
      if (source && r.source !== source) return false;
      if (status && statusOf(r) !== status) return false;
      if (!q) return true;
      return [r.fullname, r.phone, r.code, r.city, r.workField, r.expertName, r.expertNote]
        .some((v) => String(v || '').toLowerCase().includes(q));
    });
  };

  const renderRows = () => {
    const tbody = $('rows');
    const filtered = getFiltered();
    const list = filtered.slice(0, visible);

    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="10" class="empty"><strong>ثبت نامی یافت نشد</strong>${records.length ? 'فیلتر یا جستجو را تغییر دهید.' : 'به محض نخستین ثبت نام، اطلاعات فرد اینجا نمایش داده می‌شود.'}</td></tr>`;
      $('load-more').hidden = true;
      return;
    }

    const statusOptions = (current) => FOLLOW_STATUSES
      .map(([k, label]) => `<option value="${k}"${k === current ? ' selected' : ''}>${label}</option>`)
      .join('');

    tbody.innerHTML = list.map((r, i) => {
      const source = A.SOURCE_LABELS[r.source] || r.source || '—';
      const status = statusOf(r);
      const overdue = isOverdue(r);
      return `<tr>
        <td data-label="#"><span class="muted">${A.toFaDigits(records.indexOf(r) + 1)}</span></td>
        <td data-label="کد رزرو"><span class="code-chip">${A.escapeHtml(r.code)}</span></td>
        <td data-label="نام"><strong>${A.escapeHtml(r.fullname)}</strong></td>
        <td data-label="موبایل"><a class="phone-link" href="tel:${A.escapeHtml(r.phone)}">${A.escapeHtml(r.phone)}</a></td>
        <td data-label="شهر">${r.city ? A.escapeHtml(r.city) : '<span class="muted">—</span>'}</td>
        <td data-label="حوزه کاری">${r.workField ? A.escapeHtml(r.workField) : '<span class="muted">—</span>'}</td>
        <td data-label="منبع"><span class="tag">${A.escapeHtml(source)}</span></td>
        <td data-label="تاریخ">${dateChip(r.createdAt)}</td>
        <td data-label="وضعیت پیگیری">
          <span class="tag st-${status}">${statusLabel(status)}</span>
          ${r.expertName ? `<span class="follow-meta">کارشناس: ${A.escapeHtml(r.expertName)}</span>` : ''}
          ${r.nextFollowAt ? `<span class="follow-meta${overdue ? ' overdue' : ''}">پیگیری بعدی: ${dateChip(r.nextFollowAt, overdue ? 'overdue' : '')}${overdue ? ' (عقب‌افتاده)' : ''}</span>` : ''}
        </td>
        <td data-label="عملیات">
          <button class="btn btn--sm" type="button" data-follow="${A.escapeHtml(r.id)}">پیگیری</button>
          <button class="btn btn--danger btn--sm" type="button" data-delete="${A.escapeHtml(r.id)}">حذف</button>
        </td>
      </tr>
      <tr class="follow-editor-row" data-editor-for="${A.escapeHtml(r.id)}" hidden>
        <td colspan="10">
          <div class="follow-editor">
            <div class="field">
              <label>وضعیت پیگیری</label>
              <select data-f="followStatus">${statusOptions(status)}</select>
            </div>
            <div class="field">
              <label>نام کارشناس</label>
              <input type="text" data-f="expertName" list="expert-names" maxlength="60" value="${A.escapeHtml(r.expertName || '')}" placeholder="نام کارشناس">
            </div>
            <div class="field">
              <label>تاریخ و ساعت پیگیری بعدی</label>
              <input type="datetime-local" data-f="nextFollowAt" value="${toLocalInput(r.nextFollowAt)}">
            </div>
            <div class="field follow-note-field">
              <label>یادداشت کارشناس</label>
              <textarea data-f="expertNote" rows="3" maxlength="1000" placeholder="نتیجه تماس، توافق انجام‌شده و توضیحات…">${A.escapeHtml(r.expertNote || '')}</textarea>
            </div>
            <div class="follow-actions">
              <button class="btn btn--gold btn--sm" type="button" data-follow-save="${A.escapeHtml(r.id)}">ذخیره پیگیری</button>
              <button class="btn btn--sm" type="button" data-follow-close="${A.escapeHtml(r.id)}">بستن</button>
            </div>
          </div>
        </td>
      </tr>`;
    }).join('');

    const expertNames = [...new Set(records.map((r) => r.expertName).filter(Boolean))];
    const datalist = $('expert-names');
    if (datalist) {
      datalist.innerHTML = expertNames.map((n) => `<option value="${A.escapeHtml(n)}">`).join('');
    }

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
  $('status-filter').addEventListener('change', () => { visible = 50; renderRows(); });
  $('more-btn').addEventListener('click', () => { visible += 50; renderRows(); });
  $('refresh-btn').addEventListener('click', load);

  $('rows').addEventListener('click', async (e) => {
    const toggleBtn = e.target.closest('[data-follow]');
    if (toggleBtn) {
      const editor = toggleBtn.closest('tr').nextElementSibling;
      if (editor) editor.hidden = !editor.hidden;
      return;
    }

    const closeBtn = e.target.closest('[data-follow-close]');
    if (closeBtn) {
      const editor = closeBtn.closest('tr.follow-editor-row');
      if (editor) editor.hidden = true;
      return;
    }

    const saveBtn = e.target.closest('[data-follow-save]');
    if (saveBtn) {
      const id = saveBtn.dataset.followSave;
      const editor = saveBtn.closest('tr.follow-editor-row');
      const val = (f) => editor.querySelector(`[data-f="${f}"]`).value;
      const nextValue = val('nextFollowAt');
      const payload = {
        followStatus: val('followStatus'),
        expertName: val('expertName').trim(),
        nextFollowAt: nextValue ? new Date(nextValue).toISOString() : '',
        expertNote: val('expertNote').trim(),
      };
      saveBtn.disabled = true;
      try {
        const res = await A.api('/api/registrations/' + encodeURIComponent(id), {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        const index = records.findIndex((r) => r.id === id);
        if (index > -1) records[index] = res.record;
        A.notify('اطلاعات پیگیری ذخیره شد');
        renderRows();
      } catch (err) {
        A.notify(err.message, 'error');
        saveBtn.disabled = false;
      }
      return;
    }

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
