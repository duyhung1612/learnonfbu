-- Wave 3: Audit Fixes, Virtual Coin Avatar Shop, Christmas Theme Toggle, Mini Test & Real Media Quizzes

-- 1. Enum Gender
DO $$ BEGIN
  CREATE TYPE "Gender" AS ENUM ('UNSPECIFIED', 'MALE', 'FEMALE');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 2. Alter User
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "gender" "Gender" NOT NULL DEFAULT 'UNSPECIFIED',
  ADD COLUMN IF NOT EXISTS "spentVirtualCoins" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "equippedCharacter" JSONB;

-- 3. Alter Exam
ALTER TABLE "Exam"
  ADD COLUMN IF NOT EXISTS "isMiniTest" BOOLEAN NOT NULL DEFAULT false;

-- 4. Alter AppSetting
ALTER TABLE "AppSetting"
  ADD COLUMN IF NOT EXISTS "christmasThemeEnabled" BOOLEAN NOT NULL DEFAULT true;

-- 5. Alter MediaResource & MediaPracticeLog
ALTER TABLE "MediaResource"
  ADD COLUMN IF NOT EXISTS "quizQuestion" TEXT,
  ADD COLUMN IF NOT EXISTS "quizOptions" JSONB,
  ADD COLUMN IF NOT EXISTS "quizCorrectIndex" INTEGER;

ALTER TABLE "MediaPracticeLog"
  ADD COLUMN IF NOT EXISTS "quizPassed" BOOLEAN NOT NULL DEFAULT false;

-- 6. Update AttemptAudioPlay (track per question + timed active stream grant)
ALTER TABLE "AttemptAudioPlay"
  ADD COLUMN IF NOT EXISTS "questionKey" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "activePlayExpiresAt" TIMESTAMP(3);

DROP INDEX IF EXISTS "AttemptAudioPlay_attemptId_audioKey_key";
CREATE UNIQUE INDEX IF NOT EXISTS "AttemptAudioPlay_attemptId_audioKey_questionKey_key"
  ON "AttemptAudioPlay"("attemptId", "audioKey", "questionKey");

-- 7. Safely normalize duplicate attemptNumber if any pre-existing race data exists, then enforce unique constraint
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "Attempt"
    GROUP BY "examId", "studentId", "attemptNumber"
    HAVING COUNT(*) > 1
  ) THEN
    WITH ranked AS (
      SELECT id, ROW_NUMBER() OVER (PARTITION BY "examId", "studentId" ORDER BY "startedAt" ASC, id ASC) AS rn
      FROM "Attempt"
    )
    UPDATE "Attempt" a
    SET "attemptNumber" = r2.rn
    FROM ranked r2
    WHERE a.id = r2.id AND a."attemptNumber" IS DISTINCT FROM r2.rn;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "Attempt_examId_studentId_attemptNumber_key"
  ON "Attempt"("examId", "studentId", "attemptNumber");

-- 8. Create UserAvatarPurchase
CREATE TABLE IF NOT EXISTS "UserAvatarPurchase" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "pricePaid" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserAvatarPurchase_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "UserAvatarPurchase_userId_itemId_key"
  ON "UserAvatarPurchase"("userId", "itemId");
CREATE INDEX IF NOT EXISTS "UserAvatarPurchase_userId_idx"
  ON "UserAvatarPurchase"("userId");

DO $$ BEGIN
  ALTER TABLE "UserAvatarPurchase"
    ADD CONSTRAINT "UserAvatarPurchase_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 9. Deduplicate DiligenceLog before partial unique index on (userId, source, refId)
DELETE FROM "DiligenceLog" a
USING "DiligenceLog" b
WHERE a.ctid < b.ctid
  AND a."refId" IS NOT NULL
  AND a."userId" = b."userId"
  AND a."source" = b."source"
  AND a."refId" = b."refId";

CREATE UNIQUE INDEX IF NOT EXISTS "DiligenceLog_userId_source_refId_unique_idx"
  ON "DiligenceLog"("userId", "source", "refId")
  WHERE "refId" IS NOT NULL;

-- 10. Backfill DiligenceLog & User Streaks from existing submitted Attempts (R6.1 / T3 fix)
DO $$
DECLARE
  rec RECORD;
  v_date_key TEXT;
  v_month_key TEXT;
  v_used INTEGER;
  v_grant INTEGER;
  v_source "DiligenceSource";
  v_today_key TEXT;
  v_yesterday_key TEXT;
  stu RECORD;
  d_rec RECORD;
  v_prev_date DATE;
  v_run_streak INTEGER;
  v_longest INTEGER;
  v_current INTEGER;
  v_last_key TEXT;
BEGIN
  FOR rec IN
    SELECT
      a.id AS attempt_id,
      a."studentId" AS student_id,
      a.score,
      COALESCE(a."submittedAt", a."startedAt") AS event_time,
      e."revealMode" AS reveal_mode,
      e."closeAt" AS close_at,
      e.title AS exam_title
    FROM "Attempt" a
    JOIN "Exam" e ON e.id = a."examId"
    WHERE a.status IN ('SUBMITTED', 'AUTO_SUBMITTED')
    ORDER BY COALESCE(a."submittedAt", a."startedAt") ASC
  LOOP
    v_date_key := to_char((rec.event_time AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD');
    v_month_key := substr(v_date_key, 1, 7);
    v_source := CASE WHEN rec.reveal_mode = 'PRACTICE_IMMEDIATE' THEN 'PRACTICE'::"DiligenceSource" ELSE 'EXAM'::"DiligenceSource" END;

    IF NOT EXISTS (
      SELECT 1 FROM "DiligenceLog" d
      WHERE d."userId" = rec.student_id AND d."source" = v_source AND d."refId" = rec.attempt_id
    ) THEN
      SELECT COALESCE(SUM(points), 0) INTO v_used
      FROM "DiligenceLog"
      WHERE "userId" = rec.student_id AND "dateKey" = v_date_key;

      v_grant := LEAST(CASE WHEN v_source = 'PRACTICE' THEN 15 ELSE 20 END, GREATEST(0, 100 - v_used));
      IF v_grant > 0 THEN
        INSERT INTO "DiligenceLog" ("id", "userId", "source", "points", "refId", "note", "dateKey", "monthKey")
        VALUES (
          'bf_' || md5(rec.student_id || ':' || v_source::text || ':' || rec.attempt_id),
          rec.student_id,
          v_source,
          v_grant,
          rec.attempt_id,
          rec.exam_title,
          v_date_key,
          v_month_key
        )
        ON CONFLICT DO NOTHING;
      END IF;
    END IF;

    IF (rec.close_at IS NULL OR rec.event_time <= rec.close_at) AND COALESCE(rec.score, 0) >= 4 THEN
      IF NOT EXISTS (
        SELECT 1 FROM "DiligenceLog" d
        WHERE d."userId" = rec.student_id AND d."source" = 'ON_TIME' AND d."refId" = rec.attempt_id
      ) THEN
        SELECT COALESCE(SUM(points), 0) INTO v_used
        FROM "DiligenceLog"
        WHERE "userId" = rec.student_id AND "dateKey" = v_date_key;

        v_grant := LEAST(10, GREATEST(0, 100 - v_used));
        IF v_grant > 0 THEN
          INSERT INTO "DiligenceLog" ("id", "userId", "source", "points", "refId", "note", "dateKey", "monthKey")
          VALUES (
            'bf_ot_' || md5(rec.student_id || ':ON_TIME:' || rec.attempt_id),
            rec.student_id,
            'ON_TIME',
            v_grant,
            rec.attempt_id,
            'Nộp bài đúng hạn',
            v_date_key,
            v_month_key
          )
          ON CONFLICT DO NOTHING;
        END IF;
      END IF;
    END IF;
  END LOOP;

  -- Backfill User streaks from distinct study dates
  v_today_key := to_char(now() AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD');
  v_yesterday_key := to_char((now() AT TIME ZONE 'Asia/Ho_Chi_Minh') - interval '1 day', 'YYYY-MM-DD');

  FOR stu IN SELECT id, "currentStreak", "longestStreak", "lastStudyDate" FROM "User" WHERE role = 'STUDENT' LOOP
    v_prev_date := NULL;
    v_run_streak := 0;
    v_longest := COALESCE(stu."longestStreak", 0);
    v_last_key := stu."lastStudyDate";

    FOR d_rec IN
      SELECT DISTINCT dk::date AS d_val, dk AS d_txt
      FROM (
        SELECT "dateKey" AS dk FROM "DiligenceLog" WHERE "userId" = stu.id
        UNION
        SELECT to_char((COALESCE("submittedAt", "startedAt") AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS dk
        FROM "Attempt"
        WHERE "studentId" = stu.id AND status IN ('SUBMITTED', 'AUTO_SUBMITTED')
      ) sub
      ORDER BY d_val ASC
    LOOP
      IF v_prev_date IS NOT NULL AND d_rec.d_val = v_prev_date + 1 THEN
        v_run_streak := v_run_streak + 1;
      ELSE
        v_run_streak := 1;
      END IF;
      IF v_run_streak > v_longest THEN
        v_longest := v_run_streak;
      END IF;
      v_prev_date := d_rec.d_val;
      IF v_last_key IS NULL OR d_rec.d_txt > v_last_key THEN
        v_last_key := d_rec.d_txt;
      END IF;
    END LOOP;

    v_current := CASE
      WHEN v_last_key IN (v_today_key, v_yesterday_key) THEN GREATEST(COALESCE(stu."currentStreak", 0), v_run_streak)
      ELSE COALESCE(stu."currentStreak", 0)
    END;

    UPDATE "User"
    SET
      "currentStreak" = v_current,
      "longestStreak" = GREATEST(v_longest, v_current),
      "lastStudyDate" = v_last_key
    WHERE id = stu.id;
  END LOOP;
END $$;

-- 11. Idempotently enroll SV2026001 into DTA204904 if currently unenrolled (P1-2 / N8)
DO $$
DECLARE
  v_stu_id TEXT;
  v_cls_id TEXT;
  v_cls_cap INTEGER;
  v_cls_cnt INTEGER;
  v_has_enr BOOLEAN;
BEGIN
  SELECT id INTO v_stu_id FROM "User" WHERE username = 'SV2026001' LIMIT 1;
  SELECT id, "maxCapacity" INTO v_cls_id, v_cls_cap FROM "Class" WHERE code = 'DTA204904' LIMIT 1;

  IF v_stu_id IS NOT NULL AND v_cls_id IS NOT NULL THEN
    SELECT EXISTS (SELECT 1 FROM "ClassEnrollment" WHERE "studentId" = v_stu_id) INTO v_has_enr;
    SELECT COUNT(*) INTO v_cls_cnt FROM "ClassEnrollment" WHERE "classId" = v_cls_id;
    IF NOT v_has_enr AND v_cls_cnt < v_cls_cap THEN
      INSERT INTO "ClassEnrollment" ("id", "classId", "studentId")
      VALUES ('enr_sv2026001_dta204904', v_cls_id, v_stu_id)
      ON CONFLICT DO NOTHING;
    END IF;
  END IF;
END $$;

-- 12. Ensure real approved MediaResource items + comprehension quizzes exist (P2-5)
DO $$
DECLARE
  v_author_id TEXT;
BEGIN
  SELECT id INTO v_author_id FROM "User" WHERE role IN ('TEACHER', 'ADMIN') ORDER BY CASE WHEN role = 'TEACHER' THEN 0 ELSE 1 END, "createdAt" ASC LIMIT 1;
  IF v_author_id IS NULL THEN
    RETURN;
  END IF;

  -- Backfill quiz fields on any existing seeded items that lack a quiz
  UPDATE "MediaResource"
  SET
    "quizQuestion" = 'Cấu trúc ngữ pháp nổi bật lặp lại nhiều trong bài Lemon Tree là thì nào?',
    "quizOptions" = '["Thì hiện tại tiếp diễn (Present Continuous)", "Thì quá khứ hoàn thành (Past Perfect)", "Câu điều kiện loại 3", "Bị động thì tương lai"]'::jsonb,
    "quizCorrectIndex" = 0
  WHERE "externalUrl" = 'https://www.youtube.com/watch?v=wCQfkEkePx8' AND "quizQuestion" IS NULL;

  UPDATE "MediaResource"
  SET
    "quizQuestion" = 'Mục tiêu chính khi luyện Shadowing theo phương pháp 6 Minute English là gì?',
    "quizOptions" = '["Đọc thầm thật nhanh không phát âm", "Nghe và nhại lại ngữ điệu, nối âm và nhịp nói tự nhiên", "Chỉ dịch từng từ đơn lẻ sang tiếng Việt", "Học thuộc bảng phiên âm mà không nghe"]'::jsonb,
    "quizCorrectIndex" = 1
  WHERE "externalUrl" = 'https://www.youtube.com/watch?v=9ZfN87gSjvI' AND "quizQuestion" IS NULL;

  UPDATE "MediaResource"
  SET
    "quizQuestion" = 'Trong video TED-Ed về học ngoại ngữ, yếu tố nào giúp ghi nhớ bền vững nhất?',
    "quizOptions" = '["Học dồn 1 lần/tháng", "Lặp lại chủ động hằng ngày theo ngữ cảnh thật", "Tránh nói cho tới khi thuộc hết ngữ pháp", "Chỉ chép từ vựng ra giấy một lần"]'::jsonb,
    "quizCorrectIndex" = 1
  WHERE "externalUrl" = 'https://www.youtube.com/watch?v=o_XVt5rdpFY' AND "quizQuestion" IS NULL;

  -- Insert additional starter real items across Song, Movie, Shadowing & Tiếng Anh / Hàn / Trung
  IF NOT EXISTS (SELECT 1 FROM "MediaResource" WHERE "externalUrl" = 'https://www.youtube.com/watch?v=wCQfkEkePx8') THEN
    INSERT INTO "MediaResource" ("id", "title", "kind", "level", "language", "externalUrl", "description", "lyricsOrNotes", "quizQuestion", "quizOptions", "quizCorrectIndex", "createdById", "approvalStatus", "approvedById", "updatedAt")
    VALUES (
      'media_en_lemontree',
      'Lemon Tree — Fools Garden (Nghe & chép từ vựng cơ bản)',
      'SONG',
      'BEGINNER',
      'Tiếng Anh',
      'https://www.youtube.com/watch?v=wCQfkEkePx8',
      'Bài hát nhịp vừa phải, thì hiện tại tiếp diễn dễ nghe cho sinh viên Sơ cấp.',
      'I''m sitting here in the boring room / It''s just another rainy Sunday afternoon',
      'Cấu trúc ngữ pháp nổi bật lặp lại nhiều trong bài Lemon Tree là thì nào?',
      '["Thì hiện tại tiếp diễn (Present Continuous)", "Thì quá khứ hoàn thành (Past Perfect)", "Câu điều kiện loại 3", "Bị động thì tương lai"]'::jsonb,
      0,
      v_author_id,
      'APPROVED',
      v_author_id,
      now()
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM "MediaResource" WHERE "externalUrl" = 'https://www.youtube.com/watch?v=9ZfN87gSjvI') THEN
    INSERT INTO "MediaResource" ("id", "title", "kind", "level", "language", "externalUrl", "description", "lyricsOrNotes", "quizQuestion", "quizOptions", "quizCorrectIndex", "createdById", "approvalStatus", "approvedById", "updatedAt")
    VALUES (
      'media_en_bbc6min',
      'BBC Learning English — 6 Minute English (Giao tiếp & Từ vựng)',
      'SHADOWING',
      'INTERMEDIATE',
      'Tiếng Anh',
      'https://www.youtube.com/watch?v=9ZfN87gSjvI',
      'Luyện shadowing theo ngữ điệu chuẩn Anh-Anh, có phụ đề và giải thích từ khóa.',
      'Tập trung nhắc lại từng cụm câu 4-6 từ sau khi nghe xong lượt 1.',
      'Mục tiêu chính khi luyện Shadowing theo phương pháp 6 Minute English là gì?',
      '["Đọc thầm thật nhanh không phát âm", "Nghe và nhại lại ngữ điệu, nối âm và nhịp nói tự nhiên", "Chỉ dịch từng từ đơn lẻ sang tiếng Việt", "Học thuộc bảng phiên âm mà không nghe"]'::jsonb,
      1,
      v_author_id,
      'APPROVED',
      v_author_id,
      now()
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM "MediaResource" WHERE "externalUrl" = 'https://www.youtube.com/watch?v=o_XVt5rdpFY') THEN
    INSERT INTO "MediaResource" ("id", "title", "kind", "level", "language", "externalUrl", "description", "lyricsOrNotes", "quizQuestion", "quizOptions", "quizCorrectIndex", "createdById", "approvalStatus", "approvedById", "updatedAt")
    VALUES (
      'media_en_teded',
      'TED-Ed: How to learn any language effectively',
      'MOVIE',
      'ADVANCED',
      'Tiếng Anh',
      'https://www.youtube.com/watch?v=o_XVt5rdpFY',
      'Video học thuật rèn kỹ năng nghe chủ đề giáo dục và thuyết trình tiếng Anh.',
      'Ghi lại 5 cấu trúc chuyển ý (Signposting phrases) dùng trong bài nói.',
      'Trong video TED-Ed về học ngoại ngữ, yếu tố nào giúp ghi nhớ bền vững nhất?',
      '["Học dồn 1 lần/tháng", "Lặp lại chủ động hằng ngày theo ngữ cảnh thật", "Tránh nói cho tới khi thuộc hết ngữ pháp", "Chỉ chép từ vựng ra giấy một lần"]'::jsonb,
      1,
      v_author_id,
      'APPROVED',
      v_author_id,
      now()
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM "MediaResource" WHERE "externalUrl" = 'https://www.youtube.com/watch?v=hLQl3WQQoQ0') THEN
    INSERT INTO "MediaResource" ("id", "title", "kind", "level", "language", "externalUrl", "description", "lyricsOrNotes", "quizQuestion", "quizOptions", "quizCorrectIndex", "createdById", "approvalStatus", "approvedById", "updatedAt")
    VALUES (
      'media_en_adele',
      'Someone Like You — Adele (Luyện phát âm & nối âm chậm)',
      'SONG',
      'INTERMEDIATE',
      'Tiếng Anh',
      'https://www.youtube.com/watch?v=hLQl3WQQoQ0',
      'Giọng hát rõ chữ, tốc độ chậm, rất phù hợp chép lời và luyện nhấn trọng âm câu.',
      'Chú ý cụm "Never mind, I''ll find someone like you" và cách luyến âm cuối.',
      'Cụm "Never mind" trong điệp khúc mang nghĩa giao tiếp tự nhiên là gì?',
      '["Không cần quan tâm / Đừng bận tâm nữa", "Tôi rất bực mình", "Hãy nhớ thật kỹ", "Xin vui lòng nhắc lại"]'::jsonb,
      0,
      v_author_id,
      'APPROVED',
      v_author_id,
      now()
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM "MediaResource" WHERE "externalUrl" = 'https://www.youtube.com/watch?v=u155ncSlVP8') THEN
    INSERT INTO "MediaResource" ("id", "title", "kind", "level", "language", "externalUrl", "description", "lyricsOrNotes", "quizQuestion", "quizOptions", "quizCorrectIndex", "createdById", "approvalStatus", "approvedById", "updatedAt")
    VALUES (
      'media_en_friends',
      'Friends — Hội thoại đời sống tự nhiên (English Subtitles)',
      'MOVIE',
      'INTERMEDIATE',
      'Tiếng Anh',
      'https://www.youtube.com/watch?v=u155ncSlVP8',
      'Trích đoạn phim hài Mỹ kinh điển giúp quen phản xạ hỏi đáp, thành ngữ giao tiếp.',
      'Chọn 3 câu cảm thán ngắn trong đoạn phim và nói lại đúng biểu cảm.',
      'Khi xem trích đoạn phim Friends để học giao tiếp, bước nào giúp tăng phản xạ nói nhất?',
      '["Tắt tiếng chỉ đọc phụ đề", "Nói nhại theo nhân vật (Shadowing) kèm ngữ điệu và đặt 1 câu mới", "Chỉ xem 1 lần rồi bỏ qua", "Tua nhanh gấp đôi tốc độ"]'::jsonb,
      1,
      v_author_id,
      'APPROVED',
      v_author_id,
      now()
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM "MediaResource" WHERE "externalUrl" = 'https://www.youtube.com/watch?v=M7lc1UVf-VE') THEN
    INSERT INTO "MediaResource" ("id", "title", "kind", "level", "language", "externalUrl", "description", "lyricsOrNotes", "quizQuestion", "quizOptions", "quizCorrectIndex", "createdById", "approvalStatus", "approvedById", "updatedAt")
    VALUES (
      'media_en_business',
      'Business English Shadowing — Thuyết trình & Họp nhóm',
      'SHADOWING',
      'ADVANCED',
      'Tiếng Anh',
      'https://www.youtube.com/watch?v=M7lc1UVf-VE',
      'Luyện mẫu câu chuyên ngành kinh doanh & tài chính cho sinh viên khối ngành kinh tế.',
      'Ghi nhớ cụm: "Let''s walk through the key milestones for this quarter."',
      'Từ "milestone" thường dùng trong quản lý dự án & công việc với nghĩa nào?',
      '["Cột mốc quan trọng", "Lỗi phần mềm", "Biên lai thanh toán", "Lịch nghỉ lễ"]'::jsonb,
      0,
      v_author_id,
      'APPROVED',
      v_author_id,
      now()
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM "MediaResource" WHERE "externalUrl" = 'https://www.youtube.com/watch?v=sxvB8oG2G2E') THEN
    INSERT INTO "MediaResource" ("id", "title", "kind", "level", "language", "externalUrl", "description", "lyricsOrNotes", "quizQuestion", "quizOptions", "quizCorrectIndex", "createdById", "approvalStatus", "approvedById", "updatedAt")
    VALUES (
      'media_kr_greet',
      'Talk To Me In Korean — Giao tiếp chào hỏi Tiếng Hàn Sơ cấp',
      'SHADOWING',
      'BEGINNER',
      'Tiếng Hàn',
      'https://www.youtube.com/watch?v=sxvB8oG2G2E',
      'Nghe và luyện phát âm chuẩn các mẫu câu chào hỏi, cảm ơn thông dụng trong tiếng Hàn.',
      '안녕하세요 (Xin chào lịch sự) · 감사합니다 (Cảm ơn)',
      'Câu chào lịch sự phổ biến nhất trong tiếng Hàn "안녕하세요" đọc và mang nghĩa là gì?',
      '["An-nyeong-ha-se-yo — Xin chào", "Kam-sa-ham-ni-da — Tạm biệt", "Mi-an-hae-yo — Chúc ngủ ngon", "Jal-ja-yo — Chúc ngon miệng"]'::jsonb,
      0,
      v_author_id,
      'APPROVED',
      v_author_id,
      now()
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM "MediaResource" WHERE "externalUrl" = 'https://www.youtube.com/watch?v=Mc2uI9G7A3E') THEN
    INSERT INTO "MediaResource" ("id", "title", "kind", "level", "language", "externalUrl", "description", "lyricsOrNotes", "quizQuestion", "quizOptions", "quizCorrectIndex", "createdById", "approvalStatus", "approvedById", "updatedAt")
    VALUES (
      'media_cn_daily',
      'Hội thoại Tiếng Trung Giao tiếp hàng ngày (Kèm Pinyin)',
      'MOVIE',
      'BEGINNER',
      'Tiếng Trung',
      'https://www.youtube.com/watch?v=Mc2uI9G7A3E',
      'Luyện nghe 4 thanh điệu tiếng Trung qua tình huống mua sắm & làm quen tại lớp.',
      '你好 (Nǐ hǎo - Xin chào) · 谢谢 (Xièxie - Cảm ơn)',
      'Trong tiếng Trung giao tiếp, cụm "谢谢 (Xièxie)" dùng để nói gì?',
      '["Xin lỗi", "Cảm ơn", "Hẹn gặp lại", "Chào buổi sáng"]'::jsonb,
      1,
      v_author_id,
      'APPROVED',
      v_author_id,
      now()
    );
  END IF;
END $$;
