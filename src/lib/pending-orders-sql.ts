import { Prisma } from "@prisma/client";
import {
  getTodayVietnamDateKey,
  shiftVietnamDateKey,
} from "@/lib/dashboard-analytics";

export const AUTO_PASSWORD_RESET_DETAIL_PREFIX =
  "Đã tự động sinh mật khẩu tạm";

export function getPendingPasswordResetSince(): Date {
  return new Date(
    `${shiftVietnamDateKey(getTodayVietnamDateKey(), -6)}T00:00:00.000+07:00`
  );
}

/**
 * Điều kiện chuẩn duy nhất cho yêu cầu quên mật khẩu đang chờ Admin xử lý thủ công
 * (loại trừ các dòng hệ thống đã tự động sinh mật khẩu tạm qua Gmail).
 */
export function getPendingPasswordResetCondSql(
  since: Date = getPendingPasswordResetSince()
): Prisma.Sql {
  const autoPattern = `${AUTO_PASSWORD_RESET_DETAIL_PREFIX}%`;
  return Prisma.sql`
    "action" = 'PASSWORD_RESET_REQUEST'
    AND "createdAt" >= ${since}
    AND COALESCE("detail", '') NOT LIKE ${autoPattern}
  `;
}

/**
 * Điều kiện Prisma duy nhất cho tài khoản sinh viên đăng ký đang CHỜ DUYỆT.
 * Dùng chung cho Chuông, Badge Tài khoản, Banner /admin và Banner /admin/users.
 */
export const ADMIN_ACTIONABLE_PENDING_USER_WHERE: Prisma.UserWhereInput = {
  role: "STUDENT",
  status: "PENDING",
  isTestAccount: false,
  deletedAt: null,
};

/**
 * Điều kiện chuẩn duy nhất cho 1 đơn mua/đăng ký lớp thực sự đang CHỜ DUYỆT
 * (dùng chung cho chuông thông báo, badge menu, /teacher/classes, /admin/feedback, /teacher, /admin).
 * Được bọc trong hàm để không bao giờ chạy Prisma.sql ở thời điểm nạp module.
 */
export function getActionablePendingOrderCondSql(): Prisma.Sql {
  return Prisma.sql`
    o."approvalStatus" = 'PENDING'
    AND o."status" IN ('PENDING', 'CONFIRMED')
    AND NOT EXISTS (SELECT 1 FROM "ToeicOrder" t WHERE t."orderId" = o."id")
    AND NOT (
      o."orderType" <> 'EXTRA_ATTEMPTS'
      AND EXISTS (
        SELECT 1
        FROM "ClassEnrollment" ce_p
        INNER JOIN "User" su_p ON su_p."id" = ce_p."studentId"
        LEFT JOIN "User" ou_p ON ou_p."id" = o."userId"
        WHERE ce_p."classId" = o."classId"
          AND ce_p."approvalStatus" = 'APPROVED'
          AND su_p."isTestAccount" = false
          AND su_p."deletedAt" IS NULL
          AND (
            (ou_p."id" IS NOT NULL AND ou_p."role" = 'STUDENT' AND UPPER(TRIM(su_p."username")) = UPPER(TRIM(ou_p."username")))
            OR (o."studentCode" IS NOT NULL AND UPPER(TRIM(su_p."username")) = UPPER(TRIM(o."studentCode")))
          )
      )
      AND (
        o."extraClassId" IS NULL
        OR EXISTS (
          SELECT 1
          FROM "ClassEnrollment" ce_e
          INNER JOIN "User" su_e ON su_e."id" = ce_e."studentId"
          LEFT JOIN "User" ou_e ON ou_e."id" = o."userId"
          WHERE ce_e."classId" = o."extraClassId"
            AND ce_e."approvalStatus" = 'APPROVED'
            AND su_e."isTestAccount" = false
            AND su_e."deletedAt" IS NULL
            AND (
              (ou_e."id" IS NOT NULL AND ou_e."role" = 'STUDENT' AND UPPER(TRIM(su_e."username")) = UPPER(TRIM(ou_e."username")))
              OR (o."studentCode" IS NOT NULL AND UPPER(TRIM(su_e."username")) = UPPER(TRIM(o."studentCode")))
            )
        )
      )
    )
  `;
}

/**
 * Yêu cầu vào lớp (ClassEnrollment PENDING) độc lập — không gắn với đơn trong ClassMaterialOrder
 * (đơn đang chờ đã tính ở pendingOrders; đơn đã hủy/từ chối/đã duyệt/đã vào lớp đều không được tính lại).
 */
export function getStandalonePendingEnrollmentCondSql(): Prisma.Sql {
  return Prisma.sql`
    ce."approvalStatus" = 'PENDING'
    AND u."isTestAccount" = false
    AND u."deletedAt" IS NULL
    AND (
      ce."sourceOrderId" IS NULL
      OR NOT EXISTS (
        SELECT 1
        FROM "ClassMaterialOrder" o
        WHERE o."id" = ce."sourceOrderId"
      )
    )
  `;
}

/**
 * Điều kiện lọc yêu cầu vào lớp đang chờ duyệt của 1 sinh viên (khớp giữa chuông sinh viên và /student/classes).
 * Loại trừ các dòng bị mồ côi có đơn gốc đã hủy/từ chối.
 */
export function getStudentActivePendingEnrollmentCondSql(): Prisma.Sql {
  return Prisma.sql`
    ce."approvalStatus" = 'PENDING'
    AND (
      ce."sourceOrderId" IS NULL
      OR NOT EXISTS (
        SELECT 1
        FROM "ClassMaterialOrder" o
        WHERE o."id" = ce."sourceOrderId"
          AND (o."status" = 'CANCELLED' OR o."approvalStatus" = 'REJECTED')
      )
    )
  `;
}
