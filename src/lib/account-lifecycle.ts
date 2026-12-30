import { Prisma, UserStatus } from "@prisma/client";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { prisma } from "@/lib/db/prisma";
import { formatVietnamDateTime } from "@/lib/vn-time";
import { recordAccessLogAsync } from "@/lib/access-log";
import { finalizeAttempt } from "@/lib/attempt-service";
import {
  sendAccountLockedEmail,
  sendAccountUnlockedEmail,
  sendTeacherRelatedStudentLifecycleEmail,
} from "@/lib/email";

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
  excludeUserIds?: string[];
}): Promise<number> {
  const excluded = Array.from(
    new Set((params.excludeUserIds ?? []).filter(Boolean))
  );
  const admins = await prisma.user
    .findMany({
      where: {
        role: "ADMIN",
        status: "ACTIVE",
        deletedAt: null,
        ...(excluded.length > 0 ? { id: { notIn: excluded } } : {}),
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

export interface RelatedTeacherContact {
  id: string;
  fullName: string;
  username: string;
  email: string | null;
  emailNotificationsEnabled: boolean;
  classCodes: string[];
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
}): Promise<{
  classCodes: string[];
  notifiedTeachers: number;
  relatedTeachers: RelatedTeacherContact[];
}> {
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
  const teacherClassCodesMap = new Map<string, Set<string>>();
  for (const c of classes) {
    if (!c.teacherId) continue;
    if (c.teacherId === params.actorId || c.teacherId === params.studentId) {
      continue;
    }
    let set = teacherClassCodesMap.get(c.teacherId);
    if (!set) {
      set = new Set<string>();
      teacherClassCodesMap.set(c.teacherId, set);
    }
    set.add(c.code);
  }
  const teacherIds = Array.from(teacherClassCodesMap.keys());

  const activeTeachers =
    teacherIds.length > 0
      ? await prisma.user
          .findMany({
            where: {
              id: { in: teacherIds },
              status: "ACTIVE",
              deletedAt: null,
            },
            select: {
              id: true,
              fullName: true,
              username: true,
              email: true,
              emailNotificationsEnabled: true,
            },
          })
          .catch(() => [])
      : [];

  const relatedTeachers: RelatedTeacherContact[] = activeTeachers.map((t) => ({
    id: t.id,
    fullName: t.fullName,
    username: t.username,
    email: t.email,
    emailNotificationsEnabled: t.emailNotificationsEnabled,
    classCodes: Array.from(teacherClassCodesMap.get(t.id) ?? classCodes),
  }));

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

  for (const teacher of relatedTeachers) {
    const tClassLabel =
      teacher.classCodes.length > 0
        ? teacher.classCodes.join(", ")
        : classCodes.join(", ");
    const teacherMsg = tClassLabel
      ? `${params.messageForTeacher} (Lớp: ${tClassLabel})`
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
  return {
    classCodes,
    notifiedTeachers: relatedTeachers.length,
    relatedTeachers,
  };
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
      ? `/admin/users?q=${encodeURIComponent(student.username)}&highlightUser=${encodeURIComponent(student.username)}`
      : "/admin/users?status=LOCKED",
    refId: `tab_lock:${params.attemptId}`,
  });

  if (student) {
    const teacherIds = Array.from(
      new Set(
        effectiveClasses
          .map((c) => c.teacherId)
          .filter((tid): tid is string => Boolean(tid))
      )
    );
    if (teacherIds.length > 0) {
      await createDedupedUserNotifications(
        teacherIds.map((teacherId) => ({
          userId: teacherId,
          type: "TEACHER_STUDENT_STATUS_NOTICE",
          title: `SV tự khóa 3 ngày: ${studentDisplay}`,
          message: `Sinh viên ${studentDisplay} rời tab ${params.tabSwitchCount} lần ở bài "${params.examTitle}" (Lớp: ${classSummary}). Tài khoản bị khóa đến ${unlockFormatted} (giờ VN).`,
          actionUrl: `/teacher/students?q=${encodeURIComponent(student.username)}&highlightUser=${encodeURIComponent(student.username)}`,
          refId: `tab_lock:${params.attemptId}`,
        }))
      );
    }
  }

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

export async function autoUnlockSingleExpiredUser(params: {
  userId: string;
  now?: Date;
  ipAddress?: string | null;
  xffChain?: string | null;
  sendEmails?: boolean;
}): Promise<boolean> {
  const now = params.now ?? new Date();
  const target = await prisma.user.findUnique({
    where: { id: params.userId },
    select: {
      id: true,
      fullName: true,
      username: true,
      email: true,
      role: true,
      status: true,
      deletedAt: true,
      lockedAt: true,
      lockedUntil: true,
      lockReason: true,
    },
  });
  if (
    !target ||
    target.deletedAt ||
    target.status !== "LOCKED" ||
    !target.lockedUntil ||
    target.lockedUntil.getTime() > now.getTime()
  ) {
    return false;
  }

  const updated = await prisma.user.updateMany({
    where: {
      id: target.id,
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
  });
  if (updated.count === 0) return false;

  const unlockedAtText = formatVietnamDateTime(now);
  const prevLockStartText = target.lockedAt
    ? formatVietnamDateTime(target.lockedAt)
    : null;
  const prevLockEndText = formatVietnamDateTime(target.lockedUntil);
  const prevReasonText = target.lockReason?.trim() || null;
  const dedupSuffix = target.lockedUntil.toISOString().slice(0, 19);

  const notifRes = await notifyStudentAndClassTeachers({
    studentId: target.id,
    studentName: target.fullName,
    studentUsername: target.username,
    typeForStudent: "ACCOUNT_UNLOCKED",
    titleForStudent: "Tài khoản đã tự động mở khóa",
    messageForStudent: `Hết thời hạn khóa${
      prevLockStartText ? ` (bắt đầu: ${prevLockStartText}, hết hạn: ${prevLockEndText})` : ` (${prevLockEndText})`
    }${
      prevReasonText ? `. Lý do khóa cũ: ${prevReasonText}` : ""
    }. Tài khoản đã tự động mở khóa lúc ${unlockedAtText} — toàn bộ lớp, điểm và lượt làm bài được giữ nguyên.`,
    titleForTeacher: `SV tự mở khóa hết hạn: ${target.fullName} (${target.username})`,
    messageForTeacher: `Tài khoản ${target.fullName} (${target.username}) đã hết hạn khóa (${prevLockEndText}) và tự động mở khóa lúc ${unlockedAtText}.${
      prevReasonText ? ` Lý do khóa cũ: ${prevReasonText}.` : ""
    }`,
    actionUrlForStudent:
      target.role === "TEACHER"
        ? "/teacher"
        : target.role === "ADMIN"
        ? "/admin"
        : "/student/classes",
    actionUrlForTeacher: `/teacher/students?q=${encodeURIComponent(target.username)}&highlightUser=${encodeURIComponent(target.username)}`,
    refId: `account_auto_unlocked:${target.id}:${dedupSuffix}`,
  });

  if (params.sendEmails !== false) {
    if (target.email) {
      await sendAccountUnlockedEmail({
        dedupKey: `account_auto_unlocked:${target.id}:${dedupSuffix}`,
        userId: target.id,
        email: target.email,
        fullName: target.fullName,
        username: target.username,
        unlockedAt: now,
        isAutoUnlock: true,
        previousLockedAt: target.lockedAt,
        previousLockedUntil: target.lockedUntil,
        previousLockReason: prevReasonText,
        actorLabel: "Hệ thống tự động mở khóa khi hết thời hạn",
      }).catch(() => null);
    }

    if (target.role === "STUDENT" && notifRes.relatedTeachers.length > 0) {
      await Promise.allSettled(
        notifRes.relatedTeachers
          .filter((t) => Boolean(t.email) && t.emailNotificationsEnabled)
          .map((teacher) =>
            sendTeacherRelatedStudentLifecycleEmail({
              dedupKey: `teacher_auto_unlock:${teacher.id}:${target.id}:${dedupSuffix}`,
              teacherId: teacher.id,
              teacherEmail: teacher.email,
              teacherName: teacher.fullName,
              studentFullName: target.fullName,
              studentUsername: target.username,
              classCodes: teacher.classCodes,
              eventKind: "AUTO_UNLOCKED",
              startedAt: target.lockedAt ?? now,
              expiresAt: target.lockedUntil,
              reason: prevReasonText,
              actorLabel: "Hệ thống tự động mở khóa khi hết thời hạn",
            })
          )
      );
    }
  }

  recordAccessLogAsync({
    userId: target.id,
    username: target.username,
    action: "AUTO_UNLOCK_EXPIRED_LOCK",
    detail: `Tự động mở khóa tài khoản ${target.username} (${target.fullName}) lúc ${unlockedAtText} do hết thời hạn khóa${
      prevLockStartText ? ` (bắt đầu khóa: ${prevLockStartText}, hết hạn: ${prevLockEndText})` : ` (hết hạn: ${prevLockEndText})`
    }${prevReasonText ? ` · Lý do cũ: ${prevReasonText}` : ""}`,
    ipAddress: params.ipAddress ?? null,
    xffChain: params.xffChain ?? null,
  });

  revalidateCacheTagsNow(
    CACHE_TAGS.studentStatusCounts,
    CACHE_TAGS.classes,
    CACHE_TAGS.leaderboard,
    CACHE_TAGS.homePublic
  );

  return true;
}

export async function reconcileExpiredLockedUsers(
  now: Date = new Date()
): Promise<number> {
  const expiredLocked = await prisma.user.findMany({
    where: {
      deletedAt: null,
      status: "LOCKED",
      lockedUntil: { not: null, lte: now },
    },
    select: { id: true },
    take: 50,
    orderBy: { lockedUntil: "asc" },
  });

  if (expiredLocked.length === 0) return 0;

  let unlockedCount = 0;
  for (const row of expiredLocked) {
    const ok = await autoUnlockSingleExpiredUser({ userId: row.id, now }).catch(
      () => false
    );
    if (ok) unlockedCount += 1;
  }
  return unlockedCount;
}

export async function reconcileExpiredUserStates(now: Date = new Date()): Promise<{
  expiredPremiumCount: number;
  autoUnlockedCount: number;
}> {
  const [premRes, autoUnlockedCount] = await Promise.all([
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
    reconcileExpiredLockedUsers(now),
  ]);

  if (premRes.count > 0) {
    revalidateCacheTagsNow(
      CACHE_TAGS.studentStatusCounts,
      CACHE_TAGS.leaderboard,
      CACHE_TAGS.homePublic
    );
  }

  return {
    expiredPremiumCount: premRes.count,
    autoUnlockedCount,
  };
}

export function buildUserClassFilterSql(includeDeleted: boolean): Prisma.Sql {
  return includeDeleted
    ? Prisma.sql`u."deletedAt" IS NOT NULL`
    : Prisma.sql`u."deletedAt" IS NULL`;
}
