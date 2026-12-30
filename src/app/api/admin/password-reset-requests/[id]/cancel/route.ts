import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { guardApi } from "@/lib/auth/api-guard";
import { prisma } from "@/lib/db/prisma";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import { notifyStudentAndClassTeachers } from "@/lib/account-lifecycle";
import { resolveImportClassTokens } from "@/lib/admin-user-import";
import {
  dismissAdminPasswordResetNotifications,
  getLiveBellWorkSummary,
} from "@/lib/layout-request-cache";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as {
    classIds?: unknown;
  } | null;
  const requestedClassIds = Array.isArray(body?.classIds)
    ? body!.classIds
        .filter((cid): cid is string => typeof cid === "string" && cid.trim().length > 0)
        .map((cid) => cid.trim())
    : null;

  const log = await prisma.accessLog.findUnique({
    where: { id },
    select: {
      id: true,
      userId: true,
      username: true,
      action: true,
      detail: true,
    },
  });

  if (
    !log ||
    (log.action !== "PASSWORD_RESET_REQUEST" &&
      log.action !== "PASSWORD_RESET_REQUEST_DONE" &&
      log.action !== "PASSWORD_RESET_REQUEST_CANCELLED")
  ) {
    return NextResponse.json(
      { error: "Không tìm thấy yêu cầu quên mật khẩu." },
      { status: 404 }
    );
  }

  if (log.action === "PASSWORD_RESET_REQUEST_DONE") {
    return NextResponse.json(
      { error: "Yêu cầu này đã được cấp lại mật khẩu hoàn thành trước đó." },
      { status: 409 }
    );
  }

  if (log.action === "PASSWORD_RESET_REQUEST_CANCELLED") {
    const dismissedNotificationIds =
      await dismissAdminPasswordResetNotifications(
        [log.username],
        guard.user.id
      );
    const bellSummary = await getLiveBellWorkSummary(
      guard.user.id,
      guard.user.role,
      { dismissedNotificationIds }
    );
    return NextResponse.json({
      ok: true,
      id: log.id,
      requestStatus: "CANCELLED",
      kickedClasses: [],
      bellSummary,
      message:
        "Yêu cầu này đã được hủy trước đó (không cấp mật khẩu và không gửi Gmail).",
    });
  }

  const student = log.userId
    ? await prisma.user.findFirst({
        where: { id: log.userId, deletedAt: null },
        select: {
          id: true,
          fullName: true,
          username: true,
          role: true,
          enrollments: {
            select: {
              id: true,
              classId: true,
              studentOrder: true,
              class: {
                select: {
                  id: true,
                  code: true,
                  name: true,
                  teacherId: true,
                },
              },
            },
          },
        },
      })
    : log.username
    ? await prisma.user.findFirst({
        where: {
          username: { equals: log.username.trim(), mode: "insensitive" },
          deletedAt: null,
        },
        select: {
          id: true,
          fullName: true,
          username: true,
          role: true,
          enrollments: {
            select: {
              id: true,
              classId: true,
              studentOrder: true,
              class: {
                select: {
                  id: true,
                  code: true,
                  name: true,
                  teacherId: true,
                },
              },
            },
          },
        },
      })
    : null;

  let targetEnrollments =
    student && student.role === "STUDENT" ? student.enrollments : [];

  if (targetEnrollments.length > 0) {
    if (requestedClassIds && requestedClassIds.length > 0) {
      const allowedSet = new Set(requestedClassIds);
      targetEnrollments = targetEnrollments.filter((enr) =>
        allowedSet.has(enr.classId)
      );
    } else if (log.detail) {
      const detailUpper = log.detail.toUpperCase();
      const matchedByCode = targetEnrollments.filter((enr) => {
        const code = enr.class.code.toUpperCase();
        const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return new RegExp(`(^|[^A-Z0-9])${escaped}([^A-Z0-9]|$)`).test(detailUpper);
      });
      if (matchedByCode.length > 0) {
        targetEnrollments = matchedByCode;
      } else {
        const resolved = resolveImportClassTokens(
          log.detail,
          targetEnrollments.map((enr) => ({
            id: enr.class.id,
            code: enr.class.code,
            name: enr.class.name,
            isOpen: true,
            maxCapacity: 9999,
            teacherId: enr.class.teacherId,
          }))
        );
        if (resolved.ok && resolved.classes.length > 0) {
          const idSet = new Set(resolved.classes.map((c) => c.id));
          const filtered = targetEnrollments.filter((enr) =>
            idSet.has(enr.classId)
          );
          if (filtered.length > 0) {
            targetEnrollments = filtered;
          }
        }
      }
    }
  }

  const kickedClasses = targetEnrollments.map((enr) => enr.class);
  const kickedCodesText = kickedClasses.map((c) => c.code).join(", ");

  await prisma.$transaction(async (tx) => {
    await tx.accessLog.update({
      where: { id: log.id },
      data: {
        action: "PASSWORD_RESET_REQUEST_CANCELLED",
        detail: `${log.detail || "Yêu cầu cấp lại mật khẩu"} [Admin hủy yêu cầu${
          kickedCodesText ? ` — đã gỡ khỏi lớp: ${kickedCodesText}` : ""
        }]`,
      },
      select: { id: true },
    });

    if (student && targetEnrollments.length > 0) {
      const targetClassIds = targetEnrollments.map((enr) => enr.classId);
      const totalAttempts = await tx.attempt.count({
        where: {
          studentId: student.id,
          deletedAt: null,
        },
      });

      await tx.classEnrollment.deleteMany({
        where: {
          studentId: student.id,
          classId: { in: targetClassIds },
        },
      });

      await tx.classDepartureLog.createMany({
        data: targetEnrollments.map((enr) => ({
          classId: enr.classId,
          studentId: student.id,
          studentOrder: enr.studentOrder,
          attemptsCount: totalAttempts,
          reason: "Admin hủy yêu cầu quên mật khẩu",
          removedById: guard.user.id,
        })),
      });
    }
  });

  if (student && kickedClasses.length > 0) {
    revalidateCacheTagsNow(CACHE_TAGS.classes);
    await notifyStudentAndClassTeachers({
      studentId: student.id,
      studentName: student.fullName,
      studentUsername: student.username,
      presetClasses: kickedClasses,
      typeForStudent: "CLASS_REMOVED",
      titleForStudent: `Bạn đã bị xóa khỏi lớp ${kickedCodesText}`,
      messageForStudent: `Quản trị viên đã hủy yêu cầu quên mật khẩu của bạn và gỡ bạn khỏi lớp ${kickedCodesText}.`,
      titleForTeacher: `SV bị gỡ khỏi lớp ${kickedCodesText}: ${student.fullName} (${student.username})`,
      messageForTeacher: `Quản trị viên đã hủy yêu cầu quên mật khẩu của ${student.fullName} (${student.username}) và gỡ sinh viên khỏi lớp ${kickedCodesText}.`,
      actionUrlForStudent: "/student/classes",
      actionUrlForTeacher: `/teacher/students?q=${encodeURIComponent(student.username)}&highlightUser=${encodeURIComponent(student.username)}`,
      refId: `reset_cancel_kick:${log.id}`,
      actorId: guard.user.id,
    });
  }

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "ADMIN_CANCEL_PASSWORD_RESET_REQUEST",
    detail: `Hủy yêu cầu quên mật khẩu của ${log.username || log.userId || log.id}${
      kickedCodesText
        ? ` — đã gỡ khỏi lớp: ${kickedCodesText}`
        : " — không có lớp liên quan"
    } (không cấp mật khẩu mới, không gửi Gmail)`,
    ...extractClientIpInfo(request),
  });

  const dismissedNotificationIds =
    await dismissAdminPasswordResetNotifications(
      [log.username, student?.username],
      guard.user.id
    );
  const bellSummary = await getLiveBellWorkSummary(
    guard.user.id,
    guard.user.role,
    { dismissedNotificationIds }
  );

  return NextResponse.json({
    ok: true,
    id: log.id,
    requestStatus: "CANCELLED",
    kickedClasses: kickedClasses.map(({ id: cid, code, name }) => ({
      id: cid,
      code,
      name,
    })),
    bellSummary,
    message:
      kickedCodesText.length > 0
        ? `Đã hủy yêu cầu quên mật khẩu và gỡ sinh viên khỏi lớp ${kickedCodesText} (không gửi Gmail).`
        : "Đã hủy yêu cầu quên mật khẩu (không cấp mật khẩu mới và không gửi Gmail).",
  });
}
