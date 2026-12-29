import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { guardApi } from "@/lib/auth/api-guard";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";
import { notifyStudentAndClassTeachers } from "@/lib/account-lifecycle";
import { restoreUserFromTrash, UserTrashError } from "@/lib/user-trash";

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
    CACHE_TAGS.homePublic
  );

  await notifyStudentAndClassTeachers({
    studentId: restored.id,
    studentName: restored.fullName,
    studentUsername: restored.username,
    presetClasses: restored.classes,
    typeForStudent: "ACCOUNT_RESTORED",
    titleForStudent: "Tài khoản đã được khôi phục",
    messageForStudent:
      "Quản trị viên đã khôi phục tài khoản của bạn từ thùng rác. Toàn bộ lớp học và lịch sử làm bài đã được giữ nguyên.",
    titleForTeacher: `SV được khôi phục: ${restored.fullName} (${restored.username})`,
    messageForTeacher: `Tài khoản ${restored.fullName} (${restored.username}) đã được khôi phục từ thùng rác.`,
    actionUrlForStudent: "/student/classes",
    actionUrlForTeacher: "/teacher/students",
    refId: `account_restored:${restored.id}:${Date.now()}`,
    actorId: guard.user.id,
  });

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "ADMIN_RESTORE_USER",
    detail: `Khôi phục tài khoản ${restored.username} (${restored.fullName}) từ thùng rác`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    user: restored,
    message: `Đã khôi phục tài khoản ${restored.username} (${restored.fullName}) thành công.`,
  });
}
