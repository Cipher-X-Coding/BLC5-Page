/* ==========================================================================
   BLC5 Admin — settings page
   ========================================================================== */
(() => {
  'use strict';
  const A = window.BLC5Admin;
  const form = document.getElementById('settings-form');
  const saveBtn = document.getElementById('save-btn');
  const dirtyBadge = document.getElementById('dirty-badge');
  const TEXT_FIELDS = [
    'titleLine1', 'titleLine2', 'titleEn', 'capacityLabel', 'rotateSeconds',
    'aboutTitle', 'aboutLead', 'registerTitle', 'registerLead',
    'capacity', 'closedMessage', 'webhookUrl',
  ];

  const fill = (s) => {
    TEXT_FIELDS.forEach((k) => {
      const el = form.elements[k];
      if (el && s[k] !== undefined) el.value = s[k];
    });
    form.elements.formEnabled.checked = s.formEnabled !== false;
    dirtyBadge.classList.remove('show');
  };

  const collect = () => {
    const payload = {};
    TEXT_FIELDS.forEach((k) => { if (form.elements[k]) payload[k] = form.elements[k].value; });
    payload.formEnabled = form.elements.formEnabled.checked;
    return payload;
  };

  form.addEventListener('input', () => dirtyBadge.classList.add('show'));
  form.addEventListener('change', () => dirtyBadge.classList.add('show'));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    saveBtn.disabled = true;
    const label = saveBtn.textContent;
    saveBtn.textContent = 'در حال ذخیره…';
    try {
      const saved = await A.api('/api/blc5/settings', { method: 'PUT', body: JSON.stringify(collect()) });
      fill(saved);
      A.notify('تنظیمات با موفقیت ذخیره شد');
    } catch (err) {
      A.notify(err.message, 'error');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = label;
    }
  });

  A.ready().then((ok) => {
    if (!ok) return;
    A.api('/api/blc5/settings')
      .then(fill)
      .catch((err) => A.notify(err.message, 'error'));
  });
})();
