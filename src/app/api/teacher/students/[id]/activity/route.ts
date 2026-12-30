import { NextResponse } from "next/server";
import { ExamSectionType } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { finalizeAttempt } from "@/lib/attempt-service";
import {
  computeEffectiveAttemptDurationSeconds,
  computeMatchingRatio,
  getEffectiveEssayAnswerRatio,
  resolveAttemptQuestionTimings,
} from "@/lib/grading";
import type { MatchingPairItem } from "@/lib/parsers/types";

export type QuestionResultStatus =
  | "CORRECT"
  | "WRONG"
  | "PENDING"
  | "UNANSWERED";

export interface StudentActivityQuestionItem {
  id: string;
  orderIndex: number;
  questionType: ExamSectionType;
  content: string;
  status: QuestionResultStatus;
  timeSpentSeconds: number;
  studentAnswer: string;
  correctAnswer: string;
  note?: string;
}

export interface StudentActivityAttemptItem {
  id: string;
  examId: string;
  examTitle: string;
  shareCode: string;
  attemptNumber: number;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  durationSeconds: number;
  avgQuestionSeconds: number | null;
  questionTimingsEstimated: boolean;
  score: number | null;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  totalQuestions: number;
  essayGradingStatus: string | null;
  tabSwitchCount: number;
  canDelete: boolean;
  questions: StudentActivityQuestionItem[];
}

export interface StudentActivityTrashedAttemptItem {
  id: string;
  examId: string;
  examTitle: string;
  shareCode: string;
  attemptNumber: number;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  score: number | null;
  essayGradingStatus: string | null;
  deletedAt: string | null;
  deletedByName: string | null;
  canDelete: boolean;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const student = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      username: true,
      fullName: true,
      role: true,
      deletedAt: true,
      currentStreak: true,
      longestStreak: true,
      enrollments: {
        where: { approvalStatus: "APPROVED" },
        select: {
          class: { select: { id: true, code: true, name: true, teacherId: true } },
        },
      },
    },
  });

  if (!student || student.role !== "STUDENT" || student.deletedAt) {
    return NextResponse.json(
      { error: "Không tìm thấy hồ sơ sinh viên." },
      { status: 404 }
    );
  }

  const isAdmin = guard.user.role === "ADMIN";
  const examScope = isAdmin
    ? { deletedAt: null }
    : {
        deletedAt: null,
        OR: [
          { creatorId: guard.user.id },
          { collaborators: { some: { teacherId: guard.user.id } } },
        ],
      };

  if (!isAdmin) {
    const inManagedClass = student.enrollments.some(
      (e) => e.class.teacherId === guard.user.id
    );
    if (!inManagedClass) {
      const hasManagedAttempt = await prisma.attempt.findFirst({
        where: {
          studentId: student.id,
          exam: examScope,
        },
        select: { id: true },
      });
      if (!hasManagedAttempt) {
        return NextResponse.json(
          {
            error:
              "Bạn chỉ được xem lịch sử làm bài của sinh viên thuộc lớp hoặc bài kiểm tra mình phụ trách.",
          },
          { status: 403 }
        );
      }
    }
  }

  // Chốt các lượt hết giờ trước khi đọc chi tiết
  const overdueAttempts = await prisma.attempt.findMany({
    where: {
      studentId: student.id,
      deletedAt: null,
      status: "IN_PROGRESS",
      expiresAt: { lte: new Date() },
      exam: examScope,
    },
    select: { id: true },
  });
  for (const ov of overdueAttempts) {
    await finalizeAttempt(ov.id, "AUTO_SUBMITTED");
  }

  const [attempts, trashedAttemptsRaw] = await Promise.all([
    prisma.attempt.findMany({
      where: {
        studentId: student.id,
        deletedAt: null,
        exam: examScope,
      },
      orderBy: { startedAt: "desc" },
      include: {
        exam: {
          select: {
            id: true,
            title: true,
            shareCode: true,
            creatorId: true,
            collaborators: isAdmin
              ? false
              : {
                  where: { teacherId: guard.user.id },
                  select: { canEdit: true },
                },
            questions: {
              orderBy: { orderIndex: "asc" },
              include: { choices: { orderBy: { orderIndex: "asc" } } },
            },
          },
        },
        answers: true,
      },
    }),
    prisma.attempt.findMany({
      where: {
        studentId: student.id,
        deletedAt: { not: null },
        exam: examScope,
      },
      orderBy: { deletedAt: "desc" },
      select: {
        id: true,
        examId: true,
        attemptNumber: true,
        status: true,
        startedAt: true,
        submittedAt: true,
        score: true,
        essayGradingStatus: true,
        deletedAt: true,
        deletedById: true,
        exam: {
          select: {
            title: true,
            shareCode: true,
            creatorId: true,
            collaborators: isAdmin
              ? false
              : {
                  where: { teacherId: guard.user.id },
                  select: { canEdit: true },
                },
          },
        },
      },
    }),
  ]);

  const deletedByIds = Array.from(
    new Set(
      trashedAttemptsRaw
        .map((a) => a.deletedById)
        .filter((uid): uid is string => Boolean(uid))
    )
  );
  const deletedByUsers =
    deletedByIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: deletedByIds } },
          select: { id: true, fullName: true, username: true },
        })
      : [];
  const deletedByNameMap = new Map(
    deletedByUsers.map((u) => [u.id, `${u.fullName} (${u.username})`])
  );

  const formattedAttempts: StudentActivityAttemptItem[] = attempts.map((att) => {
    const answerMap = new Map(att.answers.map((a) => [a.questionId, a]));

    const totalSec =
      computeEffectiveAttemptDurationSeconds({
        status: att.status,
        durationSeconds: att.durationSeconds,
        startedAt: att.startedAt,
        submittedAt: att.submittedAt,
        expiresAt: att.expiresAt,
      }) ?? 0;

    // Xác định danh sách câu đã trả lời để phân bổ ước tính chính xác nếu lượt cũ chưa ghi thời gian từng câu
    const rawTimeMap: Record<string, number> = {};
    const answeredQuestionIds: string[] = [];
    for (const q of att.exam.questions) {
      const ans = answerMap.get(q.id);
      rawTimeMap[q.id] = ans?.timeSpentSeconds ?? 0;
      const hasAnswer =
        Boolean(ans?.selectedChoiceId) ||
        Boolean(ans?.textAnswer?.trim()) ||
        Boolean(
          ans?.matchingAnswers &&
            typeof ans.matchingAnswers === "object" &&
            Object.values(ans.matchingAnswers as Record<string, unknown>).some(
              (v) => typeof v === "string" && v.trim().length > 0
            )
        );
      if (hasAnswer) {
        answeredQuestionIds.push(q.id);
      }
    }
    const timingTargetIds =
      answeredQuestionIds.length > 0
        ? answeredQuestionIds
        : att.exam.questions.map((q) => q.id);
    const resolvedTimings = resolveAttemptQuestionTimings(
      totalSec,
      timingTargetIds,
      rawTimeMap
    );

    let correctCount = 0;
    let wrongCount = 0;
    let unansweredCount = 0;
    let measuredSecondsSum = 0;
    let measuredQuestionCount = 0;

    const questions: StudentActivityQuestionItem[] = att.exam.questions.map(
      (q) => {
        const ans = answerMap.get(q.id);
        const spent = resolvedTimings.timings[q.id] ?? ans?.timeSpentSeconds ?? 0;
        if (spent > 0) {
          measuredSecondsSum += spent;
          measuredQuestionCount += 1;
        }

        if (q.questionType === "MATCHING") {
          const pairs = Array.isArray(q.matchingPairs)
            ? (q.matchingPairs as unknown as MatchingPairItem[])
            : [];
          const studentMap =
            ans?.matchingAnswers && typeof ans.matchingAnswers === "object"
              ? (ans.matchingAnswers as Record<string, string>)
              : {};
          const hasAnyPick = Object.values(studentMap).some(
            (v) => typeof v === "string" && v.trim().length > 0
          );
          const matchRes = computeMatchingRatio(ans?.matchingAnswers, pairs);

          let status: QuestionResultStatus = "UNANSWERED";
          if (!hasAnyPick) {
            status = "UNANSWERED";
            unansweredCount++;
          } else if (
            matchRes.totalPairs > 0 &&
            matchRes.matchedPairs === matchRes.totalPairs
          ) {
            status = "CORRECT";
            correctCount++;
          } else {
            status = "WRONG";
            wrongCount++;
          }

          return {
            id: q.id,
            orderIndex: q.orderIndex,
            questionType: q.questionType,
            content: q.content,
            status,
            timeSpentSeconds: spent,
            studentAnswer: hasAnyPick
              ? pairs
                  .map((p, idx) => `${idx + 1}→${studentMap[p.id] || "—"}`)
                  .join(" · ")
              : "Chưa ghép",
            correctAnswer: pairs
              .map((p, idx) => `${idx + 1}→${p.right}`)
              .join(" · "),
            note: `Đúng ${matchRes.matchedPairs}/${matchRes.totalPairs} cặp`,
          };
        }

        if (q.questionType === "ESSAY") {
          const text = ans?.textAnswer?.trim() || "";
          const acceptable = Array.isArray(q.essayAcceptableAnswers)
            ? (q.essayAcceptableAnswers as string[])
            : [];
          const hasText = text.length > 0;
          const hasStoredRatio =
            (ans?.manualScoreRatio !== null &&
              ans?.manualScoreRatio !== undefined) ||
            (ans?.autoScoreRatio !== null && ans?.autoScoreRatio !== undefined);
          const { ratio: effectiveRatio, liveMatched } =
            getEffectiveEssayAnswerRatio({
              manualScoreRatio: ans?.manualScoreRatio,
              autoScoreRatio: ans?.autoScoreRatio,
              textAnswer: text,
              essaySampleAnswer: q.essaySampleAnswer,
              essayAcceptableAnswers: acceptable,
            });
          const ratio =
            hasStoredRatio || liveMatched ? effectiveRatio : null;

          let status: QuestionResultStatus = "UNANSWERED";
          if (!hasText) {
            status = "UNANSWERED";
            unansweredCount++;
          } else if (
            att.essayGradingStatus === "NEEDS_TEACHER_REVIEW" &&
            ans?.manualScoreRatio === null &&
            ans?.manualScoreRatio === undefined
          ) {
            status = "PENDING";
          } else if (ratio !== null && ratio >= 0.5) {
            status = "CORRECT";
            correctCount++;
          } else {
            status = "WRONG";
            wrongCount++;
          }

          return {
            id: q.id,
            orderIndex: q.orderIndex,
            questionType: q.questionType,
            content: q.content,
            status,
            timeSpentSeconds: spent,
            studentAnswer: text || "Chưa trả lời",
            correctAnswer: q.essaySampleAnswer || "Theo chấm của giảng viên",
          };
        }

        // MULTIPLE_CHOICE & LISTENING
        const picked = q.choices.find((c) => c.id === ans?.selectedChoiceId);
        const correct = q.choices.find((c) => c.isCorrect);

        let status: QuestionResultStatus = "UNANSWERED";
        if (!picked) {
          status = "UNANSWERED";
          unansweredCount++;
        } else if (ans?.isCorrect) {
          status = "CORRECT";
          correctCount++;
        } else {
          status = "WRONG";
          wrongCount++;
        }

        return {
          id: q.id,
          orderIndex: q.orderIndex,
          questionType: q.questionType,
          content: q.content,
          status,
          timeSpentSeconds: spent,
          studentAnswer: picked
            ? picked.content
              ? `${picked.label}. ${picked.content}`
              : `(${picked.label})`
            : "Chưa chọn đáp án",
          correctAnswer: correct
            ? correct.content
              ? `${correct.label}. ${correct.content}`
              : `(${correct.label})`
            : q.correctOptionLabel || "—",
        };
      }
    );

    const avgQuestionSeconds =
      measuredQuestionCount > 0
        ? Math.round(measuredSecondsSum / measuredQuestionCount)
        : totalSec > 0 && att.totalQuestions > 0
        ? Math.max(1, Math.round(totalSec / att.totalQuestions))
        : null;

    const canDelete =
      isAdmin ||
      att.exam.creatorId === guard.user.id ||
      (Array.isArray(att.exam.collaborators) &&
        att.exam.collaborators.some((c) => c.canEdit));

    return {
      id: att.id,
      examId: att.exam.id,
      examTitle: att.exam.title,
      shareCode: att.exam.shareCode,
      attemptNumber: att.attemptNumber,
      status: att.status,
      startedAt: att.startedAt.toISOString(),
      submittedAt: att.submittedAt ? att.submittedAt.toISOString() : null,
      durationSeconds: totalSec,
      avgQuestionSeconds,
      questionTimingsEstimated: resolvedTimings.estimated,
      score:
        att.essayGradingStatus && att.essayGradingStatus !== "TEACHER_FINALIZED"
          ? null
          : att.score,
      correctCount,
      wrongCount,
      unansweredCount,
      totalQuestions: att.totalQuestions,
      essayGradingStatus: att.essayGradingStatus,
      tabSwitchCount: att.tabSwitchCount,
      canDelete,
      questions,
    };
  });

  const trashedAttempts: StudentActivityTrashedAttemptItem[] =
    trashedAttemptsRaw.map((att) => {
      const canDelete =
        isAdmin ||
        att.exam.creatorId === guard.user.id ||
        (Array.isArray(att.exam.collaborators) &&
          att.exam.collaborators.some((c) => c.canEdit));
      return {
        id: att.id,
        examId: att.examId,
        examTitle: att.exam.title,
        shareCode: att.exam.shareCode,
        attemptNumber: att.attemptNumber,
        status: att.status,
        startedAt: att.startedAt.toISOString(),
        submittedAt: att.submittedAt ? att.submittedAt.toISOString() : null,
        score:
          att.essayGradingStatus && att.essayGradingStatus !== "TEACHER_FINALIZED"
            ? null
            : att.score,
        essayGradingStatus: att.essayGradingStatus,
        deletedAt: att.deletedAt ? att.deletedAt.toISOString() : null,
        deletedByName: att.deletedById
          ? deletedByNameMap.get(att.deletedById) ?? null
          : null,
        canDelete,
      };
    });

  const submittedList = formattedAttempts.filter(
    (a) => a.status !== "IN_PROGRESS"
  );
  const completedExamIds = new Set(submittedList.map((a) => a.examId));
  const finalizedAttempts = submittedList.filter(
    (a) =>
      !a.essayGradingStatus || a.essayGradingStatus === "TEACHER_FINALIZED"
  );
  const finalizedScores = finalizedAttempts
    .filter((a) => a.score !== null)
    .map((a) => a.score as number);
  const avgScore =
    finalizedScores.length > 0
      ? Math.round(
          (finalizedScores.reduce((s, v) => s + v, 0) / finalizedScores.length) *
            100
        ) / 100
      : null;
  const totalCorrectAcc = finalizedAttempts.reduce(
    (sum, a) => sum + a.correctCount,
    0
  );
  const totalQuestionsAcc = finalizedAttempts.reduce(
    (sum, a) => sum + a.totalQuestions,
    0
  );
  const accuracyPercent =
    totalQuestionsAcc > 0
      ? Math.round((totalCorrectAcc / totalQuestionsAcc) * 100)
      : 0;
  const totalTimeSeconds = submittedList.reduce(
    (sum, a) => sum + a.durationSeconds,
    0
  );

  return NextResponse.json({
    student: {
      id: student.id,
      username: student.username,
      fullName: student.fullName,
      currentStreak: student.currentStreak,
      longestStreak: student.longestStreak,
      classes: student.enrollments
        .filter((e) => isAdmin || e.class.teacherId === guard.user.id)
        .map((e) => e.class.code),
    },
    stats: {
      completedExamsCount: completedExamIds.size,
      totalAttemptsCount: submittedList.length,
      avgScore,
      accuracyPercent,
      totalTimeSeconds,
    },
    attempts: formattedAttempts,
    trashedAttempts,
  });
}
