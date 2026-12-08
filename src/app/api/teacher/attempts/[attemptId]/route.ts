import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canTeacherManageExam } from "@/lib/exam-access";
import { finalizeAttempt } from "@/lib/attempt-service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { attemptId } = await context.params;
  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: { id: true, examId: true, status: true, expiresAt: true },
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

  if (attempt.status === "IN_PROGRESS" && new Date() >= attempt.expiresAt) {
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
