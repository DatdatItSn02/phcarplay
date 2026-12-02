// Giai đoạn 19: nút "Tải ứng dụng Android" (tệp APK trên GitHub Releases, xem app/Services/AppReleaseService.php).
//  - Trình duyệt trên điện thoại / màn hình xe Android: "Tải ứng dụng Android" (trang đăng nhập + Cài đặt).
//  - Đang dùng ứng dụng Android bản cũ: Cài đặt báo "Có bản mới" + nút Cập nhật (link sang github.com nên ứng dụng tự mở
//    trình duyệt để tải - không cần build lại ứng dụng).
//  - Máy tính: mã QR + link để tải bằng điện thoại.
//  - iPhone/iPad: không hiện gì (chưa có bản cài được khi chưa có tài khoản Apple Developer).
// Chưa phát hành bản nào hoặc tạm thời không hỏi được GitHub (version null) thì không hiện gì, tránh link tải hỏng.
import { h, clear } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { openDialog } from '../../core/dialog.js';
import { showToast } from '../../core/toast.js';
import { versionAtLeast } from '../../core/nativeApp.js';
import qrcode from '../../lib/qrcode.js';

/** Bản đầu tiên ký bằng khóa riêng: máy đang cài bản cũ hơn (khóa thử) phải gỡ ra rồi mới cài được. */
export const KEY_CHANGE_VERSION = '1.2.1';

/** 'app-android' | 'app-ios' | 'android' | 'ios' | 'desktop'. appInfo: nativeApp.info ({ platform, version }) hoặc null. */
export function deviceKind({ ua = '', appInfo = null, maxTouchPoints = 0 } = {}) {
  if (appInfo) return appInfo.platform === 'ios' ? 'app-ios' : 'app-android';
  const s = String(ua || '');
  if (/Android/i.test(s)) return 'android';
  // iPadOS báo mình là "Macintosh"; phân biệt bằng màn hình cảm ứng
  if (/iPhone|iPad|iPod/i.test(s) || (/Macintosh/i.test(s) && Number(maxTouchPoints) > 0)) return 'ios';
  return 'desktop';
}

/**
 * Nên hiện gì: null | { mode: 'install' } | { mode: 'qr' } | { mode: 'update', from, reinstall }.
 * latest: { enabled, url, version, size } từ GET /api/app/latest.
 */
export function downloadOffer({ kind, appVersion = '', latest = null }) {
  if (!latest || latest.enabled !== true || !latest.version || !/^https:\/\/github\.com\//.test(String(latest.url || ''))) return null;
  if (kind === 'android') return { mode: 'install' };
  if (kind === 'desktop') return { mode: 'qr' };
  if (kind === 'app-android') {
    if (!appVersion || versionAtLeast(appVersion, latest.version)) return null;
    return { mode: 'update', from: String(appVersion), reinstall: !versionAtLeast(appVersion, KEY_CHANGE_VERSION) };
  }
  return null;
}

/** 2100000 -> "2,0 MB". */
export function formatSize(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

/** Mã QR dạng <svg> (một đường vẽ, nền trắng để máy quét đọc được cả ở giao diện tối). */
export function qrSvg(text, doc = document) {
  const qr = qrcode(0, 'M');
  qr.addData(String(text));
  qr.make();
  const n = qr.getModuleCount();
  const pad = 2;
  let d = '';
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) if (qr.isDark(y, x)) d += `M${x + pad},${y + pad}h1v1h-1z`;
  }
  const ns = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(ns, 'svg');
  const size = n + pad * 2;
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('class', 'app-qr');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Mã QR tải ứng dụng Android');
  svg.setAttribute('shape-rendering', 'crispEdges');
  const bg = doc.createElementNS(ns, 'rect');
  bg.setAttribute('width', String(size));
  bg.setAttribute('height', String(size));
  bg.setAttribute('fill', '#fff');
  const path = doc.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  path.setAttribute('fill', '#000');
  svg.append(bg, path);
  return svg;
}

async function copyLink(url) {
  try {
    await navigator.clipboard.writeText(url);
    showToast('Đã sao chép link tải.');
  } catch (e) {
    showToast('Không sao chép được. Hãy chọn và sao chép link bằng tay.');
  }
}

/** Hộp hướng dẫn cài (3 bước) kèm nút tải. */
export function openInstallGuide({ latest, offer }) {
  const size = formatSize(latest.size);
  const updating = offer.mode === 'update';
  const steps = [];
  if (updating && offer.reinstall) {
    steps.push(h('li', {}, h('strong', {}, 'Gỡ ứng dụng PH Car Play cũ trước. '),
      'Bản mới dùng chữ ký mới nên không cài đè lên bản cũ được. Playlist của tài khoản vẫn còn; playlist khi "Dùng thử" (chỉ lưu trên máy) sẽ mất.'));
  }
  steps.push(
    h('li', {}, 'Bấm "Tải PHCarPlay.apk" bên dưới', updating ? ' (trình duyệt sẽ mở ra để tải).' : '.'),
    h('li', {}, 'Mở tệp vừa tải. Nếu Android hỏi, cho phép trình duyệt "Cài ứng dụng không rõ nguồn gốc".'),
    h('li', {}, 'Bấm "Cài đặt", rồi mở PH Car Play.'));
  const dlg = openDialog({
    title: updating ? `Cập nhật lên bản ${latest.version}` : 'Cài ứng dụng Android',
    className: 'app-guide',
    focus: 'first',
    content: h('div', { class: 'form' },
      h('ol', { class: 'app-steps' }, steps),
      h('a', { class: 'btn btn-primary btn-big app-get', href: latest.url, rel: 'noopener', onclick: () => { setTimeout(() => dlg.close(), 300); } },
        icon('download', 22), size ? `Tải PHCarPlay.apk (${size})` : 'Tải PHCarPlay.apk'),
      h('p', { class: 'hint' }, `Phiên bản ${latest.version}. Chỉ tải từ nút này hoặc trang PH Car Play; đừng cài tệp APK người khác gửi.`)),
  });
  return dlg;
}

/**
 * createAppDownload({ api, nativeApp }) -> { offer(), settingsSection(), authButton() }.
 * Hỏi máy chủ một lần cho mỗi lần mở trang; lỗi thì coi như không có gì để hiện.
 */
export function createAppDownload({ api, nativeApp = null, nav = (typeof navigator !== 'undefined' ? navigator : {}) }) {
  const appInfo = nativeApp && nativeApp.info ? nativeApp.info : null;
  const kind = deviceKind({ ua: nav.userAgent, appInfo, maxTouchPoints: nav.maxTouchPoints });
  let loading = null;

  function offer() {
    if (kind === 'ios' || kind === 'app-ios') return Promise.resolve(null);
    if (!loading) {
      loading = api.get('/app/latest')
        .then((data) => {
          const latest = data && data.android ? data.android : null;
          const o = downloadOffer({ kind, appVersion: appInfo ? appInfo.version : '', latest });
          return o ? { offer: o, latest } : null;
        })
        .catch(() => null);
    }
    return loading;
  }

  /** Mục "Ứng dụng Android" trong Cài đặt; ẩn cho tới khi biết có gì để hiện. */
  function settingsSection() {
    const body = h('div', { class: 'app-dl' });
    const el = h('section', { class: 'set-section', id: 'set-app', hidden: true },
      h('h3', { class: 'set-title' }, icon('android', 20), 'Ứng dụng Android'), body);
    offer().then((r) => {
      if (!r) return;
      const { offer: o, latest } = r;
      clear(body);
      if (o.mode === 'qr') {
        body.append(
          h('p', { class: 'hint' }, 'Quét mã bằng điện thoại hoặc màn hình xe Android để tải ứng dụng: nghe nhạc khi tắt màn hình, tìm bằng giọng nói, chiếu màn hình điện thoại lên xe.'),
          h('div', { class: 'app-qr-row' }, qrSvg(latest.url),
            h('div', { class: 'app-qr-side' },
              h('a', { class: 'app-link', href: latest.url, rel: 'noopener' }, 'PHCarPlay.apk'),
              h('span', { class: 'hint' }, `Phiên bản ${latest.version}${latest.size ? ' · ' + formatSize(latest.size) : ''}`),
              h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => copyLink(latest.url) }, 'Sao chép link'))));
      } else if (o.mode === 'update') {
        body.append(
          h('p', { class: 'app-new' }, `Có bản mới ${latest.version} (bạn đang dùng ${o.from}).`),
          o.reinstall ? h('p', { class: 'hint' }, 'Bản này dùng chữ ký mới: cần gỡ ứng dụng cũ rồi cài lại một lần.') : null,
          h('button', { type: 'button', class: 'btn btn-primary', onclick: () => openInstallGuide({ latest, offer: o }) }, icon('download', 22), 'Cập nhật'));
      } else {
        body.append(
          h('p', { class: 'hint' }, 'Cài ứng dụng để nghe nhạc khi tắt màn hình, tìm bằng giọng nói và chiếu màn hình điện thoại lên xe.'),
          h('button', { type: 'button', class: 'btn btn-primary', onclick: () => openInstallGuide({ latest, offer: o }) }, icon('download', 22), 'Tải ứng dụng Android'));
      }
      el.hidden = false;
    });
    return el;
  }

  /** Nút ở trang đăng nhập: chỉ cho trình duyệt trên Android. */
  function authButton() {
    const el = h('button', { type: 'button', class: 'btn btn-ghost btn-big auth-app', hidden: true }, icon('android', 22), 'Tải ứng dụng Android');
    offer().then((r) => {
      if (!r || r.offer.mode !== 'install') return;
      el.onclick = () => openInstallGuide(r);
      el.hidden = false;
    });
    return el;
  }

  return { kind, offer, settingsSection, authButton };
}
