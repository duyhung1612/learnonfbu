-- AlterTable
ALTER TABLE "Class" ADD COLUMN     "isOpen" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "maxCapacity" INTEGER NOT NULL DEFAULT 60;

-- Pre-seed 3 lớp học phần mặc định cho giảng viên GV001 (idempotent)
INSERT INTO "Class" ("id", "name", "code", "teacherId", "maxCapacity", "isOpen", "createdAt", "updatedAt")
VALUES
  ('cls_dta204901', 'Tiếng Anh Tổng Quát – DTA204901', 'DTA204901', (SELECT "id" FROM "User" WHERE "username" = 'GV001' LIMIT 1), 60, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('cls_dta204904', 'Tiếng Anh Tổng Quát – DTA204904', 'DTA204904', (SELECT "id" FROM "User" WHERE "username" = 'GV001' LIMIT 1), 60, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('cls_dta204905', 'Tiếng Anh Tổng Quát – DTA204905', 'DTA204905', (SELECT "id" FROM "User" WHERE "username" = 'GV001' LIMIT 1), 60, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;
