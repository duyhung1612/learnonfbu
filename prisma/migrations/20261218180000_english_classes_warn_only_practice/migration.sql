-- Đặt mặc định Chế độ hiện đáp án = Ôn tập (hiện ngay từng câu) và Chống chuyển tab = Chỉ cảnh báo & ghi nhận số lần
ALTER TABLE "Exam" ALTER COLUMN "revealMode" SET DEFAULT 'PRACTICE_IMMEDIATE';
ALTER TABLE "Exam" ALTER COLUMN "antiCheatMode" SET DEFAULT 'WARN_ONLY';

-- Cập nhật toàn bộ các bài hiện có thuộc 11 lớp Tiếng Anh (bỏ qua KTC và NCKH)
UPDATE "Exam" AS e
SET
  "antiCheatMode" = 'WARN_ONLY',
  "revealMode" = 'PRACTICE_IMMEDIATE',
  "updatedAt" = CURRENT_TIMESTAMP
WHERE EXISTS (
  SELECT 1
  FROM "ExamClass" AS ec
  JOIN "Class" AS c ON c."id" = ec."classId"
  WHERE ec."examId" = e."id"
    AND c."code" IN (
      'TA1',
      'TA2',
      'TA3',
      'CN01',
      'CN02',
      'CN-CNTT1',
      'DTA204901',
      'DTA204904',
      'DTA204905',
      'TA2CN',
      'TA2TQ'
    )
)
AND (
  e."antiCheatMode" <> 'WARN_ONLY'
  OR e."revealMode" <> 'PRACTICE_IMMEDIATE'
);
