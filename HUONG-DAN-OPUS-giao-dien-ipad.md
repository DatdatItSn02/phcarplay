# Hướng dẫn cho Opus — Giai đoạn 18: giao diện iPad (trọng tâm: tìm kiếm, nút mic trong menu)

> Đọc `PROMPT-tiep-tuc-du-an.md` trước: mọi quy tắc làm việc của dự án (kế hoạch → chờ "duyệt" → làm → tự viết kiểm thử →
> báo cáo có số liệu → commit/PR/merge → ghi file vào thư mục của chủ dự án, mục "Đồng bộ Android & iOS", không DELETE,
> không đọc `.env`) vẫn giữ nguyên. File này chỉ nói **làm gì và vì sao** cho riêng giai đoạn 18.
> Chủ dự án đã duyệt nội dung dưới đây thì mới bắt đầu viết mã.

## 1. Bối cảnh và mục tiêu

Chủ dự án dùng PH Car Play trên **iPad** (Safari và ứng dụng iOS — `TARGETED_DEVICE_FAMILY: "1,2"` nên iPad chạy cùng giao
diện web). iPad thường gắn trên xe hoặc cầm một tay, nên người dùng cần **bấm ít, mục tiêu to, không phải với tay ra góc
xa**. Khi lái xe, cách tìm bài chính là **nói**, không phải gõ.

Yêu cầu của chủ dự án, nguyên văn: *"cải thiện UX UI giao diện dành cho màn hình ipad, đặc biệt là phần tìm kiếm. Tôi gợi
ý là đưa nút mic ra menu ấn cho dễ."*

Mục tiêu của giai đoạn: từ **bất kỳ màn hình nào** bấm **một lần** là nói để tìm; ô tìm kiếm rộng hơn; gõ tìm trên iPad dọc
không bị bàn phím che hết kết quả. Giao diện màn hình xe và điện thoại không được xấu đi.

## 2. Hiện trạng (đã đo bằng Chromium ở kích thước iPad, mã tại `ed28446`)

| Màn hình (px) | Bố cục | Khung danh sách | Ô tìm kiếm | Nút mic hiện nay |
|---|---|---|---|---|
| 1180×820 (iPad 10.9" ngang) | menu dọc bên trái 92px, chia ngang | 403px, kiểu `s` | 347px, góc trên phải | 48×52 ở góc trên phải (x=1122, y=10) |
| 1024×768 (iPad 9.7" ngang) | như trên | 344px, kiểu `s` | **288px** | góc trên phải (x=966) |
| 1366×1024 (iPad 12.9" ngang) | như trên | 473px, kiểu `m` | 413px | góc trên phải |
| 820×1180, 768×1024, 744×1133 (dọc) | thanh mục nằm dưới, chia dọc 50/50 | rộng, lưới 2–3 cột | giữa màn hình (y≈570) | cạnh ô, giữa màn hình |
| 1024×1366 (12.9" dọc) | menu dọc bên trái, chia dọc | rộng, lưới 3 cột | giữa màn hình (y≈692) | cạnh ô |

Vấn đề thấy được:

1. **Mic ở góc xa nhất** (trên cùng bên phải khi iPad nằm ngang), chỉ có ở Trang chủ và Tìm kiếm. Đang ở Playlist, Hàng đợi
   hay "Chỉ video" thì phải bấm 2 lần. Trong khi đó menu dọc có một **khoảng trống ~300px** giữa "Hàng đợi" và "Chiếu ĐT".
2. **Ô tìm kiếm chật** khi iPad nằm ngang (288–347px) vì phải chia chỗ cho nút kính lúp và nút mic.
3. **iPad dọc, lúc gõ:** ô tìm kiếm nằm giữa màn hình, trình phát chiếm nửa trên. Bàn phím ảo của iPad che phần dưới, nên
   gợi ý và "tìm gần đây" chỉ còn một dải mỏng. Chế độ "đang gõ" (`createTypingMode` trong `shell.js`: thu trình phát thành
   thanh nhỏ, nhường chỗ cho tìm kiếm) hiện chỉ bật khi màn hình ≤ 599px, tức là chỉ cho điện thoại.
4. Màn hình Tìm kiếm lúc trống chỉ có chữ "bấm micro để nói", không có nút nào để bấm ngay tại đó.

## 3. Việc cần làm (theo thứ tự ưu tiên)

### V1 — Nút "Giọng nói" trong menu (gợi ý của chủ dự án — việc chính)

- Thêm một nút vào thanh điều hướng (`rail.js`), **ngay sau "Tìm kiếm"**: vòng tròn đỏ (`var(--brand)`) có biểu tượng mic
  trắng, nhãn **"Giọng nói"**, `aria-label="Tìm bằng giọng nói"`, `aria-haspopup="dialog"`. Màu đỏ để khớp với micro đỏ
  trong hộp "Đang nghe..." và để dễ thấy; nó là hành động, không phải một mục, nên **không** nhận `aria-current`.
- Bấm → mở đúng hộp "Tìm bằng giọng nói" đang có (`openVoiceDialog`), nói xong → chuyển sang mục Tìm kiếm với kết quả.
  Phải **trả về Promise của việc tìm** (như `browse.show('search', { query })` đang trả) để `voicePause` phát nhạc lại khi
  tìm xong. Nếu đang "Chỉ video" (`focus === 'left'`) thì hiện lại danh sách trước, giống hàm `select()` trong `shell.js`.
- Chỉ hiện khi máy nói được: cùng điều kiện với `micButton` trong `searchBar.js` (ứng dụng có `voice.listen`, hoặc trình
  duyệt có `SpeechRecognition`). Nên tách phần "mở hộp nghe, hoặc null nếu không hỗ trợ" trong `searchBar.js` thành một hàm
  dùng chung cho cả `micButton` và nút mới, để hai nơi không lệch nhau.
- `createRail` nhận thêm tùy chọn (ví dụ `onVoice`); không có thì không dựng nút. Đặt `data-mic` trên `.rail` khi có nút.
- **Điện thoại (rộng < 600px): không hiện nút này.** Thanh dưới của điện thoại đã có 6 nút (~65px mỗi nút ở 390px), thêm
  nút thứ 7 thì nhãn bị cắt. Điện thoại giữ nguyên mic cạnh ô tìm kiếm.
- **Màn hình thấp (cao ≤ 520px, ví dụ đầu xe 800×480):** menu không đủ chỗ cho 8 nút. Khi có nút mic thì ẩn nút Sáng/Tối
  ở chiều cao này (vẫn đổi được trong Cài đặt > Giao diện — cùng cách đã làm với nút "Chia sẻ" trên điện thoại). Menu
  **không được phải cuộn** mới thấy "Cài đặt".

Bản phác CSS đã thử (chèn tạm vào trang, đo thấy vừa: 800×480 nút cuối kết thúc ở y=472, không cuộn; 1024×600 ở y=592;
1180×820 nút mic nằm ở x=6, y=212, 80×76). Dùng làm điểm xuất phát, không bắt buộc giữ nguyên:

```css
.rail-mic { min-height: 4.75rem; }
.rail-mic .rail-mic-dot { width: 2.75rem; height: 2.75rem; border-radius: 50%; display: grid; place-items: center; background: var(--brand); color: #fff; }
@media (max-height: 640px) { .rail-mic { min-height: 3.75rem; } .rail-mic .rail-mic-dot { width: 2.25rem; height: 2.25rem; } }
@media (max-height: 520px) { .rail-mic { min-height: 3.5rem; } .rail-mic .rail-mic-dot { width: 2rem; height: 2rem; } .rail[data-mic] .rail-theme { display: none; } }
/* thanh mục nằm dưới (iPad dọc) */
@media (max-width: 40rem), (orientation: portrait) and (max-width: 60rem) { .rail-mic { min-height: 3.5rem; } .rail-mic .rail-mic-dot { width: 2.25rem; height: 2.25rem; margin-top: -.25rem; } }
```

### V2 — Ô tìm kiếm rộng hơn khi khung hẹp

Khi menu **đang hiện** nút mic (tức rộng ≥ 600px) và khung danh sách hẹp (`.browse[data-w="s"]` hoặc `"xs"`), ẩn nút mic
cạnh ô tìm kiếm ở cả Trang chủ và Tìm kiếm. Đo thử: 1180×820 ô rộng 347 → 403px; 1024×768: 288 → 344px.
Khung rộng (`m`, `l`) thì giữ mic cạnh ô — đủ chỗ, và người quen YouTube tìm nó ở đó.
Lưu ý: quy tắc ẩn phải gắn với việc nút trong menu thật sự hiển thị; trên điện thoại (không có nút trong menu) mic cạnh ô
phải còn nguyên.

### V3 — iPad dọc: lúc gõ thì nhường chỗ cho tìm kiếm

- Mở rộng điều kiện của `createTypingMode`: bật khi khung chia đang **dọc** (không phải `horizontal`) và màn hình rộng
  **≤ 1024px** (hiện là ≤ 599px). iPad nằm ngang không đổi gì: ô tìm kiếm đã ở trên cùng, bàn phím không che nó.
  Tách điều kiện thành một hàm thuần để kiểm thử đơn vị được.
- Hằng `PHONE_QUERY` còn được `playerPanel.js` dùng cho bố cục trình phát gọn của điện thoại (`data-phone`) — **đừng** đổi
  hằng đó; dùng điều kiện riêng cho chế độ gõ.
- CSS `html[data-typing] .rail { display: none; }` chỉ đúng khi thanh mục nằm **dưới**. Ở 1024×1366 menu nằm bên trái;
  ẩn nó làm cả màn hình giật ngang 92px. Giới hạn quy tắc ẩn này vào đúng media query của thanh dưới.
- Giữ hành vi sẵn có: bấm Tìm (ô mất tiêu điểm) thì trả bố cục về như trước sau 150ms; bấm vào gợi ý không làm giật.

### V4 — Màn hình Tìm kiếm lúc trống

Khi chưa có "tìm gần đây" và máy nói được: thêm nút lớn **"Nói để tìm"** (biểu tượng mic) vào trạng thái trống
(`emptyState` đã nhận `action`). Sửa câu hướng dẫn cho khớp với vị trí mic mới (không còn nói "bấm micro" chung chung khi
mic cạnh ô đã bị ẩn). Máy không nói được thì giữ như cũ, câu chữ không nhắc tới micro.

## 4. Những thứ không được làm hỏng

- **Màn hình xe** 800×480, 1024×600, 1280×720 và ứng dụng Android trên đầu xe: menu vẫn đủ nút, không cuộn, không cắt nhãn.
  Thử thêm 800×440 (WebView của đầu xe có thể thấp hơn 480 vì thanh trạng thái).
- **Điện thoại** (< 600px): không đổi gì nhìn thấy được, kể cả nút "Chia sẻ" của giai đoạn 17.
- **Dừng nhạc lúc nghe / phát lại khi tìm xong** (`voicePause.js`) phải chạy y như với mic cũ, kể cả khi bấm từ menu.
- **Đang chiếu điện thoại** (`data-cast="side"`: menu thu còn 4.5rem; `data-cast-full`: ẩn cả ứng dụng): nút mới không tràn.
- Chế độ **Chữ lớn**, menu bên phải (`data-rail="right"`), giao diện sáng: nhìn vẫn đúng.
- Quy ước mã: ES module thuần, không `?.` / `??`, luôn `catch (e)`, dựng DOM bằng `h()`.
- Các bộ kiểm thử đang trỏ vào `.search-mic` sẽ bị ảnh hưởng bởi V2 (ở 1024×600 khung là `s` nên mic cạnh ô bị ẩn):
  `e2e19.mjs` dòng ~253 và ~330, `e2e14.mjs` dòng ~208–314. `e2e15.mjs` mục B6 ("bấm ô tìm kiếm không đổi bố cục") cần xem
  lại với V3. Sửa kiểm thử cho đúng hành vi mới, **không** nới lỏng kiểm thử để cho qua.

## 5. Kiểm thử phải viết

- **JS đơn vị:** hàm điều kiện chế độ gõ (V3); hàm "có nói được không / mở hộp nghe" dùng chung (V1); `createRail` có và
  không có `onVoice`.
- **Giao diện (`e2e21.mjs`, PHP thật + Chromium, `SpeechRecognition` giả như e2e19):** ở 1180×820, 1024×768, 820×1180,
  1024×1366, 1024×600, 800×480, 800×440, 390×844:
  - nút "Giọng nói" có/không đúng theo mục 3; kích thước vùng chạm ≥ 48×48; menu không cuộn; không nhãn nào bị cắt;
  - bấm từ Trang chủ, Playlist, Hàng đợi và từ "Chỉ video" → hộp nghe mở → nói → sang Tìm kiếm có kết quả;
  - nhạc đang phát thì dừng lúc nghe và phát lại đúng bài, đúng chỗ khi tìm xong; đóng hộp thì phát lại ngay;
  - trình duyệt không có nhận giọng nói → không có nút trong menu, menu như cũ;
  - V2: bề rộng ô tìm kiếm tăng ở khung `s`; điện thoại vẫn còn mic cạnh ô;
  - V3: 820×1180 bấm vào ô tìm kiếm → trình phát thành thanh nhỏ, ô tìm kiếm lên trên; bấm Tìm → trở lại; 1180×820 và
    1024×600 bấm vào ô → không đổi bố cục; 1024×1366 → menu trái không biến mất;
  - V4: trạng thái trống có nút "Nói để tìm" và bấm được.
- Chạy lại **toàn bộ** PHP, JS và 20 bộ e2e cũ; báo số đạt/tổng.
- **Không thử được trong Chromium — phải ghi rõ trong báo cáo để chủ dự án thử trên iPad thật:** bàn phím ảo thật của iPad
  (cao bao nhiêu, có đẩy trang không), mic và quyền micro trong Safari iPad và trong ứng dụng iOS, việc ô tìm kiếm có tự
  bật bàn phím khi bấm mục "Tìm kiếm" trong menu hay không.

## 6. Thế nào là xong

1. Ở mọi mục và mọi kích thước iPad, **một lần bấm** vào nút "Giọng nói" trong menu là mở hộp nghe.
2. iPad nằm ngang: ô tìm kiếm rộng thêm khoảng 56px so với hiện nay.
3. iPad dọc: lúc gõ, phần gợi ý/kết quả cao gần hết màn hình thay vì nửa màn hình.
4. Màn hình xe và điện thoại: ảnh chụp trước/sau không khác, trừ nút mic mới trên màn hình xe.
5. Toàn bộ kiểm thử cũ và mới đều đạt; báo cáo nêu rõ phần chưa thử được trên máy thật.

## 7. Ngoài phạm vi đợt này (đã ghi nhận, chỉ làm khi chủ dự án yêu cầu)

- iPad nằm ngang: khung danh sách hẹp (344–403px) trong khi dưới trình phát còn trống ~160px. Muốn sửa phải đổi tỉ lệ chia
  mặc định theo loại màn hình, mà tỉ lệ này đang là cài đặt lưu theo tài khoản và dùng chung giữa các thiết bị.
- iPad dọc: video có hai dải đen hai bên vì khung trình phát bị giới hạn chiều cao.
- Phần nội dung bị bàn phím ảo che ở cuối danh sách (cần `visualViewport`, chỉ thử được trên máy thật).

## 8. Đồng bộ Android & iOS

- Chỉ đổi website. Ứng dụng Android 1.2.0 và ứng dụng iOS nhận giao diện mới ngay, không cần build lại.
- Trong ứng dụng, nút mới dùng nhận giọng nói của máy qua `nativeApp` như mic cũ; trên đầu xe Android nút này cũng xuất
  hiện trong menu (đây là thay đổi có chủ ý, có lợi cho người lái).
