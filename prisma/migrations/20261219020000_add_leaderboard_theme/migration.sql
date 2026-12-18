-- Thêm cấu hình theme Bảng Phong Thần (nền, họa tiết, viền phát sáng, bục, nhãn, hiệu ứng, hẹn ngày)
ALTER TABLE "AppSetting" ADD COLUMN IF NOT EXISTS "leaderboardTheme" JSONB;
