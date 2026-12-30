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

## Thấy vỡ giao diện thì có tự sửa không

### A. Phân loại nhiệm vụ

- **Nhiệm vụ sửa, làm mới, hoàn thiện, tối ưu chức năng/giao diện, hoặc Hoàng Thượng nói "thấy lỗi thì sửa luôn"**: khi test điện thoại thấy vỡ giao diện thì **bắt buộc tự sửa ngay trong cùng nhiệm vụ**, rồi test lại đến khi đạt mới được báo xong.
- **Nhiệm vụ chỉ test, kiểm tra, rà soát, xem, báo cáo**: **chỉ báo lỗi kèm ảnh, không tự sửa code**, trừ khi Hoàng Thượng nói rõ sửa luôn.
- Không tự suy diễn việc chỉ kiểm tra thành việc sửa.

### B. Vỡ giao diện điện thoại gồm

- Tràn ngang, có thanh cuộn ngang.
- Chữ chồng nhau, bị cắt cụt, ép dọc từng chữ, tràn khỏi thẻ/nút/modal.
- Nút, ô nhập, thẻ, bảng, ảnh, slide vỡ khung hoặc không chạm được.
- Thanh điều hướng dưới, thông báo nổi, nút hỗ trợ, pet, nút nổi che nội dung hoặc che nút chính.
- Modal/hộp thoại không cuộn được, không đóng được, nút xác nhận nằm ngoài màn hình.
- Bàn phím điện thoại mở lên che ô nhập hoặc nút gửi.
- Màu Sáng/Tối/Bảo vệ mắt bị trắng trên trắng, đen trên đen, chữ/badge/thông báo không đọc được.
- Slide/bài giảng chữ không đọc được, nút chuyển slide bị che, tên file/số slide chèn nhau.
- Lỗi console hoặc request thất bại làm chức năng trên điện thoại không dùng được.

### C. Quy trình tự sửa bắt buộc

1. **Chụp màn hình trước khi sửa**, ghi đúng trang, vai trò (khách / sinh viên / giảng viên / Admin), khổ màn hình giả lập, chế độ màu và vị trí vỡ.
2. **Tìm nguyên nhân gốc** trong CSS/component của đúng trang/chức năng đang làm. Sửa nhỏ nhất, đúng phạm vi lỗi. Không đổi thiết kế, màu chủ đạo, nội dung, giá, lớp, bài hay chức năng ngoài lỗi đang sửa.
3. **Sửa xong test lại** đúng trang, đúng vai trò, đúng khổ `390x844`, đúng trạng thái đã vỡ. Giao diện chật/bảng/slide/modal thì test thêm `360x800`. Lỗi màu thì test đủ **Sáng / Tối / Bảo vệ mắt**.
4. **Chụp màn hình sau khi sửa** để so sánh trước/sau.
5. **Kiểm tra nhanh lại khổ laptop** của cùng trang nếu sửa CSS/component dùng chung. Sửa điện thoại không được làm vỡ laptop.
6. **Giới hạn lặp**: chưa đạt thì lặp lại sửa -> test lại. Tối đa **3 vòng sửa** cho cùng một lỗi; sau 3 vòng vẫn vỡ thì dừng, báo rõ lỗi còn lại, nguyên nhân đã tìm được và chỗ đang vướng. Không sửa lan sang trang khác, không báo xong.
7. **Lỗi phát hiện ngoài nhiệm vụ**: lỗi ở trang khác tình cờ thấy thì ghi vào báo cáo, không tự sửa lan, trừ khi cùng một component dùng chung và sửa một chỗ hết lỗi cả hai nơi — khi đó phải báo rõ đã sửa component nào.
8. **Kiểm tra trước khi commit/push**: khi nhiệm vụ sửa code, chạy kiểm tra TypeScript/build theo quy trình repo và test điện thoại đạt rồi mới commit/push. Không báo xong, không push với lý do hoàn thành khi điện thoại còn vỡ chưa sửa.

### D. An toàn

- Chỉ dùng tài khoản test. Chỉ xem/hủy hộp thoại với khóa, xóa, duyệt, từ chối, tặng Premium, thanh toán, nộp bài thật.
- Không xóa, khóa, duyệt hay sửa dữ liệu người dùng thật để test.
- Không chụp hoặc báo cáo mật khẩu, khóa bí mật, token hay thông tin cá nhân không cần cho lỗi.
