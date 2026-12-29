import { NextResponse } from "next/server";
import { EssayGradingStatus, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canTeacherManageExam } from "@/lib/exam-access";
import { computeAttemptBreakdown } from "@/lib/grading";
import {
  awardDiligencePoints,
  syncAttemptReviewCards,
} from "@/lib/gamification";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";

const gradeEssaySchema = z.object({
  grades: z.array(
    z.object({
      questionId: z.string().min(1),
      scorePoints: z.number().min(0).max(10),
      scoreRatio: z.number().min(0).max(1).optional(),
      feedback: z.string().max(1000).optional().default(""),
    })
  ),
  finalize: z.boolean().default(true),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { attemptId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = gradeEssaySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ||
          "Dữ liệu chấm điểm Tự luận không hợp lệ.",
      },
      { status: 400 }
    );
  }

  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    include: {
      student: { select: { id: true, username: true, fullName: true, isPremium: true } },
      exam: {
        include: {
          sections: { orderBy: { orderIndex: "asc" } },
          questions: { orderBy: { orderIndex: "asc" } },
        },
      },
      answers: true,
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
      {
        error: !access.allowed
          ? "Bạn không có quyền chấm bài kiểm tra này."
          : "Tài khoản cộng tác chỉ xem không có quyền chấm & chốt điểm Tự luận.",
      },
      { status: 403 }
    );
  }

  if (attempt.deletedAt) {
    return NextResponse.json(
      { error: "Lượt làm bài đang ở trong thùng rác. Vui lòng khôi phục trước khi chấm điểm." },
      { status: 400 }
    );
  }

  if (attempt.status === "IN_PROGRESS") {
    return NextResponse.json(
      { error: "Sinh viên chưa nộp bài, chưa thể chấm điểm Tự luận." },
      { status: 400 }
    );
  }

  const wasFinalized = attempt.essayGradingStatus === "TEACHER_FINALIZED";
  if (wasFinalized && !parsed.data.finalize) {
    return NextResponse.json(
      {
        error:
          "Bài tự luận đã được chốt điểm chính thức, không thể hạ về trạng thái chấm tạm.",
      },
      { status: 409 }
    );
  }
  if (wasFinalized && guard.user.role !== "ADMIN") {
    return NextResponse.json(
      {
        error:
          "Điểm Tự luận đã được chốt chính thức và khóa sửa. Liên hệ Quản trị viên (ADMIN) nếu cần điều chỉnh kèm nhật ký kiểm toán.",
      },
      { status: 409 }
    );
  }

  const essayQuestions = attempt.exam.questions.filter(
    (q) => q.questionType === "ESSAY"
  );
  if (essayQuestions.length === 0) {
    return NextResponse.json(
      { error: "Bài kiểm tra này không có câu hỏi Tự luận." },
      { status: 400 }
    );
  }

  const essaySection = attempt.exam.sections.find((s) => s.type === "ESSAY");
  const totalEssayPoints = essaySection
    ? essaySection.points
    : attempt.exam.sections.length === 0
    ? 10
    : 2;
  const maxPerQuestion = totalEssayPoints / essayQuestions.length;

  for (const g of parsed.data.grades) {
    if (g.scorePoints > maxPerQuestion + 0.005) {
      return NextResponse.json(
        {
          error: `Điểm câu Tự luận (${g.scorePoints}đ) vượt quá điểm tối đa cho phép (${
            Math.round(maxPerQuestion * 1000) / 1000
          }đ/câu).`,
        },
        { status: 400 }
      );
    }
  }

  const previousScore = attempt.score;
  const now = new Date();
  const targetEssayStatus: EssayGradingStatus = parsed.data.finalize
    ? "TEACHER_FINALIZED"
    : "AUTO_GRADED";

  const gradesByQ = new Map(
    parsed.data.grades.map((g) => [g.questionId, g])
  );

  const result = await prisma.$transaction(async (tx) => {
    const answerByQ = new Map(
      attempt.answers.map((a) => [a.questionId, a])
    );

    for (const eq of essayQuestions) {
      const existing = answerByQ.get(eq.id);
      const input = gradesByQ.get(eq.id);
      const roundedMax2 = Math.round(maxPerQuestion * 100) / 100;
      const nextRatio = input
        ? typeof input.scoreRatio === "number" && Number.isFinite(input.scoreRatio)
          ? Math.max(0, Math.min(1, input.scoreRatio))
          : maxPerQuestion > 0
          ? input.scorePoints >= roundedMax2 - 0.001 &&
            Math.abs(maxPerQuestion - roundedMax2) <= 0.01
            ? 1
            : Math.max(0, Math.min(1, input.scorePoints / maxPerQuestion))
          : 0
        : existing?.manualScoreRatio ?? existing?.autoScoreRatio ?? 0;

      const feedbackVal = input
        ? input.feedback?.trim() || null
        : existing?.teacherFeedback ?? null;

      if (existing) {
        await tx.attemptAnswer.update({
          where: { id: existing.id },
          data: {
            manualScoreRatio: nextRatio,
            isCorrect: nextRatio >= 0.999,
            teacherFeedback: feedbackVal,
            essayStatus: targetEssayStatus,
            gradedAt: now,
            gradedById: guard.user.id,
          },
        });
      } else {
        await tx.attemptAnswer.create({
          data: {
            attemptId: attempt.id,
            questionId: eq.id,
            textAnswer: "",
            manualScoreRatio: nextRatio,
            isCorrect: nextRatio >= 0.999,
            teacherFeedback: feedbackVal,
            essayStatus: targetEssayStatus,
            gradedAt: now,
            gradedById: guard.user.id,
          },
        });
      }
    }

    const updatedAnswers = await tx.attemptAnswer.findMany({
      where: { attemptId: attempt.id },
    });

    const breakdown = computeAttemptBreakdown({
      sections: attempt.exam.sections,
      questions: attempt.exam.questions,
      answers: updatedAnswers,
    });

    const effectiveScore = breakdown.totalScore;

    const existingHistory = Array.isArray(attempt.essayGradingHistory)
      ? (attempt.essayGradingHistory as Array<Record<string, unknown>>)
      : [];
    const historyEntry = {
      at: now.toISOString(),
      byUserId: guard.user.id,
      byUsername: guard.user.username,
      byName: guard.user.fullName,
      role: guard.user.role,
      action: parsed.data.finalize
        ? wasFinalized
          ? "ADMIN_OVERRIDE_FINALIZE"
          : "FINALIZE"
        : "SAVE_DRAFT",
      previousStatus: attempt.essayGradingStatus,
      nextStatus: targetEssayStatus,
      previousScore,
      nextScore: parsed.data.finalize ? effectiveScore : null,
      provisionalScore: effectiveScore,
    };

    await tx.attempt.update({
      where: { id: attempt.id },
      data: {
        score: parsed.data.finalize ? effectiveScore : null,
        correctCount: parsed.data.finalize ? breakdown.correctCount : null,
        sectionScores: parsed.data.finalize
          ? (breakdown.sectionBreakdown as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        essayGradingStatus: targetEssayStatus,
        essayGradingHistory: [
          ...existingHistory,
          historyEntry,
        ] as unknown as Prisma.InputJsonValue,
      },
    });

    return {
      ...breakdown,
      totalScore: effectiveScore,
      updatedAnswers,
    };
  });

  if (parsed.data.finalize) {
    // Sau khi GV chốt Tự luận mới đồng bộ toàn bộ thẻ ôn tập của lượt làm bài (tránh lộ đáp án các phần khác trước khi chốt)
    const answerByQId = new Map(
      result.updatedAnswers.map((a) => [a.questionId, a])
    );
    const allReviewResults = attempt.exam.questions
      .filter((q) => answerByQId.has(q.id))
      .map((q) => ({
        questionId: q.id,
        isCorrect: Boolean(answerByQId.get(q.id)?.isCorrect),
      }));
    await syncAttemptReviewCards(prisma, {
      userId: attempt.student.id,
      examId: attempt.examId,
      language: attempt.exam.language || attempt.exam.subject || "Tiếng Anh",
      results: allReviewResults,
    });

    const submittedAt = attempt.submittedAt || now;
    const isOnTime =
      result.totalScore >= 4 &&
      attempt.status === "SUBMITTED" &&
      submittedAt <= attempt.expiresAt &&
      (!attempt.exam.closeAt || submittedAt <= attempt.exam.closeAt);

    if (isOnTime) {
      await awardDiligencePoints(prisma, {
        userId: attempt.student.id,
        source: "ON_TIME",
        points: 10,
        refId: attempt.id,
        note: `Nộp bài đúng hạn "${attempt.exam.title}"`,
      });
    }
  }

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: parsed.data.finalize
      ? "TEACHER_FINALIZE_ESSAY"
      : "TEACHER_SAVE_ESSAY_DRAFT",
    examId: attempt.examId,
    detail: `${parsed.data.finalize ? "Chốt" : "Lưu tạm"} điểm Tự luận cho ${
      attempt.student.username
    } (${attempt.student.fullName}) — ${
      previousScore !== null && previousScore !== result.totalScore
        ? `${previousScore}đ → ${result.totalScore}đ`
        : `${result.totalScore}/10`
    }`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    totalScore: result.totalScore,
    sectionBreakdown: result.sectionBreakdown,
    essayGradingStatus: targetEssayStatus,
    message: parsed.data.finalize
      ? `Đã chốt điểm Tự luận (${result.totalScore}/10). Sinh viên hiện đã có thể xem điểm và giải thích.`
      : `Đã lưu điểm chấm tạm (${result.totalScore}/10). Chưa chốt để sinh viên xem.`,
  });
}
