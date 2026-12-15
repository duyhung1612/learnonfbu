import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canTeacherManageExam } from "@/lib/exam-access";
import { finalizeAttempt } from "@/lib/attempt-service";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

export async function GET(
  _request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { attemptId } = await context.params;
  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      examId: true,
      status: true,
      expiresAt: true,
      deletedAt: true,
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
  if (!access.allowed) {
    return NextResponse.json(
      { error: "Bạn không có quyền xem lượt làm bài này." },
      { status: 403 }
    );
  }

  if (
    !attempt.deletedAt &&
    attempt.status === "IN_PROGRESS" &&
    new Date() >= attempt.expiresAt
  ) {
    await finalizeAttempt(attempt.id, "AUTO_SUBMITTED");
  }

  const full = await prisma.attempt.findUnique({
    where: { id: attemptId },
    include: {
      student: {
        select: {
          id: true,
          fullName: true,
          username: true,
          enrollments: {
            include: { class: { select: { code: true, name: true } } },
          },
        },
      },
      exam: {
        include: {
          questions: {
            orderBy: { orderIndex: "asc" },
            include: { choices: { orderBy: { orderIndex: "asc" } } },
          },
        },
      },
      answers: true,
    },
  });

  if (!full) {
    return NextResponse.json(
      { error: "Không tìm thấy lượt làm bài." },
      { status: 404 }
    );
  }

  const answerMap = new Map(full.answers.map((a) => [a.questionId, a]));

  return NextResponse.json({
    attempt: {
      id: full.id,
      attemptNumber: full.attemptNumber,
      startedAt: full.startedAt,
      submittedAt: full.submittedAt,
      durationSeconds: full.durationSeconds,
      score: full.score,
      correctCount: full.correctCount,
      totalQuestions: full.totalQuestions,
      status: full.status,
      deletedAt: full.deletedAt,
      canManage: access.canEdit,
      student: {
        id: full.student.id,
        fullName: full.student.fullName,
        username: full.student.username,
        classes: full.student.enrollments.map((e) => e.class.code),
      },
      exam: {
        id: full.exam.id,
        title: full.exam.title,
        subject: full.exam.subject,
      },
      questions: full.exam.questions.map((q) => {
        const ans = answerMap.get(q.id);
        return {
          id: q.id,
          orderIndex: q.orderIndex,
          content: q.content,
          imageUrl: q.imageFileKey
            ? `/api/question-image?attemptId=${encodeURIComponent(
                full.id
              )}&questionId=${encodeURIComponent(q.id)}`
            : null,
          explanation: q.explanation,
          correctOptionLabel: q.correctOptionLabel,
          selectedChoiceId: ans?.selectedChoiceId ?? null,
          isCorrect: ans?.isCorrect ?? false,
          choices: q.choices.map((c) => ({
            id: c.id,
            label: c.label,
            content: c.content,
            isCorrect: c.isCorrect,
          })),
        };
      }),
    },
  });
}

function revalidateAttemptCaches() {
  try {
    revalidateTag("classes", { expire: 0 });
    revalidateTag("home-public", { expire: 0 });
  } catch {
    // Ignore outside Next request cache context
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const burst = await consumeDistributedRateLimit({
    key: `attempt_delete:${guard.user.id}`,
    maxRequests: 60,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn thao tác xóa lượt làm bài quá nhanh. Vui lòng thử lại sau ít giây.",
      burst.retryAfterSeconds
    );
  }

  const { attemptId } = await context.params;
  const url = new URL(request.url);
  const permanent =
    url.searchParams.get("permanent") === "true" ||
    url.searchParams.get("permanent") === "1";

  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      examId: true,
      attemptNumber: true,
      score: true,
      status: true,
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
      { error: "Bạn không có quyền xóa lượt làm bài này." },
      { status: 403 }
    );
  }

  const submittedLabel = attempt.submittedAt
    ? attempt.submittedAt.toLocaleString("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
      })
    : "Chưa nộp";
  const scoreLabel = attempt.score !== null ? `${attempt.score}/10` : "—";

  if (permanent) {
    if (!attempt.deletedAt) {
      return NextResponse.json(
        {
          error:
            "Lượt làm bài phải được chuyển vào thùng rác trước khi xóa vĩnh viễn.",
        },
        { status: 400 }
      );
    }

    // Chỉ xóa duy nhất lượt được chọn; cascade chỉ xóa đáp án/lượt nghe của đúng lượt này, không đụng lượt khác hay đơn hàng.
    const deleted = await prisma.attempt.deleteMany({
      where: { id: attemptId, deletedAt: { not: null } },
    });
    if (deleted.count === 0) {
      return NextResponse.json(
        { error: "Lượt làm bài không còn trong thùng rác để xóa vĩnh viễn." },
        { status: 409 }
      );
    }

    revalidateAttemptCaches();
    recordAccessLogAsync({
      userId: guard.user.id,
      username: guard.user.username,
      examId: attempt.examId,
      action: "ATTEMPT_PERMANENT_DELETE",
      detail: `Xóa vĩnh viễn lượt #${attempt.attemptNumber} của ${attempt.student.fullName} (${attempt.student.username}) bài "${attempt.exam.title}" (${attempt.exam.shareCode}), điểm ${scoreLabel}, nộp lúc ${submittedLabel}.`,
      ...extractClientIpInfo(request),
    });

    return NextResponse.json({ ok: true, permanent: true, attemptId });
  }

  if (attempt.deletedAt) {
    return NextResponse.json(
      { error: "Lượt làm bài này đã nằm trong thùng rác." },
      { status: 400 }
    );
  }

  const now = new Date();
  const updated = await prisma.attempt.updateMany({
    where: { id: attemptId, deletedAt: null },
    data: {
      deletedAt: now,
      deletedById: guard.user.id,
    },
  });
  if (updated.count === 0) {
    return NextResponse.json(
      { error: "Lượt làm bài này vừa được chuyển vào thùng rác." },
      { status: 409 }
    );
  }

  revalidateAttemptCaches();
  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    examId: attempt.examId,
    action: "ATTEMPT_MOVE_TO_TRASH",
    detail: `Chuyển lượt #${attempt.attemptNumber} của ${attempt.student.fullName} (${attempt.student.username}) bài "${attempt.exam.title}" (${attempt.exam.shareCode}), điểm ${scoreLabel}, nộp lúc ${submittedLabel} vào thùng rác.`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    attemptId,
    deletedAt: now.toISOString(),
  });
}
