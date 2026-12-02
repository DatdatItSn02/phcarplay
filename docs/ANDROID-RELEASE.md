# Phát hành ứng dụng Android (nút "Tải ứng dụng Android") — giai đoạn 19

Website có nút **"Tải ứng dụng Android"** (trang đăng nhập và Cài đặt). Nút này tải tệp `PHCarPlay.apk` từ mục **Releases**
của repo GitHub, qua link cố định luôn trỏ tới bản mới nhất:

    https://github.com/DatdatItSn02/phcarplay/releases/latest/download/PHCarPlay.apk

Tệp APK do GitHub Actions build và đăng (`.github/workflows/android-release.yml`), **ký bằng khóa riêng của bạn**. Khi chưa có
bản nào được phát hành, website không hiện nút (để không ai bấm vào link hỏng).

> Vì sao phải có khóa riêng: bản thử (debug) ký bằng khóa công khai, mật khẩu `android`, ai đọc repo cũng có. Nếu phát link
> công khai với khóa đó, người khác có thể làm một ứng dụng giả cùng khóa và **cài đè** lên ứng dụng thật trên máy người dùng
> mà Android không báo gì. Với khóa riêng, chỉ người giữ khóa mới phát hành được bản cập nhật.

## 1. Tạo khóa ký (làm MỘT lần, trên máy tính Windows của bạn)

Cần chương trình `keytool` (có sẵn khi đã cài Android Studio). Mở **PowerShell** và chạy:

```powershell
& "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -v `
  -keystore "$HOME\phcarplay-release.jks" -alias phcarplay `
  -keyalg RSA -keysize 2048 -validity 10000
```

- Máy hỏi mật khẩu: tự đặt một mật khẩu mạnh (ít nhất 12 ký tự) và **ghi lại**. Gõ lại lần nữa để xác nhận.
- Máy hỏi họ tên, tổ chức, thành phố...: điền tùy ý (ví dụ tên bạn), cuối cùng gõ `yes`.
- Kết quả: tệp `phcarplay-release.jks` trong thư mục người dùng (`C:\Users\<tên bạn>\`).

Không thấy `keytool.exe` ở đường dẫn trên: tìm trong thư mục cài Android Studio (`...\jbr\bin\keytool.exe`), hoặc cài
Java 17 rồi gõ thẳng `keytool`.

**Cất giữ cẩn thận:** chép tệp `.jks` và mật khẩu vào nơi an toàn (USB, trình quản lý mật khẩu).
**Mất tệp hoặc quên mật khẩu thì không bao giờ phát hành được bản cập nhật cho ứng dụng này nữa** — người dùng sẽ phải gỡ
và cài lại. Không đưa tệp `.jks` vào thư mục dự án, không gửi lên GitHub, không dán vào cuộc trò chuyện với Claude.

## 2. Đưa khóa lên GitHub (secret, chỉ GitHub Actions đọc được)

1. Chép nội dung tệp khóa (dạng chữ base64) vào bộ nhớ tạm — trong PowerShell:

   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\phcarplay-release.jks")) | Set-Clipboard
   ```

2. Mở https://github.com/DatdatItSn02/phcarplay/settings/secrets/actions → **New repository secret**, tạo 3 secret:

   | Name | Secret |
   |---|---|
   | `ANDROID_KEYSTORE_BASE64` | dán (Ctrl+V) nội dung vừa chép ở bước 1 |
   | `ANDROID_KEYSTORE_PASSWORD` | mật khẩu bạn đặt khi tạo khóa |
   | `ANDROID_KEY_ALIAS` | `phcarplay` |

   (Không cần `ANDROID_KEY_PASSWORD`: khóa tạo theo cách trên dùng chung mật khẩu.)

## 3. Phát hành

1. Mở https://github.com/DatdatItSn02/phcarplay/actions → bên trái chọn **"Phát hành ứng dụng Android"** → **Run workflow** →
   **Run workflow**.
2. Chờ khoảng 3–5 phút cho dấu tích xanh. Bản mới xuất hiện ở mục **Releases** của repo.
3. Website tự thấy bản mới trong vòng tối đa 30 phút (bộ nhớ đệm), rồi hiện nút "Tải ứng dụng Android".

Lần sau muốn phát hành bản mới: tăng `versionName` và `versionCode` trong `mobile/config/app.json` rồi đẩy lên `main` — quy
trình tự chạy. Cùng một `versionName` chỉ phát hành một lần (chạy lại thì bỏ qua).

Báo lỗi đỏ **"Chưa có khóa ký riêng"**: thiếu secret ở bước 2 (kiểm tra đúng tên, không thừa dấu cách). Quy trình cố ý dừng
lại thay vì phát hành bằng khóa thử.

## 4. Máy đang cài bản cũ (1.2.0 trở về trước)

Các bản đó ký bằng khóa thử, nên **không cài đè** được bản 1.2.1 ký khóa riêng. Trong ứng dụng cũ, Cài đặt sẽ báo
"Có bản mới 1.2.1" kèm hướng dẫn: gỡ ứng dụng cũ → tải → cài. Playlist của tài khoản vẫn còn (lưu trên máy chủ); playlist
khi "Dùng thử" (chỉ lưu trên máy) sẽ mất. Việc này chỉ xảy ra một lần; từ 1.2.1 trở đi cập nhật cài đè bình thường.

## Cài đặt trên máy chủ (không bắt buộc)

- `APP_ANDROID_REPO` (trong `.env`): repo chứa Releases, mặc định `DatdatItSn02/phcarplay`. Để trống thì ẩn hẳn nút tải.
- Website hỏi GitHub tối đa 30 phút một lần (lỗi thì 5 phút), qua `GET /api/app/latest`; GitHub không trả lời được thì nút
  tạm ẩn, không có gì khác bị ảnh hưởng.
