---
name: kiem-tra-dien-thoai
description: >-
  Quy trình bắt buộc khi test, kiểm tra, xác minh, rà soát hoặc sửa chức năng
  và giao diện trên điện thoại, mobile hoặc responsive cho Learn on FBU. Dùng
  mỗi khi kiểm tra giao diện di động, bố cục màn hình nhỏ, thanh điều hướng
  dưới, slide bài giảng, modal hoặc luồng thao tác cảm ứng trên điện thoại.
---

# Kiểm tra giao diện và chức năng điện thoại — Learn on FBU

## 1. Bắt buộc mở trang thật ở chế độ giả lập điện thoại

- Phải mở trang thật trong trình duyệt tích hợp của Antigravity ở khổ điện thoại chuẩn **`390x844`**, bật chế độ **mobile** và **cảm ứng (touch)** nếu công cụ hỗ trợ.
- Nếu có **Chrome DevTools MCP**, bắt buộc dùng lệnh giả lập:
  - `emulate 390x844x3,mobile,touch`
- Bổ sung khổ màn hình khi cần:
  - **`360x800`**: bắt buộc kiểm tra thêm với giao diện chật, bảng dữ liệu, slide bài giảng, modal/hộp thoại hoặc thanh điều hướng dưới.
  - **`430x932`**: dùng thêm khi cần kiểm tra điện thoại màn hình lớn.
- **Thuật ngữ chuẩn**: luôn ghi rõ là **giả lập `390x844`** (hoặc `360x800` / `430x932`), **không gọi là "điện thoại thật"**.

## 2. Thông tin ngữ cảnh bắt buộc ghi rõ trong mỗi lần test

Trước khi đánh giá, ghi đầy đủ:
- **Địa chỉ trang (URL)** đầy đủ và môi trường: **`local`** hay **`production`**.
- **Vai trò đang test**: Khách (chưa đăng nhập) / Sinh viên / Giảng viên / Admin.
- **Khổ màn hình giả lập** (`390x844`, `360x800`, `430x932`) và tình trạng bật `mobile` / `touch`.
- **Chế độ hiển thị** (**Sáng / Tối / Bảo vệ mắt**) nếu trang hoặc lỗi có liên quan.

## 3. Quy trình thao tác và chụp màn hình

1. Mở trang ở khổ giả lập điện thoại, chờ tải xong rồi **chụp màn hình đầu trang**.
2. **Cuộn hết trang** từ đầu tới cuối, kiểm tra từng khối nội dung và chụp màn hình các khu vực quan trọng/cuối trang.
3. Thao tác đúng **luồng chính từng chạm một** (không bỏ bước), **chụp màn hình ở mỗi trạng thái quan trọng** (trước khi bấm, khi mở menu/modal/slide, sau khi thao tác, trạng thái lỗi hoặc hoàn tất).
4. **Nếu vừa sửa code**: bắt buộc test lại **đúng trang, đúng vai trò, đúng khổ màn hình và đúng trạng thái đã từng lỗi**, đính kèm **ảnh trước và ảnh sau** để so sánh trực tiếp.

## 4. Hạng mục kiểm tra bắt buộc

- **Tràn ngang**: không xuất hiện thanh cuộn ngang ngoài ý muốn (`scrollWidth <= clientWidth`), không có chữ/ảnh/thẻ bị văng khỏi mép màn hình.
- **Chữ hiển thị**: không bị chồng chữ, cắt mất chữ hoặc ép dọc bất thường.
- **Che khuất thao tác**: nút bấm và nội dung quan trọng không bị thanh điều hướng dưới, banner thông báo hoặc nút nổi (hỗ trợ, chat, pet, nút cuộn...) che khuất.
- **Kích thước đọc & chạm**: chữ đọc rõ không cần phóng to; nút và vùng chạm đủ lớn, tách biệt đủ để bấm chính xác bằng ngón tay.
- **Bàn phím & biểu mẫu**: khi mở bàn phím nhập liệu, bàn phím không che ô nhập hoặc nút gửi/lưu; vẫn cuộn tới nút xác nhận được.
- **Modal / hộp thoại / drawer**: hiển thị vừa khung, cuộn được nội dung bên trong khi dài và có nút đóng bấm được dễ dàng.
- **Các trạng thái hệ thống**: kiểm tra trạng thái **đang tải (loading)**, **trống dữ liệu (empty)** và **báo lỗi (error)** khi liên quan.
- **Lỗi kỹ thuật**: kiểm tra **lỗi Console** (JavaScript/React/hydration) và **request mạng thất bại** (4xx/5xx, failed fetch, tài nguyên không tải được).

## 5. Quy chuẩn riêng của Learn on FBU

- **Khách (chưa đăng nhập)**: **không** có thanh điều hướng dưới.
- **Sinh viên (đã đăng nhập)**: thanh điều hướng dưới phải có đủ và bấm được 5 mục: **Lớp**, **Ôn tập**, **Bài học**, **Tiến độ**, **Tài khoản**.
- **Slide bài giảng**: chữ trong slide đọc được rõ ràng, nút chuyển slide bấm được bằng chạm, và thanh điều hướng dưới **không che** nội dung hoặc nút điều khiển slide.

## 6. Giới hạn an toàn với thao tác thay đổi dữ liệu thật

- Với các hành động nhạy cảm: **khóa, xóa, duyệt, từ chối, tặng Premium, thanh toán, nộp bài thật**:
  - Mặc định **chỉ mở xem giao diện/hộp thoại xác nhận rồi bấm Hủy**.
  - **Chỉ được bấm thực thi thật** khi **Hoàng Thượng yêu cầu rõ ràng** và **phải dùng tài khoản test**.

## 7. Nguyên tắc trung thực — không suy đoán thay cho test

- **Không bao giờ** kết luận điện thoại "Đạt" chỉ dựa trên:
  - đọc mã nguồn;
  - xem giao diện laptop;
  - kéo hẹp cửa sổ trình duyệt thông thường;
  - ảnh chụp cũ;
  - hoặc build thành công.
- Nếu không mở hoặc không giả lập được khổ điện thoại, bắt buộc ghi rõ **`Chưa test được điện thoại`** kèm lý do cụ thể.

## 8. Mẫu báo cáo bắt buộc

Mỗi báo cáo kiểm tra điện thoại phải nêu ngữ cảnh (URL, local/production, vai trò, khổ giả lập `390x844`..., chế độ Sáng/Tối/Bảo vệ mắt nếu liên quan) và tách rõ 4 mục sau:

1. **Đã test (kèm ảnh)**: liệt kê từng màn hình, khổ giả lập, thao tác đã thực hiện và ảnh chụp minh chứng (có ảnh trước/sau nếu vừa sửa code).
2. **Đạt**: các hạng mục đã kiểm tra thực tế và đạt yêu cầu.
3. **Lỗi (đúng màn hình - vị trí, kèm ảnh)**: ghi rõ đường dẫn, khổ giả lập, vị trí chính xác trên màn hình, mô tả lỗi và ảnh chụp.
4. **Chưa test (kèm lý do)**: ghi rõ phần nào chưa kiểm tra được (vai trò khác, khổ màn hình khác, thao tác nhạy cảm bị chặn để bảo toàn dữ liệu...) và lý do cụ thể.
