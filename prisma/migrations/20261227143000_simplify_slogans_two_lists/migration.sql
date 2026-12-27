-- Simplify SloganTemplate into exactly 2 plain-text lists: STUDENT (also used for guests) and TEACHER (also used for Admin)
-- Keep existing columns/enums in place for zero-downtime deployment on Vercel.

-- 1. Remove expired TOEIC Sunday slogan templates
DELETE FROM "SloganTemplate"
WHERE "id" IN ('slg_toeic_guest', 'slg_toeic_event')
   OR LOWER("text") LIKE '%chủ nhật thi toeic%'
   OR LOWER("text") LIKE '%toeic chủ nhật%'
   OR LOWER(COALESCE("eventLabel", '')) LIKE '%toeic%';

-- 2. Remove legacy personalized variable-dependent templates
DELETE FROM "SloganTemplate"
WHERE "id" IN (
  'slg_study_1',
  'slg_study_2',
  'slg_streak_1',
  'slg_streak_2',
  'slg_progress_1',
  'slg_pending_1',
  'slg_weak_1'
);

-- 3. Move/update general welcome slogans into STUDENT list (plain text, no placeholders)
UPDATE "SloganTemplate"
SET
  "text" = 'Chào mừng bạn đến với Learn on FBU — nền tảng luyện tập và kiểm tra trực tuyến dành cho sinh viên FBU!',
  "category" = 'WELCOME',
  "audience" = 'STUDENT',
  "eventLabel" = NULL,
  "startsAt" = NULL,
  "endsAt" = NULL,
  "isActive" = true,
  "sortOrder" = 1,
  "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = 'slg_guest_1';

UPDATE "SloganTemplate"
SET
  "text" = 'Học mỗi ngày một chút, vững vàng kiến thức cho mọi kỳ thi cùng Learn on FBU.',
  "category" = 'WELCOME',
  "audience" = 'STUDENT',
  "eventLabel" = NULL,
  "startsAt" = NULL,
  "endsAt" = NULL,
  "isActive" = true,
  "sortOrder" = 2,
  "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = 'slg_guest_2';

UPDATE "SloganTemplate"
SET
  "text" = 'Chào mừng bạn đến với Learn on FBU — chúc bạn một buổi học thật hiệu quả!',
  "category" = 'WELCOME',
  "audience" = 'STUDENT',
  "eventLabel" = NULL,
  "startsAt" = NULL,
  "endsAt" = NULL,
  "isActive" = true,
  "sortOrder" = 3,
  "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = 'slg_welcome_1';

UPDATE "SloganTemplate"
SET
  "text" = 'Learn on FBU đồng hành cùng bạn trên hành trình học tập mỗi ngày!',
  "category" = 'WELCOME',
  "audience" = 'STUDENT',
  "eventLabel" = NULL,
  "startsAt" = NULL,
  "endsAt" = NULL,
  "isActive" = true,
  "sortOrder" = 4,
  "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = 'slg_welcome_2';

INSERT INTO "SloganTemplate" ("id", "text", "category", "audience", "eventLabel", "startsAt", "endsAt", "isActive", "sortOrder", "createdAt", "updatedAt")
VALUES
  ('slg_guest_1', 'Chào mừng bạn đến với Learn on FBU — nền tảng luyện tập và kiểm tra trực tuyến dành cho sinh viên FBU!', 'WELCOME', 'STUDENT', NULL, NULL, NULL, true, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('slg_guest_2', 'Học mỗi ngày một chút, vững vàng kiến thức cho mọi kỳ thi cùng Learn on FBU.', 'WELCOME', 'STUDENT', NULL, NULL, NULL, true, 2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('slg_welcome_1', 'Chào mừng bạn đến với Learn on FBU — chúc bạn một buổi học thật hiệu quả!', 'WELCOME', 'STUDENT', NULL, NULL, NULL, true, 3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('slg_welcome_2', 'Learn on FBU đồng hành cùng bạn trên hành trình học tập mỗi ngày!', 'WELCOME', 'STUDENT', NULL, NULL, NULL, true, 4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

-- 4. Move/update and seed simple TEACHER slogans (plain text, no placeholders)
UPDATE "SloganTemplate"
SET
  "text" = 'Chào mừng giảng viên đến với Learn on FBU — chúc thầy cô một buổi giảng dạy thật hiệu quả!',
  "category" = 'WELCOME',
  "audience" = 'TEACHER',
  "eventLabel" = NULL,
  "startsAt" = NULL,
  "endsAt" = NULL,
  "isActive" = true,
  "sortOrder" = 1,
  "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = 'slg_teacher_1';

UPDATE "SloganTemplate"
SET
  "text" = 'Cảm ơn thầy cô đã đồng hành giảng dạy và hỗ trợ sinh viên trên Learn on FBU.',
  "category" = 'WELCOME',
  "audience" = 'TEACHER',
  "eventLabel" = NULL,
  "startsAt" = NULL,
  "endsAt" = NULL,
  "isActive" = true,
  "sortOrder" = 2,
  "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = 'slg_teacher_2';

INSERT INTO "SloganTemplate" ("id", "text", "category", "audience", "eventLabel", "startsAt", "endsAt", "isActive", "sortOrder", "createdAt", "updatedAt")
VALUES
  ('slg_teacher_1', 'Chào mừng giảng viên đến với Learn on FBU — chúc thầy cô một buổi giảng dạy thật hiệu quả!', 'WELCOME', 'TEACHER', NULL, NULL, NULL, true, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('slg_teacher_2', 'Cảm ơn thầy cô đã đồng hành giảng dạy và hỗ trợ sinh viên trên Learn on FBU.', 'WELCOME', 'TEACHER', NULL, NULL, NULL, true, 2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('slg_teacher_3', 'Theo dõi tiến độ lớp học, đề thi và bài làm của sinh viên thuận tiện ngay trên Learn on FBU.', 'WELCOME', 'TEACHER', NULL, NULL, NULL, true, 3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

-- 5. Normalize any remaining rows to strictly STUDENT or TEACHER with no category/event metadata
UPDATE "SloganTemplate"
SET
  "audience" = CASE WHEN "audience" = 'TEACHER' THEN 'TEACHER'::"SloganAudience" ELSE 'STUDENT'::"SloganAudience" END,
  "category" = 'WELCOME',
  "eventLabel" = NULL,
  "startsAt" = NULL,
  "endsAt" = NULL,
  "updatedAt" = CURRENT_TIMESTAMP
WHERE "audience" NOT IN ('STUDENT', 'TEACHER')
   OR "category" <> 'WELCOME'
   OR "eventLabel" IS NOT NULL
   OR "startsAt" IS NOT NULL
   OR "endsAt" IS NOT NULL;

-- 6. Reset users who previously picked a deleted template back to DEFAULT
UPDATE "User"
SET "sloganMode" = 'DEFAULT'
WHERE "sloganMode" = 'TEMPLATE'
  AND "sloganTemplateId" IS NULL;
