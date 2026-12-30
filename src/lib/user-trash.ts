import { Role, UserStatus } from "@prisma/client";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { prisma } from "@/lib/db/prisma";
import { findUserCreationConflicts } from "@/lib/admin-user-create";
import { recordAccessLogAsync } from "@/lib/access-log";
import { notifyStudentAndClassTeachers } from "@/lib/account-lifecycle";
import {
  sendAccountPurgedEmail,
  sendTeacherRelatedStudentLifecycleEmail,
} from "@/lib/email";
import { formatVietnamDateTime } from "@/lib/vn-time";

export const USER_TRASH_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export function getUserPurgeDate(
  deletedAt: Date,
  retentionDays = USER_TRASH_RETENTION_DAYS
): Date {
  return new Date(deletedAt.getTime() + retentionDays * DAY_MS);
}

export function getUserTrashDaysRemaining(
  deletedAt: Date,
  now: Date = new Date(),
  retentionDays = USER_TRASH_RETENTION_DAYS
): number {
  const purgeAt = getUserPurgeDate(deletedAt, retentionDays);
  const diffMs = purgeAt.getTime() - now.getTime();
  if (diffMs <= 0) return 0;
  return Math.ceil(diffMs / DAY_MS);
}

export class UserTrashError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

export async function moveUserToTrash(params: {
  userId: string;
  actorId: string;
  reason?: string | null;
  now?: Date;
}): Promise<{
  id: string;
  fullName: string;
  originalUsername: string;
  originalEmail: string | null;
  originalPhone: string | null;
  role: Role;
  previousStatus: UserStatus;
  attemptsCount: number;
  createdExamsCount: number;
  createdLearningResourcesCount: number;
  deletedAt: Date;
  purgeAt: Date;
  reason: string | null;
  classes: Array<{ code: string; name: string; teacherId: string | null }>;
  managedClasses: Array<{ id: string; code: string; name: string }>;
}> {
  const now = params.now ?? new Date();
  const cleanReason = params.reason?.trim().slice(0, 300) || null;

  return prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({
      where: { id: params.userId },
      select: {
        id: true,
        username: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        deletedAt: true,
        enrollments: {
          where: { approvalStatus: "APPROVED" },
          select: {
            class: { select: { code: true, name: true, teacherId: true } },
          },
        },
        managedClasses: {
          select: { id: true, code: true, name: true },
        },
        _count: {
          select: {
            attempts: { where: { deletedAt: null } },
            createdExams: true,
            createdLearningResources: true,
          },
        },
      },
    });

    if (!target) {
      throw new UserTrashError(404, "Không tìm thấy tài khoản.");
    }
    if (target.deletedAt) {
      throw new UserTrashError(
        409,
        "Tài khoản này đã nằm trong thùng rác trước đó."
      );
    }

    // Xóa mềm vào thùng rác 30 ngày: giữ nguyên toàn bộ lớp, điểm, lượt làm bài,
    // đề kiểm tra & học liệu đã tạo để khi Admin khôi phục trong 30 ngày mọi thứ trở lại như cũ.
    // Sau 30 ngày nếu tự xóa vĩnh viễn, đề/học liệu (nếu có) sẽ tự chuyển quyền sang Admin.
    const trashUsername = `__trash_${target.id}`;
    await tx.user.update({
      where: { id: target.id },
      data: {
        deletedAt: now,
        deletedById: params.actorId,
        deletedReason: cleanReason,
        deletedOriginalUsername: target.username,
        deletedOriginalEmail: target.email,
        deletedOriginalPhone: target.phone,
        deletedPreviousStatus: target.status,
        username: trashUsername,
        email: null,
        phone: null,
        status: "LOCKED",
        tokenVersion: { increment: 1 },
      },
    });

    return {
      id: target.id,
      fullName: target.fullName,
      originalUsername: target.username,
      originalEmail: target.email,
      originalPhone: target.phone,
      role: target.role,
      previousStatus: target.status,
      attemptsCount: target._count.attempts,
      createdExamsCount: target._count.createdExams,
      createdLearningResourcesCount: target._count.createdLearningResources,
      deletedAt: now,
      purgeAt: getUserPurgeDate(now),
      reason: cleanReason,
      classes: target.enrollments.map((e) => e.class),
      managedClasses: target.managedClasses,
    };
  });
}

export async function restoreUserFromTrash(params: {
  userId: string;
  now?: Date;
}): Promise<{
  id: string;
  fullName: string;
  username: string;
  email: string | null;
  role: Role;
  status: UserStatus;
  deletedAt: Date;
  deletedReason: string | null;
  purgeAt: Date;
  restoredAt: Date;
  attemptsCount: number;
  classes: Array<{ code: string; name: string; teacherId: string | null }>;
  managedClasses: Array<{ id: string; code: string; name: string }>;
}> {
  const now = params.now ?? new Date();

  return prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({
      where: { id: params.userId },
      select: {
        id: true,
        fullName: true,
        username: true,
        role: true,
        deletedAt: true,
        deletedReason: true,
        deletedOriginalUsername: true,
        deletedOriginalEmail: true,
        deletedOriginalPhone: true,
        deletedPreviousStatus: true,
        lockedUntil: true,
        enrollments: {
          where: { approvalStatus: "APPROVED" },
          select: {
            class: { select: { code: true, name: true, teacherId: true } },
          },
        },
        managedClasses: {
          select: { id: true, code: true, name: true },
        },
        _count: {
          select: {
            attempts: { where: { deletedAt: null } },
          },
        },
      },
    });

    if (!target) {
      throw new UserTrashError(404, "Không tìm thấy tài khoản.");
    }
    if (!target.deletedAt) {
      throw new UserTrashError(409, "Tài khoản này không nằm trong thùng rác.");
    }
    const purgeAt = getUserPurgeDate(target.deletedAt);
    if (purgeAt <= now) {
      throw new UserTrashError(
        410,
        "Tài khoản đã quá hạn 30 ngày trong thùng rác và đang chờ tự xóa vĩnh viễn."
      );
    }

    const restoreUsername = target.deletedOriginalUsername || target.username;
    const restoreEmail = target.deletedOriginalEmail ?? null;
    const restorePhone = target.deletedOriginalPhone ?? null;

    const conflicts = await findUserCreationConflicts(tx, {
      excludeUserId: target.id,
      username: restoreUsername,
      email: restoreEmail,
      phone: restorePhone,
    });
    if (conflicts.length > 0) {
      throw new UserTrashError(
        409,
        `Không thể khôi phục do trùng dữ liệu với tài khoản mới đã đăng ký: ${conflicts
          .map((c) => c.message)
          .join(" ")}`
      );
    }

    const prevStatus = target.deletedPreviousStatus ?? "ACTIVE";
    const shouldKeepLocked =
      prevStatus === "LOCKED" &&
      (!target.lockedUntil || target.lockedUntil.getTime() > now.getTime());
    const nextStatus: UserStatus = shouldKeepLocked
      ? "LOCKED"
      : prevStatus === "PENDING"
      ? "PENDING"
      : prevStatus === "REJECTED"
      ? "REJECTED"
      : "ACTIVE";

    await tx.user.update({
      where: { id: target.id },
      data: {
        username: restoreUsername,
        email: restoreEmail,
        phone: restorePhone,
        status: nextStatus,
        deletedAt: null,
        deletedById: null,
        deletedReason: null,
        deletedOriginalUsername: null,
        deletedOriginalEmail: null,
        deletedOriginalPhone: null,
        deletedPreviousStatus: null,
        ...(nextStatus === "ACTIVE" && prevStatus === "LOCKED"
          ? {
              lockedAt: null,
              lockedUntil: null,
              lockReason: null,
              lockedById: null,
            }
          : {}),
      },
    });

    return {
      id: target.id,
      fullName: target.fullName,
      username: restoreUsername,
      email: restoreEmail,
      role: target.role,
      status: nextStatus,
      deletedAt: target.deletedAt,
      deletedReason: target.deletedReason ?? null,
      purgeAt,
      restoredAt: now,
      attemptsCount: target._count.attempts,
      classes: target.enrollments.map((e) => e.class),
      managedClasses: target.managedClasses,
    };
  });
}

async function resolveFallbackAdminId(
  preferredAdminId: string | null | undefined,
  excludingUserId: string
): Promise<string | null> {
  if (preferredAdminId && preferredAdminId !== excludingUserId) {
    const preferred = await prisma.user.findFirst({
      where: {
        id: preferredAdminId,
        role: Role.ADMIN,
        status: UserStatus.ACTIVE,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (preferred) return preferred.id;
  }
  const primary = await prisma.user.findFirst({
    where: {
      role: Role.ADMIN,
      status: UserStatus.ACTIVE,
      deletedAt: null,
      id: { not: excludingUserId },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true },
  });
  return primary?.id ?? null;
}

export async function purgeExpiredTrashedUsers(params?: {
  now?: Date;
  retentionDays?: number;
}): Promise<{
  checkedCount: number;
  purgedCount: number;
  skippedCount: number;
  purgedUsernames: string[];
}> {
  const now = params?.now ?? new Date();
  const retentionDays = params?.retentionDays ?? USER_TRASH_RETENTION_DAYS;
  const cutoff = new Date(now.getTime() - retentionDays * DAY_MS);

  const expiredUsers = await prisma.user.findMany({
    where: {
      deletedAt: { not: null, lte: cutoff },
    },
    select: {
      id: true,
      fullName: true,
      username: true,
      role: true,
      deletedAt: true,
      deletedById: true,
      deletedOriginalUsername: true,
      deletedOriginalEmail: true,
      enrollments: {
        where: { approvalStatus: "APPROVED" },
        select: {
          class: { select: { code: true, name: true, teacherId: true } },
        },
      },
      _count: {
        select: {
          createdExams: true,
          createdLearningResources: true,
          attempts: { where: { deletedAt: null } },
        },
      },
    },
    take: 50,
    orderBy: { deletedAt: "asc" },
  });

  let purgedCount = 0;
  let skippedCount = 0;
  const purgedUsernames: string[] = [];

  for (const u of expiredUsers) {
    const needsOwnershipTransfer =
      u._count.createdExams > 0 || u._count.createdLearningResources > 0;
    let transferTargetAdminId: string | null = null;
    if (needsOwnershipTransfer) {
      transferTargetAdminId = await resolveFallbackAdminId(u.deletedById, u.id);
      if (!transferTargetAdminId) {
        skippedCount += 1;
        continue;
      }
    }

    const origUsername = u.deletedOriginalUsername || u.username;
    const origEmail = u.deletedOriginalEmail;
    const deletedAt = u.deletedAt ?? cutoff;
    const purgeAt = getUserPurgeDate(deletedAt, retentionDays);
    const presetClasses = u.enrollments.map((e) => e.class);

    await prisma.$transaction(async (tx) => {
      if (transferTargetAdminId && u._count.createdExams > 0) {
        await tx.exam.updateMany({
          where: { creatorId: u.id },
          data: { creatorId: transferTargetAdminId },
        });
      }
      if (transferTargetAdminId && u._count.createdLearningResources > 0) {
        await tx.learningResource.updateMany({
          where: { creatorId: u.id },
          data: { creatorId: transferTargetAdminId },
        });
      }
      await tx.user.delete({ where: { id: u.id } });
    });

    purgedCount += 1;
    purgedUsernames.push(origUsername);

    const deletedAtText = formatVietnamDateTime(deletedAt);
    const purgeAtText = formatVietnamDateTime(purgeAt);
    const dedupSuffix = deletedAt.toISOString().slice(0, 16);

    if (u.role === Role.STUDENT && presetClasses.length > 0) {
      const notifRes = await notifyStudentAndClassTeachers({
        studentId: u.id,
        studentName: u.fullName,
        studentUsername: origUsername,
        presetClasses,
        skipStudent: true,
        typeForStudent: "ACCOUNT_PURGED",
        titleForStudent: "",
        messageForStudent: "",
        titleForTeacher: `SV đã tự xóa vĩnh viễn sau 30 ngày: ${u.fullName} (${origUsername})`,
        messageForTeacher: `Tài khoản ${u.fullName} (${origUsername}) đã vào thùng rác ngày ${deletedAtText} và tự xóa vĩnh viễn sau 30 ngày (${purgeAtText}).`,
        actionUrlForTeacher: `/teacher/students?q=${encodeURIComponent(origUsername)}&highlightUser=${encodeURIComponent(origUsername)}`,
        refId: `account_purged:${u.id}:${dedupSuffix}`,
      }).catch(() => ({ classCodes: [], notifiedTeachers: 0, relatedTeachers: [] }));

      if (notifRes.relatedTeachers.length > 0) {
        await Promise.allSettled(
          notifRes.relatedTeachers
            .filter((t) => Boolean(t.email) && t.emailNotificationsEnabled)
            .map((teacher) =>
              sendTeacherRelatedStudentLifecycleEmail({
                dedupKey: `teacher_purged:${teacher.id}:${u.id}:${dedupSuffix}`,
                teacherId: teacher.id,
                teacherEmail: teacher.email,
                teacherName: teacher.fullName,
                studentFullName: u.fullName,
                studentUsername: origUsername,
                classCodes: teacher.classCodes,
                eventKind: "PURGED",
                startedAt: deletedAt,
                expiresAt: purgeAt,
                actorLabel: "Hệ thống tự động xóa sau 30 ngày trong thùng rác",
              })
            )
        );
      }
    }

    if (origEmail) {
      await sendAccountPurgedEmail({
        dedupKey: `account_purged:${u.id}:${dedupSuffix}`,
        email: origEmail,
        fullName: u.fullName,
        username: origUsername,
        deletedAt,
        purgeAt,
      }).catch(() => null);
    }

    recordAccessLogAsync({
      username: "SYSTEM_TRASH_PURGE",
      action: "USER_TRASH_AUTO_PURGED",
      detail: `Tự xóa vĩnh viễn tài khoản ${origUsername} (${u.fullName}, ${u.role}) sau ${retentionDays} ngày trong thùng rác (vào thùng rác: ${deletedAtText} · hết hạn: ${purgeAtText})${
        needsOwnershipTransfer
          ? ` — đã tự chuyển quyền ${u._count.createdExams} đề và ${u._count.createdLearningResources} học liệu sang Admin`
          : ""
      }`,
    });
  }

  if (purgedCount > 0) {
    revalidateCacheTagsNow(
      CACHE_TAGS.classes,
      CACHE_TAGS.registerClasses,
      CACHE_TAGS.studentStatusCounts,
      CACHE_TAGS.testAccountStats,
      CACHE_TAGS.leaderboard,
      CACHE_TAGS.homePublic
    );
  }

  return {
    checkedCount: expiredUsers.length,
    purgedCount,
    skippedCount,
    purgedUsernames,
  };
}
