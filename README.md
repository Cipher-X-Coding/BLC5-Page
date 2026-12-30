# BLC5 — صفحه پیش ثبت نام + پنل مدیریت

صفحهٔ پیش ثبت نام موبایل‌محور BLC5 همراه با انیمیشن‌ها، چرخ عددی الهام‌گرفته از اپل و پنل مدیریت برای تنظیمات و مشاهدهٔ ثبت نام‌شده‌ها.

## مسیرها (مناسب برای سرور بدون دامنه و روی IP)

| مسیر | توضیح |
| --- | --- |
| `/blc5` | صفحهٔ اصلی پیش ثبت نام |
| `/blc5-setting` | تنظیمات سایت (متن‌ها، ظرفیت، فعال/غیرفعال کردن فرم، پیام بسته بودن، وب‌هوک) |
| `/blc5-registrants` | فهرست افرادی که شماره گذاشته‌اند + جستجو، فیلتر، حذف و خروجی CSV |

تمام مسیرها نسبت به ریشهٔ دامنه/IP هستند و برای اجرا روی `http://<SERVER-IP>:<PORT>` آماده‌اند.
هیچ مسیر دیگری (از جمله `/` یا `/admin`) توسط این برنامه اشغال نمی‌شود و با سایر سرویس‌های روی همان سرور تداخلی ندارد.

## اجرا

```bash
npm start
# یا:
PORT=8080 node server.js
# با محافظت پنل مدیریت با کد دسترسی:
ADMIN_TOKEN=your-secret PORT=8080 node server.js
```

پیش‌نیاز فقط Node.js ۱۸ یا بالاتر است (بدون وابستگی خارجی).

در صورت تنظیم `ADMIN_TOKEN`، باز کردن `/blc5-setting` و `/blc5-registrants` یک صفحهٔ ورود می‌خواهد که کد را در `sessionStorage` نگه می‌دارد؛ صفحهٔ عمومی `/blc5` و ارسال فرم برای بازدیدکنندگان آزاد است. رمز ثابت است و با هر بار بازکردن پنل همان رمز وارد می‌شود؛ بعد از ۱۰ تلاش ناموفق از یک آی‌پی، تلاش‌ها به مدت ۶۰ ثانیه قفل می‌شوند.

## ساختار

- `index.html` — هرو، «درباره دوره»، فرم پیش ثبت نام و فوتر
- `blc5-panel/settings.html`، `blc5-panel/registrants.html` — صفحات پنل مدیریت
- `assets/css/styles.css` — استایل صفحهٔ اصلی، فونت‌های دانا و San Francisco / Inter، انیمیشن‌ها
- `assets/css/panel.css` — استایل پنل مدیریت
- `assets/js/main.js` — اسکرول، جابه‌جایی نرم عنوان فارسی/انگلیسی، چرخ عددی ۱۰۰، اعتبارسنجی و ارسال فرم
- `assets/js/panel-common.js`، `settings.js`، `registrants.js` — منطق پنل مدیریت
- `assets/img/` — لوگوها و پس‌زمینهٔ بهینه‌شده
- `assets/fonts/` — فونت دانا (وزن‌های ۴۰۰–۹۰۰) و Inter به‌عنوان جایگزین San Francisco
- `server.js` — سرور استاتیک + API ثبت نام و مدیریت

## ذخیرهٔ داده‌ها و ظرفیت

- ثبت نام‌ها به‌صورت خط‌به‌خط JSON در `data/registrations.jsonl` ذخیره می‌شوند.
- تنظیمات سایت در `data/settings.json` نگهداری می‌شود (هر دو در `.gitignore` هستند).
- عدد هرو هنگام بارگذاری برابر `ظرفیت کل − تعداد ثبت نام‌ها` است و با هر ثبت نام جدید **یک واحد به‌صورت خودکار و با انیمیشن چرخ** کم می‌شود؛ بازدیدکننده نمی‌تواند آن را تغییر دهد. حذف یک رکورد در پنل، ظرفیت را یک واحد افزایش می‌دهد.
- APIها:
  - `GET /api/settings` — تنظیمات عمومی (بدون وب‌هوک)
  - `GET /api/stats` — تعداد ثبت نام‌ها، ظرفیت و باقیمانده
  - `POST /api/register` — ثبت نام جدید
  - `GET/PUT /api/blc5/settings` — خواندن/ذخیرهٔ تنظیمات
  - `GET /api/registrations` — فهرست کامل ثبت نام‌ها
  - `DELETE /api/registrations/:id` — حذف یک ثبت نام
  - `GET /api/registrations.csv` — خروجی اکسل‌پسند (UTF-8 BOM)

> نکتهٔ امنیتی: وقتی سرور فقط روی IP در دسترس است، حتماً `ADMIN_TOKEN` را تنظیم کنید و در صورت امکان پنل را پشت فایروال/پروکسی معکوس محدود کنید.

## استقرار روی سرور با IP (بدون اشغال `/` یا `/admin`)

سرویس Node را فقط روی `127.0.0.1:3000` اجرا کنید و در nginx (داخل بلاک `server` موجود خود) تنها همین سه مسیر را به آن پاس دهید:

```nginx
    location ~ ^/(blc5|blc5-setting|blc5-registrants|assets|api)(/|$) {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
```

پس از `sudo nginx -t && sudo systemctl reload nginx`:
- `http://<SERVER-IP>/blc5`
- `http://<SERVER-IP>/blc5-setting`
- `http://<SERVER-IP>/blc5-registrants`

مسیر `/admin` و صفحهٔ اصلی سرور شما دست‌نخورده باقی می‌مانند.
