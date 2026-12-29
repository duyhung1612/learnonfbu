import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { finalizeExpiredAttemptsForExam } from "@/lib/attempt-service";
import { canTeacherManageExam } from "@/lib/exam-access";
import {
  computeAttemptBreakdown,
  computeEffectiveAttemptDurationSeconds,
  computeQuestionAverageTimings,
  getEffectiveEssayAnswerRatio,
  resolveAttemptQuestionTimings,
} from "@/lib/grading";
import { TeacherExamResultsClient } from "@/components/TeacherExamResultsClient";
import {
  formatTabSummaryDuration,
  summarizeTabSwitchLogs,
} from "@/lib/tab-switch-log";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Kết quả & Thống kê Bài thi",
  description: "Xem bảng điểm, tỷ lệ đúng từng câu và xuất báo cáo Excel.",
  canonicalPath: "/teacher/exams",
  noIndex: true,
});

export default async function TeacherExamResultsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireRole(["TEACHER", "ADMIN"]);
  const { id } = await params;

  const access = await canTeacherManageExam({
    userId: user.id,
    role: user.role,
    examId: id,
  });
  if (!access.allowed) {
    redirect("/forbidden");
  }

  await finalizeExpiredAttemptsForExam(id);

  const [exam, testExamAttemptsRaw, trashedAttemptsRaw] = await Promise.all([
    prisma.exam.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        subject: true,
        durationMinutes: true,
        shareCode: true,
        allowedClasses: {
          select: {
            class: {
              select: {
                code: true,
                enrollments: {
                  where: { student: { isTestAccount: false, deletedAt: null } },
                  select: {
                    student: {
                      select: { id: true, fullName: true, username: true },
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
            student: { select: { id: true, fullName: true, username: true } },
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
        attempts: {
          where: { deletedAt: null, student: { isTestAccount: false, deletedAt: null } },
          orderBy: { startedAt: "desc" },
          select: {
            id: true,
            studentId: true,
            attemptNumber: true,
            startedAt: true,
            submittedAt: true,
            expiresAt: true,
            durationSeconds: true,
            score: true,
            sectionScores: true,
            essayGradingStatus: true,
            correctCount: true,
            totalQuestions: true,
            status: true,
            tabSwitchCount: true,
            tabSwitchLogs: true,
            antiCheatFlags: true,
            student: {
              select: {
                id: true,
                fullName: true,
                username: true,
                enrollments: {
                  select: { class: { select: { code: true } } },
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
    }),
    prisma.attempt.findMany({
      where: { examId: id, deletedAt: null, student: { isTestAccount: true } },
      orderBy: { startedAt: "desc" },
      take: 25,
      select: {
        id: true,
        attemptNumber: true,
        status: true,
        startedAt: true,
        submittedAt: true,
        tabSwitchCount: true,
        tabSwitchLogs: true,
        student: { select: { fullName: true, username: true } },
      },
    }),
    prisma.attempt.findMany({
      where: {
        examId: id,
        deletedAt: { not: null },
        student: { isTestAccount: false },
      },
      orderBy: { deletedAt: "desc" },
      select: {
        id: true,
        studentId: true,
        attemptNumber: true,
        startedAt: true,
        submittedAt: true,
        durationSeconds: true,
        score: true,
        essayGradingStatus: true,
        correctCount: true,
        totalQuestions: true,
        status: true,
        deletedAt: true,
        deletedById: true,
        student: {
          select: {
            fullName: true,
            username: true,
            enrollments: {
              include: { class: { select: { code: true } } },
            },
          },
        },
      },
    }),
  ]);

  if (!exam) notFound();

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

  const studentMap = new Map<
    string,
    { id: string; fullName: string; username: string; classNames: string[] }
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
        classNames:
          att.student.enrollments.length > 0
            ? att.student.enrollments.map((e) => e.class.code)
            : ["Ngoài danh sách lớp"],
      });
    }
  }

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

  const doneIds = new Set(submittedAttempts.map((a) => a.studentId));
  const inProgressIds = new Set(
    exam.attempts.filter((a) => a.status === "IN_PROGRESS").map((a) => a.studentId)
  );
  const inProgressStudentsCount = Array.from(inProgressIds).filter(
    (sid) => !doneIds.has(sid)
  ).length;

  const tabSummaryByAttemptId = new Map(
    exam.attempts.map((att) => [
      att.id,
      summarizeTabSwitchLogs(att.tabSwitchLogs, att.tabSwitchCount),
    ])
  );

  const assignedStudents = Array.from(studentMap.values()).map((s) => {
    const sAttempts = exam.attempts.filter((a) => a.studentId === s.id);
    const latestSubmitted = sAttempts.find((a) => a.status !== "IN_PROGRESS");
    const hasInProgress = sAttempts.some((a) => a.status === "IN_PROGRESS");
    const latestRef = latestSubmitted || sAttempts[0] || null;
    const studentPendingEssayCount = sAttempts.filter(
      (a) =>
        a.status !== "IN_PROGRESS" &&
        a.essayGradingStatus &&
        a.essayGradingStatus !== "TEACHER_FINALIZED"
    ).length;
    const provisionalBestScore = sAttempts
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
    const studentTabEvents = sAttempts.flatMap((a) => {
      const sum = tabSummaryByAttemptId.get(a.id);
      return (sum?.events ?? []).map((ev) => ({
        ...ev,
        attemptNumber: a.attemptNumber,
      }));
    }).sort((a, b) => Date.parse(a.leftAt) - Date.parse(b.leftAt));
    const studentTabSwitchCount = sAttempts.reduce(
      (acc, a) => acc + (tabSummaryByAttemptId.get(a.id)?.count ?? a.tabSwitchCount),
      0
    );
    const studentTabSwitchTotalSeconds = sAttempts.reduce(
      (acc, a) => acc + (tabSummaryByAttemptId.get(a.id)?.totalDurationSeconds ?? 0),
      0
    );
    return {
      ...s,
      attemptCount: sAttempts.length,
      totalTabSwitchCount: studentTabSwitchCount,
      totalTabSwitchSeconds: studentTabSwitchTotalSeconds,
      tabSwitchLogs: studentTabEvents,
      latestAttemptId: latestRef?.id || null,
      bestScore: sAttempts
        .filter(
          (a) =>
            !a.essayGradingStatus ||
            a.essayGradingStatus === "TEACHER_FINALIZED"
        )
        .map((a) => a.score)
        .filter((x): x is number => x !== null)
        .reduce<number | null>(
          (max, cur) => (max === null || cur > max ? cur : max),
          null
        ),
      provisionalBestScore,
      pendingEssayCount: studentPendingEssayCount,
      latestDurationSeconds: latestRef
        ? (effectiveDurationByAttemptId.get(latestRef.id) ?? null)
        : null,
      latestStartedAt: latestRef?.startedAt.toISOString() ?? null,
      latestSubmittedAt: latestSubmitted?.submittedAt?.toISOString() ?? null,
      statusLabel: latestSubmitted
        ? "Đã làm"
        : hasInProgress
        ? "Đang làm"
        : "Chưa làm",
    };
  });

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

  const questionById = new Map(exam.questions.map((q) => [q.id, q]));
  const correctCountByQuestionId = new Map<string, number>();
  for (const att of submittedAttempts) {
    for (const ans of att.answers) {
      const qMeta = questionById.get(ans.questionId);
      const hit =
        qMeta?.questionType === "ESSAY"
          ? getEffectiveEssayAnswerRatio({
              manualScoreRatio: ans.manualScoreRatio,
              autoScoreRatio: ans.autoScoreRatio,
              textAnswer: ans.textAnswer,
              essaySampleAnswer: qMeta.essaySampleAnswer,
              essayAcceptableAnswers: qMeta.essayAcceptableAnswers,
            }).isCorrect
          : Boolean(ans.isCorrect);
      if (hit) {
        correctCountByQuestionId.set(
          ans.questionId,
          (correctCountByQuestionId.get(ans.questionId) ?? 0) + 1
        );
      }
    }
  }

  const questionStats = exam.questions.map((q) => {
    const correct = correctCountByQuestionId.get(q.id) ?? 0;
    const avgTimeSeconds = timingSummary.avgByQuestionId[q.id] ?? null;
    return {
      id: q.id,
      orderIndex: q.orderIndex,
      content: q.content,
      correctOptionLabel: q.correctOptionLabel,
      correctCount: correct,
      correctRate:
        submittedAttempts.length > 0
          ? Math.round((correct / submittedAttempts.length) * 100)
          : 0,
      avgTimeSeconds,
      avgTimeEstimated: timingSummary.estimated,
    };
  });

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-8 pb-28 sm:px-6 sm:pb-24">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Kết quả bài kiểm tra: {exam.title}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {exam.subject} · {exam.questions.length} câu · {exam.durationMinutes}{" "}
              phút · Mã bài:{" "}
              <code className="font-mono font-bold">{exam.shareCode}</code>
            </p>
            {testExamAttemptsRaw.length > 0 && (
              <details className="mt-2 max-w-2xl rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-950">
                <summary className="cursor-pointer font-medium text-amber-900">
                  Đề này có thêm {testExamAttemptsRaw.length} lượt làm từ tài khoản Test (đã tách khỏi bảng điểm &amp; sĩ số thật — bấm để xem chi tiết / kiểm tra chuyển tab).
                </summary>
                <ul className="mt-2 space-y-1.5 border-t border-amber-200/70 pt-2">
                  {testExamAttemptsRaw.map((ta) => {
                    const tSum = summarizeTabSwitchLogs(
                      ta.tabSwitchLogs,
                      ta.tabSwitchCount
                    );
                    return (
                      <li
                        key={ta.id}
                        className="flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold">
                            {ta.student.fullName}
                          </span>{" "}
                          <span className="font-mono text-[11px] text-amber-800">
                            ({ta.student.username})
                          </span>{" "}
                          · Lần {ta.attemptNumber} ·{" "}
                          {ta.status === "IN_PROGRESS" ? "Đang làm" : "Đã nộp"}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="whitespace-nowrap rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                            Chuyển tab: {tSum.count} lần ·{" "}
                            {formatTabSummaryDuration({
                              totalDurationSeconds: tSum.totalDurationSeconds,
                              count: tSum.count,
                              eventCount: tSum.events.length,
                              unreturnedCount: tSum.unreturnedCount,
                            })}
                          </span>
                          <Link
                            href={`/teacher/attempts/${ta.id}`}
                            className="whitespace-nowrap font-semibold text-blue-700 hover:underline"
                          >
                            Mở chi tiết →
                          </Link>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </details>
            )}
          </div>
          <Link
            href="/teacher/exams"
            className="no-print rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            ← Danh sách bài
          </Link>
        </div>

        <TeacherExamResultsClient
          exam={{
            id: exam.id,
            title: exam.title,
            subject: exam.subject,
            totalQuestions: exam.questions.length,
            durationMinutes: exam.durationMinutes,
            shareCode: exam.shareCode,
            sections: exam.sections.map((s) => ({
              type: s.type,
              title: s.title,
              points: s.points,
            })),
          }}
          canManageAttempts={access.canEdit}
          summary={{
            assignedCount: studentMap.size,
            completedStudentsCount: doneIds.size,
            inProgressCount: inProgressStudentsCount,
            notStartedCount: Array.from(studentMap.keys()).filter(
              (sid) => !doneIds.has(sid) && !inProgressIds.has(sid)
            ).length,
            pendingEssayCount: pendingEssayAttempts.length,
            totalAttempts: exam.attempts.length,
            highestScore: scores.length ? Math.max(...scores) : null,
            lowestScore: scores.length ? Math.min(...scores) : null,
            averageScore: scores.length
              ? Math.round(
                  (scores.reduce((a, b) => a + b, 0) / scores.length) * 100
                ) / 100
              : null,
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
          }}
          assignedStudents={assignedStudents}
          attempts={exam.attempts.map((a) => {
            const resolved = resolvedTimingsByAttemptId.get(a.id);
            const prov = provisionalBreakdownByAttemptId.get(a.id) ?? null;
            return {
              id: a.id,
              studentId: a.studentId,
              studentName: a.student.fullName,
              studentUsername: a.student.username,
              classNames: a.student.enrollments.map((e) => e.class.code),
              attemptNumber: a.attemptNumber,
              startedAt: a.startedAt.toISOString(),
              submittedAt: a.submittedAt?.toISOString() ?? null,
              durationSeconds: effectiveDurationByAttemptId.get(a.id) ?? null,
              score:
                a.essayGradingStatus &&
                a.essayGradingStatus !== "TEACHER_FINALIZED"
                  ? null
                  : a.score,
              provisionalScore: prov ? prov.totalScore : null,
              sectionScores:
                a.essayGradingStatus &&
                a.essayGradingStatus !== "TEACHER_FINALIZED"
                  ? null
                  : Array.isArray(a.sectionScores)
                  ? (a.sectionScores as Array<{
                      type: string;
                      title: string;
                      maxPoints: number;
                      earnedPoints: number;
                    }>)
                  : null,
              provisionalSectionScores: prov
                ? prov.sectionBreakdown.map((sb) => ({
                    type: sb.type,
                    title: sb.title,
                    maxPoints: sb.maxPoints,
                    earnedPoints: sb.earnedPoints,
                  }))
                : null,
              essayGradingStatus: a.essayGradingStatus,
              correctCount:
                a.essayGradingStatus &&
                a.essayGradingStatus !== "TEACHER_FINALIZED"
                  ? null
                  : a.correctCount,
              provisionalCorrectCount: prov ? prov.correctCount : null,
              totalQuestions: a.totalQuestions,
              status: a.status,
              tabSwitchCount:
                tabSummaryByAttemptId.get(a.id)?.count ?? a.tabSwitchCount,
              tabSwitchTotalSeconds:
                tabSummaryByAttemptId.get(a.id)?.totalDurationSeconds ?? 0,
              tabSwitchLogs: tabSummaryByAttemptId.get(a.id)?.events ?? [],
              antiCheatFlags: Array.isArray(a.antiCheatFlags)
                ? (a.antiCheatFlags as Array<{
                    code: string;
                    severity: string;
                    message: string;
                  }>)
                : [],
              questionTimings: resolved?.timings ?? {},
              timingsEstimated: resolved?.estimated ?? false,
            };
          })}
          trashedAttempts={trashedAttemptsRaw.map((a) => ({
            id: a.id,
            studentId: a.studentId,
            studentName: a.student.fullName,
            studentUsername: a.student.username,
            classNames: a.student.enrollments.map((e) => e.class.code),
            attemptNumber: a.attemptNumber,
            startedAt: a.startedAt.toISOString(),
            submittedAt: a.submittedAt?.toISOString() ?? null,
            durationSeconds: a.durationSeconds,
            score:
              a.essayGradingStatus &&
              a.essayGradingStatus !== "TEACHER_FINALIZED"
                ? null
                : a.score,
            essayGradingStatus: a.essayGradingStatus,
            correctCount: a.correctCount,
            totalQuestions: a.totalQuestions,
            status: a.status,
            deletedAt: a.deletedAt ? a.deletedAt.toISOString() : null,
            deletedByName: a.deletedById
              ? deletedByNameMap.get(a.deletedById) ?? null
              : null,
          }))}
          questionStats={questionStats}
        />
      </main>
    </div>
  );
}
