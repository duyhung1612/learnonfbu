# Hướng dẫn cài đặt tự động tạo tài khoản từ Google Form — Learn on FBU

Khi sinh viên điền Google Form đăng ký, dữ liệu tự động chạy vào Google Sheet và gọi thẳng lên hệ thống Learn on FBU để:
- Tạo tài khoản sinh viên với **Tên đăng nhập = MSSV** (tài khoản kích hoạt sẵn, lần đầu đăng nhập sẽ đổi mật khẩu).
- Tự động xếp vào đúng lớp miễn phí đã chọn: `Tiếng Anh 1` → **TA1**, `Tiếng Anh 2` → **TA2**, `Tiếng Anh 3` → **TA3**, `Tiếng Anh chuyên ngành 1` → **CN01**, `Tiếng Anh chuyên ngành 2` → **CN02**, `Tiếng Anh chuyên ngành CNTT` → **CN-CNTT1**, `Tin học 1` → **TIN1**, `Tin học 2` → **TIN2** (chọn nhiều lớp ngăn cách bằng dấu phẩy `,` cũng tự xếp đủ). Lưu ý: các lớp có thu phí (không thuộc danh sách lớp miễn phí) **không** tự duyệt qua Google Form chung này.
- Tự động gửi **mật khẩu tạm** qua Gmail cho sinh viên.
- Ghi kết quả ngay vào cột **`Trạng thái tạo tài khoản`** trên Google Sheet (`Đã tạo`, `Đã tồn tại`, hoặc `Lỗi: ...`).

---

## Bước 1 — Tạo khóa bí mật và cài trên Vercel

1. Tự tạo một chuỗi khóa bí mật ngẫu nhiên dài ít nhất 32 ký tự (ví dụ ghép chữ + số không dấu, không khoảng trắng, hoặc chạy lệnh tạo chuỗi ngẫu nhiên). Ví dụ minh họa: `fbu_gform_98a7c4e2d1b6f305a8e9c1d4b7a2f6e0`.
2. Đăng nhập **Vercel** → chọn dự án **learnonfbu** → vào **Settings → Environment Variables**.
3. Thêm biến mới:
   - **Key:** `GOOGLE_FORM_WEBHOOK_SECRET`
   - **Value:** dán chuỗi khóa bí mật vừa tạo.
   - **Environment:** tích chọn cả **Production** và **Preview** → bấm **Save**.
4. Kiểm tra luôn trong **Environment Variables** xem đã có sẵn `GMAIL_USER` và `GMAIL_APP_PASSWORD` (hoặc `RESEND_API_KEY`) chưa — hệ thống cần cấu hình này để gửi mật khẩu tạm về Gmail sinh viên.
5. Vào tab **Deployments** trên Vercel → bấm dấu `...` ở bản mới nhất → chọn **Redeploy** để máy chủ nhận biến môi trường mới.

---

## Bước 2 — Dán Google Apps Script vào Google Sheet câu trả lời Form

1. Mở **Google Form** đăng ký → chuyển sang tab **Câu trả lời (Responses)** → bấm biểu tượng **Xem trong Trang tính (View in Sheets)** để mở đúng Google Sheet nhận dữ liệu Form.
   - Kiểm tra dòng 1 (tiêu đề cột) có các cột tương ứng: **Họ tên**, **MSSV**, **Gmail** (hoặc **Email**), **Ngành học**, **Lớp tiếng Anh muốn chọn** (tên câu hỏi có thể hơi khác nhẹ như `Họ và tên`, `Mã sinh viên`, `Địa chỉ Gmail`, script đều tự nhận diện).
2. Trên thanh menu Google Sheet, chọn **Tiện ích mở rộng (Extensions) → Apps Script**.
3. Xóa code mẫu `function myFunction() {}` đang có sẵn, sau đó mở file [`scripts/google-form-auto-register.gs`](../scripts/google-form-auto-register.gs) trong dự án, copy toàn bộ và dán vào trình soạn thảo Apps Script.
4. Bấm biểu tượng **Lưu (Save)** (hoặc `Ctrl + S`), đặt tên dự án Apps Script là `LearnOnFBU Auto Register`.

---

## Bước 3 — Nhập khóa bí mật & địa chỉ API vào Apps Script

1. Trong trang **Apps Script**, nhìn thanh menu bên trái → bấm biểu tượng bánh răng **Cài đặt dự án (Project Settings)**.
2. Kéo xuống mục **Thuộc tính tập lệnh (Script Properties)** → bấm **Add script property**:
   - Thuộc tính 1:
     - **Property:** `API_URL`
     - **Value:** `https://learnonfbu.vercel.app/api/webhooks/google-form-register` *(nếu dùng tên miền riêng thì thay đúng tên miền web của bạn)*.
   - Thuộc tính 2:
     - **Property:** `WEBHOOK_SECRET`
     - **Value:** dán **đúng y hệt** giá trị của `GOOGLE_FORM_WEBHOOK_SECRET` đã đặt trên Vercel ở Bước 1.
3. Bấm **Save script properties**.
4. Quay lại Google Sheet, bấm tải lại trang (`F5`). Sau vài giây sẽ thấy menu mới tên **`Learn on FBU`** xuất hiện trên thanh menu của Sheet.
5. Bấm **Learn on FBU → Kiểm tra cấu hình kết nối**:
   - Lần đầu bấm, Google sẽ hiện hộp thoại yêu cầu cấp quyền → chọn **Tiếp tục (Continue)** → chọn tài khoản Google chủ Sheet → bấm **Nâng cao (Advanced)** → **Đi tới LearnOnFBU Auto Register (không an toàn)** → **Cho phép (Allow)**.
   - Kiểm tra hộp thoại hiện lên xác nhận `WEBHOOK_SECRET: Đã cấu hình` và các cột Họ tên, MSSV, Gmail, Lớp tiếng Anh đều đã nhận diện đúng.

---

## Bước 4 — Cài Trigger tự động khi có câu trả lời Form mới

1. Quay lại tab **Apps Script**, ở thanh menu bên trái bấm biểu tượng chiếc đồng hồ **Trình kích hoạt (Triggers)**.
2. Bấm nút xanh **+ Thêm trình kích hoạt (Add Trigger)** ở góc dưới bên phải, chọn đúng các mục sau:
   - **Chọn hàm cần chạy (Choose which function to run):** `onFormSubmit`
   - **Chọn nguồn sự kiện (Select event source):** `Từ bảng tính (From spreadsheet)`
   - **Chọn loại sự kiện (Select event type):** `Khi gửi biểu mẫu (On form submit)`
   - **Cài đặt thông báo lỗi (Failure notification settings):** `Thông báo cho tôi ngay lập tức (Notify me immediately)`
3. Bấm **Lưu (Save)**.

Từ lúc này, mỗi khi có sinh viên mới gửi Google Form, hệ thống sẽ tự chạy trong vài giây, tạo tài khoản, xếp lớp, gửi Gmail mật khẩu tạm và điền chữ **`Đã tạo`** vào cột **`Trạng thái tạo tài khoản`** trên Sheet.

### Bước 4b — Bật hàng đợi tự thử lại khi web tạm dừng (HTTP 402 / lỗi 5xx / mất mạng)

1. Sau khi dán phiên bản mới của [`scripts/google-form-auto-register.gs`](../scripts/google-form-auto-register.gs) vào Apps Script và lưu lại, tải lại Google Sheet (`F5`).
2. Trên thanh menu bấm **Learn on FBU → Bật tự động thử lại hàng đợi (mỗi 15 phút)**.
   - Khi máy chủ trả `HTTP 402`, `429`, `500/502/503/504` hoặc mất kết nối tạm thời, script sẽ ghi **`Chờ thử lại (HTTP 402)`** (hoặc mã lỗi tương ứng) thay vì bỏ quên ở **`Lỗi:`**.
   - Cứ 15 phút, trigger Google kiểm tra cột trạng thái: nếu **không** có dòng chờ thì tự thoát ngay (không gọi Vercel, không tốn CPU); nếu có dòng chờ thì tự gộp trùng `MSSV + Gmail`, gọi lại theo thứ tự cũ nhất trước, không tạo trùng tài khoản và không gửi trùng Gmail.
   - Khi cần xử lý ngay các dòng cũ từng ghi **`Lỗi: Lỗi HTTP 402`** kèm thư xin lỗi sự cố tạm dừng web, bấm **Learn on FBU → Xử lý lại dòng lỗi HTTP 402 (gửi thư xin lỗi)**.

---

## Bước 5 — Chạy bù các dòng cũ chưa tạo (nếu trước đó đã có người điền Form)

1. Mở Google Sheet câu trả lời Form.
2. Trên thanh menu bấm **Learn on FBU → Chạy bù các dòng cũ chưa tạo**.
3. Script sẽ tự động:
   - Bỏ qua các dòng đã ghi **`Đã tạo`** hoặc **`Đã tồn tại`**.
   - Gửi các dòng chưa xử lý hoặc các dòng từng bị **`Lỗi: ...`** lên API để tạo tài khoản.
   - Cuối cùng hiện bảng tổng kết số dòng Đã tạo / Đã tồn tại / Lỗi / Bỏ qua.
   - Nếu danh sách cũ quá dài (hàng trăm dòng) và chạy gần tới giới hạn 4.5 phút của Google, script sẽ báo tạm dừng an toàn — chỉ cần bấm chạy bù thêm lần nữa để xử lý nốt các dòng còn lại.

---

## Bước 6 — Điền thử để kiểm tra đủ 3 trường hợp

Mở link Google Form và điền thử lần lượt 3 lượt (khuyên dùng MSSV test riêng như `TESTGF01`, rồi xóa hoặc khóa sau khi test xong):

1. **Trường hợp 1 — Dữ liệu hợp lệ (chọn 1 lớp hoặc nhiều lớp như `Tiếng Anh 1, Tiếng Anh chuyên ngành CNTT`):**
   - Kết quả mong đợi: cột `Trạng thái tạo tài khoản` trên Sheet hiện **`Đã tạo`**; sinh viên nhận được Gmail chứa tên đăng nhập `TESTGF01` và mật khẩu tạm; đăng nhập thử vào web thấy vào được đúng các lớp đã chọn.
2. **Trường hợp 2 — Gửi trùng MSSV `TESTGF01`:**
   - Kết quả mong đợi: cột `Trạng thái tạo tài khoản` hiện **`Đã tồn tại`**, hệ thống **không tạo lại** tài khoản và không gửi nhầm mật khẩu mới.
3. **Trường hợp 3 — Sai định dạng Gmail (ví dụ `abc@khonghople`) hoặc lớp không khớp (ví dụ `Lớp XYZ`):**
   - Kết quả mong đợi: cột `Trạng thái tạo tài khoản` hiện **`Lỗi: ...`** kèm lý do cụ thể bằng tiếng Việt để quản trị biết và sửa rồi bấm **Learn on FBU → Chạy lại dòng đang chọn**.

---

## Xử lý nhanh nếu gặp lỗi

| Thông báo ở cột Trạng thái | Nguyên nhân | Cách khắc phục |
|---|---|---|
| `Lỗi: Sai khóa bí mật` | `WEBHOOK_SECRET` trong Apps Script khác `GOOGLE_FORM_WEBHOOK_SECRET` trên Vercel | Dán lại cho giống nhau hoàn toàn (không dư dấu cách) |
| `Lỗi: Chưa cấu hình khóa bí mật trên máy chủ` | Chưa thêm `GOOGLE_FORM_WEBHOOK_SECRET` trên Vercel hoặc chưa Redeploy | Thêm biến ở Bước 1 và bấm **Redeploy** |
| `Đã tạo (chưa gửi được Gmail: ...)` | Tài khoản đã tạo và xếp lớp xong nhưng biến `GMAIL_USER` / `GMAIL_APP_PASSWORD` trên Vercel lỗi hoặc thiếu | Kiểm tra lại cấu hình Gmail trên Vercel, gửi lại hoặc reset mật khẩu ở trang Admin |
| `Lỗi: Không tìm thấy lớp phù hợp...` | Tên lớp trên Form khác hoàn toàn mã/tên lớp trên web | Sửa lại lựa chọn trên Form cho đúng (`Tiếng Anh 1`, `Tiếng Anh 2`, `Tiếng Anh 3`, `Tiếng Anh chuyên ngành 1`, `Tiếng Anh chuyên ngành 2`, `Tiếng Anh chuyên ngành CNTT`, `Tin học 1`, `Tin học 2` hoặc mã `TA1`, `TA2`, `TA3`, `CN01`, `CN02`, `CN-CNTT1`, `TIN1`, `TIN2`). Các lớp có thu phí không tự duyệt qua Google Form chung này. |
