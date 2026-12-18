-- Thêm tùy chọn bật/tắt thông báo qua Gmail trên hồ sơ người dùng
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailNotificationsEnabled" BOOLEAN NOT NULL DEFAULT true;
