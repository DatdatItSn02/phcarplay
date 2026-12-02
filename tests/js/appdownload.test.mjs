// Giai đoạn 19: nút "Tải ứng dụng Android" - nhận biết máy, nên hiện gì, dung lượng, mã QR.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deviceKind, downloadOffer, formatSize, KEY_CHANGE_VERSION } from '../../public/assets/js/modules/app/appDownload.js';
import qrcode from '../../public/assets/js/lib/qrcode.js';

const UA = {
  androidChrome: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
  carUnit: 'Mozilla/5.0 (Linux; Android 10; TS10 Build/QP1A) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/101.0 Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  ipadOs: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
};
const LATEST = { enabled: true, url: 'https://github.com/DatdatItSn02/phcarplay/releases/latest/download/PHCarPlay.apk', version: '1.2.1', size: 2100000 };

test('deviceKind: ứng dụng, Android, iPhone/iPad (kể cả iPadOS báo là Mac), máy tính', () => {
  assert.equal(deviceKind({ ua: UA.androidChrome }), 'android');
  assert.equal(deviceKind({ ua: UA.carUnit }), 'android');
  assert.equal(deviceKind({ ua: UA.iphone }), 'ios');
  assert.equal(deviceKind({ ua: UA.ipadOs, maxTouchPoints: 5 }), 'ios');
  assert.equal(deviceKind({ ua: UA.ipadOs, maxTouchPoints: 1 }), 'ios');
  assert.equal(deviceKind({ ua: UA.ipadOs, maxTouchPoints: 0 }), 'desktop');   // Mac thật
  assert.equal(deviceKind({ ua: UA.windows }), 'desktop');
  assert.equal(deviceKind({ ua: UA.carUnit, appInfo: { platform: 'android', version: '1.2.0' } }), 'app-android');
  assert.equal(deviceKind({ ua: UA.iphone, appInfo: { platform: 'ios', version: '1.2.0' } }), 'app-ios');
  assert.equal(deviceKind({}), 'desktop');
});

test('downloadOffer: Android tải, máy tính QR, iPhone/iPad không có gì', () => {
  assert.deepEqual(downloadOffer({ kind: 'android', latest: LATEST }), { mode: 'install' });
  assert.deepEqual(downloadOffer({ kind: 'desktop', latest: LATEST }), { mode: 'qr' });
  assert.equal(downloadOffer({ kind: 'ios', latest: LATEST }), null);
  assert.equal(downloadOffer({ kind: 'app-ios', appVersion: '1.0.0', latest: LATEST }), null);
});

test('downloadOffer: ứng dụng cũ thì "Cập nhật"; bản trước khóa riêng phải gỡ ra cài lại', () => {
  assert.deepEqual(downloadOffer({ kind: 'app-android', appVersion: '1.2.0', latest: LATEST }), { mode: 'update', from: '1.2.0', reinstall: true });
  assert.deepEqual(downloadOffer({ kind: 'app-android', appVersion: '1.0.0', latest: LATEST }), { mode: 'update', from: '1.0.0', reinstall: true });
  assert.deepEqual(downloadOffer({ kind: 'app-android', appVersion: KEY_CHANGE_VERSION, latest: { ...LATEST, version: '1.3.0' } }), { mode: 'update', from: '1.2.1', reinstall: false });
  assert.equal(downloadOffer({ kind: 'app-android', appVersion: '1.2.1', latest: LATEST }), null);   // đang dùng bản mới nhất
  assert.equal(downloadOffer({ kind: 'app-android', appVersion: '1.10.0', latest: { ...LATEST, version: '1.9.0' } }), null);   // so theo số, không theo chữ
  assert.equal(downloadOffer({ kind: 'app-android', appVersion: '', latest: LATEST }), null);
});

test('downloadOffer: chưa phát hành / GitHub lỗi / tắt / link lạ thì không hiện gì', () => {
  for (const latest of [null, undefined, { ...LATEST, version: null }, { ...LATEST, enabled: false }, { ...LATEST, url: '' },
    { ...LATEST, url: 'https://evil.test/PHCarPlay.apk' }, { ...LATEST, url: 'javascript:alert(1)' }, { ...LATEST, url: 'http://github.com/x' }]) {
    for (const kind of ['android', 'desktop', 'app-android']) {
      assert.equal(downloadOffer({ kind, appVersion: '1.0.0', latest }), null, `${kind} ${JSON.stringify(latest)}`);
    }
  }
});

test('formatSize: KB/MB kiểu Việt, giá trị hỏng thì rỗng', () => {
  assert.equal(formatSize(2100000), '2,0 MB');
  assert.equal(formatSize(1993858), '1,9 MB');
  assert.equal(formatSize(52000), '51 KB');
  assert.equal(formatSize(10), '1 KB');
  for (const bad of [0, -1, null, undefined, 'abc', NaN]) assert.equal(formatSize(bad), '');
});

test('mã QR: thư viện (ES module) mã hóa được link tải', () => {
  const qr = qrcode(0, 'M');
  qr.addData(LATEST.url);
  qr.make();
  const n = qr.getModuleCount();
  assert.ok(n >= 21 && n <= 57, `kích thước ${n}`);
  // ba ô định vị ở ba góc luôn tối
  assert.equal(qr.isDark(0, 0), true);
  assert.equal(qr.isDark(0, n - 1), true);
  assert.equal(qr.isDark(n - 1, 0), true);
});
