import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { guardApi } from "@/lib/auth/api-guard";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";
import {
  notifyAllAdmins,
  notifyStudentAndClassTeachers,
} from "@/lib/account-lifecycle";
import { restoreUserFromTrash, UserTrashError } from "@/lib/user-trash";
import {
  sendAccountRestoredEmail,
  sendTeacherRelatedStudentLifecycleEmail,
} from "@/lib/email";
import { formatVietnamDateTime } from "@/lib/vn-time";
import { getLiveBellWorkSummary } from "@/lib/layout-request-cache";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  let restored;
  try {
    restored = await restoreUserFromTrash({ userId: id });
  } catch (err) {
    if (err instanceof UserTrashError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }

  revalidateCacheTagsNow(
    CACHE_TAGS.classes,
    CACHE_TAGS.registerClasses,
    CACHE_TAGS.studentStatusCounts,
    CACHE_TAGS.testAccountStats,
    CACHE_TAGS.leaderboard,
    CACHE_TAGS.homePublic,
    CACHE_TAGS.accessLogActions
  );

  const actorDisplay = `${guard.user.fullName} (${guard.user.username})`;
  const deletedAtText = formatVietnamDateTime(restored.deletedAt);
  const purgeAtText = formatVietnamDateTime(restored.purgeAt);
  const restoredAtText = formatVietnamDateTime(restored.restoredAt);
  const deleteReasonSuffix = restored.deletedReason?.trim()
    ? ` Lý do xóa cũ: ${restored.deletedReason.trim()}.`
    : "";
  const dedupBucket = Math.floor(restored.restoredAt.getTime() / 5_000);

  const restoreNotifRes = await notifyStudentAndClassTeachers({
    studentId: restored.id,
    studentName: restored.fullName,
    studentUsername: restored.username,
    presetClasses: restored.classes,
    typeForStudent: "ACCOUNT_RESTORED",
    titleForStudent: "Tài khoản đã được khôi phục",
    messageForStudent: `Admin ${actorDisplay} đã khôi phục tài khoản của bạn từ thùng rác lúc ${restoredAtText} (ngày xóa cũ: ${deletedAtText}, hạn 30 ngày cũ: ${purgeAtText}).${deleteReasonSuffix} Toàn bộ lớp học, điểm số và lượt làm bài đã trở lại đầy đủ.`,
    titleForTeacher: `SV được khôi phục: ${restored.fullName} (${restored.username})`,
    messageForTeacher: `Tài khoản ${restored.fullName} (${restored.username}) đã được Admin ${actorDisplay} khôi phục từ thùng rác lúc ${restoredAtText} (ngày xóa cũ: ${deletedAtText}, hạn 30 ngày cũ: ${purgeAtText}).${deleteReasonSuffix}`,
    actionUrlForStudent:
      restored.role === "TEACHER"
        ? "/teacher"
        : restored.role === "ADMIN"
        ? "/admin"
        : "/student/classes",
    actionUrlForTeacher: `/teacher/students?q=${encodeURIComponent(restored.username)}&highlightUser=${encodeURIComponent(restored.username)}`,
    refId: `account_restored:${restored.id}:${dedupBucket}`,
    actorId: guard.user.id,
  });

  if (restored.role !== "STUDENT") {
    await notifyAllAdmins({
      type: "ACCOUNT_RESTORED",
      title: `Khôi phục tài khoản ${restored.role === "ADMIN" ? "Admin" : "Giảng viên"}: ${restored.fullName} (${restored.username})`,
      message: `Admin ${actorDisplay} đã khôi phục tài khoản ${restored.fullName} (${restored.username}) từ thùng rác lúc ${restoredAtText} (ngày xóa cũ: ${deletedAtText}, hạn 30 ngày cũ: ${purgeAtText}).${deleteReasonSuffix}`,
      actionUrl: `/admin/users?q=${encodeURIComponent(restored.username)}&highlightUser=${encodeURIComponent(restored.username)}`,
      refId: `admin_restored_staff:${restored.id}:${dedupBucket}`,
      createdById: guard.user.id,
      excludeUserIds: [guard.user.id, restored.id],
    });
  }

  if (restored.email) {
    await sendAccountRestoredEmail({
      dedupKey: `account_restored:${restored.id}:${dedupBucket}`,
      userId: restored.id,
      email: restored.email,
      fullName: restored.fullName,
      username: restored.username,
      deletedAt: restored.deletedAt,
      purgeAt: restored.purgeAt,
      restoredAt: restored.restoredAt,
      deletedReason: restored.deletedReason,
      actorLabel: `Admin ${actorDisplay}`,
    }).catch(() => null);
  }

  if (restored.role === "STUDENT" && restoreNotifRes.relatedTeachers.length > 0) {
    await Promise.allSettled(
      restoreNotifRes.relatedTeachers
        .filter((t) => Boolean(t.email) && t.emailNotificationsEnabled)
        .map((teacher) =>
          sendTeacherRelatedStudentLifecycleEmail({
            dedupKey: `teacher_restored:${teacher.id}:${restored.id}:${dedupBucket}`,
            teacherId: teacher.id,
            teacherEmail: teacher.email,
            teacherName: teacher.fullName,
            studentFullName: restored.fullName,
            studentUsername: restored.username,
            classCodes: teacher.classCodes,
            eventKind: "RESTORED",
            startedAt: restored.restoredAt,
            expiresAt: restored.purgeAt,
            reason: restored.deletedReason?.trim()
              ? `Khôi phục từ thùng rác (ngày xóa cũ: ${deletedAtText} · lý do xóa cũ: ${restored.deletedReason.trim()})`
              : `Khôi phục từ thùng rác (ngày xóa cũ: ${deletedAtText})`,
            actorLabel: `Admin ${actorDisplay}`,
          })
        )
    );
  }

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "ADMIN_RESTORE_USER",
    detail: `Admin ${actorDisplay} khôi phục tài khoản ${restored.username} (${restored.fullName}, ${restored.role}) từ thùng rác lúc ${restoredAtText} — Ngày xóa cũ: ${deletedAtText} · Hạn tự xóa cũ: ${purgeAtText}${
      restored.deletedReason?.trim()
        ? ` · Lý do xóa cũ: ${restored.deletedReason.trim()}`
        : ""
    } · Giữ nguyên ${restored.classes.length} lớp, ${restored.attemptsCount} lượt làm`,
    ...extractClientIpInfo(request),
  });

  const bellSummary = await getLiveBellWorkSummary(
    guard.user.id,
    guard.user.role
  );

  return NextResponse.json({
    ok: true,
    user: restored,
    restoredAt: restored.restoredAt.toISOString(),
    bellSummary,
    message: `Đã khôi phục tài khoản ${restored.username} (${restored.fullName}) thành công — toàn bộ lớp, điểm và lượt làm bài đã trở lại như cũ.`,
  });
}
