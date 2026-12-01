import { h } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { recognitionClass, openVoiceDialog } from './voiceSearch.js';

/**
 * Máy này nói để tìm được không: ứng dụng điện thoại có nhận giọng nói (voice = { listen }), hoặc trình duyệt có
 * SpeechRecognition. Được thì trả về hàm open({ onResult, hold }) mở hộp "Tìm bằng giọng nói"; không thì null.
 * Dùng chung cho nút micro cạnh ô tìm kiếm, nút "Giọng nói" trên thanh mục và nút "Nói để tìm" (giai đoạn 18),
 * để các nơi không lệch nhau. onResult(text) trả về Promise của việc tìm thì nhạc phát lại khi tìm xong;
 * hold: tạm dừng nhạc trong lúc nghe (voicePause.js, giai đoạn 17).
 */
export function voiceOpener(voice = null, win = null) {
  const native = voice && typeof voice.listen === 'function' ? voice : null;
  const Recognition = native ? null : recognitionClass(win);
  if (!native && !Recognition) return null;
  const listen = native ? (cb) => native.listen(cb) : null;
  return function open({ onResult, hold = null }) {
    return openVoiceDialog({ Recognition, listen, onResult, hold });
  };
}

/**
 * Nút micro cạnh ô tìm kiếm: chỉ có khi máy nói để tìm được (voiceOpener).
 * onText(text) khi nói xong (trả về Promise của việc tìm thì nhạc phát lại khi tìm xong).
 * hold: tạm dừng nhạc trong lúc nghe (voicePause.js, giai đoạn 17).
 */
export function micButton(onText, voice = null, hold = null) {
  const open = voiceOpener(voice);
  if (!open) return null;
  return h('button', { type: 'button', class: 'search-mic', 'aria-label': 'Tìm bằng giọng nói', title: 'Tìm bằng giọng nói',
    onclick: () => open({ onResult: onText, hold }) }, icon('mic', 26));
}

/** Ô tìm kiếm "giả" ở Trang chủ: bấm vào thì chuyển sang mục Tìm kiếm (nơi có ô nhập thật). */
export function fakeSearchBar({ onOpen, onVoice, voice = null, hold = null }) {
  return h('div', { class: 'searchbar' },
    h('div', { class: 'search-field' },
      h('button', { type: 'button', class: 'search-fake', onclick: () => onOpen(), 'aria-label': 'Mở ô tìm kiếm' }, 'Tìm kiếm'),
      h('button', { type: 'button', class: 'search-go', 'aria-label': 'Tìm kiếm', tabindex: '-1', onclick: () => onOpen() }, icon('search', 26))),
    micButton(onVoice, voice, hold));
}
