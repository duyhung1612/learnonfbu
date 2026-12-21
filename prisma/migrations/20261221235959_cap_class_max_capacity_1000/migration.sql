-- Chuẩn hóa giới hạn sĩ số tối đa 1.000 sinh viên/lớp (giữ nguyên toàn bộ sinh viên và lượt ghi danh hiện có)
ALTER TABLE "Class" ALTER COLUMN "maxCapacity" SET DEFAULT 1000;

UPDATE "Class" c
SET "maxCapacity" = GREATEST(
  1000,
  (
    SELECT COUNT(*)::int
    FROM "ClassEnrollment" e
    WHERE e."classId" = c."id"
      AND e."approvalStatus" = 'APPROVED'
  )
)
WHERE c."maxCapacity" > 1000;
