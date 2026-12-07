-- Wave 5: Color Theme mode persistence & feature switch (Trắng / Đen / Bảo vệ mắt)

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "colorTheme" TEXT;

ALTER TABLE "AppSetting"
  ADD COLUMN IF NOT EXISTS "colorThemeEnabled" BOOLEAN NOT NULL DEFAULT true;
