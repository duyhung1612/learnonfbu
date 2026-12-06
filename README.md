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

## 4. Cách đẩy code lên GitHub & Deploy lên mạng (Vercel + Supabase)

### Bước A: Tạo Database & Lưu trữ file trên Supabase (miễn phí)
1. Đăng nhập [Supabase](https://supabase.com/) → **New project**.
2. Vào **Storage** → **New bucket** tên `exam-sources` (để chế độ Private).
3. Vào **Project Settings → Database** lấy 2 chuỗi kết nối:
   - `DATABASE_URL`: chọn **Transaction pooler** (cổng `6543`) và nhớ thêm `?pgbouncer=true&sslmode=require` ở cuối.
   - `DIRECT_URL`: chọn **Direct connection** hoặc **Session pooler** (cổng `5432`, thêm `?sslmode=require`).
4. Vào **Project Settings → API** lấy:
   - `SUPABASE_URL` (Project URL)
   - `SUPABASE_SERVICE_ROLE_KEY` (`service_role` secret key)

### Bước B: Deploy lên Vercel nối tự động với GitHub
1. Vào [Vercel](https://vercel.com/new) → chọn **Import Git Repository** → chọn `duyhung1612/learnonfbu`.
2. Trong mục **Environment Variables**, thêm đầy đủ các biến sau:
   - `DATABASE_URL`
   - `DIRECT_URL`
   - `AUTH_SECRET` *(chuỗi ngẫu nhiên ít nhất 32 ký tự)*
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `SUPABASE_STORAGE_BUCKET` = `exam-sources`
   - `SEED_ADMIN_USERNAME` = `ADMIN01`
   - `SEED_ADMIN_FULLNAME` = `Quản Trị Viên FBU`
   - `SEED_ADMIN_PASSWORD` = *(mật khẩu Admin mạnh của bạn)*
3. Bấm **Deploy**. File `vercel.json` đã cấu hình sẵn lệnh `prisma generate && prisma migrate deploy && next build` để tạo bảng an toàn trên cloud và không làm mất dữ liệu khi cập nhật code mới.

### Bước C: Tạo tài khoản Admin đầu tiên trên Cloud Database (chỉ chạy 1 lần)
Từ máy cá nhân, cấu hình `.env` tạm trỏ `DATABASE_URL`/`DIRECT_URL` sang Supabase (nhớ xóa hoặc trả về local sau khi chạy xong), rồi chạy:
```bash
npx prisma db seed
```

### Quy trình cập nhật code sau này
```bash
git status
git add .
git commit -m "Mô tả thay đổi"
git push origin main
```
Mỗi lần push lên nhánh `main`, Vercel sẽ tự động build và deploy phiên bản mới mà vẫn giữ nguyên toàn bộ bài kiểm tra, file gốc và kết quả của học sinh.
