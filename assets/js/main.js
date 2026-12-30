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

  const picker = $('#capacity-picker');
  const meterFill = $('#capacity-meter-fill');
  const CYCLES = 5;                 // 0..9 repeated 5 times = 50 rows per wheel
  const CELLS = CYCLES * 10;
  const clamp = (v, min, max) => Math.min(Math.max(v, min), max);
  const easeOutQuint = (t) => 1 - Math.pow(1 - t, 5);
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const toFaDigits = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  const rowHeight = () => parseFloat(getComputedStyle(picker).getPropertyValue('--row')) || 56;
  const digitsOf = (value) => String(clamp(value, 0, 999)).padStart(3, '0').split('').map(Number);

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

    const syncValue = (value) => {
      picker.setAttribute('aria-label', `ظرفیت باقیمانده: ${toFaDigits(value)}`);
      if (meterFill) meterFill.style.width = clamp(value, 0, 100) + '%';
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
        const targetPos = 41 + digits[ci];
        if (reducedMotion) {
          w.pos = 21 + digits[ci];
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

    const applySettings = (s) => {
      if (!s) return;
      $$('[data-setting]').forEach((el) => {
        const val = s[el.dataset.setting];
        if (typeof val === 'string' && val) el.textContent = val;
      });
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
      spinTo(localRemaining());
    } else {
      Promise.all([
        fetch('/api/settings').then((r) => r.json()).catch(() => null),
        fetch('/api/stats').then((r) => r.json()).catch(() => null),
      ]).then(([s, stats]) => {
        applySettings(s);
        const remaining = stats && typeof stats.remaining === 'number'
          ? stats.remaining
          : localRemaining();
        spinTo(remaining);
        syncFormState();
      });
    }
  }

  /* ── Scroll effects: smooth hero zoom, progress, floating CTA ──────────── */
  const progressBar = $('#scroll-progress-bar');
  const heroMedia = $('.hero-media');
  const heroBg = $('.hero-bg');
  const hero = $('#hero');
  const floatingCta = $('#floating-cta');
  let registerVisible = false;

  /* Smooth (lerped) scroll values so the hero zoom glides instead of stepping */
  let targetY = window.scrollY || 0;
  let smoothY = targetY;
  let rafId = null;

  const readScroll = () => window.scrollY || document.documentElement.scrollTop || 0;

  const applyScroll = (y) => {
    const max = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
    if (progressBar) progressBar.style.width = (Math.min(y / max, 1) * 100).toFixed(2) + '%';

    if (!reducedMotion && hero) {
      const heroH = Math.max(hero.offsetHeight, 1);
      const progress = Math.min(Math.max(y / heroH, 0), 1);
      /* Zoom the backdrop 1.03 → 1.14 across the hero, drifting up slightly */
      if (heroBg) {
        const scale = 1.03 + progress * 0.11;
        heroBg.style.transform = `translate3d(0, ${(-progress * 18).toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
      }
      if (heroMedia) {
        heroMedia.style.transform = `translate3d(0, ${(progress * 36).toFixed(2)}px, 0)`;
      }
    }
    if (floatingCta && hero) {
      const show = targetY > hero.offsetHeight * 0.72 && !registerVisible;
      floatingCta.classList.toggle('visible', show);
    }
  };

  const smoothLoop = () => {
    smoothY += (targetY - smoothY) * 0.12;
    if (Math.abs(targetY - smoothY) < 0.05) smoothY = targetY;
    applyScroll(smoothY);
    if (smoothY !== targetY) {
      rafId = requestAnimationFrame(smoothLoop);
    } else {
      rafId = null;
    }
  };

  const updateScroll = () => {
    targetY = readScroll();
    smoothY = targetY;
    applyScroll(smoothY);
  };

  window.addEventListener('scroll', () => {
    targetY = readScroll();
    if (rafId === null) rafId = requestAnimationFrame(smoothLoop);
  }, { passive: true });
  window.addEventListener('resize', updateScroll, { passive: true });
  updateScroll();

  if ('IntersectionObserver' in window && floatingCta) {
    const regObserver = new IntersectionObserver((entries) => {
      registerVisible = entries[0].isIntersecting;
      updateScroll();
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
    const revealObserver = new IntersectionObserver((entries, obs) => {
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
    email: $('#email'),
    city: $('#city'),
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
      case 'email':
        if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return 'فرمت ایمیل معتبر نیست';
        return '';
      case 'city':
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
      email: fields.email.value.trim(),
      city: fields.city.value.trim(),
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
      updateCapacityDisplay(typeof data.remaining === 'number' ? data.remaining : capacityRemaining - 1);
      showSuccess(data);
    } catch (_) {
      // Static-file fallback: still confirm the visitor & keep their data locally
      const localRecord = saveLocally(payload);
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
