/* ==========================================================================
   BLC5 — interactions, motion & pre-registration logic
   ========================================================================== */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── Disable pinch / gesture zoom on touch devices ─────────────────────── */
  document.addEventListener('touchmove', (e) => {
    if (e.touches && e.touches.length > 1) e.preventDefault();
  }, { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });

  /* ── Utilities ─────────────────────────────────────────────────────────── */
  const toLatinDigits = (str) => String(str)
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

  const normalizePhone = (raw) => {
    let digits = toLatinDigits(raw).replace(/\D/g, '');
    if (digits.startsWith('0098')) digits = '0' + digits.slice(4);
    else if (digits.startsWith('98') && digits.length === 12) digits = '0' + digits.slice(2);
    return digits;
  };

  const makeCode = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    const bytes = new Uint8Array(6);
    (window.crypto || window.msCrypto).getRandomValues(bytes);
    for (const b of bytes) suffix += chars[b % chars.length];
    return 'BLC5-' + suffix;
  };

  /* ── Rotating hero headline (FA ↔ EN) ──────────────────────────────────── */
  const rotator = $('#title-rotator');
  let rotatorTimer = null;
  const startRotator = (seconds = 4.4) => {
    if (!rotator || reducedMotion) return;
    window.clearInterval(rotatorTimer);
    const layers = $$('.rotator-layer', rotator);
    let active = 0;
    rotatorTimer = window.setInterval(() => {
      if (document.hidden || layers.length < 2) return;
      const current = layers[active];
      const next = layers[(active + 1) % layers.length];
      current.classList.remove('is-active');
      current.classList.add('is-leaving');
      next.classList.remove('is-leaving');
      next.classList.add('is-active');
      window.setTimeout(() => current.classList.remove('is-leaving'), 760);
      active = (active + 1) % layers.length;
    }, Math.min(Math.max(Number(seconds) || 4.4, 2), 20) * 1000);
  };

  /* ── Apple-inspired wheel picker — read-only, auto-decrements ─────────── */
  let totalCapacity = 100;
  let capacityRemaining = 100;
  let formEnabled = true;
  let closedMessage = 'پیش ثبت نام در حال حاضر بسته است. به زودی با ما همراه باشید.';
  let updateCapacityDisplay = () => {}; // assigned below, triggered after registration
  let registeredTotal = 0;
  let revealObserver = null; // assigned by the scroll-reveal setup further below

  const picker = $('#capacity-picker');
  const meterFill = $('#capacity-meter-fill');
  const registeredEl = $('#registered-count');
  const stickyBar = $('#sticky-capacity');
  const stickyNum = $('#sticky-capacity-num');
  const stickyRegistered = $('#sticky-registered-text');
  const stickyFill = $('#sticky-capacity-fill');
  const CYCLES = 5;                 // 0..9 repeated 5 times = 50 rows per wheel
  const CELLS = CYCLES * 10;
  const clamp = (v, min, max) => Math.min(Math.max(v, min), max);
  const easeOutQuint = (t) => 1 - Math.pow(1 - t, 5);
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const toFaDigits = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  const rowHeight = () => parseFloat(getComputedStyle(picker).getPropertyValue('--row')) || 56;
  const digitsOf = (value) => String(clamp(value, 0, 999)).padStart(3, '0').split('').map(Number);

  const registeredText = (n) => {
    const count = Math.max(0, Math.floor(Number(n) || 0));
    if (count === 0) return 'هنوز کسی ثبت‌نام نکرده است';
    if (count === 1) return '۱ نفر ثبت‌نام کرده است';
    return `${toFaDigits(count)} نفر ثبت‌نام کرده‌اند`;
  };

  const renderRegistered = () => {
    const text = registeredText(registeredTotal);
    if (registeredEl) registeredEl.textContent = text;
    if (stickyRegistered) stickyRegistered.textContent = text;
  };

  const syncStickyCapacity = (value) => {
    const remaining = clamp(value, 0, totalCapacity);
    if (stickyNum) stickyNum.textContent = String(remaining);
    if (stickyFill) {
      stickyFill.style.width = (totalCapacity > 0 ? (remaining / totalCapacity) * 100 : 0) + '%';
    }
    renderRegistered();
  };

  let flashTimer = null;
  const flashHighlight = () => {
    if (!picker || reducedMotion) return;
    picker.classList.add('is-snapping');
    window.clearTimeout(flashTimer);
    flashTimer = window.setTimeout(() => picker.classList.remove('is-snapping'), 420);
  };

  if (picker) {
    const cols = $$('.picker-col', picker);
    const wheels = [];

    /* Box width follows the digit count via [data-digits] CSS rules
       (3 digits -> wide box, 2 -> narrower and centered, 1 -> narrowest),
       animated by the .picker width transition. The server also injects
       the correct digit count into the first HTML paint. */
    const syncValue = (value) => {
      picker.setAttribute('aria-label', `ظرفیت باقیمانده: ${toFaDigits(value)}`);
      picker.dataset.digits = String(String(clamp(value, 0, 999)).length);
      if (meterFill) {
        meterFill.style.width = (totalCapacity > 0
          ? (clamp(value, 0, totalCapacity) / totalCapacity) * 100
          : 0) + '%';
      }
      syncStickyCapacity(value);
    };

    const renderWheel = (w) => {
      const R = rowHeight();
      w.track.style.transform = `translate3d(0, ${(-w.pos * R).toFixed(2)}px, 0)`;

      const center = Math.round(w.pos);
      const from = clamp(center - 3, 0, CELLS - 1);
      const to = clamp(center + 3, 0, CELLS - 1);
      if (w.lastFrom != null) {
        for (let i = w.lastFrom; i <= w.lastTo; i++) {
          if (i < from || i > to) {
            const c = w.cells[i];
            c.style.transform = '';
            c.style.opacity = '';
            c.classList.remove('is-selected');
          }
        }
      }
      for (let i = from; i <= to; i++) {
        const cell = w.cells[i];
        const delta = i - w.pos;
        const abs = Math.abs(delta);
        const angle = clamp(delta * -20, -56, 56);
        const scale = Math.max(.78, 1 - abs * .07);
        cell.style.transform = `perspective(420px) rotateX(${angle.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
        cell.style.opacity = Math.max(.16, 1 - abs * .3).toFixed(2);
        cell.classList.toggle('is-selected', abs < .46);
      }
      w.lastFrom = from;
      w.lastTo = to;
    };

    const animateTo = (w, to, duration, easing, done) => {
      cancelAnimationFrame(w.raf);
      if (reducedMotion || duration <= 0) {
        w.pos = to; renderWheel(w); if (done) done(); return;
      }
      const from = w.pos;
      const t0 = performance.now();
      const step = (now) => {
        const t = clamp((now - t0) / duration, 0, 1);
        w.pos = from + (to - from) * easing(t);
        renderWheel(w);
        if (t < 1) w.raf = requestAnimationFrame(step);
        else { w.pos = to; renderWheel(w); if (done) done(); }
      };
      w.raf = requestAnimationFrame(step);
    };

    const recenter = (w) => {
      if (w.pos < 12) w.pos += 20;
      else if (w.pos > CELLS - 13) w.pos -= 20;
      renderWheel(w);
    };

    const initialDigits = digitsOf(capacityRemaining);
    cols.forEach((col, ci) => {
      const track = document.createElement('div');
      track.className = 'picker-track';
      const cells = [];
      for (let i = 0; i < CELLS; i++) {
        const cell = document.createElement('div');
        cell.className = 'picker-cell';
        cell.textContent = String(i % 10);
        track.appendChild(cell);
        cells.push(cell);
      }
      col.appendChild(track);
      const w = { col, track, cells, pos: 2 + ((initialDigits[ci] + 4 + ci * 3) % 10), raf: 0 };
      wheels.push(w);
      renderWheel(w);
    });

    const spinTo = (value) => {
      capacityRemaining = clamp(value, 0, totalCapacity);
      const digits = digitsOf(capacityRemaining);
      wheels.forEach((w, ci) => {
        const targetPos = 40 + digits[ci];
        if (reducedMotion) {
          w.pos = 20 + digits[ci];
          renderWheel(w);
        } else {
          window.setTimeout(() => {
            animateTo(w, targetPos, 1550 + ci * 130, easeOutQuint, () => {
              w.pos -= 20; // seamless recentre for future decrements
              renderWheel(w);
              if (ci === wheels.length - 1) flashHighlight();
            });
          }, 280 + ci * 190);
        }
      });
      syncValue(capacityRemaining);
    };

    // Automatic decrement: only the changed digits roll down, like an odometer
    updateCapacityDisplay = (value) => {
      const next = clamp(value, 0, totalCapacity);
      const prev = capacityRemaining;
      capacityRemaining = next;
      const nextDigits = digitsOf(next);
      const prevDigits = digitsOf(prev);

      if (next > prev || prev - next > 3) { spinTo(next); return; }

      wheels.forEach((w, ci) => {
        if (nextDigits[ci] === prevDigits[ci]) return;
        const steps = (prevDigits[ci] - nextDigits[ci] + 10) % 10;
        animateTo(w, w.pos - steps, 620 + ci * 110, easeOutCubic, () => {
          recenter(w);
          flashHighlight();
        });
      });
      syncValue(next);
    };

    const localRemaining = () => {
      try {
        const list = JSON.parse(localStorage.getItem('blc5_registrations') || '[]');
        return totalCapacity - (Array.isArray(list) ? list.length : 0);
      } catch (_) { return totalCapacity; }
    };

    /* ── About section: boxes, quote & audience rendered from settings ──── */
    const observeReveal = (el, delay) => {
      el.classList.add('reveal');
      if (delay) el.style.setProperty('--reveal-delay', delay + 'ms');
      if (!revealObserver) { el.classList.add('is-visible'); return; }
      if (el.getBoundingClientRect().bottom < 0) { el.classList.add('is-visible'); return; }
      revealObserver.observe(el);
    };

    const renderAboutBoxes = (boxes) => {
      const grid = $('#about-boxes');
      if (!grid || !Array.isArray(boxes)) return;
      grid.textContent = '';
      const enabled = boxes.filter((b) => b && b.enabled !== false && (b.title || b.text));
      grid.hidden = enabled.length === 0;
      enabled.forEach((box, i) => {
        const card = document.createElement('article');
        card.className = 'feature-card';
        const num = document.createElement('span');
        num.className = 'feature-num';
        num.textContent = toFaDigits(String(i + 1).padStart(2, '0'));
        card.appendChild(num);
        if (box.title) {
          const h = document.createElement('h3');
          h.textContent = box.title;
          card.appendChild(h);
        }
        if (box.text) {
          const p = document.createElement('p');
          p.textContent = box.text;
          card.appendChild(p);
        }
        grid.appendChild(card);
        observeReveal(card, i * 90);
      });
    };

    const renderListBlock = (root, titleKey, itemsKey, s) => {
      if (!root) return;
      const titleEl = root.querySelector('.audience-title');
      const titleVal = s[titleKey];
      if (titleEl && typeof titleVal === 'string') {
        titleEl.textContent = titleVal;
        titleEl.hidden = !titleVal.trim();
      }
      const items = Array.isArray(s[itemsKey])
        ? s[itemsKey].filter((t) => typeof t === 'string' && t.trim())
        : null;
      const list = root.querySelector('.audience-list');
      if (list && items) {
        list.textContent = '';
        items.forEach((item, i) => {
          const li = document.createElement('li');
          li.textContent = item;
          list.appendChild(li);
          observeReveal(li, i * 80);
        });
      }
      if (items) {
        const hasTitle = typeof titleVal === 'string' && titleVal.trim();
        root.hidden = items.length === 0 && !hasTitle;
      }
    };

    const renderAbout = (s) => {
      renderAboutBoxes(s.aboutBoxes);

      const quote = $('#about-quote');
      if (quote && typeof s.aboutQuote === 'string') quote.hidden = !s.aboutQuote.trim();

      renderListBlock($('#about-audience'), 'aboutAudienceTitle', 'aboutAudienceItems', s);
      renderListBlock($('#about-audience-2'), 'aboutAudience2Title', 'aboutAudience2Items', s);

      const eyebrow = $('[data-setting="aboutEyebrow"]');
      if (eyebrow && typeof s.aboutEyebrow === 'string') eyebrow.hidden = !s.aboutEyebrow.trim();
    };

    const applySettings = (s) => {
      if (!s) return;
      if (s.theme === 'light' || s.theme === 'dark') {
        document.documentElement.dataset.theme = s.theme;
      }
      $$('[data-setting]').forEach((el) => {
        const val = s[el.dataset.setting];
        if (typeof val === 'string' && val) el.textContent = val;
      });
      renderAbout(s);
      const interviewNote = $('[data-setting="interviewNote"]');
      if (interviewNote && typeof s.interviewNote === 'string') {
        interviewNote.hidden = !s.interviewNote.trim();
      }
      if (Number.isFinite(Number(s.capacity))) totalCapacity = Math.max(1, Number(s.capacity));
      formEnabled = s.formEnabled !== false;
      if (typeof s.closedMessage === 'string' && s.closedMessage) closedMessage = s.closedMessage;
      startRotator(s.rotateSeconds);
      syncFormState();
    };

    const syncFormState = () => {
      const badgeTotal = $('#capacity-badge-total');
      const badgeStatus = $('#capacity-badge-status');
      const badge = $('#capacity-badge');
      const formEl = $('#register-form');
      const closed = $('#closed-notice');
      const open = formEnabled && capacityRemaining > 0;

      if (badgeTotal) badgeTotal.textContent = `${toFaDigits(totalCapacity)} جایگاه`;
      if (badgeStatus) badgeStatus.textContent = open ? 'پیش ثبت نام باز است' : 'پیش ثبت نام بسته است';
      if (badge) badge.classList.toggle('is-closed', !open);
      if (formEl) formEl.hidden = !open;
      if (closed) {
        closed.textContent = closedMessage;
        closed.hidden = open;
        if (!open) closed.classList.add('is-visible');
      }
    };
    updateCapacityDisplay = ((original) => (value) => {
      original(value);
      syncFormState();
    })(updateCapacityDisplay);

    if (window.location.protocol === 'file:') {
      registeredTotal = Math.max(0, totalCapacity - localRemaining());
      spinTo(localRemaining());
    } else {
      /* Server-injected initials: spin to the real remaining count right
         away (box already sized correctly) instead of waiting for fetch. */
      const initialRemaining = typeof window.__BLC5_REMAINING__ === 'number'
        ? window.__BLC5_REMAINING__ : null;
      if (initialRemaining !== null) {
        if (typeof window.__BLC5_CAPACITY__ === 'number' && window.__BLC5_CAPACITY__ >= 1) {
          totalCapacity = window.__BLC5_CAPACITY__;
        }
        if (typeof window.__BLC5_REGISTERED__ === 'number') {
          registeredTotal = window.__BLC5_REGISTERED__;
        }
        spinTo(initialRemaining);
      }
      Promise.all([
        fetch('/api/settings').then((r) => r.json()).catch(() => null),
        fetch('/api/stats').then((r) => r.json()).catch(() => null),
      ]).then(([s, stats]) => {
        applySettings(s);
        if (stats && typeof stats.registrations === 'number') {
          registeredTotal = stats.registrations;
        }
        const remaining = stats && typeof stats.remaining === 'number'
          ? stats.remaining
          : localRemaining();
        if (initialRemaining === null || remaining !== initialRemaining) {
          spinTo(remaining);
        } else {
          syncValue(capacityRemaining);
        }
        syncFormState();
      });
    }
  }

  /* ── Scroll effects: buttery hero zoom, sticky capacity bar, progress ────
     The zoom is driven by a frame loop that reads the real scroll position
     every animation frame and eases a virtual position toward it with
     time-based exponential smoothing (~300ms glide, gentler zoom range).
     Native touch scrolling
     delivers scroll events in bursts — reading scrollY per-frame plus easing
     makes the image glide on its own instead of stepping with the finger.
     Only ONE layer (the bg image) is transformed; moving the container too
     repainted the overlay/sparkles every frame and caused the jank. */
  const progressBar = $('#scroll-progress-bar');
  const heroBg = $('.hero-bg');
  const hero = $('#hero');
  const floatingCta = $('#floating-cta');
  const heroCountWrap = $('.hero-count-wrap');
  let registerVisible = false;

  let targetY = window.scrollY || 0;
  let smoothY = targetY;
  let lastFrameT = performance.now();
  let rafId = null;
  let heroInView = true;
  let lastHeroTransform = '';
  let lastProgress = '';
  let stickyVisible = false;
  let stickyThreshold = Number.POSITIVE_INFINITY;

  const readScroll = () => window.scrollY || document.documentElement.scrollTop || 0;

  const docTop = (el) => {
    let top = 0;
    let node = el;
    while (node) { top += node.offsetTop || 0; node = node.offsetParent; }
    return top;
  };

  const measureSticky = () => {
    if (heroCountWrap) {
      stickyThreshold = docTop(heroCountWrap) + heroCountWrap.offsetHeight - 72;
    }
  };

  const applyScroll = (y) => {
    const max = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
    const pct = (Math.min(targetY / max, 1) * 100).toFixed(2) + '%';
    if (progressBar && pct !== lastProgress) {
      progressBar.style.width = pct;
      lastProgress = pct;
    }

    if (!reducedMotion && heroBg && hero) {
      const heroH = Math.max(hero.offsetHeight, 1);
      if (y < heroH + 60) {
        const p = clamp(y / heroH, 0, 1);
        const scale = 1.03 + p * 0.07;
        const transform = `translate3d(0, ${(-p * 8).toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
        if (transform !== lastHeroTransform) {
          heroBg.style.transform = transform;
          lastHeroTransform = transform;
        }
      }
    }

    if (floatingCta && hero) {
      const show = targetY > hero.offsetHeight * 0.72 && !registerVisible;
      floatingCta.classList.toggle('visible', show);
    }

    if (stickyBar) {
      const show = targetY > stickyThreshold && !registerVisible;
      if (show !== stickyVisible) {
        stickyVisible = show;
        stickyBar.classList.toggle('is-visible', show);
        stickyBar.setAttribute('aria-hidden', String(!show));
      }
    }
  };

  const smoothLoop = (now) => {
    rafId = null;
    const dt = Math.min(Math.max(now - lastFrameT, 0), 50);
    lastFrameT = now;
    targetY = readScroll();
    const diff = targetY - smoothY;
    if (Math.abs(diff) < 0.08) smoothY = targetY;
    else smoothY += diff * (1 - Math.exp(-dt / 300));
    applyScroll(smoothY);
    const settling = Math.abs(targetY - smoothY) >= 0.08;
    if (settling || heroInView) rafId = requestAnimationFrame(smoothLoop);
  };

  const wakeLoop = () => {
    if (rafId === null) {
      lastFrameT = performance.now();
      rafId = requestAnimationFrame(smoothLoop);
    }
  };

  const updateScroll = () => {
    targetY = readScroll();
    smoothY = targetY;
    lastFrameT = performance.now();
    applyScroll(smoothY);
  };

  window.addEventListener('scroll', wakeLoop, { passive: true });
  window.addEventListener('wheel', wakeLoop, { passive: true });
  window.addEventListener('touchmove', wakeLoop, { passive: true });
  window.addEventListener('resize', () => { measureSticky(); updateScroll(); }, { passive: true });
  if ('IntersectionObserver' in window && hero) {
    new IntersectionObserver((entries) => {
      heroInView = entries[0].isIntersecting;
      if (heroInView) wakeLoop();
    }, { rootMargin: '140px 0px 140px 0px' }).observe(hero);
  }
  measureSticky();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measureSticky);
  window.addEventListener('load', measureSticky);
  updateScroll();
  wakeLoop();

  if ('IntersectionObserver' in window && floatingCta) {
    const regObserver = new IntersectionObserver((entries) => {
      registerVisible = entries[0].isIntersecting;
      targetY = readScroll();
      wakeLoop();
    }, { threshold: 0.15 });
    const registerSection = $('#register');
    if (registerSection) regObserver.observe(registerSection);
  }

  /* ── Scroll reveal ─────────────────────────────────────────────────────── */
  const revealEls = $$('.reveal');
  if (reducedMotion || !('IntersectionObserver' in window)) {
    revealEls.forEach((el) => el.classList.add('is-visible'));
  } else {
    revealEls.forEach((el) => {
      if (el.dataset.delay) el.style.setProperty('--reveal-delay', el.dataset.delay + 'ms');
    });
    revealObserver = new IntersectionObserver((entries, obs) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          obs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -36px 0px' });
    revealEls.forEach((el) => revealObserver.observe(el));
  }

  /* ── Form validation & submission ──────────────────────────────────────── */
  const form = $('#register-form');
  const successCard = $('#success-card');
  const submitBtn = $('#submit-btn');
  const resetBtn = $('#reset-btn');
  if (!form) return;

  const fields = {
    fullname: $('#fullname'),
    phone: $('#phone'),
    city: $('#city'),
    workField: $('#workField'),
    source: $('#source'),
    consent: $('#consent'),
  };

  const setError = (name, message) => {
    const input = fields[name];
    const err = $(`[data-error-for="${name}"]`);
    if (input) input.classList.toggle('is-invalid', Boolean(message));
    if (err) {
      err.textContent = message || '';
      err.classList.toggle('show', Boolean(message));
    }
  };

  const clearErrors = () => Object.keys(fields).forEach((k) => setError(k, ''));

  const validateField = (name) => {
    const value = (fields[name]?.value || '').trim();
    switch (name) {
      case 'fullname':
        if (!value) return 'لطفاً نام و نام خانوادگی خود را وارد کنید';
        if (value.length < 2) return 'نام باید حداقل ۲ حرف باشد';
        return '';
      case 'phone': {
        const digits = normalizePhone(value);
        if (!digits) return 'لطفاً شماره موبایل خود را وارد کنید';
        if (!/^09\d{9}$/.test(digits)) return 'شماره موبایل معتبر نیست (مثال: ۰۹۱۲ ۳۴۵ ۶۷۸۹)';
        return '';
      }
      case 'workField':
        if (!value) return 'لطفاً حوزه کاری خود را وارد کنید';
        if (value.length > 60) return 'حوزه کاری خیلی طولانی است';
        return '';
      case 'city':
        if (!value) return 'لطفاً شهر محل سکونت خود را وارد کنید';
        if (value.length > 60) return 'نام شهر خیلی طولانی است';
        return '';
      case 'consent':
        if (!fields.consent.checked) return 'برای ثبت نام، موافقت با اطلاع‌رسانی الزامی است';
        return '';
      default:
        return '';
    }
  };

  // Live validation after first interaction / on blur
  Object.entries(fields).forEach(([name, el]) => {
    if (!el) return;
    const eventName = el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'blur';
    el.addEventListener(eventName, () => setError(name, validateField(name)));
    el.addEventListener('input', () => {
      if (el.classList.contains('is-invalid')) setError(name, validateField(name));
    });
  });

  // Keep phone input clean of Persian characters / separators
  if (fields.phone) {
    fields.phone.addEventListener('input', () => {
      const cleaned = toLatinDigits(fields.phone.value).replace(/[^\d\s-]/g, '');
      if (cleaned !== fields.phone.value) fields.phone.value = cleaned;
    });
  }

  const setLoading = (loading) => {
    submitBtn.classList.toggle('is-loading', loading);
    submitBtn.disabled = loading;
    const label = $('.btn-label', submitBtn);
    if (label) label.textContent = loading ? 'در حال ثبت…' : 'تکمیل پیش ثبت نام';
  };

  const showSuccess = (data) => {
    form.hidden = true;
    successCard.hidden = false;
    $('#success-code-value').textContent = data.code;
    const summary = $('#success-summary');
    const phoneDisplay = toLatinDigits(data.phone).replace(/(\d{4})(?=\d)/, '$1 ');
    summary.textContent = `${data.fullname} · ${phoneDisplay}`;

    const telegramBox = $('#telegram-box');
    const telegramLink = $('#telegram-link');
    if (telegramBox && telegramLink) {
      if (data.telegramStartUrl) {
        telegramLink.href = data.telegramStartUrl;
        telegramBox.hidden = false;
      } else {
        telegramBox.hidden = true;
      }
    }

    // Re-trigger checkmark animation
    $$('.success-ring, .success-check', successCard).forEach((el) => {
      el.style.animation = 'none';
      void el.offsetWidth;
      el.style.animation = '';
    });

    requestAnimationFrame(() => {
      successCard.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
    });
  };

  const saveLocally = (payload) => {
    const record = { ...payload, code: makeCode(), createdAt: new Date().toISOString() };
    const key = 'blc5_registrations';
    let list = [];
    try { list = JSON.parse(localStorage.getItem(key) || '[]'); } catch (_) { /* ignore */ }
    if (!Array.isArray(list)) list = [];
    list.push(record);
    try { localStorage.setItem(key, JSON.stringify(list)); } catch (_) { /* ignore */ }
    return record;
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors();

    const invalid = Object.keys(fields).filter((name) => validateField(name));
    if (invalid.length) {
      invalid.forEach((name) => setError(name, validateField(name)));
      const first = fields[invalid[0]];
      first.focus({ preventScroll: false });
      form.classList.remove('shake');
      void form.offsetWidth;
      form.classList.add('shake');
      return;
    }

    const payload = {
      fullname: fields.fullname.value.trim(),
      phone: normalizePhone(fields.phone.value),
      city: fields.city.value.trim(),
      workField: fields.workField.value.trim(),
      source: fields.source.value,
      consent: fields.consent.checked,
    };

    setLoading(true);
    try {
      const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409) {
          setError('phone', data.message || 'این شماره قبلاً پیش ثبت نام کرده است');
          fields.phone.focus();
        } else {
          setError('fullname', data.message || 'ثبت نام با خطا مواجه شد، لطفاً دوباره تلاش کنید');
        }
        return;
      }
      if (typeof data.registrations === 'number') registeredTotal = data.registrations;
      else registeredTotal += 1;
      updateCapacityDisplay(typeof data.remaining === 'number' ? data.remaining : capacityRemaining - 1);
      showSuccess(data);
    } catch (_) {
      // Static-file fallback: still confirm the visitor & keep their data locally
      const localRecord = saveLocally(payload);
      registeredTotal += 1;
      updateCapacityDisplay(capacityRemaining - 1);
      showSuccess(localRecord);
    } finally {
      setLoading(false);
    }
  });

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      form.reset();
      clearErrors();
      successCard.hidden = true;
      form.hidden = false;
      fields.fullname.focus();
    });
  }
})();
