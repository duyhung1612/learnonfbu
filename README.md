# Learn on FBU — Hệ thống Ôn tập & Kiểm tra Tiếng Anh

- **Website đang chạy (Production)**: https://learnonfbu.vercel.app
- **Mã nguồn GitHub**: https://github.com/duyhung1612/learnonfbu

**Learn on FBU** giúp giảng viên tiếng Anh tại FBU upload trực tiếp tài liệu câu hỏi có sẵn (**Word `.docx`**, **PDF `.pdf`**, **PowerPoint `.pptx`**, **Excel `.xlsx` / `.csv`**) để hệ thống tự động phân tích thành bài ôn tập hoặc bài kiểm tra hoàn chỉnh, chấm điểm tự động và hiển thị giải thích chi tiết từng câu.

Không sử dụng đăng nhập Google/Gmail:
- Học sinh tự đăng ký tài khoản bằng **MSSV** và tự đặt mật khẩu tại `/register` (trạng thái **Chờ duyệt** — chỉ đăng nhập và làm bài được sau khi Quản trị viên duyệt), **hoặc** dùng tài khoản do Quản trị viên tạo sẵn / import hàng loạt bằng Excel/CSV.

---

## 1. Tài khoản mẫu để kiểm tra

> ⚠️ **Lưu ý bảo mật**: Sau khi triển khai thật, hãy đổi ngay mật khẩu Admin (`SEED_ADMIN_PASSWORD` trên Vercel / `.env`) hoặc đổi trực tiếp trên trang **Đổi mật khẩu** (`/account/password`).

| Vai trò | Tên đăng nhập (MSSV / Mã) | Mật khẩu mặc định | Ghi chú |
|---|---|---|---|
| **Admin** | `ADMIN01` *(theo `.env`)* | `AdminFbu@2026` *(local)* / biến môi trường deploy | Duyệt tài khoản chờ, tạo/import HS, quản lý lớp, chia sẻ quyền GV, xem nhật ký |
| **Giáo viên** | `GV001` | `NguyenThuHa` | Upload 4 định dạng, xem trước & sửa lỗi, xuất bản, xem & xuất Excel kết quả |
| **Học sinh 1** | `SV2026001` | `NguyenVanAn` | Thuộc lớp `DTA204904` |
| **Học sinh 2** | `SV2026002` | `TranThiBinh` | Thuộc lớp `DTA204904` |
| **Học sinh 3** | `SV2026003` | `LeHoangMinhDat` | Thuộc lớp `DTA204904` |
| **Học sinh 4** | `SV2026004` | `PhamNgocMai` | Thuộc lớp `DTA204904` |

---

## 2. Định dạng file upload & Giới hạn hệ thống

- **Dung lượng tối đa**: `4 MB / file`
- **Số câu hỏi tối đa**: `200 câu / file`
- **4 định dạng đề thi được hỗ trợ**:
  1. **Word (`.docx`)**: `Câu 1:` / `Question 1:`, lựa chọn `A.` `B.` `C.` `D.` (hỗ trợ cả nằm trên cùng 1 dòng hoặc danh sách tự động), `Đáp án đúng: X`, `Giải thích: ...`.
  2. **PDF (`.pdf`)**: PDF có lớp chữ thật xuất từ Word/Docs (nếu là PDF scan ảnh hệ thống sẽ báo rõ không đọc được, không đoán nội dung).
  3. **PowerPoint (`.pptx`)**: mỗi slide = 1 câu hỏi; dòng đầu là câu hỏi, tiếp theo là `A/B/C/D`, `Đáp án đúng: X` và `Giải thích: ...` đặt trên slide hoặc trong **Speaker Notes** (ưu tiên trên slide).
  4. **Excel (`.xlsx` / `.csv`)**: 1 dòng = 1 câu hỏi với các cột: `Câu hỏi`, `A`, `B`, `C`, `D`, `Đáp án đúng`, `Giải thích`.

Tất cả file mẫu chuẩn có trong `public/templates/` và tải trực tiếp tại trang `/guide`:
- `mau-de-word.docx`
- `mau-de-pdf.pdf`
- `mau-de-powerpoint.pptx`
- `mau-de-excel.xlsx`
- `mau-import-tai-khoan.xlsx` / `mau-import-tai-khoan.csv`

---

## 3. Hướng dẫn cài đặt & chạy trên máy mới (Local)

### Bước 1: Clone mã nguồn
```bash
git clone https://github.com/duyhung1612/learnonfbu.git
cd learnonfbu
```

### Bước 2: Cài đặt thư viện
```bash
npm install
```

### Bước 3: Khởi tạo file biến môi trường `.env`
```bash
cp .env.example .env
```
- Nếu chạy nhanh bằng **Prisma Postgres local** (không cần cài PostgreSQL riêng):
  ```bash
  npx prisma dev -n learnonfbu -P 51214
  ```
  Dán chuỗi `postgres://postgres:postgres@localhost:51214/template1?sslmode=disable&pgbouncer=true&connection_limit=5` vào `DATABASE_URL` trong `.env` (và bỏ `?pgbouncer=true` cho `DIRECT_URL`).
- Nếu kết nối thẳng tới **Supabase Cloud PostgreSQL**, điền `DATABASE_URL` (cổng `6543` kèm `?pgbouncer=true&sslmode=require`), `DIRECT_URL` (cổng `5432` kèm `?sslmode=require`), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.

### Bước 4: Tạo bảng dữ liệu & seed dữ liệu mẫu
```bash
npx prisma migrate deploy
npx prisma db seed
```

### Bước 5: Chạy website
```bash
npm run dev
```
Mở trình duyệt tại `http://localhost:3000`.

### Chạy kiểm thử tự động (tuỳ chọn)
```bash
npx tsx scripts/verify-phase1.ts   # Kiểm tra 4 parser (.docx/.pdf/.pptx/.xlsx) & mật khẩu
npm run lint && npm run build      # Kiểm tra ESLint, TypeScript và build production
```

---

## 4. Cách đẩy code lên GitHub & Deploy lên mạng (Vercel + Supabase)

### Bước A: Cấu hình Supabase (Cloud PostgreSQL + Storage)
1. Tạo Project mới trên [Supabase](https://supabase.com/).
2. Vào **Storage → New bucket**, tạo bucket tên `exam-sources` (chế độ **Private**).
3. Vào **Connect → Connection String → URI** để lấy:
   - **Transaction pooler** (cổng `6543`) → `DATABASE_URL` (thêm `?pgbouncer=true&sslmode=require`).
   - **Session pooler** (cổng `5432`) → `DIRECT_URL` (thêm `?sslmode=require`).
4. Vào **Project Settings → API Keys** lấy `Project URL` (`SUPABASE_URL`) và `Secret key` (`SUPABASE_SERVICE_ROLE_KEY`).

### Bước B: Deploy tự động trên Vercel
1. Vào [Vercel](https://vercel.com/new) → **Import Git Repository** → chọn `duyhung1612/learnonfbu`.
2. Điền đủ 9 biến môi trường theo mẫu [.env.example](.env.example): `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`, `AUTH_SECRET`, `SEED_ADMIN_USERNAME`, `SEED_ADMIN_FULLNAME`, `SEED_ADMIN_PASSWORD`.
3. Bấm **Deploy** (file `vercel.json` đã cấu hình sẵn `prisma generate && prisma migrate deploy && next build` để cập nhật schema an toàn mà không làm mất dữ liệu cũ).
4. Chạy `npx prisma db seed` đúng 1 lần trỏ tới `DATABASE_URL` của Supabase để tạo tài khoản Admin đầu tiên.

### Cập nhật phiên bản mới sau này
```bash
git status
git add .
git commit -m "Mô tả thay đổi"
git push origin main
```
Mỗi lần push lên nhánh `main`, Vercel sẽ tự động build và deploy phiên bản mới mà không làm mất bài kiểm tra, file gốc hay kết quả đã lưu của học sinh.
