// Giai đoạn 18 (giao diện iPad): nút "Giọng nói" trên thanh mục, điều kiện "có nói được không" dùng chung,
// chế độ đang gõ cho iPad dọc, trạng thái trống của mục Tìm kiếm. Chạy bằng một DOM giả tối thiểu (không cần trình duyệt).
import test from 'node:test';
import assert from 'node:assert/strict';
import { typingModeApplies, createTypingMode, TYPING_QUERY, TYPING_MAX_WIDTH, TYPING_RESTORE_MS } from '../../public/assets/js/modules/shell/typingMode.js';

// ---------- DOM giả tối thiểu (đủ cho h(), icon(), avatar()) ----------
class FakeNode {
  constructor() { this.childNodes = []; this.parentNode = null; }
  get firstChild() { return this.childNodes[0] || null; }
  appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.childNodes.push(c); return c; }
  append(...cs) { cs.forEach((c) => this.appendChild(typeof c === 'string' ? new FakeText(c) : c)); }
  removeChild(c) { const i = this.childNodes.indexOf(c); if (i >= 0) this.childNodes.splice(i, 1); c.parentNode = null; return c; }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(v) { this.childNodes = []; if (v) this.appendChild(new FakeText(String(v))); }
}
class FakeText extends FakeNode { constructor(t) { super(); this.text = t; } get textContent() { return this.text; } }
class FakeElement extends FakeNode {
  constructor(tag) { super(); this.tagName = String(tag).toUpperCase(); this.attrs = {}; this.listeners = {}; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); }
  removeAttribute(k) { delete this.attrs[k]; }
  get className() { return this.attrs.class || ''; }
  set className(v) { this.attrs.class = String(v); }
  get classList() { const el = this; return { contains: (c) => el.className.split(/\s+/).indexOf(c) >= 0 }; }
  set title(v) { this.attrs.title = String(v); }
  get title() { return this.attrs.title || ''; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  removeEventListener(t, fn) { this.listeners[t] = (this.listeners[t] || []).filter((f) => f !== fn); }
  click() { (this.listeners.click || []).forEach((fn) => fn({ target: this })); }
  all(pred, out = []) { this.childNodes.forEach((c) => { if (c instanceof FakeElement) { if (pred(c)) out.push(c); c.all(pred, out); } }); return out; }
  byClass(c) { return this.all((e) => e.classList.contains(c)); }
}
globalThis.Node = FakeNode;
globalThis.document = {
  createElement: (t) => new FakeElement(t),
  createElementNS: (ns, t) => new FakeElement(t),
  createTextNode: (t) => new FakeText(t),
};

const { createRail } = await import('../../public/assets/js/modules/shell/rail.js');
const { voiceOpener, micButton } = await import('../../public/assets/js/modules/browser/searchBar.js');
const { emptySearchState } = await import('../../public/assets/js/modules/browser/searchTab.js');
const { VIEWS } = await import('../../public/assets/js/modules/browser/browserPanel.js');

const appearance = { get: () => ({ theme: 'dark' }), onChange: () => () => {}, toggleTheme() {} };
const railWith = (extra = {}) => createRail(Object.assign({ items: VIEWS, onSelect() {}, appearance, user: null, onSettings() {} }, extra));
const order = (rail) => rail.el.byClass('rail-item').map((b) => b.getAttribute('data-id') || b.className.split(' ')[1]);

// ---------- V3: chế độ đang gõ ----------
test('typingModeApplies: khung chia dọc và màn hình <= 1024px thì bật; khung ngang hoặc màn hình rộng thì không', () => {
  assert.equal(TYPING_MAX_WIDTH, 1024);
  assert.equal(TYPING_QUERY, '(max-width: 1024px)');
  assert.equal(TYPING_RESTORE_MS, 150);
  assert.equal(typingModeApplies({ narrow: true, orientation: 'vertical' }), true, 'điện thoại dọc, iPad dọc (820x1180, 1024x1366)');
  assert.equal(typingModeApplies({ narrow: true, orientation: 'horizontal' }), false, 'màn hình xe 1024x600, 800x480');
  assert.equal(typingModeApplies({ narrow: false, orientation: 'vertical' }), false, 'màn hình dọc rộng hơn 1024px');
  assert.equal(typingModeApplies({ narrow: false, orientation: 'horizontal' }), false, 'iPad ngang 1180x820');
  assert.equal(typingModeApplies({ narrow: true, orientation: undefined }), true, 'chưa biết hướng = không phải ngang');
  assert.equal(typingModeApplies({ narrow: 1, orientation: 'vertical' }), false, 'chỉ nhận true thật');
});

function fakeEnv(narrow, orientation, focus = null) {
  const root = new FakeElement('html');
  const doc = { documentElement: root, activeElement: null, listeners: {}, addEventListener(t, fn) { this.listeners[t] = fn; }, removeEventListener(t) { delete this.listeners[t]; } };
  const queries = [];
  const win = { matchMedia: (q) => { queries.push(q); return { matches: narrow }; } };
  const calls = [];
  const state = { focus, orientation };
  const split = { controller: { snapshot: () => Object.assign({}, state), setFocus: (f) => { calls.push(f); state.focus = f; } } };
  const input = new FakeElement('input');
  input.className = 'search-input';
  return { root, doc, win, split, calls, state, input, queries };
}

test('createTypingMode: iPad dọc bấm vào ô -> data-typing + chỉ danh sách; rời ô 150ms thì trả lại; bấm gợi ý không giật', async () => {
  const env = fakeEnv(true, 'vertical');
  const tm = createTypingMode(env.split, { doc: env.doc, win: env.win });
  env.doc.listeners.focusin({ target: new FakeElement('button') });
  assert.equal(env.root.hasAttribute('data-typing'), false, 'tiêu điểm vào chỗ khác ô tìm kiếm: không đổi');
  env.doc.listeners.focusin({ target: env.input });
  assert.equal(env.root.hasAttribute('data-typing'), true);
  assert.deepEqual(env.calls, ['right']);
  assert.equal(env.queries[0], TYPING_QUERY);
  // rời ô rồi quay lại ngay (bấm gợi ý / nút "điền vào ô") -> không trả lại
  env.doc.activeElement = null;
  env.doc.listeners.focusout({ target: env.input });
  env.doc.activeElement = env.input;
  env.doc.listeners.focusin({ target: env.input });
  await new Promise((r) => setTimeout(r, TYPING_RESTORE_MS + 40));
  assert.equal(env.root.hasAttribute('data-typing'), true, 'vẫn đang gõ');
  // bấm Tìm: ô mất tiêu điểm hẳn
  env.doc.activeElement = null;
  env.doc.listeners.focusout({ target: env.input });
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(env.root.hasAttribute('data-typing'), true, 'chưa tới 150ms thì chưa đổi');
  await new Promise((r) => setTimeout(r, TYPING_RESTORE_MS));
  assert.equal(env.root.hasAttribute('data-typing'), false);
  assert.deepEqual(env.calls, ['right', null], 'trả về bố cục cũ');
  tm.destroy();
  assert.equal(env.doc.listeners.focusin, undefined, 'gỡ bộ theo dõi');
});

test('createTypingMode: màn hình xe / iPad ngang (khung ngang) và màn hình rộng không đổi bố cục; đang "chỉ danh sách" sẵn thì để yên', () => {
  for (const [narrow, orientation] of [[true, 'horizontal'], [false, 'vertical'], [false, 'horizontal']]) {
    const env = fakeEnv(narrow, orientation);
    const tm = createTypingMode(env.split, { doc: env.doc, win: env.win });
    env.doc.listeners.focusin({ target: env.input });
    assert.equal(env.root.hasAttribute('data-typing'), false, `${narrow} ${orientation}`);
    assert.deepEqual(env.calls, []);
    tm.destroy();
  }
  const env = fakeEnv(true, 'vertical', 'right');
  const tm = createTypingMode(env.split, { doc: env.doc, win: env.win });
  env.doc.listeners.focusin({ target: env.input });
  assert.equal(env.root.hasAttribute('data-typing'), true);
  assert.deepEqual(env.calls, [], 'đã ở "chỉ danh sách" thì không gọi setFocus');
  tm.destroy();
  assert.equal(env.root.hasAttribute('data-typing'), false, 'destroy gỡ data-typing');
});

// ---------- V1: "có nói được không" dùng chung ----------
test('voiceOpener: không có nhận giọng nói nào thì null; trình duyệt có SpeechRecognition hoặc ứng dụng có voice.listen thì có', () => {
  assert.equal(voiceOpener(null, {}), null);
  assert.equal(voiceOpener({ listen: 'không phải hàm' }, {}), null);
  assert.equal(voiceOpener({}, { SpeechRecognition: null, webkitSpeechRecognition: null }), null);
  assert.equal(typeof voiceOpener(null, { SpeechRecognition: function R() {} }), 'function');
  assert.equal(typeof voiceOpener(null, { webkitSpeechRecognition: function R() {} }), 'function');
  assert.equal(typeof voiceOpener({ listen() {} }, {}), 'function', 'ứng dụng điện thoại không cần Web Speech');
});

test('micButton dùng cùng điều kiện với voiceOpener: không nói được thì không có nút', () => {
  // môi trường Node không có window -> trình duyệt "không có" SpeechRecognition
  assert.equal(micButton(() => {}, null, null), null);
  const b = micButton(() => {}, { listen() {} }, null);
  assert.ok(b);
  assert.equal(b.className, 'search-mic');
  assert.equal(b.getAttribute('aria-label'), 'Tìm bằng giọng nói');
});

// ---------- V1: createRail có / không có onVoice ----------
test('createRail không có onVoice: không có nút "Giọng nói", không có data-mic (menu như cũ)', () => {
  const rail = railWith();
  assert.equal(rail.el.byClass('rail-mic').length, 0);
  assert.equal(rail.el.hasAttribute('data-mic'), false);
  assert.deepEqual(order(rail), ['home', 'search', 'playlists', 'queue', 'rail-theme', 'rail-settings']);
});

test('createRail có onVoice: nút "Giọng nói" ngay sau "Tìm kiếm", vòng tròn mic, nhãn và aria đúng, không nhận aria-current', () => {
  let n = 0;
  const rail = railWith({ onVoice: () => { n++; }, onCast: () => {} });
  assert.equal(rail.el.hasAttribute('data-mic'), true);
  assert.deepEqual(order(rail), ['home', 'search', 'rail-mic', 'playlists', 'queue', 'rail-cast', 'rail-theme', 'rail-settings']);
  const mic = rail.el.byClass('rail-mic')[0];
  assert.equal(mic.tagName, 'BUTTON');
  assert.equal(mic.getAttribute('type'), 'button');
  assert.equal(mic.getAttribute('aria-label'), 'Tìm bằng giọng nói');
  assert.equal(mic.getAttribute('aria-haspopup'), 'dialog');
  assert.equal(mic.textContent, 'Giọng nói');
  const dot = mic.byClass('rail-mic-dot');
  assert.equal(dot.length, 1);
  assert.equal(dot[0].getAttribute('aria-hidden'), 'true');
  assert.equal(dot[0].all((e) => e.tagName === 'SVG').length, 1, 'có biểu tượng');
  mic.click();
  mic.click();
  assert.equal(n, 2, 'mỗi lần bấm gọi onVoice một lần');
  rail.setActive('search');
  assert.equal(mic.hasAttribute('aria-current'), false);
  assert.equal(rail.el.byClass('rail-item').filter((b) => b.getAttribute('aria-current') === 'page').length, 1);
  rail.setActive('queue');
  assert.equal(mic.hasAttribute('aria-current'), false);
});

test('createRail có onVoice và onShare (điện thoại Android): cả hai nút, data-mic và data-share', () => {
  const rail = railWith({ onVoice: () => {}, onShare: () => {} });
  assert.equal(rail.el.hasAttribute('data-mic'), true);
  assert.equal(rail.el.hasAttribute('data-share'), true);
  assert.deepEqual(order(rail), ['home', 'search', 'rail-mic', 'playlists', 'queue', 'rail-share', 'rail-theme', 'rail-settings']);
});

// ---------- V4: trạng thái trống ----------
test('emptySearchState: không nói được thì không nhắc micro, không có nút; nói được thì có nút "Nói để tìm" (điện thoại giữ câu cũ)', () => {
  const none = emptySearchState(null);
  assert.equal(none.action, undefined);
  assert.equal(/micro|nói/i.test(none.text), false, none.text);
  let n = 0;
  const yes = emptySearchState(() => { n++; });
  assert.equal(yes.action.label, 'Nói để tìm');
  assert.equal(yes.action.icon, 'mic');
  assert.ok(yes.action.cls.split(' ').indexOf('only-wide') >= 0, 'ẩn trên điện thoại');
  yes.action.onClick();
  assert.equal(n, 1);
  const wide = yes.text.filter((e) => e.classList.contains('only-wide'))[0];
  const phone = yes.text.filter((e) => e.classList.contains('only-phone'))[0];
  assert.match(wide.textContent, /Nói để tìm/);
  assert.equal(phone.textContent, 'Gõ vào ô tìm kiếm hoặc bấm micro để nói. Các lần tìm gần đây sẽ hiện ở đây để bấm lại.', 'câu cũ của điện thoại');
});
