-- Thêm cấu hình theme thẻ lớp (toàn web và theo từng lớp)
ALTER TABLE "Class" ADD COLUMN IF NOT EXISTS "cardTheme" JSONB;
ALTER TABLE "AppSetting" ADD COLUMN IF NOT EXISTS "classCardThemeGlobal" JSONB;
