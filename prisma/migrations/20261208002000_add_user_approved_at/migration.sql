-- AlterTable
ALTER TABLE "User" ADD COLUMN "approvedAt" TIMESTAMP(3);

-- Backfill approvedAt from historical AccessLog approval events when available
UPDATE "User" u
SET "approvedAt" = sub."approvedAt"
FROM (
  SELECT u2."id", MAX(al."createdAt") AS "approvedAt"
  FROM "User" u2
  JOIN "AccessLog" al ON (
    (al."action" = 'ADMIN_APPROVE_USER' AND al."detail" LIKE ('Cập nhật ' || u2."username" || ':%'))
    OR (al."action" = 'TEACHER_APPROVE_STUDENT' AND al."detail" LIKE ('% ' || u2."username" || ' (%'))
    OR (
      al."action" IN ('ADMIN_BATCH_APPROVE', 'TEACHER_BATCH_APPROVE')
      AND (
        al."detail" LIKE ('%: ' || u2."username")
        OR al."detail" LIKE ('%: ' || u2."username" || ',%')
        OR al."detail" LIKE ('%, ' || u2."username")
        OR al."detail" LIKE ('%, ' || u2."username" || ',%')
        OR al."detail" LIKE ('%, ' || u2."username" || ' (%')
      )
    )
  )
  GROUP BY u2."id"
) sub
WHERE u."id" = sub."id"
  AND u."status" <> 'PENDING';

-- Fallback for previously created/imported ACTIVE or LOCKED accounts without an approval log
UPDATE "User"
SET "approvedAt" = "createdAt"
WHERE "status" <> 'PENDING'
  AND "approvedAt" IS NULL;
