import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canTeacherManageExam } from "@/lib/exam-access";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const burst = await consumeDistributedRateLimit({
    key: `attempt_restore:${guard.user.id}`,
    maxRequests: 60,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn thao tác khôi phục quá nhanh. Vui lòng thử lại sau ít giây.",
      burst.retryAfterSeconds
    );
  }

  const { attemptId } = await context.params;
  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      examId: true,
      attemptNumber: true,
      score: true,
      submittedAt: true,
      deletedAt: true,
      student: { select: { fullName: true, username: true } },
      exam: { select: { title: true, shareCode: true } },
    },
  });

  if (!attempt) {
    return NextResponse.json(
      { error: "Không tìm thấy lượt làm bài." },
      { status: 404 }
    );
  }

  const access = await canTeacherManageExam({
    userId: guard.user.id,
    role: guard.user.role,
    examId: attempt.examId,
  });
  if (!access.allowed || !access.canEdit) {
    return NextResponse.json(
      { error: "Bạn không có quyền khôi phục lượt làm bài này." },
      { status: 403 }
    );
  }

  if (!attempt.deletedAt) {
    return NextResponse.json(
      { error: "Lượt làm bài này chưa nằm trong thùng rác." },
      { status: 400 }
    );
  }

  const restored = await prisma.attempt.updateMany({
    where: { id: attemptId, deletedAt: { not: null } },
    data: {
      deletedAt: null,
      deletedById: null,
    },
  });
  if (restored.count === 0) {
    return NextResponse.json(
      { error: "Lượt làm bài này vừa được khôi phục hoặc đã bị xóa." },
      { status: 409 }
    );
  }

  try {
    revalidateTag("classes", { expire: 0 });
    revalidateTag("home-public", { expire: 0 });
  } catch {
    // Ignore outside Next request cache context
  }

  const submittedLabel = attempt.submittedAt
    ? attempt.submittedAt.toLocaleString("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
      })
    : "Chưa nộp";
  const scoreLabel = attempt.score !== null ? `${attempt.score}/10` : "—";

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    examId: attempt.examId,
    action: "ATTEMPT_RESTORE_FROM_TRASH",
    detail: `Khôi phục lượt #${attempt.attemptNumber} của ${attempt.student.fullName} (${attempt.student.username}) bài "${attempt.exam.title}" (${attempt.exam.shareCode}), điểm ${scoreLabel}, nộp lúc ${submittedLabel} từ thùng rác.`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({ ok: true, attemptId });
}
