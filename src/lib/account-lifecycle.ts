import { Prisma, UserStatus } from "@prisma/client";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { prisma } from "@/lib/db/prisma";
import { formatVietnamDateTime } from "@/lib/vn-time";
import { recordAccessLogAsync } from "@/lib/access-log";
import { finalizeAttempt } from "@/lib/attempt-service";
import { sendAccountLockedEmail } from "@/lib/email";

export const TAB_SWITCH_AUTO_LOCK_THRESHOLD = 30;
export const TAB_SWITCH_LOCK_DAYS = 3;
export const DAY_MS = 24 * 60 * 60 * 1000;

export { isEffectivePremium } from "@/lib/account-tier";

export function isTempLockExpired(
  user: {
    status: UserStatus;
    lockedUntil?: Date | string | null;
    deletedAt?: Date | string | null;
  },
  now: Date = new Date()
): boolean {
  if (user.deletedAt) return false;
  if (user.status !== "LOCKED") return false;
  if (!user.lockedUntil) return false;
  const until =
    user.lockedUntil instanceof Date
      ? user.lockedUntil
      : new Date(user.lockedUntil);
  if (Number.isNaN(until.getTime())) return false;
  return until.getTime() <= now.getTime();
}

export function buildAccountLockedMessage(params: {
  lockReason?: string | null;
  lockedUntil?: Date | string | null;
}): string {
  const reason =
    params.lockReason?.trim() || "Tài khoản đang bị tạm khóa bởi Quản trị viên.";
  if (params.lockedUntil) {
    const formatted = formatVietnamDateTime(params.lockedUntil);
    return `Tài khoản của bạn đang bị khóa.\nLý do: ${reason}\nThời gian mở khóa: ${formatted} (giờ Việt Nam).`;
  }
  return `Tài khoản của bạn đang bị khóa vĩnh viễn.\nLý do: ${reason}\nVui lòng liên hệ Quản trị viên để được hỗ trợ.`;
}

export interface DedupedNotificationInput {
  userId: string;
  type: string;
  title: string;
  message: string;
  amountCoins?: number | null;
  note?: string | null;
  actionUrl?: string | null;
  refId?: string | null;
  createdById?: string | null;
}

export async function createDedupedUserNotifications(
  items: DedupedNotificationInput[]
): Promise<number> {
  if (items.length === 0) return 0;
  let written = 0;
  const now = new Date();

  for (const item of items) {
    if (!item.userId) continue;
    try {
      if (item.refId) {
        const existing = await prisma.userNotification.findFirst({
          where: {
            userId: item.userId,
            type: item.type,
            refId: item.refId,
            dismissedAt: null,
          },
          select: { id: true },
        });
        if (existing) {
          await prisma.userNotification.update({
            where: { id: existing.id },
            data: {
              title: item.title,
              message: item.message,
              amountCoins: item.amountCoins ?? null,
              note: item.note ?? null,
              actionUrl: item.actionUrl ?? null,
              createdAt: now,
            },
          });
          written += 1;
          continue;
        }
      }
      await prisma.userNotification.create({
        data: {
          userId: item.userId,
          type: item.type,
          title: item.title,
          message: item.message,
          amountCoins: item.amountCoins ?? null,
          note: item.note ?? null,
          actionUrl: item.actionUrl ?? null,
          refId: item.refId ?? null,
          createdById: item.createdById ?? null,
        },
      });
      written += 1;
    } catch {
      // Lỗi tạo thông báo không được làm hỏng thao tác nghiệp vụ chính
    }
  }
  return written;
}

export async function notifyAllAdmins(params: {
  type: string;
  title: string;
  message: string;
  note?: string | null;
  actionUrl?: string | null;
  refId?: string | null;
  createdById?: string | null;
}): Promise<number> {
  const admins = await prisma.user
    .findMany({
      where: {
        role: "ADMIN",
        status: "ACTIVE",
        deletedAt: null,
      },
      select: { id: true },
    })
    .catch(() => []);
  if (admins.length === 0) return 0;

  return createDedupedUserNotifications(
    admins.map((admin) => ({
      userId: admin.id,
      type: params.type,
      title: params.title,
      message: params.message,
      note: params.note ?? null,
      actionUrl: params.actionUrl ?? null,
      refId: params.refId ?? null,
      createdById: params.createdById ?? null,
    }))
  );
}

export async function notifyStudentAndClassTeachers(params: {
  studentId: string;
  studentName: string;
  studentUsername: string;
  typeForStudent: string;
  titleForStudent: string;
  messageForStudent: string;
  amountCoinsForStudent?: number | null;
  typeForTeacher?: string;
  titleForTeacher: string;
  messageForTeacher: string;
  note?: string | null;
  actionUrlForStudent?: string | null;
  actionUrlForTeacher?: string | null;
  refId?: string | null;
  actorId?: string | null;
  skipStudent?: boolean;
  presetClasses?: Array<{ code: string; name: string; teacherId: string | null }>;
}): Promise<{ classCodes: string[]; notifiedTeachers: number }> {
  const classes =
    params.presetClasses ??
    (await prisma.classEnrollment
      .findMany({
        where: {
          studentId: params.studentId,
          approvalStatus: "APPROVED",
        },
        select: {
          class: {
            select: { code: true, name: true, teacherId: true },
          },
        },
      })
      .then((rows) => rows.map((r) => r.class))
      .catch(() => []));

  const classCodes = Array.from(new Set(classes.map((c) => c.code)));
  const teacherIds = Array.from(
    new Set(
      classes
        .map((c) => c.teacherId)
        .filter(
          (tid): tid is string =>
            Boolean(tid) && tid !== params.actorId && tid !== params.studentId
        )
    )
  );

  const activeTeachers =
    teacherIds.length > 0
      ? await prisma.user
          .findMany({
            where: {
              id: { in: teacherIds },
              status: "ACTIVE",
              deletedAt: null,
            },
            select: { id: true },
          })
          .catch(() => [])
      : [];

  const classLabel = classCodes.length > 0 ? classCodes.join(", ") : "";
  const items: DedupedNotificationInput[] = [];

  if (!params.skipStudent) {
    items.push({
      userId: params.studentId,
      type: params.typeForStudent,
      title: params.titleForStudent,
      message: params.messageForStudent,
      amountCoins: params.amountCoinsForStudent ?? null,
      note: params.note ?? null,
      actionUrl: params.actionUrlForStudent ?? "/student/profile",
      refId: params.refId ?? null,
      createdById: params.actorId ?? null,
    });
  }

  for (const teacher of activeTeachers) {
    const teacherMsg = classLabel
      ? `${params.messageForTeacher} (Lớp: ${classLabel})`
      : params.messageForTeacher;
    items.push({
      userId: teacher.id,
      type: params.typeForTeacher ?? "TEACHER_STUDENT_STATUS_NOTICE",
      title: params.titleForTeacher,
      message: teacherMsg,
      note: params.note ?? null,
      actionUrl: params.actionUrlForTeacher ?? "/teacher/students",
      refId: params.refId ?? null,
      createdById: params.actorId ?? null,
    });
  }

  await createDedupedUserNotifications(items);
  return { classCodes, notifiedTeachers: activeTeachers.length };
}

export async function maybeAutoLockStudentForTabSwitch(params: {
  attemptId: string;
  studentId: string;
  examId: string;
  examTitle: string;
  tabSwitchCount: number;
  now?: Date;
  skipFinalize?: boolean;
  ipAddress?: string | null;
  xffChain?: string | null;
}): Promise<{
  triggered: boolean;
  lockedNow: boolean;
  alreadyLocked: boolean;
  lockReason: string;
  lockedUntil: Date;
}> {
  const now = params.now ?? new Date();
  const lockedUntil = new Date(now.getTime() + TAB_SWITCH_LOCK_DAYS * DAY_MS);
  const lockReason = `Rời tab / ra ngoài màn hình ${params.tabSwitchCount} lần trong bài "${params.examTitle}" (vượt ngưỡng ${TAB_SWITCH_AUTO_LOCK_THRESHOLD} lần).`;

  if (params.tabSwitchCount < TAB_SWITCH_AUTO_LOCK_THRESHOLD) {
    return {
      triggered: false,
      lockedNow: false,
      alreadyLocked: false,
      lockReason,
      lockedUntil,
    };
  }

  const lockResult = await prisma.user.updateMany({
    where: {
      id: params.studentId,
      role: "STUDENT",
      deletedAt: null,
      status: { not: "LOCKED" },
    },
    data: {
      status: "LOCKED",
      lockedAt: now,
      lockedUntil,
      lockReason,
      lockedById: null,
      tokenVersion: { increment: 1 },
    },
  });

  if (lockResult.count === 0) {
    const existing = await prisma.user
      .findUnique({
        where: { id: params.studentId },
        select: { lockedUntil: true, lockReason: true },
      })
      .catch(() => null);
    return {
      triggered: true,
      lockedNow: false,
      alreadyLocked: true,
      lockReason: existing?.lockReason || lockReason,
      lockedUntil: existing?.lockedUntil || lockedUntil,
    };
  }

  // Chốt bài an toàn để lưu lại đáp án đã làm trước khi khóa
  if (!params.skipFinalize) {
    await finalizeAttempt(params.attemptId, "AUTO_SUBMITTED").catch(() => null);
  }

  const [student, examClasses, studentEnrollments] = await Promise.all([
    prisma.user.findUnique({
      where: { id: params.studentId },
      select: { id: true, fullName: true, username: true, email: true },
    }),
    prisma.examClass.findMany({
      where: { examId: params.examId },
      select: { classId: true, class: { select: { code: true, name: true } } },
    }),
    prisma.classEnrollment.findMany({
      where: { studentId: params.studentId, approvalStatus: "APPROVED" },
      select: {
        classId: true,
        class: { select: { code: true, name: true, teacherId: true } },
      },
    }),
  ]);

  const examClassIdSet = new Set(examClasses.map((ec) => ec.classId));
  const matchedClasses = studentEnrollments
    .filter((enr) => examClassIdSet.has(enr.classId))
    .map((enr) => enr.class);
  const effectiveClasses =
    matchedClasses.length > 0
      ? matchedClasses
      : studentEnrollments.map((enr) => enr.class);
  const classSummary =
    effectiveClasses.length > 0
      ? effectiveClasses.map((c) => c.code).join(", ")
      : "Chưa xếp lớp";

  const unlockFormatted = formatVietnamDateTime(lockedUntil);
  const studentDisplay = student
    ? `${student.fullName} (${student.username})`
    : params.studentId;

  await notifyAllAdmins({
    type: "ADMIN_ANTI_CHEAT_LOCK",
    title: `Tự khóa 3 ngày: ${studentDisplay}`,
    message: `Sinh viên ${studentDisplay} rời tab ${params.tabSwitchCount} lần ở bài "${params.examTitle}" (Lớp: ${classSummary}). Tài khoản bị khóa đến ${unlockFormatted} (giờ VN).`,
    actionUrl: student
      ? `/admin/users?q=${encodeURIComponent(student.username)}`
      : "/admin/users?status=LOCKED",
    refId: `tab_lock:${params.attemptId}`,
  });

  if (student?.email) {
    await sendAccountLockedEmail({
      dedupKey: `account_locked_tab_switch:${params.attemptId}`,
      userId: student.id,
      email: student.email,
      fullName: student.fullName,
      username: student.username,
      reason: `Ra/vào tab ${params.tabSwitchCount} lần trong bài "${params.examTitle}" (Lớp: ${classSummary})`,
      lockedAt: now,
      lockedUntil,
      durationDays: TAB_SWITCH_LOCK_DAYS,
    }).catch(() => null);
  }

  recordAccessLogAsync({
    userId: params.studentId,
    username: student?.username || params.studentId,
    action: "ANTI_CHEAT_AUTO_LOCK_3D",
    examId: params.examId,
    detail: `Tự động khóa 3 ngày (đến ${unlockFormatted}) vì ra/vào tab ${params.tabSwitchCount} lần trong bài "${params.examTitle}" (Lớp: ${classSummary})`,
    ipAddress: params.ipAddress ?? null,
    xffChain: params.xffChain ?? null,
  });

  revalidateCacheTagsNow(
    CACHE_TAGS.studentStatusCounts,
    CACHE_TAGS.leaderboard,
    CACHE_TAGS.homePublic
  );

  return {
    triggered: true,
    lockedNow: true,
    alreadyLocked: false,
    lockReason,
    lockedUntil,
  };
}

export async function reconcileExpiredUserStates(now: Date = new Date()): Promise<{
  expiredPremiumCount: number;
  autoUnlockedCount: number;
}> {
  const [premRes, unlockRes] = await Promise.all([
    prisma.user.updateMany({
      where: {
        isPremium: true,
        premiumExpiresAt: { not: null, lte: now },
      },
      data: {
        isPremium: false,
        premiumExpiresAt: null,
      },
    }),
    prisma.user.updateMany({
      where: {
        deletedAt: null,
        status: "LOCKED",
        lockedUntil: { not: null, lte: now },
      },
      data: {
        status: "ACTIVE",
        lockedAt: null,
        lockedUntil: null,
        lockReason: null,
        lockedById: null,
      },
    }),
  ]);

  if (premRes.count > 0 || unlockRes.count > 0) {
    revalidateCacheTagsNow(
      CACHE_TAGS.studentStatusCounts,
      CACHE_TAGS.leaderboard,
      CACHE_TAGS.homePublic
    );
  }

  return {
    expiredPremiumCount: premRes.count,
    autoUnlockedCount: unlockRes.count,
  };
}

export function buildUserClassFilterSql(includeDeleted: boolean): Prisma.Sql {
  return includeDeleted
    ? Prisma.sql`u."deletedAt" IS NOT NULL`
    : Prisma.sql`u."deletedAt" IS NULL`;
}
