import { createRequire } from 'node:module';
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require(execSync('npm root -g').toString().trim() + '/playwright');
// Giai đoạn 19 (nút "Tải ứng dụng Android"), trên PHP THẬT + Chromium thật, máy chủ GitHub GIẢ (Releases "android-v1.2.1"):
//  A. Màn hình xe Android (trình duyệt): trang đăng nhập có nút, hộp hướng dẫn 3 bước + link tải đúng, Cài đặt có mục.
//  B. Điện thoại Android (trình duyệt): nút ở trang đăng nhập không tràn ngang.
//  C. Ứng dụng Android 1.2.0: trang đăng nhập không có nút; Cài đặt báo "Có bản mới", phải gỡ bản cũ (đổi khóa ký), 4 bước.
//  D. Ứng dụng Android 1.2.1 (mới nhất): không hiện gì.
//  E. Máy tính: không có nút ở trang đăng nhập; Cài đặt có mã QR (đọc lại được bằng chính thư viện) + link + sao chép.
//  F. iPhone, iPad (iPadOS báo là Mac): không có gì, không hỏi máy chủ.
//  G. API: /api/app/latest đúng dữ liệu; GitHub giả chỉ bị hỏi 1 lần cho cả bộ (bộ nhớ đệm của máy chủ).
// KHÔNG thử được: tải và cài APK thật, hộp "Cài ứng dụng không rõ nguồn gốc" của Android, GitHub thật.
const PUBLIC_DIR = process.env.PUBLIC_DIR;
if (!PUBLIC_DIR) { console.error('Cần đặt PUBLIC_DIR=/duong/dan/den/public'); process.exit(2); }
const PROJECT = path.dirname(PUBLIC_DIR);
const PORT = Number(process.env.PORT || 8145);
const GH_PORT = Number(process.env.GH_PORT || 8146);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const GH = `http://127.0.0.1:${GH_PORT}`;
const DB = path.join(os.tmpdir(), `carweb-e2e22-${process.pid}.sqlite`);
const REPO = `e2e22/run-${process.pid}`;   // repo riêng mỗi lần chạy: không dùng nhầm bộ nhớ đệm của lần trước
const APK_URL = `https://github.com/${REPO}/releases/latest/download/PHCarPlay.apk`;

const UA = {
  car: 'Mozilla/5.0 (Linux; Android 10; TS10 Build/QP1A.190711.020) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/101.0.4951.61 Safari/537.36',
  phone: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
  app120: 'Mozilla/5.0 (Linux; Android 10; TS10; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/101.0 Safari/537.36 PHCarPlayApp/1.2.0 (Android)',
  app121: 'Mozilla/5.0 (Linux; Android 10; TS10; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/101.0 Safari/537.36 PHCarPlayApp/1.2.1 (Android)',
  desktop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
};

let failures = 0;
const check = (name, cond, extra = '') => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!cond) failures++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- GitHub giả (và Piped giả trả danh sách rỗng cho Trang chủ) ----------
let ghHits = 0;
const gh = http.createServer((req, res) => {
  const json = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.url === `/repos/${REPO}/releases/latest`) {
    ghHits++;
    return json(200, { tag_name: 'android-v1.2.1', draft: false, prerelease: false, published_at: '2026-12-03T01:02:03Z',
      assets: [{ name: 'PHCarPlay.apk', size: 2100000 }] });
  }
  if (req.url.startsWith('/piped/')) return json(200, req.url.includes('/search') ? { items: [], nextpage: null } : []);
  return json(404, { message: 'Not Found' });
});
await new Promise((r) => gh.listen(GH_PORT, r));

fs.rmSync(DB, { force: true });
const php = spawn('php', ['-S', `127.0.0.1:${PORT}`, '-t', PUBLIC_DIR, path.join(PROJECT, 'tests/support/serve_sqlite.php')], {
  env: { ...process.env, CARWEB_TEST_DB: DB, CARWEB_TEST_SEED: '1', APP_URL: ORIGIN, MAIL_DRIVER: 'log', APP_DEBUG: 'false',
    VIDEO_SOURCES: 'piped', PIPED_API_URLS: GH + '/piped', PIPED_VERIFY_SSL: 'false', YOUTUBE_KEY_HINT: 'false',
    APP_ANDROID_REPO: REPO, APP_ANDROID_API: GH },
  stdio: ['ignore', 'ignore', 'pipe'],
});
let phpErr = '';
php.stderr.on('data', (d) => { phpErr += d.toString(); });
process.on('exit', () => {
  try { php.kill(); } catch (e) { /* đã tắt */ }
  try { gh.close(); } catch (e) { /* đã tắt */ }
  fs.rmSync(DB, { force: true });
  fs.rmSync(DB + '.ratelimit', { recursive: true, force: true });
});
for (let i = 0; i < 50; i++) {
  try { if ((await fetch(ORIGIN + '/api/health')).ok) break; } catch (e) { /* chưa sẵn sàng */ }
  await sleep(100);
}

// ---------- G. API ----------
{
  const r = await (await fetch(ORIGIN + '/api/app/latest')).json();
  const a = r.data && r.data.android;
  check('G1 /api/app/latest: bản 1.2.1, 2100000 byte, link tải cố định trên github.com',
    a && a.enabled === true && a.version === '1.2.1' && a.size === 2100000 && a.url === APK_URL, JSON.stringify(a));
}

const browser = await chromium.launch();
async function open(ua, viewport, { app = false, touch = false } = {}) {
  const ctx = await browser.newContext({ userAgent: ua, viewport, hasTouch: touch, isMobile: false });
  const page = await ctx.newPage();
  const asked = [];
  page.on('request', (rq) => { if (rq.url().includes('/api/app/latest')) asked.push(rq.url()); });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  if (app) await page.addInitScript(() => { window.__sent = []; window.PHCarPlayNative = { postMessage: (s) => window.__sent.push(s) }; });
  await page.goto(ORIGIN + '/');
  await page.waitForSelector('.auth, .rail', { timeout: 15000 });
  await sleep(700);
  return { ctx, page, asked, errors };
}
const loginBtn = (page) => page.locator('.auth-app');
async function toShellSettings(page) {
  await page.getByRole('button', { name: 'Dùng thử, không cần tài khoản' }).click();
  await page.waitForSelector('.rail', { timeout: 15000 });
  await page.locator('.rail-settings').click();
  await page.waitForSelector('.settings', { timeout: 5000 });
  await sleep(500);
}

// ---------- A. màn hình xe Android (trình duyệt) ----------
{
  const { ctx, page, errors } = await open(UA.car, { width: 1024, height: 600 });
  const b = loginBtn(page);
  check('A1 màn hình xe: trang đăng nhập có nút "Tải ứng dụng Android"', await b.isVisible());
  await b.click();
  const dlg = page.locator('.app-guide');
  await dlg.waitFor({ timeout: 3000 });
  const steps = await dlg.locator('.app-steps li').count();
  const get = dlg.locator('a.app-get');
  check('A2 hộp hướng dẫn: 3 bước, tiêu đề "Cài ứng dụng Android"', steps === 3 && (await dlg.textContent()).includes('Cài ứng dụng Android'), String(steps));
  check('A3 nút tải trỏ đúng link GitHub, ghi dung lượng 2,0 MB', (await get.getAttribute('href')) === APK_URL && (await get.textContent()).includes('2,0 MB'));
  check('A4 có nhắc phiên bản và không cài APK người khác gửi', (await dlg.textContent()).includes('Phiên bản 1.2.1') && (await dlg.textContent()).includes('đừng cài tệp APK'));
  await page.keyboard.press('Escape');
  await sleep(200);
  check('A5 Esc đóng hộp hướng dẫn', !(await dlg.isVisible()));
  await toShellSettings(page);
  const sec = page.locator('#set-app');
  check('A6 Cài đặt có mục "Ứng dụng Android" với nút tải', (await sec.isVisible()) && (await sec.getByRole('button', { name: 'Tải ứng dụng Android' }).isVisible()));
  await sec.getByRole('button', { name: 'Tải ứng dụng Android' }).click();
  check('A7 bấm trong Cài đặt cũng mở hộp hướng dẫn (chồng lên Cài đặt)', await page.locator('.app-guide').isVisible());
  check('A8 không có lỗi JavaScript', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

// ---------- B. điện thoại Android (trình duyệt) ----------
{
  const { ctx, page } = await open(UA.phone, { width: 390, height: 844 });
  const b = loginBtn(page);
  await b.scrollIntoViewIfNeeded();
  const box = await b.boundingBox();
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('B1 điện thoại: nút có, nằm trọn trong bề ngang, trang không tràn ngang', (await b.isVisible()) && box && box.x >= 0 && box.x + box.width <= 390 && over <= 0, JSON.stringify(box) + ' tràn ' + over);
  check('B2 vùng chạm đủ lớn (cao >= 44px)', box && box.height >= 44, JSON.stringify(box));
  await ctx.close();
}

// ---------- C. ứng dụng Android 1.2.0 (khóa thử) ----------
{
  const { ctx, page, errors } = await open(UA.app120, { width: 1024, height: 600 }, { app: true });
  check('C1 trong ứng dụng: trang đăng nhập không có nút tải', !(await loginBtn(page).isVisible()));
  await toShellSettings(page);
  const sec = page.locator('#set-app');
  const text = await sec.textContent();
  check('C2 Cài đặt báo "Có bản mới 1.2.1 (bạn đang dùng 1.2.0)"', (await sec.isVisible()) && text.includes('Có bản mới 1.2.1 (bạn đang dùng 1.2.0)'), text);
  check('C3 nhắc phải gỡ bản cũ (đổi chữ ký)', text.includes('gỡ ứng dụng cũ'));
  await sec.getByRole('button', { name: 'Cập nhật' }).click();
  const dlg = page.locator('.app-guide');
  await dlg.waitFor({ timeout: 3000 });
  const first = await dlg.locator('.app-steps li').first().textContent();
  check('C4 hộp "Cập nhật lên bản 1.2.1": 4 bước, bước đầu là gỡ bản cũ', (await dlg.locator('.app-steps li').count()) === 4 && first.includes('Gỡ ứng dụng PH Car Play cũ') && (await dlg.textContent()).includes('Cập nhật lên bản 1.2.1'));
  check('C5 nhắc playlist "Dùng thử" sẽ mất, playlist tài khoản còn', first.includes('Playlist của tài khoản vẫn còn') && first.includes('sẽ mất'));
  check('C6 link tải sang github.com (ứng dụng tự mở trình duyệt để tải)', (await dlg.locator('a.app-get').getAttribute('href')) === APK_URL);
  check('C7 không có lỗi JavaScript', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

// ---------- D. ứng dụng Android 1.2.1 ----------
{
  const { ctx, page } = await open(UA.app121, { width: 1024, height: 600 }, { app: true });
  await toShellSettings(page);
  check('D1 đang dùng bản mới nhất: Cài đặt không có mục ứng dụng', !(await page.locator('#set-app').isVisible()));
  await ctx.close();
}

// ---------- E. máy tính ----------
{
  const { ctx, page, errors } = await open(UA.desktop, { width: 1280, height: 800 });
  check('E1 máy tính: trang đăng nhập không có nút tải', !(await loginBtn(page).isVisible()));
  await toShellSettings(page);
  const sec = page.locator('#set-app');
  const qr = sec.locator('svg.app-qr');
  check('E2 Cài đặt có mã QR', (await sec.isVisible()) && (await qr.isVisible()));
  const box = await qr.boundingBox();
  check('E3 mã QR vuông, đủ lớn để quét (>= 140px)', box && Math.abs(box.width - box.height) < 1 && box.width >= 140, JSON.stringify(box));
  const decoded = await page.evaluate(async (url) => {
    const m = await import('/assets/js/lib/qrcode.js');
    const q = m.default(0, 'M'); q.addData(url); q.make();
    const n = q.getModuleCount();
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 2},${y + 2}h1v1h-1z`;
    return document.querySelector('svg.app-qr path').getAttribute('d') === d;
  }, APK_URL);
  check('E4 mã QR chứa đúng link tải', decoded);
  check('E5 có link + phiên bản + nút "Sao chép link"', (await sec.locator('a.app-link').getAttribute('href')) === APK_URL
    && (await sec.textContent()).includes('Phiên bản 1.2.1 · 2,0 MB') && (await sec.getByRole('button', { name: 'Sao chép link' }).isVisible()));
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN });
  await sec.getByRole('button', { name: 'Sao chép link' }).click();
  await sleep(300);
  const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
  check('E6 sao chép đúng link', clip === APK_URL, clip);
  check('E7 không có lỗi JavaScript', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

// ---------- F. iPhone, iPad ----------
for (const [label, ua, vp, touch] of [['iPhone', UA.iphone, { width: 390, height: 844 }, true], ['iPad', UA.ipad, { width: 1180, height: 820 }, true]]) {
  const { ctx, page, asked } = await open(ua, vp, { touch });
  check(`F ${label}: trang đăng nhập không có nút tải`, !(await loginBtn(page).isVisible()));
  await page.getByRole('button', { name: 'Dùng thử, không cần tài khoản' }).click();
  await page.waitForSelector('.rail', { timeout: 15000 });
  const s = page.locator('.rail-settings');
  if (await s.isVisible()) {
    await s.click();
    await page.waitForSelector('.settings', { timeout: 5000 });
    await sleep(400);
    check(`F ${label}: Cài đặt không có mục ứng dụng`, !(await page.locator('#set-app').isVisible()));
  }
  check(`F ${label}: không hỏi máy chủ /api/app/latest`, asked.length === 0, asked.join(','));
  await ctx.close();
}

// ---------- H. màn hình xe thấp 800x480: nút vẫn bấm được ----------
{
  const { ctx, page } = await open(UA.car, { width: 800, height: 480 });
  const b = loginBtn(page);
  await b.scrollIntoViewIfNeeded();
  const box = await b.boundingBox();
  check('H1 800x480: nút tải cuộn tới được, không bị cắt ngang', (await b.isVisible()) && box && box.x >= 0 && box.x + box.width <= 800, JSON.stringify(box));
  await b.click();
  const get = page.locator('.app-guide a.app-get');
  await get.scrollIntoViewIfNeeded();
  const gb = await get.boundingBox();
  check('H2 800x480: nút "Tải PHCarPlay.apk" trong hộp hướng dẫn nằm trong màn hình', gb && gb.y >= 0 && gb.y + gb.height <= 480, JSON.stringify(gb));
  await ctx.close();
}

check('G2 GitHub giả chỉ bị hỏi 1 lần cho cả bộ (bộ nhớ đệm máy chủ)', ghHits === 1, String(ghHits));
check('G3 PHP không báo lỗi/cảnh báo', !/(Fatal|Warning|Notice|Deprecated)/.test(phpErr), phpErr.slice(0, 300));

await browser.close();
console.log(failures ? `\n${failures} kiểm tra KHÔNG đạt` : '\nTất cả đạt');
process.exit(failures ? 1 : 0);
