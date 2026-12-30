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

  /* Jalali (Shamsi) date-time picker for the next follow-up field.
     The popover is fixed-positioned so table overflow never clips it; the
     hidden input keeps the Gregorian local ISO value the server expects. */
  const J = A.Jalali;
  const JAL_PLACEHOLDER = 'انتخاب تاریخ و ساعت';
  const jalaliPickerMarkup = (currentIso) => {
    const local = toLocalInput(currentIso);
    const d = local ? new Date(local) : null;
    const has = Boolean(d && !Number.isNaN(d.getTime()));
    const now = new Date();
    const hh = has ? d.getHours() : now.getHours();
    const mm = has ? d.getMinutes() : now.getMinutes();
    const options = (count, current) => Array.from({ length: count }, (_, n) =>
      `<option value="${n}"${n === current ? ' selected' : ''}>${A.toFaDigits(String(n).padStart(2, '0'))}</option>`).join('');
    return `<div class="jalali-picker" data-jal-picker>
      <button type="button" class="jalali-trigger" data-jal-trigger aria-haspopup="dialog">
        ${CAL_ICON}<span data-jal-label>${has ? A.escapeHtml(J.format(d)) : JAL_PLACEHOLDER}</span>
      </button>
      <input type="hidden" data-f="nextFollowAt" value="${A.escapeHtml(local)}">
      <div class="jalali-pop" data-jal-pop hidden role="dialog" aria-label="انتخاب تاریخ و ساعت شمسی">
        <div class="jalali-pop-head">
          <button type="button" class="jalali-nav" data-jal-prev aria-label="ماه قبل">›</button>
          <div class="jalali-pop-title" data-jal-title></div>
          <button type="button" class="jalali-nav" data-jal-next aria-label="ماه بعد">‹</button>
        </div>
        <div class="jalali-week">${J.WEEKDAYS.map((w) => `<span>${w}</span>`).join('')}</div>
        <div class="jalali-grid" data-jal-grid></div>
        <div class="jalali-time">
          <label>ساعت<select data-jal-hour>${options(24, hh)}</select></label>
          <label>دقیقه<select data-jal-min>${options(60, mm)}</select></label>
        </div>
        <div class="jalali-pop-foot">
          <button type="button" class="jalali-text-btn" data-jal-today>امروز</button>
          <button type="button" class="jalali-text-btn jalali-clear-btn" data-jal-clear>بدون تاریخ</button>
          <span class="jalali-spacer"></span>
          <button type="button" class="btn btn--gold btn--sm" data-jal-apply>تأیید</button>
        </div>
      </div>
    </div>`;
  };

  const initJalaliPicker = (picker) => {
    const hidden = picker.querySelector('[data-f="nextFollowAt"]');
    const d = hidden.value ? new Date(hidden.value) : null;
    const has = Boolean(d && !Number.isNaN(d.getTime()));
    const sel = has ? J.toParts(d) : null;
    const anchor = sel || J.todayParts();
    picker._jal = {
      sel,
      hh: Number(picker.querySelector('[data-jal-hour]').value),
      mm: Number(picker.querySelector('[data-jal-min]').value),
      vy: anchor.jy,
      vm: anchor.jm,
    };
  };

  const renderJalaliGrid = (picker) => {
    const st = picker._jal;
    picker.querySelector('[data-jal-title]').textContent = `${J.MONTHS[st.vm - 1]} ${A.toFaDigits(st.vy)}`;
    const lead = J.weekdayIndex(J.fromParts(st.vy, st.vm, 1));
    const dim = J.daysInMonth(st.vy, st.vm);
    const today = J.todayParts();
    let html = '';
    for (let i = 0; i < lead; i += 1) html += '<span class="jalali-day jalali-day--blank"></span>';
    for (let day = 1; day <= dim; day += 1) {
      const isSel = st.sel && st.sel.jy === st.vy && st.sel.jm === st.vm && st.sel.jd === day;
      const isToday = today.jy === st.vy && today.jm === st.vm && today.jd === day;
      html += `<button type="button" class="jalali-day${isSel ? ' is-selected' : ''}${isToday ? ' is-today' : ''}" data-jal-day="${day}">${A.toFaDigits(day)}</button>`;
    }
    picker.querySelector('[data-jal-grid]').innerHTML = html;
  };

  const closeJalaliPops = (except) => {
    document.querySelectorAll('[data-jal-pop]').forEach((pop) => {
      if (pop !== except) pop.hidden = true;
    });
  };

  const positionJalaliPop = (picker) => {
    const pop = picker.querySelector('[data-jal-pop]');
    const r = picker.querySelector('[data-jal-trigger]').getBoundingClientRect();
    const pw = pop.offsetWidth;
    const ph = pop.offsetHeight;
    const left = Math.max(8, Math.min(r.right - pw, window.innerWidth - pw - 8));
    let top = r.bottom + 8;
    if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 8);
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  };

  const openJalaliPop = (picker) => {
    const pop = picker.querySelector('[data-jal-pop]');
    const st = picker._jal;
    if (st.sel) { st.vy = st.sel.jy; st.vm = st.sel.jm; }
    renderJalaliGrid(picker);
    closeJalaliPops(pop);
    pop.hidden = false;
    positionJalaliPop(picker);
  };

  const commitJalaliPicker = (picker) => {
    const st = picker._jal;
    const hidden = picker.querySelector('[data-f="nextFollowAt"]');
    const label = picker.querySelector('[data-jal-label]');
    if (st.sel) {
      hidden.value = J.toInputValue(st.sel.jy, st.sel.jm, st.sel.jd, st.hh, st.mm);
      label.textContent = J.format(new Date(hidden.value));
    } else {
      hidden.value = '';
      label.textContent = JAL_PLACEHOLDER;
    }
  };

  const onJalaliTimeChange = (picker) => {
    const st = picker._jal;
    st.hh = Number(picker.querySelector('[data-jal-hour]').value);
    st.mm = Number(picker.querySelector('[data-jal-min]').value);
    if (st.sel) commitJalaliPicker(picker);
  };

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
              <label>تاریخ و ساعت پیگیری بعدی (شمسی)</label>
              ${jalaliPickerMarkup(r.nextFollowAt)}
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

    tbody.querySelectorAll('[data-jal-picker]').forEach(initJalaliPicker);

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

  $('rows').addEventListener('change', (e) => {
    if (!e.target.matches('[data-jal-hour],[data-jal-min]')) return;
    const picker = e.target.closest('[data-jal-picker]');
    if (picker) onJalaliTimeChange(picker);
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-jal-picker]')) closeJalaliPops(null);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeJalaliPops(null);
  });
  window.addEventListener('resize', () => closeJalaliPops(null));
  window.addEventListener('scroll', () => closeJalaliPops(null), { capture: true, passive: true });

  $('rows').addEventListener('click', async (e) => {
    const toggleBtn = e.target.closest('[data-follow]');
    if (toggleBtn) {
      const editor = toggleBtn.closest('tr').nextElementSibling;
      if (editor) editor.hidden = !editor.hidden;
      closeJalaliPops(null);
      return;
    }

    const jalTrigger = e.target.closest('[data-jal-trigger]');
    if (jalTrigger) {
      const picker = jalTrigger.closest('[data-jal-picker]');
      const pop = picker.querySelector('[data-jal-pop]');
      if (pop.hidden) openJalaliPop(picker);
      else pop.hidden = true;
      return;
    }

    const jalDay = e.target.closest('[data-jal-day]');
    if (jalDay) {
      const picker = jalDay.closest('[data-jal-picker]');
      const st = picker._jal;
      st.sel = { jy: st.vy, jm: st.vm, jd: Number(jalDay.dataset.jalDay) };
      renderJalaliGrid(picker);
      commitJalaliPicker(picker);
      return;
    }

    const jalNav = e.target.closest('[data-jal-prev],[data-jal-next]');
    if (jalNav) {
      const picker = jalNav.closest('[data-jal-picker]');
      const st = picker._jal;
      st.vm += jalNav.hasAttribute('data-jal-prev') ? -1 : 1;
      if (st.vm < 1) { st.vm = 12; st.vy -= 1; }
      if (st.vm > 12) { st.vm = 1; st.vy += 1; }
      renderJalaliGrid(picker);
      return;
    }

    const jalToday = e.target.closest('[data-jal-today]');
    if (jalToday) {
      const picker = jalToday.closest('[data-jal-picker]');
      const st = picker._jal;
      const t = J.todayParts();
      st.sel = t; st.vy = t.jy; st.vm = t.jm;
      renderJalaliGrid(picker);
      commitJalaliPicker(picker);
      return;
    }

    const jalClear = e.target.closest('[data-jal-clear]');
    if (jalClear) {
      const picker = jalClear.closest('[data-jal-picker]');
      picker._jal.sel = null;
      commitJalaliPicker(picker);
      picker.querySelector('[data-jal-pop]').hidden = true;
      return;
    }

    const jalApply = e.target.closest('[data-jal-apply]');
    if (jalApply) {
      const picker = jalApply.closest('[data-jal-picker]');
      commitJalaliPicker(picker);
      picker.querySelector('[data-jal-pop]').hidden = true;
      return;
    }

    const closeBtn = e.target.closest('[data-follow-close]');
    if (closeBtn) {
      const editor = closeBtn.closest('tr.follow-editor-row');
      if (editor) editor.hidden = true;
      closeJalaliPops(null);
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
