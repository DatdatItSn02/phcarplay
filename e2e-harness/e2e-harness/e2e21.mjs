import { createRequire } from 'node:module';
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require(execSync('npm root -g').toString().trim() + '/playwright');
// Giai đoạn 18 (giao diện iPad), trên PHP THẬT và Chromium thật, nhận giọng nói GIẢ (SpeechRecognition giả như e2e19):
//  A. Ở 1180x820, 1024x768, 820x1180, 1024x1366, 1024x600, 1280x720, 800x480, 800x440, 390x844: nút "Giọng nói" trên thanh
//     mục có/không đúng chỗ (ngay sau "Tìm kiếm"; điện thoại không có), vùng chạm >= 48x48, menu không cuộn, không nhãn nào bị
//     cắt, nút Sáng/Tối nhường chỗ ở màn hình thấp; ô tìm kiếm rộng hơn ở khung hẹp (V2), điện thoại còn micro cạnh ô;
//     trạng thái trống có "Nói để tìm" (V4); bấm vào ô tìm kiếm: iPad dọc thì trình phát thành thanh nhỏ, ô lên trên, bấm Tìm
//     thì trở lại; màn hình nằm ngang không đổi; 1024x1366 menu trái không biến mất (V3); bấm "Giọng nói" ở Trang chủ ->
//     nghe -> sang Tìm kiếm có kết quả, nhạc dừng lúc nghe/đang tìm và phát lại đúng bài, đúng chỗ (V1).
//  B. Bấm "Giọng nói" từ Playlist, Hàng đợi, "Chỉ video" (hiện lại danh sách), đóng hộp thì phát lại ngay, bấm "Nói để tìm".
//  C. Trình duyệt không có nhận giọng nói: không có nút trong menu, menu như cũ, câu chữ không nhắc micro.
//  D. Chữ lớn, menu bên phải, giao diện sáng, đang chiếu điện thoại (thanh mục thu còn 4.5rem): menu vẫn đủ nút, không cuộn.
// Đặt SHOTS_DIR=/thu/muc để lưu ảnh chụp từng cỡ màn hình (Trang chủ đang phát, Tìm kiếm trống, đang gõ, hộp nghe).
// KHÔNG thử được: bàn phím ảo thật của iPad, micro/quyền micro thật trong Safari iPad và ứng dụng iOS, iPad thật.
const PUBLIC_DIR = process.env.PUBLIC_DIR;
if (!PUBLIC_DIR) { console.error('Cần đặt PUBLIC_DIR=/duong/dan/den/public'); process.exit(2); }
const PROJECT = path.dirname(PUBLIC_DIR);
const here = path.dirname(new URL(import.meta.url).pathname);
const PORT = Number(process.env.PORT || 8143);
const PIPED_PORT = Number(process.env.PIPED_PORT || 8144);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const PIPED = `http://localhost:${PIPED_PORT}`;
const DB = path.join(os.tmpdir(), `carweb-e2e21-${process.pid}.sqlite`);
const MASTER = { email: 'master@test.local', pass: 'Master-12345' };
const UA_ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A546E Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 PHCarPlayApp/1.2.0 (Android)';

let failures = 0;
const check = (name, cond, extra = '') => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!cond) failures++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Máy chủ giả: Piped (bài thường), một bài chỉ phát được bằng trình phát YouTube, iframe_api GIẢ ----------
const clip = fs.readFileSync(path.join(here, 'clip.webm'));
const thumb = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#2a6"/></svg>');
const RUN = ('v' + process.pid.toString(36) + 'zzzzzzzzzz').slice(0, 10);
const ids = [RUN + '1', RUN + '2', RUN + '3'];
const EMB = RUN + 'E';                         // Piped trả lời nhưng không có luồng nào -> máy chủ cho phát bằng YouTube nhúng
const titleOf = (id) => 'Bài ' + id;
const pItem = (id) => ({ type: 'stream', url: '/watch?v=' + id, title: titleOf(id), uploaderName: 'Kênh thử', duration: 30, thumbnail: PIPED + '/thumb.svg', views: 1000, uploaded: Date.now() - 86400000 });
const fakeIframeApi = `(function(){
  window.__ytLog=[]; window.__ytLoads=0; window.__ytPlayers=0;
  function Player(el, o){ var s=this; window.__ytPlayers++; window.__ytLast=s; this.o=o; this.id=o.videoId; this.t=0; this.timer=null; this.state=-1;
    var f=document.createElement('iframe'); f.src='about:blank'; f.className='yt-fake'; f.addEventListener('load', function(){ window.__ytLoads++; });
    el.parentNode.replaceChild(f, el); setTimeout(function(){ o.events.onReady({target:s}); }, 30); }
  Player.prototype.set=function(st){ this.state=st; this.o.events.onStateChange({data:st}); };
  Player.prototype.playVideo=function(){ var s=this; window.__ytLog.push('play:'+this.id); clearInterval(this.timer);
    setTimeout(function(){ s.set(1); s.timer=setInterval(function(){ s.t+=0.2; }, 200); }, 30); };
  Player.prototype.loadVideoById=function(id){ clearInterval(this.timer); this.id=id; this.t=0; this.playVideo(); };
  Player.prototype.pauseVideo=function(){ window.__ytLog.push('pause:'+this.id); clearInterval(this.timer); this.set(2); };
  Player.prototype.stopVideo=function(){ clearInterval(this.timer); };
  ['seekTo','mute','unMute','destroy','cueVideoById'].forEach(function(m){ Player.prototype[m]=function(){}; });
  Player.prototype.isMuted=function(){ return false; };
  Player.prototype.getCurrentTime=function(){ return this.t; }; Player.prototype.getDuration=function(){ return 200; };
  Player.prototype.getVideoData=function(){ return { video_id: this.id, title: '', author: '' }; };
  window.YT={Player:Player}; if (typeof window.onYouTubeIframeAPIReady==='function') window.onYouTubeIframeAPIReady();
})();`;
const piped = http.createServer((req, res) => {
  const u = new URL(req.url, PIPED);
  const json = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/search') return json({ items: ids.map(pItem), nextpage: null });
  if (u.pathname === '/trending') return json(ids.map(pItem));
  if (u.pathname === '/suggestions') return json([]);
  if (u.pathname.startsWith('/streams/')) {
    const id = u.pathname.slice('/streams/'.length);
    if (id === EMB) return json({ title: titleOf(id), uploader: 'Kênh thử', duration: 200, thumbnailUrl: PIPED + '/thumb.svg', livestream: false, hls: null, videoStreams: [], audioStreams: [], relatedStreams: [] });
    return json({ title: titleOf(id), uploader: 'Kênh thử', duration: 30, thumbnailUrl: PIPED + '/thumb.svg', livestream: false, hls: null,
      videoStreams: [{ url: PIPED + '/clip.webm', mimeType: 'video/webm', quality: '360p', height: 360, videoOnly: false, bitrate: 1 }],
      audioStreams: [], relatedStreams: ids.map(pItem) });
  }
  if (u.pathname.startsWith('/yt/')) return json({});
  if (u.pathname === '/iframe_api') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(fakeIframeApi); }
  if (u.pathname === '/thumb.svg') { res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); return res.end(thumb); }
  if (u.pathname === '/clip.webm') {
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    if (m) {
      const from = m[1] ? Number(m[1]) : 0;
      const to = m[2] ? Math.min(Number(m[2]), clip.length - 1) : clip.length - 1;
      res.writeHead(206, { 'Content-Type': 'video/webm', 'Content-Length': to - from + 1, 'Content-Range': `bytes ${from}-${to}/${clip.length}`, 'Accept-Ranges': 'bytes' });
      return res.end(clip.subarray(from, to + 1));
    }
    res.writeHead(200, { 'Content-Type': 'video/webm', 'Content-Length': clip.length, 'Accept-Ranges': 'bytes' });
    return res.end(clip);
  }
  res.writeHead(404); res.end('no');
});
await new Promise((r) => piped.listen(PIPED_PORT, r));

// ---------- PHP thật ----------
fs.rmSync(DB, { force: true });
const php = spawn('php', ['-S', `127.0.0.1:${PORT}`, '-t', PUBLIC_DIR, path.join(PROJECT, 'tests/support/serve_sqlite.php')], {
  env: { ...process.env, CARWEB_TEST_DB: DB, CARWEB_TEST_SEED: '1', CARWEB_TEST_MASTER_EMAIL: MASTER.email, CARWEB_TEST_MASTER_PASS: MASTER.pass,
    APP_URL: ORIGIN, MAIL_DRIVER: 'log', APP_DEBUG: 'false', VIDEO_SOURCES: 'piped', PIPED_API_URLS: PIPED, PIPED_VERIFY_SSL: 'false',
    YOUTUBE_EMBED: 'true', YOUTUBE_IFRAME_API_URL: PIPED + '/iframe_api', YOUTUBE_WEB_BASE: PIPED + '/yt', YOUTUBE_SUGGEST_URL: PIPED + '/yt/suggest',
    YOUTUBE_KEY_HINT: 'false', MUSIC_QUERY: 'nhạc e2e21 ' + RUN },
  stdio: ['ignore', 'ignore', 'pipe'],
});
let phpErr = '';
php.stderr.on('data', (d) => { phpErr += d.toString(); });
process.on('exit', () => {
  try { php.kill(); } catch (e) { /* đã tắt */ }
  try { piped.close(); } catch (e) { /* đã tắt */ }
  fs.rmSync(DB, { force: true });
  fs.rmSync(DB + '.ratelimit', { recursive: true, force: true });
});
for (let i = 0; i < 50; i++) {
  try { if ((await fetch(ORIGIN + '/api/health')).ok) break; } catch (e) { /* chưa sẵn sàng */ }
  await sleep(100);
}

// Chạy TRƯỚC mã của website: kênh ứng dụng giả, nhận giọng nói GIẢ (hoặc bỏ hẳn), ghi lại các hành động Media Session, playlist có sẵn.
function installFakes(o) {
  window.__sent = [];
  const rec = (s) => { window.__sent.push(JSON.parse(s)); };
  if (o.channel === 'android') window.PHCarPlayNative = { postMessage: rec };
  ['webkitSpeechRecognition', 'SpeechRecognition'].forEach((k) => {
    try { delete window[k]; } catch (e) { /* bỏ qua */ }
    try { if (window[k]) Object.defineProperty(window, k, { value: undefined, configurable: true, writable: true }); } catch (e) { /* bỏ qua */ }
  });
  if (o.fakeSpeech) {
    window.__recs = [];
    const FakeRec = function () { this.lang = ''; this.onresult = null; this.onerror = null; this.onend = null; this.aborted = false; window.__recs.push(this); };
    FakeRec.prototype.start = function () { this.started = true; };
    FakeRec.prototype.stop = function () { const s = this; setTimeout(() => { if (s.onend) s.onend(); }, 0); };
    FakeRec.prototype.abort = function () { this.aborted = true; const s = this; setTimeout(() => { if (s.onend) s.onend(); }, 0); };
    window.SpeechRecognition = FakeRec;
    window.webkitSpeechRecognition = FakeRec;
    window.__say = (t) => { const r = window.__recs[window.__recs.length - 1]; const one = [{ transcript: t }]; one.isFinal = true; r.onresult({ resultIndex: 0, results: [one] }); };
    window.__fail = (code) => { const r = window.__recs[window.__recs.length - 1]; r.onerror({ error: code }); if (r.onend) r.onend(); };
  }
  window.__ms = {};
  try {
    const ms = navigator.mediaSession;
    const real = ms.setActionHandler.bind(ms);
    ms.setActionHandler = (a, fn) => { window.__ms[a] = fn; try { real(a, fn); } catch (e) { /* bỏ qua */ } };
  } catch (e) { /* bỏ qua */ }
  try {
    localStorage.setItem('carweb_guest', '1');
    localStorage.setItem('carweb_playlists', JSON.stringify({ playlists: [{ id: 'l1', name: 'Thử', items: o.items, updated_at: '2026-01-01T00:00:00Z' }] }));
  } catch (e) { /* bỏ qua */ }
}
const ITEMS = ids.concat([EMB]).map((id) => ({ id, title: titleOf(id), uploader: 'Kênh thử', duration: 30, thumbnail: PIPED + '/thumb.svg' }));

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const errors = [];
const VIDEO = 'video.media-video';
const SHOTS = process.env.SHOTS_DIR || '';
const UA_IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const isPlaying = (page) => page.evaluate((s) => { const v = document.querySelector(s); return Boolean(v && !v.paused && v.readyState > 1); }, VIDEO);
const waitPlaying = (page, want = true, ms = 8000) => page.waitForFunction(([s, w]) => { const v = document.querySelector(s); return Boolean(v && !v.paused && v.readyState > 1) === w; }, [VIDEO, want], { timeout: ms }).then(() => true, () => false);
const time = (page) => page.evaluate((s) => document.querySelector(s).currentTime, VIDEO);
const nowTitle = (page) => page.evaluate(() => (document.querySelector('.now-title') || {}).textContent || '');
const overlays = (page) => page.locator('.overlay').count();
const railBtn = (page, name) => page.locator('.rail').getByRole('button', { name, exact: true });
const railMic = (page) => page.locator('.rail .rail-mic');
const activeView = (page) => page.evaluate(() => { const v = document.querySelector('.view:not([hidden])'); return v ? v.getAttribute('data-view') : ''; });
const focusOf = (page) => page.evaluate(() => document.querySelector('.split').getAttribute('data-focus') || '');
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

async function open({ w, h, speech = true, storage = {}, mobile = false, ua = UA_IPAD }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, userAgent: ua, hasTouch: true, isMobile: mobile });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${w}x${h}: ` + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(`${w}x${h} console: ` + m.text()); });
  await page.addInitScript(installFakes, { channel: null, fakeSpeech: speech, items: ITEMS });
  await page.addInitScript((st) => { try { Object.keys(st).forEach((k) => localStorage.setItem(k, st[k])); } catch (e) { /* bỏ qua */ } }, storage);
  await page.goto(ORIGIN + '/');
  await page.waitForSelector('.split');
  return { ctx, page };
}

// Đo thanh mục: nút nào đang hiện, có cuộn không, có nhãn nào bị cắt, nút mic ở đâu.
const railInfo = (page) => page.evaluate(() => {
  const rail = document.querySelector('.rail');
  const rr = rail.getBoundingClientRect();
  const vis = (e) => Boolean(e && e.getClientRects().length && getComputedStyle(e).display !== 'none');
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) }; };
  const items = Array.from(rail.querySelectorAll('.rail-item')).filter(vis);
  const clipped = items.filter((it) => {
    const span = Array.from(it.children).filter((c) => c.tagName === 'SPAN' && !c.classList.contains('rail-mic-dot') && !c.classList.contains('avatar')).pop();
    if (!span) return false;
    const s = span.getBoundingClientRect();
    const r = it.getBoundingClientRect();
    return span.scrollWidth > Math.ceil(s.width) + 1 || s.left < r.left - 0.5 || s.right > r.right + 0.5 || s.left < rr.left - 0.5 || s.right > rr.right + 0.5;
  }).map((it) => it.textContent);
  const mic = rail.querySelector('.rail-mic');
  const search = rail.querySelector('.rail-item[data-id="search"]');
  const dot = mic ? mic.querySelector('.rail-mic-dot') : null;
  return {
    bottom: getComputedStyle(rail).flexDirection === 'row',
    left: Math.round(rr.left), right: Math.round(rr.right), width: Math.round(rr.width),
    // thanh dọc: overflow-x đã ẩn (không cuộn ngang được) -> chỉ xét cuộn dọc; thanh dưới: xét cuộn/tràn ngang
    scroll: getComputedStyle(rail).flexDirection === 'row' ? rail.scrollWidth > rail.clientWidth + 1 : rail.scrollHeight > rail.clientHeight + 1,
    outside: items.filter((it) => { const r = it.getBoundingClientRect(); return r.bottom > innerHeight + 0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || r.left < -0.5; }).length,
    n: items.length, labels: items.map((it) => it.textContent), clipped,
    dataMic: rail.hasAttribute('data-mic'), micExists: Boolean(mic), mic: vis(mic) ? box(mic) : null, dot: vis(dot) ? box(dot) : null,
    dotColor: dot ? getComputedStyle(dot).backgroundColor : '', search: box(search),
    afterSearch: Boolean(mic && search.nextElementSibling === mic),
    theme: vis(rail.querySelector('.rail-theme')), settings: vis(rail.querySelector('.rail-settings')),
    lastBottom: Math.round(Math.max.apply(null, items.map((it) => it.getBoundingClientRect().bottom))),
    current: mic ? mic.getAttribute('aria-current') : null,
    brand: getComputedStyle(document.documentElement).getPropertyValue('--brand').trim(),
  };
});
// Ô tìm kiếm của mục đang hiện: bề rộng ô, có micro cạnh ô không, kiểu khung (data-w)
const fieldInfo = (page) => page.evaluate(() => {
  const v = document.querySelector('.view:not([hidden])');
  const f = v.querySelector('.search-field');
  const m = v.querySelector('.search-mic');
  const bar = v.querySelector('.searchbar');
  return { w: Math.round(f.getBoundingClientRect().width), bar: Math.round(bar.getBoundingClientRect().width), mic: Boolean(m && m.getClientRects().length), micExists: Boolean(m),
    dw: document.querySelector('.browse').getAttribute('data-w') };
});
// Bề rộng ô khi buộc hiện lại micro cạnh ô (để so "trước/sau" trên cùng một trang)
const fieldWithMic = (page) => page.evaluate(() => {
  const st = document.createElement('style');
  st.textContent = '.search-mic { display: grid !important; }';
  document.head.appendChild(st);
  const w = Math.round(document.querySelector('.view:not([hidden]) .search-field').getBoundingClientRect().width);
  st.remove();
  return w;
});
const isTyping = (page) => page.evaluate(() => document.documentElement.hasAttribute('data-typing'));

// =====================================================================
// A. Từng cỡ màn hình
// =====================================================================
const SIZES = [[1180, 820], [1024, 768], [820, 1180], [1024, 1366], [1024, 600], [1280, 720], [800, 480], [800, 440], [390, 844]];
const measures = {};
for (const [w, hgt] of SIZES) {
  const tag = `${w}x${hgt}`;
  const phone = w < 600;
  const low = hgt <= 520;
  const bottomRail = w <= 640 || (hgt > w && w <= 960);
  const typingOn = hgt > w && w <= 1024;
  const { ctx, page } = await open({ w, h: hgt, mobile: phone, ua: phone ? UA_ANDROID.replace(/ PHCarPlayApp\/[^ ]+ \(Android\)/, '') : UA_IPAD });
  let searchDelay = 0;
  await page.route('**/api/youtube/search*', async (route) => { if (searchDelay) await sleep(searchDelay); return route.continue(); });
  const playing0 = await waitPlaying(page, true);
  await sleep(400);
  const r = await railInfo(page);
  const home = await fieldInfo(page);
  const homeWithMic = await fieldWithMic(page);
  measures[tag] = { rail: r, home, homeWithMic };
  await shot(page, `${tag}-home`);

  // A1-A3: nút "Giọng nói" trên thanh mục
  if (phone) {
    check(`A1 ${tag} điện thoại: không có nút "Giọng nói" trên thanh dưới (vẫn 6 nút như cũ)`, r.mic === null && r.n === 6 && r.labels.indexOf('Giọng nói') < 0, JSON.stringify(r.labels));
  } else {
    const placed = r.bottom ? r.mic && r.mic.x >= r.search.r - 1 && Math.abs(r.mic.y - r.search.y) <= 2 : r.mic && r.mic.y >= r.search.b - 1 && Math.abs(r.mic.x - r.search.x) <= 2;
    check(`A1 ${tag}: nút "Giọng nói" ngay sau "Tìm kiếm", vòng tròn đỏ, vùng chạm >= 48x48, không nhận aria-current`,
      r.dataMic && r.afterSearch && placed && r.mic.w >= 48 && r.mic.h >= 48 && r.dot && r.dotColor === 'rgb(255, 0, 51)' && r.current === null, JSON.stringify({ mic: r.mic, search: r.search, dot: r.dot, color: r.dotColor }));
  }
  check(`A2 ${tag}: menu không cuộn, mọi nút nằm trong màn hình, không nhãn nào bị cắt, thấy "Cài đặt"`, playing0 && !r.scroll && r.outside === 0 && r.clipped.length === 0 && r.settings, JSON.stringify({ scroll: r.scroll, outside: r.outside, clipped: r.clipped, last: r.lastBottom, n: r.n }));
  check(`A3 ${tag}: nút Sáng/Tối ${low && !phone ? 'nhường chỗ (màn hình thấp)' : 'vẫn còn'}`, r.theme === !(low && !phone));

  // A4 (V2): ô tìm kiếm ở Trang chủ
  const narrow = home.dw === 's' || home.dw === 'xs';
  if (!phone && narrow) {
    check(`A4 ${tag} khung ${home.dw}: bỏ micro cạnh ô ở Trang chủ, ô rộng thêm >= 48px (${homeWithMic} -> ${home.w}px)`, !home.mic && home.micExists && home.w >= homeWithMic + 48 && home.w === home.bar, JSON.stringify(home));
  } else {
    check(`A4 ${tag} ${phone ? 'điện thoại' : 'khung ' + home.dw}: vẫn có micro cạnh ô ở Trang chủ`, home.mic && home.w === homeWithMic, JSON.stringify(home));
  }

  // A5 (V4): mục Tìm kiếm lúc trống
  const railBefore = await page.evaluate(() => { const a = document.querySelector('.rail').getBoundingClientRect(); const b = document.querySelector('.workspace').getBoundingClientRect(); return { rail: Math.round(a.left), work: Math.round(b.left) }; });
  await railBtn(page, 'Tìm kiếm').click();
  await sleep(300);
  await page.evaluate(() => { const i = document.querySelector('.view[data-view="search"] .search-input'); if (i) i.blur(); });
  await sleep(400);
  const empty = await page.evaluate(() => {
    const v = document.querySelector('.view[data-view="search"]');
    const b = v.querySelector('.empty-voice');
    const vis = (e) => Boolean(e && e.getClientRects().length);
    const p = v.querySelector('.empty p:not(.empty-title)');
    const shownText = p ? Array.from(p.children).filter(vis).map((s) => s.textContent).join('') : '';
    return { btn: vis(b), bh: b && vis(b) ? Math.round(b.getBoundingClientRect().height) : 0, label: b ? b.textContent : '', text: shownText };
  });
  const search = await fieldInfo(page);
  const searchWithMic = await fieldWithMic(page);
  measures[tag].search = search;
  measures[tag].searchWithMic = searchWithMic;
  await shot(page, `${tag}-search-empty`);
  if (phone) {
    check(`A5 ${tag} điện thoại: Tìm kiếm trống như cũ (câu cũ, không có nút "Nói để tìm"), còn micro cạnh ô`,
      !empty.btn && empty.text === 'Gõ vào ô tìm kiếm hoặc bấm micro để nói. Các lần tìm gần đây sẽ hiện ở đây để bấm lại.' && search.mic, JSON.stringify({ empty, search }));
  } else {
    check(`A5 ${tag}: Tìm kiếm trống có nút lớn "Nói để tìm" (cao >= 48px), câu hướng dẫn nhắc đúng nút đó`,
      empty.btn && empty.bh >= 48 && empty.label === 'Nói để tìm' && /Nói để tìm/.test(empty.text) && !/bấm micro/.test(empty.text), JSON.stringify(empty));
    if (narrow) check(`A6 ${tag} khung ${search.dw}: mục Tìm kiếm cũng bỏ micro cạnh ô, ô rộng thêm >= 48px (${searchWithMic} -> ${search.w}px)`, !search.mic && search.w >= searchWithMic + 48, JSON.stringify(search));
    else check(`A6 ${tag} khung ${search.dw}: mục Tìm kiếm giữ micro cạnh ô`, search.mic, JSON.stringify(search));
  }

  // A7 (V3): bấm vào ô tìm kiếm
  const titleBeforeTyping = await nowTitle(page);
  await page.locator('.view[data-view="search"] .search-input').click();
  await sleep(400);
  const ty = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const box = (e) => { if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { t: Math.round(r.top), b: Math.round(r.bottom), l: Math.round(r.left) }; };
    return { typing: document.documentElement.hasAttribute('data-typing'), focus: q('.split').getAttribute('data-focus') || '', rail: getComputedStyle(q('.rail')).display,
      railLeft: box(q('.rail')) ? box(q('.rail')).l : null, work: box(q('.workspace')).l, mini: box(q('.minibar')), input: box(q('.view[data-view="search"] .search-input')),
      stage: Boolean(q('.stage') && q('.stage').getClientRects().length), active: Boolean(document.activeElement && document.activeElement.classList.contains('search-input')) };
  });
  await shot(page, `${tag}-typing`);
  if (typingOn) {
    const ok = ty.typing && ty.focus === 'right' && !ty.stage && ty.mini && ty.mini.b <= ty.input.t && ty.input.t < hgt * 0.2 && hgt - ty.input.b > hgt * 0.75 && ty.active;
    check(`A7 ${tag} dọc: bấm vào ô -> trình phát thành thanh nhỏ ở trên, ô tìm kiếm lên trên, phần gợi ý cao > 3/4 màn hình`, ok, JSON.stringify(ty));
    if (bottomRail) check(`A8 ${tag}: đang gõ thì ẩn thanh mục dưới cùng`, ty.rail === 'none');
    else check(`A8 ${tag}: menu bên trái KHÔNG biến mất khi gõ, màn hình không giật ngang`, ty.rail !== 'none' && ty.railLeft === railBefore.rail && ty.work === railBefore.work, JSON.stringify({ ty, railBefore }));
  } else {
    check(`A7 ${tag} ngang: bấm vào ô tìm kiếm không đổi bố cục`, !ty.typing && ty.focus === '' && ty.stage && ty.rail !== 'none' && ty.work === railBefore.work, JSON.stringify(ty));
  }
  await page.locator('.view[data-view="search"] .search-input').fill('gõ tìm ' + tag);
  await page.keyboard.press('Enter');
  await sleep(600);
  const back = await page.evaluate(() => ({ typing: document.documentElement.hasAttribute('data-typing'), focus: document.querySelector('.split').getAttribute('data-focus') || '',
    rail: getComputedStyle(document.querySelector('.rail')).display, stage: document.querySelector('.stage').getClientRects().length > 0, rows: document.querySelectorAll('.view[data-view="search"] .vrow').length }));
  check(`A9 ${tag}: bấm Tìm -> trở lại bố cục cũ (thấy video, thanh mục), có kết quả, nhạc không bị đổi`, !back.typing && back.focus === '' && back.rail !== 'none' && back.stage && back.rows > 0 && (await nowTitle(page)) === titleBeforeTyping && await isPlaying(page), JSON.stringify(back));

  // A10 (V1): bấm "Giọng nói" từ Trang chủ (điện thoại: micro cạnh ô ở Trang chủ, như cũ)
  await railBtn(page, 'Trang chủ').click();
  await sleep(300);
  await waitPlaying(page, true);
  const title0 = await nowTitle(page);
  const t0 = await time(page);
  searchDelay = 1200;
  if (phone) await page.locator('.view[data-view="home"] .search-mic').click();
  else await railMic(page).click();
  await page.locator('.voice-text').waitFor({ timeout: 3000 });
  const paused = await waitPlaying(page, false, 3000);
  await sleep(200);
  await shot(page, `${tag}-voice`);
  const dlg = await page.evaluate(() => { const d = document.querySelector('.overlay'); const r = d ? d.querySelector('.dialog, [role="dialog"]') : null; const b = (r || d).getBoundingClientRect();
    return { title: (document.querySelector('.overlay h2, .overlay .dialog-title') || {}).textContent || '', inside: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight }; });
  await page.evaluate((t) => window.__say(t), 'giọng nói ' + tag);
  await sleep(500);
  const mid = { dialogs: await overlays(page), view: await activeView(page), playing: await isPlaying(page), query: await page.locator('.view[data-view="search"] .search-input').inputValue() };
  await page.locator('.view[data-view="search"] .vrow').first().waitFor({ timeout: 8000 }).catch(() => {});
  const rows = await page.locator('.view[data-view="search"] .vrow').count();
  const resumed = await waitPlaying(page, true, 4000);
  const t1 = await time(page);
  check(`A10 ${tag}: ${phone ? 'micro cạnh ô' : 'bấm "Giọng nói" một lần'} ở Trang chủ -> hộp nghe (vừa màn hình), nhạc dừng; nói xong sang Tìm kiếm, đang tìm vẫn dừng; có kết quả thì phát tiếp đúng bài, đúng chỗ`,
    paused && dlg.inside && /giọng nói/i.test(dlg.title) && mid.dialogs === 0 && mid.view === 'search' && !mid.playing && mid.query === 'giọng nói ' + tag && rows > 0 && resumed && (await nowTitle(page)) === title0 && t1 >= t0 - 0.3,
    JSON.stringify({ paused, dlg, mid, rows, resumed, title0, t0: t0.toFixed(1), t1: t1.toFixed(1) }));
  searchDelay = 0;
  await ctx.close();
}

// =====================================================================
// B. Bấm "Giọng nói" từ các mục khác, từ "Chỉ video", đóng hộp, "Nói để tìm"
// =====================================================================
for (const [w, hgt] of [[1180, 820], [820, 1180]]) {
  const tag = `${w}x${hgt}`;
  const { ctx, page } = await open({ w, h: hgt });
  let searchDelay = 0;
  await page.route('**/api/youtube/search*', async (route) => { if (searchDelay) await sleep(searchDelay); return route.continue(); });
  await waitPlaying(page, true);
  await page.waitForFunction((s) => document.querySelector(s).currentTime > 1.5, VIDEO, { timeout: 8000 }).catch(() => {});
  let n = 0;
  async function voiceFrom(label, prepare) {
    n++;
    await prepare();
    await sleep(300);
    const before = { view: await activeView(page), focus: await focusOf(page), title: await nowTitle(page), t: await time(page) };
    searchDelay = 900;
    await railMic(page).click();
    await page.locator('.voice-text').waitFor({ timeout: 3000 });
    const paused = await waitPlaying(page, false, 3000);
    const listening = { dialogs: await overlays(page), focus: await focusOf(page) };
    const say = `từ ${label} ${tag}`;
    await page.evaluate((t) => window.__say(t), say);
    await sleep(350);
    const mid = { view: await activeView(page), focus: await focusOf(page), playing: await isPlaying(page), query: await page.locator('.view[data-view="search"] .search-input').inputValue() };
    await page.locator('.view[data-view="search"] .vrow').first().waitFor({ timeout: 8000 }).catch(() => {});
    const rows = await page.locator('.view[data-view="search"] .vrow').count();
    const resumed = await waitPlaying(page, true, 4000);
    const after = { title: await nowTitle(page), t: await time(page) };
    searchDelay = 0;
    return { before, paused, listening, mid, rows, resumed, after, say };
  }
  const ok = (x) => x.paused && x.listening.dialogs === 1 && x.mid.view === 'search' && x.mid.focus === '' && !x.mid.playing && x.mid.query === x.say && x.rows > 0 && x.resumed && x.after.title === x.before.title && x.after.t >= x.before.t - 0.3;
  const fromPl = await voiceFrom('Playlist', () => railBtn(page, 'Playlist').click());
  check(`B1 ${tag}: bấm "Giọng nói" một lần khi đang ở Playlist -> nghe -> sang Tìm kiếm có kết quả, nhạc dừng rồi phát tiếp đúng chỗ`, fromPl.before.view === 'playlists' && ok(fromPl), JSON.stringify(fromPl));
  const fromQ = await voiceFrom('Hàng đợi', () => railBtn(page, 'Hàng đợi').click());
  check(`B2 ${tag}: bấm "Giọng nói" một lần khi đang ở Hàng đợi -> như trên`, fromQ.before.view === 'queue' && ok(fromQ), JSON.stringify(fromQ));
  const fromTheater = await voiceFrom('Chỉ video', async () => { await railBtn(page, 'Trang chủ').click(); await page.locator('.stage-theater').click(); });
  check(`B3 ${tag}: đang "Chỉ video" bấm "Giọng nói" -> nghe (video vẫn chiếm chỗ) -> nói xong hiện lại danh sách, sang Tìm kiếm có kết quả`,
    fromTheater.before.focus === 'left' && fromTheater.listening.focus === 'left' && ok(fromTheater), JSON.stringify(fromTheater));
  // đóng hộp khi chưa nói -> phát lại ngay, không tìm gì
  await railBtn(page, 'Playlist').click();
  await sleep(200);
  await railMic(page).click();
  await page.locator('.voice-text').waitFor({ timeout: 3000 });
  const p4 = await waitPlaying(page, false, 3000);
  await page.keyboard.press('Escape');
  const r4 = await waitPlaying(page, true, 1500);
  check(`B4 ${tag}: đóng hộp nghe khi chưa nói -> nhạc phát lại ngay, vẫn ở mục cũ, dừng nghe`, p4 && r4 && (await overlays(page)) === 0 && (await activeView(page)) === 'playlists' && await page.evaluate(() => window.__recs[window.__recs.length - 1].aborted));
  // không nghe thấy gì -> báo, phát lại ngay
  await railMic(page).click();
  await waitPlaying(page, false, 3000);
  await page.evaluate(() => window.__fail('no-speech'));
  await page.locator('.voice').getByRole('button', { name: 'Thử lại' }).waitFor({ timeout: 3000 });
  check(`B5 ${tag}: không nghe thấy gì -> báo "Chưa nghe thấy gì", có Thử lại, nhạc phát lại ngay`, /Chưa nghe thấy gì/.test(await page.locator('.voice .hint').textContent()) && await waitPlaying(page, true, 3000));
  await page.keyboard.press('Escape');
  await sleep(300);
  await ctx.close();
}

// "Nói để tìm" ở mục Tìm kiếm lúc trống (máy mới, chưa có tìm gần đây)
{
  const { ctx, page } = await open({ w: 1180, h: 820 });
  await waitPlaying(page, true);
  await page.waitForFunction((s) => document.querySelector(s).currentTime > 1.5, VIDEO, { timeout: 8000 }).catch(() => {});
  await railBtn(page, 'Tìm kiếm').click();
  await sleep(300);
  const title0 = await nowTitle(page);
  const t0 = await time(page);
  await page.getByRole('button', { name: 'Nói để tìm' }).click();
  await page.locator('.voice-text').waitFor({ timeout: 3000 });
  const paused = await waitPlaying(page, false, 3000);
  await page.evaluate(() => window.__say('nói để tìm ở trạng thái trống'));
  await page.locator('.view[data-view="search"] .vrow').first().waitFor({ timeout: 8000 }).catch(() => {});
  const rows = await page.locator('.view[data-view="search"] .vrow').count();
  const resumed = await waitPlaying(page, true, 4000);
  const recent = await page.evaluate(() => { try { return localStorage.getItem('carweb_recent_searches') || ''; } catch (e) { return ''; } });
  check('B6 1180x820: bấm "Nói để tìm" ở Tìm kiếm lúc trống -> hộp nghe, nhạc dừng, nói xong có kết quả, nhạc phát tiếp đúng bài',
    paused && rows > 0 && resumed && (await nowTitle(page)) === title0 && (await time(page)) >= t0 - 0.3 && (await page.locator('.view[data-view="search"] .search-input').inputValue()) === 'nói để tìm ở trạng thái trống', JSON.stringify({ paused, rows, resumed, recent: recent.slice(0, 80) }));
  await ctx.close();
}

// =====================================================================
// C. Trình duyệt không có nhận giọng nói: menu như cũ
// =====================================================================
for (const [w, hgt] of [[1180, 820], [1024, 600], [800, 480], [820, 1180]]) {
  const tag = `${w}x${hgt}`;
  const { ctx, page } = await open({ w, h: hgt, speech: false });
  await waitPlaying(page, true);
  await sleep(300);
  const r = await railInfo(page);
  const portrait = hgt > w;
  const want = portrait ? ['Trang chủ', 'Tìm kiếm', 'Playlist', 'Hàng đợi', 'Tối', 'Cài đặt'] : ['Trang chủ', 'Tìm kiếm', 'Playlist', 'Hàng đợi', 'Chiếu ĐT', 'Tối', 'Cài đặt'];
  check(`C1 ${tag} không có nhận giọng nói: không có nút "Giọng nói", không data-mic, menu y như cũ (còn nút Sáng/Tối), không cuộn`,
    !r.micExists && !r.dataMic && JSON.stringify(r.labels) === JSON.stringify(want) && r.theme && !r.scroll && r.clipped.length === 0, JSON.stringify(r.labels));
  await railBtn(page, 'Tìm kiếm').click();
  await sleep(300);
  await page.evaluate(() => { const i = document.querySelector('.view[data-view="search"] .search-input'); if (i) i.blur(); });
  await sleep(300);
  const e = await page.evaluate(() => { const v = document.querySelector('.view[data-view="search"]'); const p = v.querySelector('.empty p:not(.empty-title)');
    return { mics: document.querySelectorAll('.search-mic').length, btn: v.querySelectorAll('.empty-voice').length, text: p ? p.textContent : '' }; });
  check(`C2 ${tag}: không có micro cạnh ô, Tìm kiếm trống không có "Nói để tìm", câu chữ không nhắc micro`, e.mics === 0 && e.btn === 0 && e.text && !/micro|nói/i.test(e.text), JSON.stringify(e));
  await ctx.close();
}

// =====================================================================
// D. Chữ lớn, menu bên phải, giao diện sáng, đang chiếu điện thoại
// =====================================================================
// So với cùng màn hình khi CHƯA có nút "Giọng nói" (trình duyệt không nhận giọng nói = menu cũ): 800x480/800x440 Chữ lớn đã
// phải cuộn từ trước giai đoạn 18 (ngoài phạm vi) - ở đó chỉ đòi hỏi nút mới không làm tệ hơn.
const overflowOf = (page) => page.evaluate(() => { const r = document.querySelector('.rail'); return r.scrollHeight - r.clientHeight; });
for (const [w, hgt] of [[1024, 600], [800, 480], [800, 440], [1280, 720], [1180, 820], [1024, 768], [820, 1180]]) {
  const tag = `${w}x${hgt}`;
  const old = await open({ w, h: hgt, speech: false, storage: { carweb_text: 'large' } });
  await waitPlaying(old.page, true);
  await sleep(300);
  const base = await overflowOf(old.page);
  await old.ctx.close();
  const { ctx, page } = await open({ w, h: hgt, storage: { carweb_text: 'large' } });
  await waitPlaying(page, true);
  await sleep(300);
  const r = await railInfo(page);
  const now = await overflowOf(page);
  const large = await page.evaluate(() => document.documentElement.getAttribute('data-text'));
  const roomOk = base <= 1 ? !r.scroll && r.outside === 0 : now <= base;
  check(`D1 ${tag} Chữ lớn: nút "Giọng nói" có (>= 48x48), ${base <= 1 ? 'menu không cuộn' : `menu không cuộn nhiều hơn trước (trước đã thừa ${base}px)`}, không nhãn nào bị cắt, thấy "Cài đặt"`,
    large === 'large' && r.mic && r.mic.w >= 48 && r.mic.h >= 48 && roomOk && r.clipped.length === 0 && r.settings, JSON.stringify({ base, now, mic: r.mic, last: r.lastBottom, clipped: r.clipped, theme: r.theme, n: r.n }));
  if (w === 1024 && hgt === 600) await shot(page, `${tag}-large`);
  await ctx.close();
}
{
  const { ctx, page } = await open({ w: 1024, h: 600, storage: { carweb_rail: 'right' } });
  await waitPlaying(page, true);
  await sleep(300);
  const r = await railInfo(page);
  check('D2 1024x600 menu bên phải: nút "Giọng nói" ngay sau "Tìm kiếm" ở bên phải, menu không cuộn',
    r.left > 900 && r.mic && r.afterSearch && r.mic.x >= r.left && !r.scroll && r.clipped.length === 0 && r.theme, JSON.stringify({ left: r.left, mic: r.mic }));
  await shot(page, '1024x600-rail-right');
  await ctx.close();
}
{
  const { ctx, page } = await open({ w: 1180, h: 820, storage: { carweb_theme: 'light' } });
  await waitPlaying(page, true);
  await sleep(300);
  const r = await railInfo(page);
  const theme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  const fg = await page.evaluate(() => getComputedStyle(document.querySelector('.rail-mic-dot')).color);
  check('D3 1180x820 giao diện sáng: vòng tròn mic vẫn đỏ, biểu tượng trắng', theme === 'light' && r.dotColor === 'rgb(255, 0, 51)' && fg === 'rgb(255, 255, 255)', `${theme} ${r.dotColor} ${fg}`);
  await shot(page, '1180x820-light');
  await ctx.close();
}
// Đang chiếu điện thoại (chia đôi): thanh mục thu còn 4.5rem. Chỉ thử phần CSS bằng cách đặt data-cast="side" (việc chiếu thật
// có trong e2e17/e2e19/e2e20). Mọi nút của thanh mục ở chế độ này vốn rộng 5rem, lố ra hai bên 4px (có từ giai đoạn 15,
// nhãn vẫn nằm trong thanh): chỉ đòi hỏi nút mới thẳng hàng, cùng cỡ với các nút khác.
for (const [w, hgt] of [[1024, 600], [800, 480], [1280, 720]]) {
  const tag = `${w}x${hgt}`;
  const { ctx, page } = await open({ w, h: hgt });
  await waitPlaying(page, true);
  await page.evaluate(() => { document.documentElement.setAttribute('data-cast', 'side'); document.documentElement.setAttribute('data-cast-side', 'start'); });
  await sleep(300);
  const r = await railInfo(page);
  check(`D4 ${tag} đang chiếu (thanh mục 4.5rem): nút "Giọng nói" thẳng hàng, cùng bề rộng với các nút khác, vòng tròn và nhãn nằm trong thanh mục, menu không cuộn`,
    r.width === 72 && r.mic && r.mic.x === r.search.x && r.mic.w === r.search.w && r.dot && r.dot.x >= r.left && r.dot.r <= r.right && !r.scroll && r.lastBottom <= hgt && r.clipped.length === 0, JSON.stringify({ w: r.width, mic: r.mic, search: r.search, dot: r.dot, clipped: r.clipped }));
  if (w === 1024) await shot(page, `${tag}-cast-side`);
  await ctx.close();
}

console.log('\nSố đo: ' + JSON.stringify(Object.keys(measures).map((k) => { const m = measures[k]; return { size: k, mic: m.rail.mic, railW: m.rail.width, scroll: m.rail.scroll, last: m.rail.lastBottom, n: m.rail.n, theme: m.rail.theme,
  home: `${m.homeWithMic}->${m.home.w} (${m.home.dw}, mic ${m.home.mic})`, search: m.search ? `${m.searchWithMic}->${m.search.w} (${m.search.dw}, mic ${m.search.mic})` : '' }; })));
await browser.close();
check('không có lỗi JavaScript nào', errors.length === 0, errors.slice(0, 3).join(' | '));
check('PHP không báo lỗi/cảnh báo nào', !/Warning|Fatal|Notice|Deprecated/.test(phpErr), phpErr.split('\n').filter((l) => /Warning|Fatal|Notice|Deprecated/.test(l)).slice(0, 2).join(' '));
console.log(failures ? `\nCÓ ${failures} MỤC CHƯA ĐẠT` : '\nTẤT CẢ ĐẠT');
process.exit(failures ? 1 : 0);
