import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { finalizeExpiredAttemptsForExam } from "@/lib/attempt-service";
import { canTeacherManageExam } from "@/lib/exam-access";
import {
  computeAttemptBreakdown,
  computeEffectiveAttemptDurationSeconds,
  computeQuestionAverageTimings,
  getEffectiveEssayAnswerRatio,
  resolveAttemptQuestionTimings,
} from "@/lib/grading";
import { summarizeTabSwitchLogs } from "@/lib/tab-switch-log";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const access = await canTeacherManageExam({
    userId: guard.user.id,
    role: guard.user.role,
    examId: id,
  });
  if (!access.allowed) {
    return NextResponse.json(
      { error: "Bạn không có quyền xem kết quả bài kiểm tra này." },
      { status: 403 }
    );
  }

  await finalizeExpiredAttemptsForExam(id);

  const exam = await prisma.exam.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      subject: true,
      status: true,
      durationMinutes: true,
      maxAttempts: true,
      shareCode: true,
      allowedClasses: {
        select: {
          class: {
            select: {
              code: true,
              enrollments: {
                where: {
                  approvalStatus: "APPROVED",
                  student: { isTestAccount: false, deletedAt: null },
                },
                select: {
                  student: {
                    select: {
                      id: true,
                      fullName: true,
                      username: true,
                      nickname: true,
                      status: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
      allowedStudents: {
        where: { student: { isTestAccount: false, deletedAt: null } },
        select: {
          student: {
            select: { id: true, fullName: true, username: true, nickname: true, status: true },
          },
        },
      },
      sections: {
        orderBy: { orderIndex: "asc" },
        select: {
          id: true,
          type: true,
          title: true,
          points: true,
          orderIndex: true,
        },
      },
      questions: {
        orderBy: { orderIndex: "asc" },
        select: {
          id: true,
          orderIndex: true,
          questionType: true,
          sectionId: true,
          matchingPairs: true,
          content: true,
          correctOptionLabel: true,
          essaySampleAnswer: true,
          essayAcceptableAnswers: true,
        },
      },
      attempts: {
        where: { deletedAt: null, student: { isTestAccount: false, deletedAt: null } },
        orderBy: [{ startedAt: "desc" }],
        select: {
          id: true,
          studentId: true,
          attemptNumber: true,
          startedAt: true,
          submittedAt: true,
          expiresAt: true,
          durationSeconds: true,
          score: true,
          essayGradingStatus: true,
          correctCount: true,
          totalQuestions: true,
          status: true,
          tabSwitchCount: true,
          tabSwitchLogs: true,
          student: {
            select: {
              id: true,
              fullName: true,
              username: true,
              nickname: true,
              enrollments: {
                select: { class: { select: { id: true, code: true, name: true } } },
              },
            },
          },
          answers: {
            select: {
              questionId: true,
              textAnswer: true,
              isCorrect: true,
              autoScoreRatio: true,
              manualScoreRatio: true,
              essayStatus: true,
              matchingAnswers: true,
              timeSpentSeconds: true,
            },
          },
        },
      },
    },
  });

  if (!exam) {
    return NextResponse.json(
      { error: "Không tìm thấy bài kiểm tra." },
      { status: 404 }
    );
  }

  // Tổng hợp danh sách tất cả sinh viên được giao bài (kể cả chưa làm)
  const studentMap = new Map<
    string,
    {
      id: string;
      fullName: string;
      username: string;
      nickname?: string | null;
      classNames: string[];
    }
  >();

  for (const ec of exam.allowedClasses) {
    for (const enr of ec.class.enrollments) {
      const existing = studentMap.get(enr.student.id);
      if (existing) {
        if (!existing.classNames.includes(ec.class.code)) {
          existing.classNames.push(ec.class.code);
        }
      } else {
        studentMap.set(enr.student.id, {
          id: enr.student.id,
          fullName: enr.student.fullName,
          username: enr.student.username,
          nickname: enr.student.nickname?.trim() || null,
          classNames: [ec.class.code],
        });
      }
    }
  }

  for (const es of exam.allowedStudents) {
    if (!studentMap.has(es.student.id)) {
      studentMap.set(es.student.id, {
        id: es.student.id,
        fullName: es.student.fullName,
        username: es.student.username,
        nickname: es.student.nickname?.trim() || null,
        classNames: ["Chỉ định riêng"],
      });
    }
  }
  for (const att of exam.attempts) {
    if (!studentMap.has(att.studentId)) {
      studentMap.set(att.studentId, {
        id: att.student.id,
        fullName: att.student.fullName,
        username: att.student.username,
        nickname: att.student.nickname?.trim() || null,
        classNames:
          att.student.enrollments.length > 0
            ? att.student.enrollments.map((e) => e.class.code)
            : ["Ngoài danh sách lớp"],
      });
    }
  }

  const submittedAttempts = exam.attempts.filter(
    (a) => a.status !== "IN_PROGRESS"
  );
  const provisionalBreakdownByAttemptId = new Map<
    string,
    ReturnType<typeof computeAttemptBreakdown>
  >();
  for (const att of submittedAttempts) {
    if (att.essayGradingStatus && att.essayGradingStatus !== "TEACHER_FINALIZED") {
      provisionalBreakdownByAttemptId.set(
        att.id,
        computeAttemptBreakdown({
          sections: exam.sections,
          questions: exam.questions,
          answers: att.answers,
        })
      );
    }
  }
  const finalizedSubmitted = submittedAttempts.filter(
    (a) => !a.essayGradingStatus || a.essayGradingStatus === "TEACHER_FINALIZED"
  );
  const pendingEssayAttempts = submittedAttempts.filter(
    (a) => a.essayGradingStatus && a.essayGradingStatus !== "TEACHER_FINALIZED"
  );
  const scores = finalizedSubmitted
    .map((a) => a.score)
    .filter((s): s is number => s !== null);
  const provisionalScores = pendingEssayAttempts
    .map((a) => provisionalBreakdownByAttemptId.get(a.id)?.totalScore ?? null)
    .filter((s): s is number => s !== null);

  const highestScore = scores.length ? Math.max(...scores) : null;
  const lowestScore = scores.length ? Math.min(...scores) : null;
  const averageScore = scores.length
    ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100
    : null;

  const doneStudentIds = new Set(submittedAttempts.map((a) => a.studentId));
  const inProgressStudentIds = new Set(
    exam.attempts.filter((a) => a.status === "IN_PROGRESS").map((a) => a.studentId)
  );

  const questionIds = exam.questions.map((q) => q.id);
  const now = new Date();
  const effectiveDurationByAttemptId = new Map<string, number | null>();
  const resolvedTimingsByAttemptId = new Map<
    string,
    { timings: Record<string, number>; estimated: boolean }
  >();

  for (const att of exam.attempts) {
    const effDur = computeEffectiveAttemptDurationSeconds({
      status: att.status,
      durationSeconds: att.durationSeconds,
      startedAt: att.startedAt,
      submittedAt: att.submittedAt,
      expiresAt: att.expiresAt,
      now,
    });
    effectiveDurationByAttemptId.set(att.id, effDur);
    const rawMap = Object.fromEntries(
      att.answers.map((ans) => [ans.questionId, ans.timeSpentSeconds])
    );
    resolvedTimingsByAttemptId.set(
      att.id,
      resolveAttemptQuestionTimings(effDur, questionIds, rawMap)
    );
  }

  // Thống kê tỉ lệ đúng và thời gian trung bình theo từng câu (dùng hàm chuẩn thống nhất)
  const timingSummary = computeQuestionAverageTimings({
    questionIds,
    attempts: submittedAttempts.map((att) => {
      const resolved = resolvedTimingsByAttemptId.get(att.id);
      return {
        durationSeconds: effectiveDurationByAttemptId.get(att.id) ?? null,
        questionTimings: resolved?.timings ?? {},
        timingsEstimated: resolved?.estimated ?? false,
      };
    }),
  });

  const questionStats = exam.questions.map((q) => {
    let answered = 0;
    let correct = 0;
    for (const att of submittedAttempts) {
      const ans = att.answers.find((a) => a.questionId === q.id);
      if (ans) {
        answered++;
        const hit =
          q.questionType === "ESSAY"
            ? getEffectiveEssayAnswerRatio({
                manualScoreRatio: ans.manualScoreRatio,
                autoScoreRatio: ans.autoScoreRatio,
                textAnswer: ans.textAnswer,
                essaySampleAnswer: q.essaySampleAnswer,
                essayAcceptableAnswers: q.essayAcceptableAnswers,
              }).isCorrect
            : Boolean(ans.isCorrect);
        if (hit) correct++;
      }
    }
    const avgTimeSeconds = timingSummary.avgByQuestionId[q.id] ?? null;
    return {
      id: q.id,
      orderIndex: q.orderIndex,
      content: q.content,
      correctOptionLabel: q.correctOptionLabel,
      totalAnswered: answered,
      correctCount: correct,
      correctRate:
        submittedAttempts.length > 0
          ? Math.round((correct / submittedAttempts.length) * 100)
          : 0,
      avgTimeSeconds,
      isEstimatedTime: timingSummary.estimated,
    };
  });

  return NextResponse.json({
    exam: {
      id: exam.id,
      title: exam.title,
      subject: exam.subject,
      status: exam.status,
      durationMinutes: exam.durationMinutes,
      maxAttempts: exam.maxAttempts,
      shareCode: exam.shareCode,
      totalQuestions: exam.questions.length,
    },
    summary: {
      assignedCount: studentMap.size,
      completedStudentsCount: doneStudentIds.size,
      notStartedCount: Array.from(studentMap.keys()).filter(
        (id) => !doneStudentIds.has(id) && !inProgressStudentIds.has(id)
      ).length,
      inProgressCount: Array.from(inProgressStudentIds).filter(
        (id) => !doneStudentIds.has(id)
      ).length,
      pendingEssayCount: pendingEssayAttempts.length,
      totalAttempts: exam.attempts.length,
      highestScore,
      lowestScore,
      averageScore,
      provisionalAverageScore: provisionalScores.length
        ? Math.round(
            (provisionalScores.reduce((a, b) => a + b, 0) /
              provisionalScores.length) *
              100
          ) / 100
        : null,
      provisionalHighestScore: provisionalScores.length
        ? Math.max(...provisionalScores)
        : null,
      provisionalLowestScore: provisionalScores.length
        ? Math.min(...provisionalScores)
        : null,
    },
    questionStats,
    assignedStudents: Array.from(studentMap.values()).map((s) => {
      const studentAttempts = exam.attempts.filter((a) => a.studentId === s.id);
      const latestSubmitted = studentAttempts.find(
        (a) => a.status !== "IN_PROGRESS"
      );
      const hasInProgress = studentAttempts.some(
        (a) => a.status === "IN_PROGRESS"
      );
      const provisionalBestScore = studentAttempts
        .filter(
          (a) =>
            a.status !== "IN_PROGRESS" &&
            a.essayGradingStatus &&
            a.essayGradingStatus !== "TEACHER_FINALIZED"
        )
        .map((a) => provisionalBreakdownByAttemptId.get(a.id)?.totalScore ?? null)
        .filter((x): x is number => x !== null)
        .reduce<number | null>(
          (max, cur) => (max === null || cur > max ? cur : max),
          null
        );
      return {
        ...s,
        attemptCount: studentAttempts.length,
        latestAttemptId: (latestSubmitted || studentAttempts[0])?.id || null,
        bestScore: studentAttempts
          .filter(
            (a) =>
              !a.essayGradingStatus ||
              a.essayGradingStatus === "TEACHER_FINALIZED"
          )
          .map((a) => a.score)
          .filter((x): x is number => x !== null)
          .reduce<number | null>((max, cur) => (max === null || cur > max ? cur : max), null),
        provisionalBestScore,
        pendingEssayCount: studentAttempts.filter(
          (a) =>
            a.status !== "IN_PROGRESS" &&
            a.essayGradingStatus &&
            a.essayGradingStatus !== "TEACHER_FINALIZED"
        ).length,
        latestDurationSeconds: latestSubmitted?.durationSeconds ?? null,
        latestStartedAt: (latestSubmitted || studentAttempts[0])?.startedAt ?? null,
        latestSubmittedAt: latestSubmitted?.submittedAt ?? null,
        statusLabel: latestSubmitted
          ? "Đã làm"
          : hasInProgress
          ? "Đang làm"
          : "Chưa làm",
      };
    }),
    attempts: exam.attempts.map((a) => {
      const prov = provisionalBreakdownByAttemptId.get(a.id) ?? null;
      const tabSummary = summarizeTabSwitchLogs(a.tabSwitchLogs, a.tabSwitchCount);
      return {
        id: a.id,
        studentId: a.studentId,
        studentName: a.student.fullName,
        studentUsername: a.student.username,
        classNames: a.student.enrollments.map((e) => e.class.code),
        attemptNumber: a.attemptNumber,
        startedAt: a.startedAt,
        submittedAt: a.submittedAt,
        durationSeconds:
          effectiveDurationByAttemptId.get(a.id) ?? a.durationSeconds,
        score:
          a.essayGradingStatus && a.essayGradingStatus !== "TEACHER_FINALIZED"
            ? null
            : a.score,
        provisionalScore: prov ? prov.totalScore : null,
        provisionalSectionScores: prov ? prov.sectionBreakdown : null,
        provisionalCorrectCount: prov ? prov.correctCount : null,
        essayGradingStatus: a.essayGradingStatus,
        correctCount:
          a.essayGradingStatus && a.essayGradingStatus !== "TEACHER_FINALIZED"
            ? null
            : a.correctCount,
        totalQuestions: a.totalQuestions,
        status: a.status,
        tabSwitchCount: tabSummary.count,
        tabSwitchTotalSeconds: tabSummary.totalDurationSeconds,
        tabSwitchLogs: tabSummary.events,
        questionTimings:
          resolvedTimingsByAttemptId.get(a.id)?.timings ??
          Object.fromEntries(
            a.answers.map((ans) => [ans.questionId, ans.timeSpentSeconds])
          ),
        isEstimatedTiming:
          resolvedTimingsByAttemptId.get(a.id)?.estimated ?? false,
      };
    }),
  });
}
