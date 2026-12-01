// Chế độ "đang gõ tìm kiếm" (giai đoạn 14, mở rộng ở giai đoạn 18).
// Khung chia đang DỌC (trình phát trên, danh sách dưới) và màn hình không quá rộng: bấm vào ô tìm kiếm thì bàn phím ảo
// che phần dưới, nên tạm chuyển sang "chỉ danh sách" + thanh phát nhỏ ở trên cùng; thanh mục dưới cùng (nếu có) ẩn đi.
// Rời ô (bấm Tìm, đóng bàn phím) thì trở lại như cũ.
// Giai đoạn 14 chỉ bật cho điện thoại (<= 599px). Giai đoạn 18 bật cả iPad dọc (<= 1024px). Màn hình nằm ngang (khung
// chia ngang) không đổi: ô tìm kiếm đã ở trên cùng, bàn phím không che nó.
// Không dùng PHONE_QUERY của playerPanel.js: hằng đó quyết định bố cục trình phát gọn của điện thoại (data-phone).

export const TYPING_MAX_WIDTH = 1024;
export const TYPING_QUERY = `(max-width: ${TYPING_MAX_WIDTH}px)`;
export const TYPING_RESTORE_MS = 150;

/** Có bật chế độ đang gõ không: narrow = màn hình rộng <= 1024px (khớp TYPING_QUERY), orientation = hướng khung chia. */
export function typingModeApplies({ narrow, orientation }) {
  return narrow === true && orientation !== 'horizontal';
}

/**
 * split: khung chia (split.controller: snapshot().orientation/focus, setFocus).
 * Trả về { destroy }. Gắn html[data-typing] khi đang gõ (app.css dùng để ẩn thanh mục dưới, đưa thanh nhỏ lên trên).
 */
export function createTypingMode(split, { doc = document, win = window } = {}) {
  const root = doc.documentElement;
  let active = false;
  let prevFocus = null;
  let timer = 0;
  const isSearch = (el) => Boolean(el && el.classList && el.classList.contains('search-input'));
  const applies = () => typingModeApplies({
    narrow: Boolean(win.matchMedia && win.matchMedia(TYPING_QUERY).matches),
    orientation: split.controller.snapshot().orientation,
  });
  function enter() {
    clearTimeout(timer);
    if (active || !applies()) return;
    active = true;
    prevFocus = split.controller.snapshot().focus || null;
    root.setAttribute('data-typing', '');
    if (prevFocus !== 'right') split.controller.setFocus('right');
  }
  function leave() {
    if (!active) return;
    active = false;
    root.removeAttribute('data-typing');
    if (split.controller.snapshot().focus === 'right' && prevFocus !== 'right') split.controller.setFocus(prevFocus);
  }
  const onIn = (e) => { if (isSearch(e.target)) enter(); };
  // Chờ một chút: bấm vào gợi ý cũng làm ô tìm kiếm mất tiêu điểm, đừng để giao diện nhảy trước khi bấm xong.
  const onOut = (e) => {
    if (!isSearch(e.target)) return;
    clearTimeout(timer);
    timer = setTimeout(() => { if (!isSearch(doc.activeElement)) leave(); }, TYPING_RESTORE_MS);
  };
  doc.addEventListener('focusin', onIn);
  doc.addEventListener('focusout', onOut);
  return {
    isActive: () => active,
    destroy() {
      clearTimeout(timer);
      doc.removeEventListener('focusin', onIn);
      doc.removeEventListener('focusout', onOut);
      root.removeAttribute('data-typing');
    },
  };
}
