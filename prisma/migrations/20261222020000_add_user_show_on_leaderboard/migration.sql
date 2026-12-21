-- Thêm tùy chọn hiển thị/ẩn tên học sinh trên Bảng Phong Thần công khai
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "showOnLeaderboard" BOOLEAN NOT NULL DEFAULT true;
