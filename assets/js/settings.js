/* ==========================================================================
   BLC5 Admin — settings page
   ========================================================================== */
(() => {
  'use strict';
  const A = window.BLC5Admin;
  const form = document.getElementById('settings-form');
  const saveBtn = document.getElementById('save-btn');
  const dirtyBadge = document.getElementById('dirty-badge');
  const boxesHost = document.getElementById('about-boxes-editor');
  const itemsHost = document.getElementById('audience-items-editor');
  const items2Host = document.getElementById('audience2-items-editor');
  const TEXT_FIELDS = [
    'titleLine1', 'titleLine2', 'titleEn', 'capacityLabel', 'rotateSeconds',
    'aboutTitle', 'aboutLead', 'aboutEyebrow', 'aboutQuote', 'aboutAudienceTitle', 'aboutAudience2Title',
    'registerTitle', 'registerLead', 'interviewNote',
    'capacity', 'fakeRegistrations', 'theme', 'closedMessage', 'webhookUrl',
    'telegramBotToken', 'telegramBotUsername', 'telegramWelcome', 'telegramSiteUrl',
  ];

  const toFaDigits = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

  const DEFAULT_BOXES = [
    { title: '۵ کد بنیادین', text: 'پنج اصل کاربردی برای شکل‌دادن به نگرش، تصمیم‌گیری و حرکت هدفمند.', enabled: true },
    { title: 'ظرفیت محدود ۱۰۰ نفر', text: 'فضایی متمرکز و صمیمی برای همراهی نزدیک‌تر و تجربه‌ای باکیفیت‌تر.', enabled: true },
    { title: 'پیش ثبت نام زودهنگام', text: 'رزرو جایگاه پیش از آغاز فرآیند رسمی و دریافت نخستین اطلاع‌رسانی‌ها.', enabled: true },
  ];
  const DEFAULT_ITEMS = [
    'به دنبال ساختار و نظم در مسیر پیشرفت خود هستید',
    'می‌خواهید از پراکندگی به اقدامی مشخص و پیوسته برسید',
    'آماده‌اید یک تجربهٔ متمرکز و پرانرژی را آغاز کنید',
  ];

  let aboutBoxes = DEFAULT_BOXES.map((b) => ({ ...b }));
  let audienceItems = [...DEFAULT_ITEMS];
  let audience2Items = [];

  const markDirty = () => dirtyBadge.classList.add('show');

  const makeEl = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  const makeMoveButtons = (onMove, onDelete, isFirst, isLast) => {
    const wrap = makeEl('div', 'editor-actions');
    const up = makeEl('button', 'btn btn--sm', '↑');
    up.type = 'button';
    up.title = 'انتقال به بالا';
    up.setAttribute('aria-label', 'انتقال به بالا');
    up.disabled = isFirst;
    up.addEventListener('click', () => onMove(-1));
    const down = makeEl('button', 'btn btn--sm', '↓');
    down.type = 'button';
    down.title = 'انتقال به پایین';
    down.setAttribute('aria-label', 'انتقال به پایین');
    down.disabled = isLast;
    down.addEventListener('click', () => onMove(1));
    const del = makeEl('button', 'btn btn--sm btn--danger', 'حذف');
    del.type = 'button';
    del.addEventListener('click', onDelete);
    wrap.append(up, down, del);
    return wrap;
  };

  const swap = (arr, i, step) => {
    const j = i + step;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
  };

  const renderBoxes = () => {
    boxesHost.textContent = '';
    aboutBoxes.forEach((box, i) => {
      const item = makeEl('div', 'about-editor-item' + (box.enabled === false ? ' is-off' : ''));

      const head = makeEl('div', 'editor-item-head');
      head.appendChild(makeEl('span', 'editor-item-title', `باکس ${toFaDigits(i + 1)}`));
      const enabledLabel = makeEl('label', 'check-row');
      const enabledInput = document.createElement('input');
      enabledInput.type = 'checkbox';
      enabledInput.checked = box.enabled !== false;
      enabledInput.addEventListener('change', () => {
        box.enabled = enabledInput.checked;
        item.classList.toggle('is-off', !enabledInput.checked);
      });
      enabledLabel.append(enabledInput, document.createTextNode('نمایش در صفحه'));
      head.append(
        enabledLabel,
        makeMoveButtons(
          (step) => { swap(aboutBoxes, i, step); renderBoxes(); markDirty(); },
          () => { aboutBoxes.splice(i, 1); renderBoxes(); markDirty(); },
          i === 0,
          i === aboutBoxes.length - 1,
        ),
      );

      const fields = makeEl('div', 'about-editor-fields');
      const titleField = makeEl('div', 'field');
      titleField.appendChild(makeEl('label', null, 'عنوان باکس'));
      const titleInput = document.createElement('input');
      titleInput.type = 'text';
      titleInput.maxLength = 80;
      titleInput.value = box.title || '';
      titleInput.addEventListener('input', () => { box.title = titleInput.value; });
      titleField.appendChild(titleInput);

      const textField = makeEl('div', 'field');
      textField.appendChild(makeEl('label', null, 'متن باکس'));
      const textInput = document.createElement('textarea');
      textInput.maxLength = 300;
      textInput.rows = 3;
      textInput.value = box.text || '';
      textInput.addEventListener('input', () => { box.text = textInput.value; });
      textField.appendChild(textInput);

      fields.append(titleField, textField);
      item.append(head, fields);
      boxesHost.appendChild(item);
    });
  };

  const renderItemsInto = (host, getItems) => {
    const items = getItems();
    host.textContent = '';
    items.forEach((itemText, i) => {
      const row = makeEl('div', 'about-editor-row');
      const field = makeEl('div', 'field');
      field.style.flex = '1';
      const input = document.createElement('input');
      input.type = 'text';
      input.maxLength = 200;
      input.value = itemText;
      input.setAttribute('aria-label', `مورد ${toFaDigits(i + 1)}`);
      input.addEventListener('input', () => { getItems()[i] = input.value; });
      field.appendChild(input);
      row.append(
        field,
        makeMoveButtons(
          (step) => { swap(getItems(), i, step); renderItemsInto(host, getItems); markDirty(); },
          () => { getItems().splice(i, 1); renderItemsInto(host, getItems); markDirty(); },
          i === 0,
          i === items.length - 1,
        ),
      );
      host.appendChild(row);
    });
  };
  const renderItems = () => renderItemsInto(itemsHost, () => audienceItems);
  const renderItems2 = () => renderItemsInto(items2Host, () => audience2Items);

  document.getElementById('add-about-box').addEventListener('click', () => {
    if (aboutBoxes.length >= 8) {
      A.notify('حداکثر ۸ باکس می‌توانید داشته باشید', 'error');
      return;
    }
    aboutBoxes.push({ title: 'عنوان باکس جدید', text: 'متن توضیح باکس جدید را اینجا بنویسید.', enabled: true });
    renderBoxes();
    markDirty();
    const last = boxesHost.lastElementChild;
    if (last) last.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  const bindAddItem = (btnId, host, getItems, rerender) => {
    document.getElementById(btnId).addEventListener('click', () => {
      if (getItems().length >= 7) {
        A.notify('حداکثر ۷ مورد می‌توانید داشته باشید', 'error');
        return;
      }
      getItems().push('');
      rerender();
      markDirty();
      const last = host.lastElementChild;
      const input = last && last.querySelector('input');
      if (input) input.focus();
    });
  };
  bindAddItem('add-audience-item', itemsHost, () => audienceItems, renderItems);
  bindAddItem('add-audience2-item', items2Host, () => audience2Items, renderItems2);

  const fill = (s) => {
    TEXT_FIELDS.forEach((k) => {
      const el = form.elements[k];
      if (el && s[k] !== undefined) el.value = s[k];
    });
    form.elements.formEnabled.checked = s.formEnabled !== false;
    form.elements.telegramEnabled.checked = s.telegramEnabled === true;
    aboutBoxes = Array.isArray(s.aboutBoxes) && s.aboutBoxes.length
      ? s.aboutBoxes.map((b) => ({
        title: String(b?.title || ''),
        text: String(b?.text || ''),
        enabled: b?.enabled !== false,
      }))
      : DEFAULT_BOXES.map((b) => ({ ...b }));
    audienceItems = Array.isArray(s.aboutAudienceItems) && s.aboutAudienceItems.length
      ? s.aboutAudienceItems.map((t) => String(t || ''))
      : [...DEFAULT_ITEMS];
    audience2Items = Array.isArray(s.aboutAudience2Items)
      ? s.aboutAudience2Items.map((t) => String(t || ''))
      : [];
    renderBoxes();
    renderItems();
    renderItems2();
    dirtyBadge.classList.remove('show');
  };

  const collect = () => {
    const payload = {};
    TEXT_FIELDS.forEach((k) => { if (form.elements[k]) payload[k] = form.elements[k].value; });
    payload.formEnabled = form.elements.formEnabled.checked;
    payload.telegramEnabled = form.elements.telegramEnabled.checked;
    payload.aboutBoxes = aboutBoxes.map((b) => ({
      title: b.title,
      text: b.text,
      enabled: b.enabled !== false,
    }));
    payload.aboutAudienceItems = [...audienceItems];
    payload.aboutAudience2Items = [...audience2Items];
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

  /* ── Fake registrations quick +/- ──────────────────────────────────────── */
  const fakeInput = document.getElementById('fakeRegistrations');
  const bumpFake = (delta) => {
    if (!fakeInput) return;
    const next = Math.min(10000, Math.max(0, (Number(fakeInput.value) || 0) + delta));
    fakeInput.value = String(next);
    fakeInput.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const fakePlusBtn = document.getElementById('fake-plus');
  const fakeMinusBtn = document.getElementById('fake-minus');
  if (fakePlusBtn) fakePlusBtn.addEventListener('click', () => bumpFake(1));
  if (fakeMinusBtn) fakeMinusBtn.addEventListener('click', () => bumpFake(-1));

  /* ── Telegram file uploads ─────────────────────────────────────────────── */
  const formatSize = (bytes) => {
    if (!bytes) return '۰ بایت';
    if (bytes < 1024) return `${toFaDigits(bytes)} بایت`;
    if (bytes < 1024 * 1024) return `${toFaDigits((bytes / 1024).toFixed(1))} کیلوبایت`;
    return `${toFaDigits((bytes / (1024 * 1024)).toFixed(1))} مگابایت`;
  };

  const refreshTelegramStatus = async () => {
    try {
      const st = await A.api('/api/blc5/telegram/status');
      const pdfStatus = document.getElementById('tg-pdf-status');
      const videoStatus = document.getElementById('tg-video-status');
      const pdfDelete = document.getElementById('tg-pdf-delete');
      const videoDelete = document.getElementById('tg-video-delete');
      if (pdfStatus) pdfStatus.textContent = st.hasPdf ? `آپلود شده است (${formatSize(st.pdfSize)})` : 'فایلی آپلود نشده است';
      if (videoStatus) videoStatus.textContent = st.hasVideo ? `آپلود شده است — ${st.videoName} (${formatSize(st.videoSize)})` : 'فایلی آپلود نشده است';
      if (pdfDelete) pdfDelete.hidden = !st.hasPdf;
      if (videoDelete) videoDelete.hidden = !st.hasVideo;
    } catch (_) { /* status display is optional */ }
  };

  const wireUpload = (kind) => {
    const fileInput = document.getElementById(`tg-${kind}-file`);
    const uploadBtn = document.getElementById(`tg-${kind}-upload`);
    const deleteBtn = document.getElementById(`tg-${kind}-delete`);
    if (!fileInput || !uploadBtn) return;
    uploadBtn.addEventListener('click', async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) { A.notify('ابتدا فایل را انتخاب کنید', 'error'); return; }
      uploadBtn.disabled = true;
      const label = uploadBtn.textContent;
      uploadBtn.textContent = 'در حال آپلود…';
      try {
        await A.api(`/api/blc5/telegram/${kind}`, {
          method: 'POST',
          headers: { 'Content-Type': file.type || 'application/octet-stream' },
          body: file,
        });
        A.notify(kind === 'pdf' ? 'فایل PDF آپلود شد' : 'فایل ویدیو آپلود شد');
        fileInput.value = '';
        await refreshTelegramStatus();
      } catch (err) {
        A.notify(err.message, 'error');
      } finally {
        uploadBtn.disabled = false;
        uploadBtn.textContent = label;
      }
    });
    if (deleteBtn) {
      deleteBtn.addEventListener('click', async () => {
        try {
          await A.api(`/api/blc5/telegram/${kind}`, { method: 'DELETE' });
          A.notify('فایل حذف شد');
          await refreshTelegramStatus();
        } catch (err) {
          A.notify(err.message, 'error');
        }
      });
    }
  };
  wireUpload('pdf');
  wireUpload('video');

  A.ready().then((ok) => {
    if (!ok) return;
    A.api('/api/blc5/settings')
      .then((s) => { fill(s); refreshTelegramStatus(); })
      .catch((err) => A.notify(err.message, 'error'));
  });
})();
