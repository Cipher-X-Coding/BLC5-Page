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
  const TEXT_FIELDS = [
    'titleLine1', 'titleLine2', 'titleEn', 'capacityLabel', 'rotateSeconds',
    'aboutTitle', 'aboutLead', 'aboutEyebrow', 'aboutQuote', 'aboutAudienceTitle',
    'registerTitle', 'registerLead', 'interviewNote',
    'capacity', 'closedMessage', 'webhookUrl',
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
      textInput.value = box.text || '';
      textInput.addEventListener('input', () => { box.text = textInput.value; });
      textField.appendChild(textInput);

      fields.append(titleField, textField);
      item.append(head, fields);
      boxesHost.appendChild(item);
    });
  };

  const renderItems = () => {
    itemsHost.textContent = '';
    audienceItems.forEach((itemText, i) => {
      const row = makeEl('div', 'about-editor-row');
      const field = makeEl('div', 'field');
      field.style.flex = '1';
      const input = document.createElement('input');
      input.type = 'text';
      input.maxLength = 200;
      input.value = itemText;
      input.setAttribute('aria-label', `مورد ${toFaDigits(i + 1)}`);
      input.addEventListener('input', () => { audienceItems[i] = input.value; });
      field.appendChild(input);
      row.append(
        field,
        makeMoveButtons(
          (step) => { swap(audienceItems, i, step); renderItems(); markDirty(); },
          () => { audienceItems.splice(i, 1); renderItems(); markDirty(); },
          i === 0,
          i === audienceItems.length - 1,
        ),
      );
      itemsHost.appendChild(row);
    });
  };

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

  document.getElementById('add-audience-item').addEventListener('click', () => {
    if (audienceItems.length >= 6) {
      A.notify('حداکثر ۶ مورد می‌توانید داشته باشید', 'error');
      return;
    }
    audienceItems.push('');
    renderItems();
    markDirty();
    const last = itemsHost.lastElementChild;
    const input = last && last.querySelector('input');
    if (input) input.focus();
  });

  const fill = (s) => {
    TEXT_FIELDS.forEach((k) => {
      const el = form.elements[k];
      if (el && s[k] !== undefined) el.value = s[k];
    });
    form.elements.formEnabled.checked = s.formEnabled !== false;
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
    renderBoxes();
    renderItems();
    dirtyBadge.classList.remove('show');
  };

  const collect = () => {
    const payload = {};
    TEXT_FIELDS.forEach((k) => { if (form.elements[k]) payload[k] = form.elements[k].value; });
    payload.formEnabled = form.elements.formEnabled.checked;
    payload.aboutBoxes = aboutBoxes.map((b) => ({
      title: b.title,
      text: b.text,
      enabled: b.enabled !== false,
    }));
    payload.aboutAudienceItems = [...audienceItems];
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
