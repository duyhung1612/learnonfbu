# Learn on FBU — Hệ thống Ôn tập & Kiểm tra Tiếng Anh

Website hỗ trợ giảng viên tiếng Anh tại FBU upload trực tiếp tài liệu câu hỏi có sẵn (Word, Excel, CSV — và PDF, PowerPoint ở Phase 2) để hệ thống tự động tạo thành bài ôn tập / bài kiểm tra hoàn chỉnh, chấm điểm tự động và hiển thị giải thích chi tiết. Không dùng đăng nhập Google: học sinh tự đăng ký bằng MSSV và tự đặt mật khẩu (chờ Quản trị viên duyệt mới đăng nhập được), hoặc dùng tài khoản do Quản trị viên tạo sẵn / import hàng loạt.

---

## 1. Tài khoản mẫu để chạy thử (sau khi Seed)

> ⚠️ **Lưu ý bảo mật**: Sau khi triển khai thật, hãy đổi ngay mật khẩu Admin trong file `.env` (`SEED_ADMIN_PASSWORD`) hoặc đổi trực tiếp trên trang **Đổi mật khẩu**.

| Vai trò | Tên đăng nhập (MSSV / Mã) | Mật khẩu mặc định | Ghi chú |
|---|---|---|---|
| **Admin** | `ADMIN01` *(theo `.env`)* | `AdminFbu@2026` *(theo `.env`)* | Tạo tài khoản, import danh sách HS, khóa/mở tài khoản |
| **Giáo viên** | `GV001` | `NguyenThuHa` | Upload đề, xem trước & sửa lỗi, xuất bản, xem thống kê |
| **Học sinh 1** | `SV2026001` | `NguyenVanAn` | Đã xếp vào lớp `TA-K12` |
| **Học sinh 2** | `SV2026002` | `TranThiBinh` | Đã xếp vào lớp `TA-K12` |
| **Học sinh 3** | `SV2026003` | `LeHoangMinhDat` | Đã xếp vào lớp `TA-K12` |
| **Học sinh 4** | `SV2026004` | `PhamNgocMai` | Đã xếp vào lớp `TA-K12` |

---

## 2. Giới hạn upload & Định dạng file mẫu

- **Dung lượng tối đa**: `4 MB / file`
- **Số câu hỏi tối đa**: `200 câu / file`
- **Định dạng hỗ trợ**:
  - Phase 1: Word (`.docx`), Excel (`.xlsx`), CSV (`.csv`)
  - Phase 2: bổ sung PDF (`.pdf` có chữ thật) và PowerPoint (`.pptx`)
- File mẫu có sẵn trong `public/templates/` và tải trực tiếp tại trang `/guide` trên web:
  - `mau-de-word.docx`
  - `mau-de-excel.xlsx`
  - `mau-import-tai-khoan.xlsx` / `mau-import-tai-khoan.csv`

---

## 3. Hướng dẫn cài đặt & chạy trên máy mới (Local)

### Bước 1: Clone mã nguồn
```bash
git clone https://github.com/duyhung1612/learnonfbu.git
cd learnonfbu
```

### Bước 2: Cài thư viện
```bash
npm install
```

### Bước 3: Tạo file cấu hình `.env`
Sao chép `.env.example` thành `.env` và điền thông tin PostgreSQL (Supabase / Neon hoặc Prisma Postgres local):
```bash
cp .env.example .env
```

Nếu chạy nhanh bằng Prisma Postgres local (không cần cài PostgreSQL riêng):
```bash
npx prisma dev -d -n learnonfbu
```
*(Lấy chuỗi `DATABASE_URL` in ra để dán vào `.env`.)*

### Bước 4: Khởi tạo bảng dữ liệu & dữ liệu mẫu
```bash
npx prisma db push
npx prisma db seed
```

### Bước 5: Chạy website
```bash
npm run dev
```
Mở trình duyệt tại `http://localhost:3000`.

---

## 4. Cách đẩy code lên GitHub & Deploy (sẽ hoàn thiện chi tiết ở Phase 3)

```bash
git status
git add .
git commit -m "Mô tả thay đổi"
git push origin main
```
Khi đã kết nối repo GitHub với **Vercel** + **Supabase**, mỗi lần `git push` lên nhánh `main`, Vercel sẽ tự động build và cập nhật mà không làm mất dữ liệu bài thi hay kết quả học sinh.
