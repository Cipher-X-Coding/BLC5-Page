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
  capacity: 49,
  settingsVersion: 2,
  fakeRegistrations: 0,
  theme: 'dark',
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
  aboutAudience2Title: '',
  aboutAudience2Items: [],
  registerTitle: 'جایگاه خودتان را رزرو کنید',
  registerLead: 'اطلاعات زیر را تکمیل کنید تا در نخستین فرصت جزئیات دوره با شما به اشتراک گذاشته شود.',
  interviewNote: 'پیش‌ثبت‌نام این دوره برای مصاحبه است؛ پس از ثبت اطلاعات، برای هماهنگی زمان مصاحبه با شما تماس گرفته می‌شود.',
  telegramEnabled: false,
  telegramBotToken: '',
  telegramBotUsername: '',
  telegramWelcome: 'سلام {name} عزیز 👋\nپیش‌ثبت‌نام شما در دوره BLC5 با کد {code} ثبت شد.\nفایل معرفی دوره و ویدیوی دوره در ادامه برایتان ارسال می‌شود. به‌زودی برای هماهنگی مصاحبه با شما تماس می‌گیریم.',
  telegramSiteUrl: '',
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
    const merged = { ...DEFAULT_SETTINGS, ...saved };
    /* One-time migration: capacity becomes 49 on existing installs.
       Once settings are saved again the marker persists and any capacity
       chosen in the panel is respected. */
    if (saved.settingsVersion !== 2) {
      merged.capacity = 49;
      merged.settingsVersion = 2;
    }
    return merged;
  } catch (_) {
    return { ...DEFAULT_SETTINGS };
  }
};

const cleanStr = (v, max) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim().slice(0, max);

const sanitizeSettings = (input) => {
  const cur = getSettings();
  const out = { ...cur };
  const textKeys = {
    titleLine1: 80, titleLine2: 100, titleEn: 120, capacityLabel: 60,
    aboutTitle: 100, aboutLead: 600, aboutEyebrow: 60, aboutQuote: 300,
    aboutAudienceTitle: 100, registerTitle: 100, registerLead: 400, interviewNote: 300,
    closedMessage: 300, telegramWelcome: 800,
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
    out.aboutAudienceItems = input.aboutAudienceItems.slice(0, 7)
      .map((s) => cleanStr(typeof s === 'string' ? s : '', 200))
      .filter(Boolean);
  }
  if (input.aboutAudience2Title !== undefined) out.aboutAudience2Title = cleanStr(input.aboutAudience2Title, 100);
  if (Array.isArray(input.aboutAudience2Items)) {
    out.aboutAudience2Items = input.aboutAudience2Items.slice(0, 7)
      .map((s) => cleanStr(typeof s === 'string' ? s : '', 200))
      .filter(Boolean);
  }
  if (input.webhookUrl !== undefined) {
    const url = cleanStr(input.webhookUrl, 400);
    out.webhookUrl = /^https?:\/\/\S+$/i.test(url) ? url : '';
  }
  if (input.telegramEnabled !== undefined) out.telegramEnabled = Boolean(input.telegramEnabled);
  if (input.fakeRegistrations !== undefined) {
    const n = Number(input.fakeRegistrations);
    out.fakeRegistrations = Number.isFinite(n)
      ? Math.min(Math.max(Math.round(n), 0), 10000)
      : cur.fakeRegistrations || 0;
  }
  if (input.theme !== undefined) {
    out.theme = input.theme === 'light' ? 'light' : 'dark';
  }
  if (input.telegramBotToken !== undefined) {
    const token = cleanStr(input.telegramBotToken, 100);
    out.telegramBotToken = /^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(token) ? token : '';
  }
  if (input.telegramBotUsername !== undefined) {
    const username = cleanStr(input.telegramBotUsername, 40).replace(/^@/, '');
    out.telegramBotUsername = /^[A-Za-z0-9_]{5,32}$/.test(username) ? username : '';
  }
  if (input.telegramSiteUrl !== undefined) {
    const url = cleanStr(input.telegramSiteUrl, 300).replace(/\/+$/, '');
    out.telegramSiteUrl = /^https?:\/\/\S+$/i.test(url) ? url : '';
  }
  return out;
};

const publicSettings = (s) => {
  const { webhookUrl, telegramBotToken, aboutBoxes, ...rest } = s;
  return {
    ...rest,
    aboutBoxes: (Array.isArray(aboutBoxes) ? aboutBoxes : DEFAULT_SETTINGS.aboutBoxes)
      .filter((b) => b && b.enabled !== false),
  };
};

/* ── Telegram delivery (welcome + PDF + video after /start) ───────────────
   Flow: the registrant taps https://t.me/<bot>?start=<code> on the success
   card, the bot receives /start <code> via long polling and replies with
   the welcome text plus the course PDF/video uploaded from the panel.
   Files live in data/telegram/ (never committed to git). */
const TELEGRAM_API = (process.env.TELEGRAM_API_BASE || 'https://api.telegram.org').replace(/\/+$/, '');
const TELEGRAM_DIR = path.join(DATA_DIR, 'telegram');
const TELEGRAM_PDF = path.join(TELEGRAM_DIR, 'course.pdf');
const telegramVideoPath = () => {
  try {
    const found = fs.readdirSync(TELEGRAM_DIR).find((f) => /^course\.(mp4|webm|mov)$/.test(f));
    return found ? path.join(TELEGRAM_DIR, found) : null;
  } catch (_) { return null; }
};
const DELIVERED_FILE = path.join(DATA_DIR, 'telegram-delivered.json');
let deliveredSet = null;
const loadDelivered = () => {
  if (deliveredSet) return deliveredSet;
  try { deliveredSet = new Set(JSON.parse(fs.readFileSync(DELIVERED_FILE, 'utf8'))); }
  catch (_) { deliveredSet = new Set(); }
  return deliveredSet;
};
const saveDelivered = () => {
  try {
    const list = [...loadDelivered()].slice(-5000);
    fs.writeFileSync(DELIVERED_FILE, JSON.stringify(list), { encoding: 'utf8', mode: 0o600 });
  } catch (_) { /* ignore */ }
};

const tgSleep = (ms) => new Promise((r) => setTimeout(r, ms));

const telegramFetchUsername = async (token) => {
  try {
    const res = await fetch(`${TELEGRAM_API}/bot${token}/getMe`);
    const data = await res.json().catch(() => ({}));
    return data?.result?.username || '';
  } catch (_) { return ''; }
};

const telegramSend = async (token, method, form) => {
  const res = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, { method: 'POST', body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok !== true) {
    throw new Error(`Telegram ${method} failed: ${data.description || res.status}`);
  }
  return data.result;
};

const telegramSendText = (token, chatId, text) => {
  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append('text', text);
  return telegramSend(token, 'sendMessage', form);
};

const telegramSendFile = async (token, chatId, filePath, kind) => {
  const buffer = fs.readFileSync(filePath);
  const form = new FormData();
  form.append('chat_id', String(chatId));
  if (kind === 'pdf') {
    form.append('document', new Blob([buffer], { type: 'application/pdf' }), 'BLC5-course.pdf');
    form.append('caption', 'فایل معرفی دوره BLC5');
    await telegramSend(token, 'sendDocument', form);
  } else {
    const ext = path.extname(filePath).slice(1) || 'mp4';
    form.append('video', new Blob([buffer], { type: `video/${ext === 'mov' ? 'quicktime' : ext}` }), `BLC5-course.${ext}`);
    form.append('caption', 'ویدیوی معرفی دوره BLC5');
    form.append('supports_streaming', 'true');
    await telegramSend(token, 'sendVideo', form);
  }
};

const fillWelcome = (template, record) => String(template || '')
  .replaceAll('{name}', record.fullname || '')
  .replaceAll('{code}', record.code || '')
  .replaceAll('{phone}', record.phone || '');

const handleTelegramStart = async (settings, message) => {
  const token = settings.telegramBotToken;
  const chatId = message?.chat?.id;
  if (!token || chatId == null) return;
  const text = String(message.text || '').trim();
  const payload = text.startsWith('/start') ? text.slice(6).trim().split(/\s+/)[0] : '';
  const record = payload ? loadRecords().find((r) => r.code === payload) : null;

  if (!record) {
    const site = settings.telegramSiteUrl ? `\n\nپیش‌ثبت‌نام دوره:\n${settings.telegramSiteUrl}/blc5` : '';
    await telegramSendText(token, chatId, `سلام 👋\nبرای دریافت فایل‌های دوره، ابتدا از صفحه پیش‌ثبت‌نام دوره ثبت‌نام کنید و بعد روی دکمه دریافت در تلگرام بزنید.${site}`);
    return;
  }

  const key = `${chatId}:${record.code}`;
  if (loadDelivered().has(key)) {
    await telegramSendText(token, chatId, 'فایل‌های دوره قبلاً برای شما ارسال شده‌اند. اگر نرسیدند، به پشتیبانی اطلاع دهید.');
    return;
  }

  const welcome = fillWelcome(settings.telegramWelcome, record).trim();
  if (welcome) await telegramSendText(token, chatId, welcome.slice(0, 4096));

  if (fs.existsSync(TELEGRAM_PDF)) {
    await telegramSendFile(token, chatId, TELEGRAM_PDF, 'pdf');
  }
  const videoPath = telegramVideoPath();
  if (videoPath) {
    await telegramSendFile(token, chatId, videoPath, 'video');
  }
  loadDelivered().add(key);
  saveDelivered();
  console.log(`[BLC5] Telegram files delivered for ${record.code}`);
};

let telegramPoller = null; // { token, stopped }
const syncTelegramPoller = (settings) => {
  const token = settings?.telegramEnabled ? settings.telegramBotToken : '';
  if (telegramPoller && telegramPoller.token === token) return;
  if (telegramPoller) telegramPoller.stopped = true;
  telegramPoller = null;
  if (!token) return;

  const poller = { token, stopped: false };
  telegramPoller = poller;
  let offset = 0;
  (async () => {
    console.log('[BLC5] Telegram bot polling started');
    while (!poller.stopped) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 40000);
        let res;
        try {
          res = await fetch(`${TELEGRAM_API}/bot${token}/getUpdates?timeout=25&offset=${offset}`, { signal: controller.signal });
        } finally { clearTimeout(timer); }
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.ok !== true) {
          if (res.status === 401) { console.error('[BLC5] Telegram token rejected (401); polling stopped'); break; }
          throw new Error(`getUpdates failed: ${data.description || res.status}`);
        }
        for (const update of data.result || []) {
          offset = update.update_id + 1;
          const msg = update.message;
          if (msg && String(msg.text || '').startsWith('/start')) {
            try { await handleTelegramStart(getSettings(), msg); }
            catch (err) { console.warn('[BLC5] Telegram delivery failed:', err.message); }
          }
        }
      } catch (err) {
        if (poller.stopped) break;
        console.warn('[BLC5] Telegram polling retry:', err.message);
        await tgSleep(3000);
      }
    }
    if (telegramPoller === poller) telegramPoller = null;
    console.log('[BLC5] Telegram bot polling stopped');
  })();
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
  const workField = cleanStr(input.workField, 60);
  const source = cleanStr(input.source, 30);
  const consent = input.consent === true;

  if (fullname.length < 2) return { error: 'لطفاً نام و نام خانوادگی معتبر وارد کنید' };
  if (!/^09\d{9}$/.test(phone)) return { error: 'شماره موبایل معتبر نیست (مثال: ۰۹۱۲ ۳۴۵ ۶۷۸۹)' };
  if (!city) return { error: 'لطفاً شهر محل سکونت خود را وارد کنید' };
  if (!workField) return { error: 'لطفاً حوزه کاری خود را وارد کنید' };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { error: 'فرمت ایمیل معتبر نیست' };
  if (!['', 'instagram', 'telegram', 'youtube', 'friend', 'other'].includes(source)) {
    return { error: 'گزینهٔ نحوهٔ آشنایی معتبر نیست' };
  }
  if (!consent) return { error: 'برای ثبت نام، موافقت با اطلاع‌رسانی الزامی است' };
  return { record: { fullname, phone, email, city, workField, source, consent } };
};

/* ── Expert follow-up (کارشناس): status, note, next follow-up ───────────── */
const FOLLOW_STATUSES = [
  'new', 'in_progress', 'contacted', 'interview',
  'accepted', 'rejected', 'no_answer', 'invalid',
];

const validateFollowUpdate = (input) => {
  const update = {};
  if (input.followStatus !== undefined) {
    if (!FOLLOW_STATUSES.includes(input.followStatus)) {
      return { error: 'وضعیت پیگیری معتبر نیست' };
    }
    update.followStatus = input.followStatus;
  }
  if (input.expertName !== undefined) update.expertName = cleanStr(input.expertName, 60);
  if (input.expertNote !== undefined) update.expertNote = cleanStr(input.expertNote, 1000);
  if (input.nextFollowAt !== undefined) {
    const raw = cleanStr(input.nextFollowAt, 40);
    if (!raw) {
      update.nextFollowAt = '';
    } else {
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) return { error: 'تاریخ پیگیری معتبر نیست' };
      update.nextFollowAt = d.toISOString();
    }
  }
  return { update };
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
    const realRegistrations = loadRecords().length;
    const registrations = realRegistrations + (Number(settings.fakeRegistrations) || 0);
    return sendJson(res, 200, {
      ok: true,
      registrations,
      realRegistrations,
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
    const fakeCount = Number(settings.fakeRegistrations) || 0;
    if (existing.length + fakeCount >= settings.capacity) {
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
      registrations: existing.length + 1 + fakeCount,
      remaining: Math.max(0, settings.capacity - existing.length - 1 - fakeCount),
      telegramStartUrl: settings.telegramEnabled && settings.telegramBotToken && settings.telegramBotUsername
        ? `https://t.me/${settings.telegramBotUsername}?start=${entry.code}`
        : '',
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
    if (next.telegramBotToken) {
      const username = await telegramFetchUsername(next.telegramBotToken);
      if (username) next.telegramBotUsername = username;
    }
    try {
      fs.writeFileSync(SETTINGS_FILE, JSON.stringify(next, null, 2), { encoding: 'utf8', mode: 0o600 });
    } catch (err) {
      console.error('Failed to save settings:', err);
      return sendJson(res, 500, { ok: false, message: 'ذخیرهٔ تنظیمات با خطا مواجه شد' });
    }
    console.log('[BLC5] Settings updated');
    syncTelegramPoller(next);
    return sendJson(res, 200, { ok: true, ...next });
  }

  // ── Telegram media uploads (admin-only) ──
  const telegramStatus = () => {
    const sizeOf = (p) => { try { return fs.statSync(p).size; } catch (_) { return 0; } };
    const videoPath = telegramVideoPath();
    return {
      ok: true,
      hasPdf: fs.existsSync(TELEGRAM_PDF),
      pdfSize: sizeOf(TELEGRAM_PDF),
      hasVideo: Boolean(videoPath),
      videoName: videoPath ? path.basename(videoPath) : '',
      videoSize: videoPath ? sizeOf(videoPath) : 0,
    };
  };

  const streamUploadToFile = (req, dest, maxBytes) => new Promise((resolve, reject) => {
    fs.mkdirSync(TELEGRAM_DIR, { recursive: true });
    const ws = fs.createWriteStream(dest);
    let received = 0;
    let failed = false;
    req.on('data', (chunk) => {
      received += chunk.length;
      if (received > maxBytes && !failed) {
        failed = true;
        ws.destroy();
        try { fs.unlinkSync(dest); } catch (_) { /* ignore */ }
        reject(Object.assign(new Error('too_large'), { status: 413 }));
        req.resume();
      }
    });
    req.pipe(ws);
    ws.on('finish', () => { if (!failed) resolve(received); });
    ws.on('error', reject);
    req.on('error', reject);
  });

  if (pathname === '/api/blc5/telegram/status' && req.method === 'GET') {
    if (!isAdmin(req)) return sendJson(res, 401, { ok: false, message: 'دسترسی غیرمجاز' });
    return sendJson(res, 200, telegramStatus());
  }

  if (pathname === '/api/blc5/telegram/pdf' && (req.method === 'POST' || req.method === 'DELETE')) {
    if (!isAdmin(req)) return sendJson(res, 401, { ok: false, message: 'دسترسی غیرمجاز' });
    if (req.method === 'DELETE') {
      try { fs.unlinkSync(TELEGRAM_PDF); } catch (_) { /* ignore */ }
      return sendJson(res, 200, telegramStatus());
    }
    const type = String(req.headers['content-type'] || '');
    if (!/pdf|octet-stream/.test(type)) {
      return sendJson(res, 400, { ok: false, message: 'فقط فایل PDF قابل قبول است' });
    }
    try {
      const size = await streamUploadToFile(req, TELEGRAM_PDF, 20 * 1024 * 1024);
      console.log(`[BLC5] Telegram course PDF uploaded (${size} bytes)`);
      return sendJson(res, 200, { ...telegramStatus(), uploaded: size });
    } catch (err) {
      return sendJson(res, err.status || 500, {
        ok: false,
        message: err.status === 413 ? 'حجم PDF بیشتر از ۲۰ مگابایت است' : 'آپلود PDF ناموفق بود',
      });
    }
  }

  if (pathname === '/api/blc5/telegram/video' && (req.method === 'POST' || req.method === 'DELETE')) {
    if (!isAdmin(req)) return sendJson(res, 401, { ok: false, message: 'دسترسی غیرمجاز' });
    if (req.method === 'DELETE') {
      const current = telegramVideoPath();
      if (current) { try { fs.unlinkSync(current); } catch (_) { /* ignore */ } }
      return sendJson(res, 200, telegramStatus());
    }
    const extMap = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
    const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const ext = extMap[mime];
    if (!ext) {
      return sendJson(res, 400, { ok: false, message: 'فقط ویدیوهای MP4، WebM یا MOV قابل قبول هستند' });
    }
    for (const old of ['mp4', 'webm', 'mov']) {
      try { fs.unlinkSync(path.join(TELEGRAM_DIR, `course.${old}`)); } catch (_) { /* ignore */ }
    }
    try {
      const size = await streamUploadToFile(req, path.join(TELEGRAM_DIR, `course.${ext}`), 50 * 1024 * 1024);
      console.log(`[BLC5] Telegram course video uploaded (${size} bytes)`);
      return sendJson(res, 200, { ...telegramStatus(), uploaded: size });
    } catch (err) {
      return sendJson(res, err.status || 500, {
        ok: false,
        message: err.status === 413 ? 'حجم ویدیو بیشتر از ۵۰ مگابایت است' : 'آپلود ویدیو ناموفق بود',
      });
    }
  }

  if (pathname === '/api/registrations' && req.method === 'GET') {
    if (!isAdmin(req)) return sendJson(res, 401, { ok: false, message: 'دسترسی غیرمجاز' });
    const records = loadRecords().slice().reverse(); // newest first
    return sendJson(res, 200, { ok: true, records, total: records.length });
  }

  const patchMatch = pathname.match(/^\/api\/registrations\/([a-zA-Z0-9-]+)$/);
  if (patchMatch && req.method === 'PATCH') {
    if (!isAdmin(req)) return sendJson(res, 401, { ok: false, message: 'دسترسی غیرمجاز' });
    let input;
    try { input = JSON.parse(await readBody(req)); }
    catch (_) { return sendJson(res, 400, { ok: false, message: 'دادهٔ معتبر نیست' }); }
    const { error, update } = validateFollowUpdate(input || {});
    if (error) return sendJson(res, 400, { ok: false, message: error });
    const records = loadRecords();
    const index = records.findIndex((r) => r.id === patchMatch[1]);
    if (index === -1) return sendJson(res, 404, { ok: false, message: 'رکورد یافت نشد' });
    records[index] = { ...records[index], ...update };
    saveRecords(records);
    console.log(`[BLC5] Follow-up updated for ${records[index].code}`);
    return sendJson(res, 200, { ok: true, record: records[index] });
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
    const cols = ['code', 'fullname', 'phone', 'email', 'city', 'workField', 'source', 'followStatus', 'expertName', 'nextFollowAt', 'expertNote', 'createdAt'];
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
      const registrations = loadRecords().length + (Number(settings.fakeRegistrations) || 0);
      const remaining = Math.max(0, settings.capacity - registrations);
      const html = body.toString('utf8')
        .replaceAll('__BLC5VAL_DIGITS__', String(String(remaining).length))
        .replaceAll('__BLC5VAL_REMAINING__', String(remaining))
        .replaceAll('__BLC5VAL_REGISTERED__', String(registrations))
        .replaceAll('__BLC5VAL_CAPACITY__', String(settings.capacity))
        .replaceAll('__BLC5VAL_THEME__', settings.theme === 'light' ? 'light' : 'dark');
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

syncTelegramPoller(getSettings());

server.listen(PORT, HOST, () => {
  console.log(`BLC5 running at http://${HOST}:${PORT}`);
  console.log(`  Main:        /blc5`);
  console.log(`  Settings:    /blc5-setting`);
  console.log(`  Registrants: /blc5-registrants`);
  if (ADMIN_TOKEN) console.log(`  Admin token protection: ON`);
});
