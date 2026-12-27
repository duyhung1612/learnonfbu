import { UserStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { findUserCreationConflicts } from "@/lib/admin-user-create";
import { recordAccessLogAsync } from "@/lib/access-log";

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
  role: string;
  previousStatus: UserStatus;
  attemptsCount: number;
  deletedAt: Date;
  purgeAt: Date;
  reason: string | null;
  classes: Array<{ code: string; name: string; teacherId: string | null }>;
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
    if (target._count.createdExams > 0) {
      throw new UserTrashError(
        400,
        `Tài khoản ${target.username} đã tạo ${target._count.createdExams} đề kiểm tra nên chưa thể chuyển vào thùng rác. Hãy xóa hoặc chuyển quyền các đề đó trước.`
      );
    }
    if (target._count.createdLearningResources > 0) {
      throw new UserTrashError(
        400,
        `Tài khoản ${target.username} đang là người tạo ${target._count.createdLearningResources} học liệu. Hãy chuyển quyền học liệu trước.`
      );
    }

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
      deletedAt: now,
      purgeAt: getUserPurgeDate(now),
      reason: cleanReason,
      classes: target.enrollments.map((e) => e.class),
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
  status: UserStatus;
  classes: Array<{ code: string; name: string; teacherId: string | null }>;
}> {
  const now = params.now ?? new Date();

  const target = await prisma.user.findUnique({
    where: { id: params.userId },
    select: {
      id: true,
      fullName: true,
      username: true,
      deletedAt: true,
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
    },
  });

  if (!target) {
    throw new UserTrashError(404, "Không tìm thấy tài khoản.");
  }
  if (!target.deletedAt) {
    throw new UserTrashError(409, "Tài khoản này không nằm trong thùng rác.");
  }
  if (getUserPurgeDate(target.deletedAt) <= now) {
    throw new UserTrashError(
      410,
      "Tài khoản đã quá hạn 30 ngày trong thùng rác và đang chờ tự xóa vĩnh viễn."
    );
  }

  const restoreUsername = target.deletedOriginalUsername || target.username;
  const restoreEmail = target.deletedOriginalEmail ?? null;
  const restorePhone = target.deletedOriginalPhone ?? null;

  const conflicts = await findUserCreationConflicts(prisma, {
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

  await prisma.user.update({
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
    status: nextStatus,
    classes: target.enrollments.map((e) => e.class),
  };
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
      deletedOriginalUsername: true,
      _count: {
        select: {
          createdExams: true,
          createdLearningResources: true,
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
    if (u._count.createdExams > 0 || u._count.createdLearningResources > 0) {
      skippedCount += 1;
      continue;
    }
    const orig = u.deletedOriginalUsername || u.username;
    await prisma.user.delete({ where: { id: u.id } });
    purgedCount += 1;
    purgedUsernames.push(orig);
    recordAccessLogAsync({
      username: "SYSTEM_TRASH_PURGE",
      action: "USER_TRASH_AUTO_PURGED",
      detail: `Tự xóa vĩnh viễn tài khoản ${orig} (${u.fullName}) sau ${retentionDays} ngày trong thùng rác`,
    });
  }

  return {
    checkedCount: expiredUsers.length,
    purgedCount,
    skippedCount,
    purgedUsernames,
  };
}
