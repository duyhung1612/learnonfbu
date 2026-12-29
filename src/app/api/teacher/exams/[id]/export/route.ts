import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { finalizeExpiredAttemptsForExam } from "@/lib/attempt-service";
import { canTeacherManageExam } from "@/lib/exam-access";
import {
  computeEffectiveAttemptDurationSeconds,
  computeQuestionAverageTimings,
  formatDuration,
  getEffectiveEssayAnswerRatio,
  resolveAttemptQuestionTimings,
} from "@/lib/grading";
import { sanitizeExcelRow } from "@/lib/excel-safe";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const burst = await consumeDistributedRateLimit({
    key: `export_exam:${guard.user.id}`,
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn xuất file kết quả quá nhanh. Vui lòng thử lại sau ít giây.",
      burst.retryAfterSeconds
    );
  }

  const { id } = await context.params;
  const access = await canTeacherManageExam({
    userId: guard.user.id,
    role: guard.user.role,
    examId: id,
  });
  if (!access.allowed) {
    return NextResponse.json(
      { error: "Bạn không có quyền xuất bảng điểm bài kiểm tra này." },
      { status: 403 }
    );
  }

  await finalizeExpiredAttemptsForExam(id);

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim().toLowerCase() || "";
  const statusFilter = searchParams.get("status")?.trim() || "";
  const classFilter = searchParams.get("classCode")?.trim() || "";
  const minScoreParam = searchParams.get("minScore");
  const maxScoreParam = searchParams.get("maxScore");
  const minScore =
    minScoreParam !== null && minScoreParam !== "" ? Number(minScoreParam) : null;
  const maxScore =
    maxScoreParam !== null && maxScoreParam !== "" ? Number(maxScoreParam) : null;
  const includeAnswers = searchParams.get("includeAnswers") === "1";

  const exam = await prisma.exam.findUnique({
    where: { id },
    include: {
      allowedClasses: {
        include: {
          class: {
            include: {
              enrollments: {
                where: {
                  approvalStatus: "APPROVED",
                  student: { isTestAccount: false },
                },
                include: {
                  student: { select: { id: true, fullName: true, username: true } },
                },
              },
            },
          },
        },
      },
      allowedStudents: {
        where: { student: { isTestAccount: false } },
        include: {
          student: { select: { id: true, fullName: true, username: true } },
        },
      },
      questions: {
        orderBy: { orderIndex: "asc" },
        select: {
          id: true,
          orderIndex: true,
          questionType: true,
          content: true,
          correctOptionLabel: true,
          essaySampleAnswer: true,
          essayAcceptableAnswers: true,
        },
      },
      sections: {
        orderBy: { orderIndex: "asc" },
        select: {
          type: true,
          title: true,
          points: true,
        },
      },
      attempts: {
        where: { deletedAt: null, student: { isTestAccount: false } },
        orderBy: [{ startedAt: "desc" }],
        include: {
          student: {
            select: {
              id: true,
              fullName: true,
              username: true,
              enrollments: {
                include: { class: { select: { code: true } } },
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

  const now = new Date();
  const questionIds = exam.questions.map((q) => q.id);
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
    resolvedTimingsByAttemptId.set(
      att.id,
      resolveAttemptQuestionTimings(
        effDur,
        questionIds,
        Object.fromEntries(
          att.answers.map((ans) => [ans.questionId, ans.timeSpentSeconds])
        )
      )
    );
  }

  const assignedRows = Array.from(studentMap.values())
    .map((s) => {
      const sAttempts = exam.attempts.filter((a) => a.studentId === s.id);
      const latestSubmitted = sAttempts.find((a) => a.status !== "IN_PROGRESS");
      const hasInProgress = sAttempts.some((a) => a.status === "IN_PROGRESS");
      const latestRef = latestSubmitted || sAttempts[0] || null;
      const bestScore = sAttempts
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
        );
      const statusLabel = latestSubmitted
        ? "Đã làm"
        : hasInProgress
        ? "Đang làm"
        : "Chưa làm";

      return {
        ...s,
        attemptCount: sAttempts.length,
        bestScore,
        latestDurationSeconds: latestRef
          ? (effectiveDurationByAttemptId.get(latestRef.id) ?? null)
          : null,
        latestSubmittedAt: latestSubmitted?.submittedAt ?? null,
        statusLabel,
      };
    })
    .filter((s) => {
      const matchQ =
        !q ||
        s.fullName.toLowerCase().includes(q) ||
        s.username.toLowerCase().includes(q) ||
        s.classNames.some((c) => c.toLowerCase().includes(q));
      const matchStatus = !statusFilter || s.statusLabel === statusFilter;
      const matchClass = !classFilter || s.classNames.includes(classFilter);
      const matchMin =
        minScore === null ||
        Number.isNaN(minScore) ||
        (s.bestScore !== null && s.bestScore >= minScore);
      const matchMax =
        maxScore === null ||
        Number.isNaN(maxScore) ||
        (s.bestScore !== null && s.bestScore <= maxScore);
      return matchQ && matchStatus && matchClass && matchMin && matchMax;
    });

  const wb = new ExcelJS.Workbook();
  wb.creator = "Learn on FBU";
  wb.created = new Date();

  const sheet1 = wb.addWorksheet("KetQuaSinhVien");
  sheet1.addRow(sanitizeExcelRow([`BẢNG KẾT QUẢ: ${exam.title}`]));
  sheet1.addRow(
    sanitizeExcelRow([
      `Môn: ${exam.subject} | Mã bài: ${exam.shareCode} | Tổng câu: ${exam.questions.length}`,
    ])
  );
  sheet1.addRow([]);
  const header1 = sheet1.addRow([
    "STT",
    "MSV",
    "Họ và tên",
    "Lớp",
    "Trạng thái",
    "Số lần làm",
    "Điểm cao nhất (/10)",
    "Thời gian làm gần nhất",
    "Thời điểm nộp gần nhất",
  ]);
  header1.font = { bold: true };

  assignedRows.forEach((row, idx) => {
    sheet1.addRow(
      sanitizeExcelRow([
        idx + 1,
        row.username,
        row.fullName,
        row.classNames.join(", "),
        row.statusLabel,
        row.attemptCount,
        row.bestScore ?? "",
        row.latestDurationSeconds !== null
          ? formatDuration(row.latestDurationSeconds)
          : "",
        row.latestSubmittedAt
          ? new Date(row.latestSubmittedAt).toLocaleString("vi-VN", {
              timeZone: "Asia/Ho_Chi_Minh",
            })
          : "",
      ])
    );
  });

  const filteredStudentIds = new Set(assignedRows.map((r) => r.id));
  const filteredAttempts = exam.attempts.filter((a) => {
    if (!filteredStudentIds.has(a.studentId)) return false;
    if (statusFilter === "Đã làm" && a.status === "IN_PROGRESS") return false;
    if (statusFilter === "Đang làm" && a.status !== "IN_PROGRESS") return false;
    if (statusFilter === "Chưa làm") return false;
    return true;
  });

  sheet1.columns = [
    { width: 6 },
    { width: 16 },
    { width: 24 },
    { width: 16 },
    { width: 14 },
    { width: 12 },
    { width: 18 },
    { width: 22 },
    { width: 24 },
  ];

  const hasMultiSections = exam.sections.length > 1;
  const hasEssay = exam.sections.some((s) => s.type === "ESSAY");

  const sheet2 = wb.addWorksheet("ChiTietLuotLam");
  const header2 = sheet2.addRow([
    "MSV",
    "Họ và tên",
    "Lớp",
    "Lần thứ",
    "Bắt đầu lúc",
    "Nộp bài lúc",
    "Thời gian làm",
    "Số câu đúng",
    "Tổng câu",
    ...(hasMultiSections
      ? exam.sections.map((s) => `${s.title} (/${s.points})`)
      : []),
    "Điểm tổng (/10)",
    ...(hasEssay ? ["Trạng thái Tự luận"] : []),
    "Trạng thái",
  ]);
  header2.font = { bold: true };

  filteredAttempts.forEach((a) => {
    const secScores = Array.isArray(a.sectionScores)
      ? (a.sectionScores as Array<{ type: string; earnedPoints: number }>)
      : [];
    const effDuration = effectiveDurationByAttemptId.get(a.id) ?? null;
    sheet2.addRow(
      sanitizeExcelRow([
        a.student.username,
        a.student.fullName,
        a.student.enrollments.map((e) => e.class.code).join(", "),
        a.attemptNumber,
        new Date(a.startedAt).toLocaleString("vi-VN", {
          timeZone: "Asia/Ho_Chi_Minh",
        }),
        a.submittedAt
          ? new Date(a.submittedAt).toLocaleString("vi-VN", {
              timeZone: "Asia/Ho_Chi_Minh",
            })
          : "",
        effDuration !== null ? formatDuration(effDuration) : "",
        a.correctCount ?? "",
        a.totalQuestions,
        ...(hasMultiSections
          ? exam.sections.map(
              (s) =>
                secScores.find((item) => item.type === s.type)?.earnedPoints ?? ""
            )
          : []),
        a.essayGradingStatus && a.essayGradingStatus !== "TEACHER_FINALIZED"
          ? "Chờ chốt TL"
          : a.score ?? "",
        ...(hasEssay
          ? [
              a.essayGradingStatus === "TEACHER_FINALIZED"
                ? "Đã chốt"
                : a.essayGradingStatus === "AUTO_GRADED"
                ? "Web đã chấm"
                : a.essayGradingStatus
                ? "Chờ GV chốt"
                : "",
            ]
          : []),
        a.status === "AUTO_SUBMITTED"
          ? "Tự nộp hết giờ"
          : a.status === "SUBMITTED"
          ? "Đã nộp"
          : "Đang làm",
      ])
    );
  });
  sheet2.columns = [
    { width: 16 },
    { width: 24 },
    { width: 16 },
    { width: 10 },
    { width: 22 },
    { width: 22 },
    { width: 16 },
    { width: 14 },
    { width: 12 },
    { width: 14 },
    { width: 18 },
  ];

  const submittedAttempts = filteredAttempts.filter(
    (a) => a.status !== "IN_PROGRESS"
  );
  const sheet3 = wb.addWorksheet("ThongKeTheoCau");
  const header3 = sheet3.addRow([
    "Câu số",
    "Nội dung câu hỏi",
    ...(includeAnswers ? ["Đáp án đúng"] : []),
    "Số lượt làm đúng",
    "Tổng lượt nộp",
    "Tỉ lệ đúng (%)",
    "TB thời gian/câu",
  ]);
  header3.font = { bold: true };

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

  exam.questions.forEach((ques) => {
    const correct = submittedAttempts.filter((att) =>
      att.answers.some((ans) => {
        if (ans.questionId !== ques.id) return false;
        if (ques.questionType === "ESSAY") {
          return getEffectiveEssayAnswerRatio({
            manualScoreRatio: ans.manualScoreRatio,
            autoScoreRatio: ans.autoScoreRatio,
            textAnswer: ans.textAnswer,
            essaySampleAnswer: ques.essaySampleAnswer,
            essayAcceptableAnswers: ques.essayAcceptableAnswers,
          }).isCorrect;
        }
        return Boolean(ans.isCorrect);
      })
    ).length;
    const rate =
      submittedAttempts.length > 0
        ? Math.round((correct / submittedAttempts.length) * 100)
        : 0;
    const avgSec = timingSummary.avgByQuestionId[ques.id] ?? null;
    const useEst = timingSummary.estimated;
    sheet3.addRow(
      sanitizeExcelRow([
        ques.orderIndex,
        ques.content,
        ...(includeAnswers ? [ques.correctOptionLabel] : []),
        correct,
        submittedAttempts.length,
        rate,
        avgSec !== null ? `${useEst ? "~" : ""}${formatDuration(avgSec)}` : "—",
      ])
    );
  });
  sheet3.columns = [
    { width: 10 },
    { width: 52 },
    ...(includeAnswers ? [{ width: 14 }] : []),
    { width: 18 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
  ];

  const outBuffer = Buffer.from(await wb.xlsx.writeBuffer());
  const safeFile = `ket-qua-${exam.shareCode.toLowerCase()}.xlsx`;

  return new NextResponse(new Uint8Array(outBuffer), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${safeFile}"`,
      "Cache-Control": "no-store, max-age=0",
    },
  });
}
