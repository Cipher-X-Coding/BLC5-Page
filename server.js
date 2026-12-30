/* ==========================================================================
   BLC5 — zero-dependency static server + pre-registration & admin API

   Routes:
     /                   → redirect to /blc5
     /blc5               → public pre-registration page
     /blc5-setting       → site settings panel
     /blc5-registrants   → registrants list

   Optional env:
     PORT=3000  HOST=0.0.0.0  ADMIN_TOKEN=... (protects admin pages/API)
   ========================================================================== */
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const DATA_FILE = path.join(DATA_DIR, 'registrations.jsonl');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const MAX_BODY = 16 * 1024;

const DEFAULT_SETTINGS = {
  titleLine1: 'پیش ثبت نام دوره',
  titleLine2: 'کد ۵ شیر های بیلیونر',
  titleEn: 'Billionaire Lions Course 5',
  capacity: 100,
  capacityLabel: 'ظرفیت باقیمانده',
  aboutTitle: 'کد ۵ شیر های بیلیونر',
  aboutLead: 'تجربه‌ای آموزشی متمرکز بر ذهنیت، استراتژی و اقدام؛ طراحی‌شده برای کسانی که می‌خواهند با چارچوبی روشن، از ایده تا نتیجه پیش بروند و مسیر رشد خود را با آگاهی بیشتر بسازند.',
  aboutEyebrow: 'درباره دوره',
  aboutBoxes: [
    { title: '۵ کد بنیادین', text: 'پنج اصل کاربردی برای شکل‌دادن به نگرش، تصمیم‌گیری و حرکت هدفمند.', enabled: true },
    { title: 'ظرفیت محدود ۱۰۰ نفر', text: 'فضایی متمرکز و صمیمی برای همراهی نزدیک‌تر و تجربه‌ای باکیفیت‌تر.', enabled: true },
    { title: 'پیش ثبت نام زودهنگام', text: 'رزرو جایگاه پیش از آغاز فرآیند رسمی و دریافت نخستین اطلاع‌رسانی‌ها.', enabled: true },
  ],
  aboutQuote: 'هر مسیر بزرگی، با یک تصمیم درست آغاز می‌شود.',
  aboutAudienceTitle: 'این دوره برای شماست اگر…',
  aboutAudienceItems: [
    'به دنبال ساختار و نظم در مسیر پیشرفت خود هستید',
    'می‌خواهید از پراکندگی به اقدامی مشخص و پیوسته برسید',
    'آماده‌اید یک تجربهٔ متمرکز و پرانرژی را آغاز کنید',
  ],
  registerTitle: 'جایگاه خودتان را رزرو کنید',
  registerLead: 'اطلاعات زیر را تکمیل کنید تا در نخستین فرصت جزئیات دوره با شما به اشتراک گذاشته شود.',
  interviewNote: 'پیش‌ثبت‌نام این دوره برای مصاحبه است؛ پس از ثبت اطلاعات، برای هماهنگی زمان مصاحبه با شما تماس گرفته می‌شود.',
  formEnabled: true,
  closedMessage: 'پیش ثبت نام در حال حاضر بسته است. به زودی با ما همراه باشید.',
  rotateSeconds: 4.4,
  webhookUrl: '',
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

fs.mkdirSync(DATA_DIR, { recursive: true });

const send = (res, status, body, headers = {}) => {
  res.writeHead(status, {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    ...headers,
  });
  res.end(body);
};
const sendJson = (res, status, obj) =>
  send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });

/* Static/page sender: gzip for text assets + ETag revalidation (304) so
   repeat visits on phones skip re-downloading unchanged CSS/JS/fonts. */
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.json', '.svg']);
const sendBuffer = (req, res, body, contentType, ext) => {
  const etag = `W/"${crypto.createHash('sha1').update(body).digest('hex').slice(0, 16)}"`;
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding' });
    return res.end();
  }
  const headers = {
    'Content-Type': contentType,
    'Cache-Control': 'no-cache',
    ETag: etag,
    Vary: 'Accept-Encoding',
  };
  let out = body;
  if (COMPRESSIBLE.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    out = zlib.gzipSync(body, { level: 6 });
    headers['Content-Encoding'] = 'gzip';
  }
  headers['Content-Length'] = out.length;
  res.writeHead(200, headers);
  if (req.method === 'HEAD') return res.end();
  res.end(out);
};

const readBody = (req) => new Promise((resolve, reject) => {
  let size = 0;
  const chunks = [];
  req.on('data', (chunk) => {
    size += chunk.length;
    if (size > MAX_BODY) { reject(new Error('too_large')); req.destroy(); return; }
    chunks.push(chunk);
  });
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  req.on('error', reject);
});

/* Constant-time token check + temporary lockout after repeated failures,
   so a fixed panel password cannot be brute-forced on a public IP. */
const tokenEquals = (supplied) => {
  if (typeof supplied !== 'string' || !supplied) return false;
  const a = Buffer.from(supplied);
  const b = Buffer.from(ADMIN_TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

const AUTH_MAX_FAILURES = 10;
const AUTH_LOCK_MS = 60 * 1000;
const authAttempts = new Map(); // ip -> { count, until }

const clientIp = (req) => {
  const forwarded = String(req.headers['x-forwarded-for'] || '');
  const parts = forwarded.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length) return parts[parts.length - 1]; // last hop = appended by our nginx
  return req.socket?.remoteAddress || 'unknown';
};

const isAdmin = (req) => {
  if (!ADMIN_TOKEN) return true;
  const ip = clientIp(req);
  const now = Date.now();
  const record = authAttempts.get(ip);
  if (record && record.until > now) return false; // locked out

  const supplied = req.headers['x-admin-token']
    || (String(req.headers.authorization || '').startsWith('Bearer ')
      ? String(req.headers.authorization).slice(7)
      : '');
  if (tokenEquals(supplied)) {
    authAttempts.delete(ip);
    return true;
  }

  const count = (record && now - record.started < AUTH_LOCK_MS ? record.count : 0) + 1;
  authAttempts.set(ip, {
    count,
    started: record && now - record.started < AUTH_LOCK_MS ? record.started : now,
    until: count >= AUTH_MAX_FAILURES ? now + AUTH_LOCK_MS : 0,
  });
  if (authAttempts.size > 1000) { // occasional prune of expired entries
    for (const [key, value] of authAttempts) {
      if (!value.until || value.until <= now) authAttempts.delete(key);
    }
  }
  return false;
};

/* ── Settings store ─────────────────────────────────────────────────────── */
const getSettings = () => {
  try {
    const saved = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    return { ...DEFAULT_SETTINGS, ...saved };
  } catch (_) {
    return { ...DEFAULT_SETTINGS };
  }
};

const cleanStr = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

const sanitizeSettings = (input) => {
  const cur = getSettings();
  const out = { ...cur };
  const textKeys = {
    titleLine1: 80, titleLine2: 100, titleEn: 120, capacityLabel: 60,
    aboutTitle: 100, aboutLead: 600, aboutEyebrow: 60, aboutQuote: 300,
    aboutAudienceTitle: 100, registerTitle: 100, registerLead: 400, interviewNote: 300,
    closedMessage: 300,
  };
  for (const [k, max] of Object.entries(textKeys)) {
    if (input[k] !== undefined) out[k] = cleanStr(input[k], max);
  }
  if (input.capacity !== undefined) {
    const n = Number(input.capacity);
    out.capacity = Number.isFinite(n) ? Math.min(Math.max(Math.round(n), 1), 10000) : cur.capacity;
  }
  if (input.rotateSeconds !== undefined) {
    const n = Number(input.rotateSeconds);
    out.rotateSeconds = Number.isFinite(n) ? Math.min(Math.max(n, 2), 20) : cur.rotateSeconds;
  }
  if (input.formEnabled !== undefined) out.formEnabled = Boolean(input.formEnabled);
  if (Array.isArray(input.aboutBoxes)) {
    out.aboutBoxes = input.aboutBoxes.slice(0, 8)
      .map((b) => ({
        title: cleanStr(typeof b?.title === 'string' ? b.title : '', 80),
        text: cleanStr(typeof b?.text === 'string' ? b.text : '', 300),
        enabled: b?.enabled !== false,
      }))
      .filter((b) => b.title || b.text);
  }
  if (Array.isArray(input.aboutAudienceItems)) {
    out.aboutAudienceItems = input.aboutAudienceItems.slice(0, 6)
      .map((s) => cleanStr(typeof s === 'string' ? s : '', 200))
      .filter(Boolean);
  }
  if (input.webhookUrl !== undefined) {
    const url = cleanStr(input.webhookUrl, 400);
    out.webhookUrl = /^https?:\/\/\S+$/i.test(url) ? url : '';
  }
  return out;
};

const publicSettings = (s) => {
  const { webhookUrl, aboutBoxes, ...rest } = s;
  return {
    ...rest,
    aboutBoxes: (Array.isArray(aboutBoxes) ? aboutBoxes : DEFAULT_SETTINGS.aboutBoxes)
      .filter((b) => b && b.enabled !== false),
  };
};

/* ── Registrations store ────────────────────────────────────────────────── */
const toLatinDigits = (str) => String(str)
  .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
  .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

const normalizePhone = (raw) => {
  let digits = toLatinDigits(raw).replace(/\D/g, '');
  if (digits.startsWith('0098')) digits = '0' + digits.slice(4);
  else if (digits.startsWith('98') && digits.length === 12) digits = '0' + digits.slice(2);
  return digits;
};

const validate = (input) => {
  const fullname = cleanStr(input.fullname, 80);
  const phone = normalizePhone(input.phone);
  const email = cleanStr(input.email, 120);
  const city = cleanStr(input.city, 60);
  const source = cleanStr(input.source, 30);
  const consent = input.consent === true;

  if (fullname.length < 2) return { error: 'لطفاً نام و نام خانوادگی معتبر وارد کنید' };
  if (!/^09\d{9}$/.test(phone)) return { error: 'شماره موبایل معتبر نیست (مثال: ۰۹۱۲ ۳۴۵ ۶۷۸۹)' };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { error: 'فرمت ایمیل معتبر نیست' };
  if (!['', 'instagram', 'telegram', 'youtube', 'friend', 'other'].includes(source)) {
    return { error: 'گزینهٔ نحوهٔ آشنایی معتبر نیست' };
  }
  if (!consent) return { error: 'برای ثبت نام، موافقت با اطلاع‌رسانی الزامی است' };
  return { record: { fullname, phone, email, city, source, consent } };
};

const loadRecords = () => {
  if (!fs.existsSync(DATA_FILE)) return [];
  return fs.readFileSync(DATA_FILE, 'utf8')
    .split('\n').filter(Boolean)
    .map((line) => { try { return JSON.parse(line); } catch (_) { return null; } })
    .filter(Boolean);
};

const saveRecords = (records) => {
  fs.writeFileSync(DATA_FILE, records.map((r) => JSON.stringify(r)).join('\n') + (records.length ? '\n' : ''),
    { encoding: 'utf8', mode: 0o600 });
};

const makeCode = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return 'BLC5-' + [...crypto.randomBytes(6)].map((b) => chars[b % chars.length]).join('');
};

const csvCell = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';

/* ── Server ─────────────────────────────────────────────────────────────── */
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);

  // ── Public API ──────────────────────────────────────────────────────────
  if (pathname === '/api/settings' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, ...publicSettings(getSettings()) });
  }

  if (pathname === '/api/auth-status' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, protected: Boolean(ADMIN_TOKEN), authorized: isAdmin(req) });
  }

  if (pathname === '/api/stats' && req.method === 'GET') {
    const settings = getSettings();
    const registrations = loadRecords().length;
    return sendJson(res, 200, {
      ok: true,
      registrations,
      capacity: settings.capacity,
      remaining: Math.max(0, settings.capacity - registrations),
    });
  }

  if (pathname === '/api/register' && req.method === 'POST') {
    let input;
    try { input = JSON.parse(await readBody(req)); }
    catch (_) { return sendJson(res, 400, { ok: false, message: 'درخواست معتبر نیست' }); }

    const settings = getSettings();
    if (!settings.formEnabled) return sendJson(res, 403, { ok: false, message: settings.closedMessage });

    const { error, record } = validate(input || {});
    if (error) return sendJson(res, 400, { ok: false, message: error });

    const existing = loadRecords();
    if (existing.length >= settings.capacity) {
      return sendJson(res, 409, { ok: false, message: 'ظرفیت دوره تکمیل شده است' });
    }
    if (existing.some((r) => r.phone === record.phone)) {
      return sendJson(res, 409, { ok: false, message: 'این شماره موبایل قبلاً پیش ثبت نام کرده است' });
    }

    const entry = {
      id: crypto.randomUUID(),
      code: makeCode(),
      ...record,
      createdAt: new Date().toISOString(),
      userAgent: cleanStr(req.headers['user-agent'], 200),
    };
    try {
      fs.appendFileSync(DATA_FILE, JSON.stringify(entry) + '\n', { encoding: 'utf8', mode: 0o600 });
    } catch (err) {
      console.error('Failed to store registration:', err);
      return sendJson(res, 500, { ok: false, message: 'ذخیرهٔ اطلاعات با خطا مواجه شد' });
    }

    if (settings.webhookUrl) {
      fetch(settings.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'blc5.registration', code: entry.code, ...record, createdAt: entry.createdAt }),
      }).catch((err) => console.warn('[BLC5] Webhook failed:', err.message));
    }

    console.log(`[BLC5] New registration ${entry.code} — ${entry.fullname} (${entry.phone})`);
    return sendJson(res, 201, {
      ok: true,
      code: entry.code,
      registrations: existing.length + 1,
      remaining: Math.max(0, settings.capacity - existing.length - 1),
      message: 'پیش ثبت نام با موفقیت ثبت شد',
    });
  }

  // ── Admin API ───────────────────────────────────────────────────────────
  if (pathname === '/api/blc5/settings' && req.method === 'GET') {
    if (!isAdmin(req)) return sendJson(res, 401, { ok: false, message: 'دسترسی غیرمجاز' });
    return sendJson(res, 200, { ok: true, ...getSettings() });
  }

  if (pathname === '/api/blc5/settings' && req.method === 'PUT') {
    if (!isAdmin(req)) return sendJson(res, 401, { ok: false, message: 'دسترسی غیرمجاز' });
    let input;
    try { input = JSON.parse(await readBody(req)); }
    catch (_) { return sendJson(res, 400, { ok: false, message: 'دادهٔ معتبر نیست' }); }
    const next = sanitizeSettings(input || {});
    try {
      fs.writeFileSync(SETTINGS_FILE, JSON.stringify(next, null, 2), { encoding: 'utf8', mode: 0o600 });
    } catch (err) {
      console.error('Failed to save settings:', err);
      return sendJson(res, 500, { ok: false, message: 'ذخیرهٔ تنظیمات با خطا مواجه شد' });
    }
    console.log('[BLC5] Settings updated');
    return sendJson(res, 200, { ok: true, ...next });
  }

  if (pathname === '/api/registrations' && req.method === 'GET') {
    if (!isAdmin(req)) return sendJson(res, 401, { ok: false, message: 'دسترسی غیرمجاز' });
    const records = loadRecords().slice().reverse(); // newest first
    return sendJson(res, 200, { ok: true, records, total: records.length });
  }

  const delMatch = pathname.match(/^\/api\/registrations\/([a-zA-Z0-9-]+)$/);
  if (delMatch && req.method === 'DELETE') {
    if (!isAdmin(req)) return sendJson(res, 401, { ok: false, message: 'دسترسی غیرمجاز' });
    const id = delMatch[1];
    const records = loadRecords();
    const next = records.filter((r) => r.id !== id);
    if (next.length === records.length) return sendJson(res, 404, { ok: false, message: 'رکورد یافت نشد' });
    saveRecords(next);
    console.log(`[BLC5] Registration deleted: ${id}`);
    return sendJson(res, 200, { ok: true, total: next.length });
  }

  if (pathname === '/api/registrations.csv' && req.method === 'GET') {
    if (!isAdmin(req)) return sendJson(res, 401, { ok: false, message: 'دسترسی غیرمجاز' });
    const records = loadRecords();
    const cols = ['code', 'fullname', 'phone', 'email', 'city', 'source', 'createdAt'];
    const rows = [cols.map(csvCell).join(','),
      ...records.map((r) => cols.map((c) => csvCell(r[c])).join(','))];
    return send(res, 200, '\uFEFF' + rows.join('\r\n'), {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="blc5-registrations.csv"',
      'Cache-Control': 'no-store',
    });
  }

  if (pathname.startsWith('/api/')) return sendJson(res, 404, { ok: false, message: 'یافت نشد' });
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method Not Allowed');

  // ── Page routes (exactly the three agreed paths — never / or /admin) ─────
  const PAGES = {
    '/blc5': path.join(ROOT, 'index.html'),
    '/blc5-setting': path.join(ROOT, 'blc5-panel', 'settings.html'),
    '/blc5-registrants': path.join(ROOT, 'blc5-panel', 'registrants.html'),
  };

  if (pathname in PAGES) {
    const filePath = PAGES[pathname];
    let body;
    try {
      body = fs.readFileSync(filePath);
    } catch (_) {
      return send(res, 404, 'Not Found');
    }
    if (pathname === '/blc5') {
      /* Inject the current remaining capacity so the hero number box is
         sized correctly on first paint (no 3-digit flash then resize). */
      const settings = getSettings();
      const registrations = loadRecords().length;
      const remaining = Math.max(0, settings.capacity - registrations);
      const html = body.toString('utf8')
        .replaceAll('__BLC5VAL_DIGITS__', String(String(remaining).length))
        .replaceAll('__BLC5VAL_REMAINING__', String(remaining))
        .replaceAll('__BLC5VAL_REGISTERED__', String(registrations))
        .replaceAll('__BLC5VAL_CAPACITY__', String(settings.capacity));
      body = Buffer.from(html, 'utf8');
    }
    return sendBuffer(req, res, body, MIME['.html'], '.html');
  }

  // ── Static assets (only /assets/**) ─────────────────────────────────────
  if (!pathname.startsWith('/assets/')) return send(res, 404, 'Not Found');
  const rel = pathname.replace(/^\/+/, '');
  const filePath = path.resolve(ROOT, rel);
  const assetsRoot = path.join(ROOT, 'assets') + path.sep;
  if (!filePath.startsWith(assetsRoot)) return send(res, 403, 'Forbidden');

  fs.readFile(filePath, (err, body) => {
    if (err) return send(res, 404, 'Not Found');
    const ext = path.extname(filePath).toLowerCase();
    return sendBuffer(req, res, body, MIME[ext] || 'application/octet-stream', ext);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`BLC5 running at http://${HOST}:${PORT}`);
  console.log(`  Main:        /blc5`);
  console.log(`  Settings:    /blc5-setting`);
  console.log(`  Registrants: /blc5-registrants`);
  if (ADMIN_TOKEN) console.log(`  Admin token protection: ON`);
});
