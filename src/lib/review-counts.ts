import { Prisma } from "@prisma/client";

export const OTHER_REVIEW_CLASS_BUCKET_ID = "__other__";

export interface ReviewClassLite {
  id: string;
  code: string;
  name: string;
}

/**
 * Điều kiện Prisma duy nhất cho một thẻ ôn tập "cần ôn" hiển thị ở trang Ôn tập & đếm ở Chuông/Menu:
 * câu sai (lastResultCorrect = false) HOẶC chưa chắc (isUnsure = true) HOẶC đến hạn (nextReviewAt <= now),
 * thuộc bài kiểm tra chưa bị xóa, đang mở/đã đóng và đã mở đáp án.
 */
export function buildActionableReviewCardWhere(
  userId: string,
  now: Date = new Date()
): Prisma.ReviewCardWhereInput {
  return {
    userId,
    OR: [
      { lastResultCorrect: false },
      { isUnsure: true },
      { nextReviewAt: { lte: now } },
    ],
    exam: {
      deletedAt: null,
      status: { in: ["PUBLISHED", "CLOSED"] },
      OR: [
        { revealMode: { not: "EXAM_AFTER_CLOSE" } },
        { closeAt: null },
        { closeAt: { lte: now } },
      ],
    },
  };
}

/**
 * Điều kiện SQL duy nhất tương đương 100% với buildActionableReviewCardWhere.
 * Dùng chung cho Chuông, Badge Menu, trang Bài học, trang Tiến độ và API cập nhật sau khi ôn thẻ.
 * Đếm trực tiếp theo ReviewCard (unique [userId, questionId]) nên KHÔNG bao giờ cộng trùng khi nhiều lớp dùng chung 1 đề.
 */
export function getActionableReviewCardCondSql(
  userId: string,
  now: Date = new Date(),
  rcAlias = "rc",
  examAlias = "e"
): Prisma.Sql {
  const rc = Prisma.raw(rcAlias);
  const ex = Prisma.raw(examAlias);
  return Prisma.sql`
    ${rc}."userId" = ${userId}
    AND (
      ${rc}."lastResultCorrect" = false
      OR ${rc}."isUnsure" = true
      OR ${rc}."nextReviewAt" <= ${now}
    )
    AND ${ex}."deletedAt" IS NULL
    AND ${ex}."status" IN ('PUBLISHED', 'CLOSED')
    AND (
      ${ex}."revealMode" <> 'EXAM_AFTER_CLOSE'
      OR ${ex}."closeAt" IS NULL
      OR ${ex}."closeAt" <= ${now}
    )
  `;
}

/**
 * Phân mỗi đề dùng chung nhiều lớp vào ĐÚNG 1 lớp đại diện duy nhất (theo thứ tự lớp SV đã vào trước,
 * rồi theo mã lớp tăng dần) để tổng số câu cần ôn trên tất cả thẻ lớp === tổng số câu cần ôn duy nhất,
 * tuyệt đối không cộng trùng cùng 1 đề vào 2 lớp.
 */
export function resolvePrimaryReviewClass(params: {
  assignedClasses: ReviewClassLite[];
  enrolledClassIdSet: Set<string>;
}): { primary: ReviewClassLite; sharedWithCodes: string[] } {
  const sortClasses = (list: ReviewClassLite[]) =>
    [...list].sort(
      (a, b) =>
        a.code.localeCompare(b.code, "vi") || a.id.localeCompare(b.id)
    );

  const uniqueById = new Map<string, ReviewClassLite>();
  for (const cls of params.assignedClasses) {
    if (!uniqueById.has(cls.id)) uniqueById.set(cls.id, cls);
  }
  const uniqueAssigned = sortClasses(Array.from(uniqueById.values()));
  const enrolledMatched = uniqueAssigned.filter((c) =>
    params.enrolledClassIdSet.has(c.id)
  );

  if (enrolledMatched.length > 0) {
    const [primary, ...rest] = enrolledMatched;
    return {
      primary,
      sharedWithCodes: rest.map((c) => c.code),
    };
  }

  if (uniqueAssigned.length > 0) {
    const [primary, ...rest] = uniqueAssigned;
    return {
      primary,
      sharedWithCodes: rest.map((c) => c.code),
    };
  }

  return {
    primary: {
      id: OTHER_REVIEW_CLASS_BUCKET_ID,
      code: "KHAC",
      name: "Bài giao riêng / Khác",
    },
    sharedWithCodes: [],
  };
}
