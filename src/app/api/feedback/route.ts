import { NextResponse } from "next/server";
import { FeedbackCategory, FeedbackStatus, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  canStudentAccessExam,
  canTeacherManageExam,
} from "@/lib/exam-access";
import { canRevealFullResult } from "@/lib/grading";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import {
  createDedupedUserNotifications,
  notifyAllAdmins,
} from "@/lib/account-lifecycle";
import { buildTeacherFeedbackScopeWhere } from "@/lib/feedback-notifications";
import { isSafeDisplayPageUrl } from "@/lib/url-safety";
import {
  burstRateLimitResponse,
  consumeLocalMemoryRateLimit,
} from "@/lib/rate-limit";

const createFeedbackSchema = z.object({
  category: z.nativeEnum(FeedbackCategory).default("GENERAL"),
  title: z.string().trim().min(3, "Tiêu đề cần ít nhất 3 ký tự.").max(180),
  description: z
    .string()
    .trim()
    .min(5, "Nội dung góp ý/mô tả lỗi cần ít nhất 5 ký tự.")
    .max(3000),
  pageUrl: z
    .string()
    .trim()
    .max(300)
    .refine(
      (u) => isSafeDisplayPageUrl(u),
      "Đường dẫn trang không hợp lệ."
    )
    .optional(),
  examId: z.string().optional(),
  questionId: z.string().optional(),
  attemptId: z.string().optional(),
  studentAnswerSummary: z.string().max(1500).optional(),
});

export async function GET(request: Request) {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const scope = searchParams.get("scope") || "";
  const status = searchParams.get("status") || "";
  const category = searchParams.get("category") || "";

  const isStaffManage =
    scope === "manage" &&
    (guard.user.role === "ADMIN" || guard.user.role === "TEACHER");

  const teacherScopeWhere: Prisma.FeedbackReportWhereInput =
    isStaffManage && guard.user.role === "TEACHER"
      ? buildTeacherFeedbackScopeWhere(guard.user.id)
      : {};

  const reports = await prisma.feedbackReport.findMany({
    where: {
      ...(isStaffManage ? teacherScopeWhere : { userId: guard.user.id }),
      ...(status && Object.values(FeedbackStatus).includes(status as FeedbackStatus)
        ? { status: status as FeedbackStatus }
        : {}),
      ...(category &&
      Object.values(FeedbackCategory).includes(category as FeedbackCategory)
        ? { category: category as FeedbackCategory }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 150,
    include: {
      user: {
        select: { id: true, fullName: true, username: true, role: true },
      },
      replier: {
        select: { id: true, fullName: true, username: true, role: true },
      },
      exam: {
        select: {
          id: true,
          title: true,
          shareCode: true,
          revealMode: true,
          closeAt: true,
        },
      },
      attempt: {
        select: {
          status: true,
          essayGradingStatus: true,
        },
      },
    },
  });

  const now = new Date();
  const safeReports = reports.map((r) => {
    const cleanExam = r.exam
      ? { id: r.exam.id, title: r.exam.title, shareCode: r.exam.shareCode }
      : null;

    if (guard.user.role !== "STUDENT") {
      return { ...r, exam: cleanExam, attempt: undefined };
    }

    const isSolved = r.status === "RESOLVED" || r.status === "EXPLAINED";
    const examClosed =
      !r.exam ||
      r.exam.revealMode !== "EXAM_AFTER_CLOSE" ||
      !r.exam.closeAt ||
      now >= r.exam.closeAt;
    const attemptAllows = r.attempt
      ? canRevealFullResult({
          revealMode: r.exam?.revealMode ?? "EXAM_AFTER_SUBMIT",
          attemptStatus: r.attempt.status,
          examCloseAt: r.exam?.closeAt ?? null,
          essayGradingStatus: r.attempt.essayGradingStatus,
          now,
        })
      : examClosed;

    if (
      r.questionSnapshot &&
      typeof r.questionSnapshot === "object" &&
      (!isSolved || !examClosed || !attemptAllows)
    ) {
      const snap = {
        ...(r.questionSnapshot as Record<string, unknown>),
      };
      delete snap.expectedAnswer;
      return { ...r, exam: cleanExam, attempt: undefined, questionSnapshot: snap };
    }
    return { ...r, exam: cleanExam, attempt: undefined };
  });

  return NextResponse.json({ reports: safeReports });
}

export async function POST(request: Request) {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;

  const burst = consumeLocalMemoryRateLimit({
    key: `feedback_post:${guard.user.id}`,
    maxRequests: 15,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn gửi góp ý quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      burst.retryAfterSeconds
    );
  }

  if (guard.user.role === "STUDENT") {
    const windowStart = new Date(Date.now() - 10 * 60 * 1000);
    const recentFeedbackCount = await prisma.feedbackReport.count({
      where: {
        userId: guard.user.id,
        createdAt: { gte: windowStart },
      },
    });
    if (recentFeedbackCount >= 15) {
      return NextResponse.json(
        {
          error:
            "Bạn đã gửi quá nhiều báo cáo/góp ý trong thời gian ngắn. Vui lòng thử lại sau ít phút.",
        },
        { status: 429 }
      );
    }
  }

  const body = await request.json().catch(() => null);
  const parsed = createFeedbackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu góp ý không hợp lệ." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  let snapshot: Prisma.InputJsonValue | undefined;
  let effectiveExamId = d.examId || undefined;
  let q = null;

  if (d.questionId) {
    q = await prisma.question.findUnique({
      where: { id: d.questionId },
      include: { choices: { orderBy: { orderIndex: "asc" } } },
    });
    if (!q) {
      return NextResponse.json(
        { error: "Không tìm thấy câu hỏi cần báo lỗi." },
        { status: 400 }
      );
    }
    if (effectiveExamId && q.examId !== effectiveExamId) {
      return NextResponse.json(
        { error: "Câu hỏi không thuộc bài kiểm tra đã chọn." },
        { status: 400 }
      );
    }
    effectiveExamId = q.examId;
  }

  if (effectiveExamId && guard.user.role === "STUDENT") {
    const access = await canStudentAccessExam({
      studentId: guard.user.id,
      examId: effectiveExamId,
    });
    if (!access.allowed) {
      return NextResponse.json(
        { error: "Bạn không có quyền báo lỗi cho bài kiểm tra này." },
        { status: 403 }
      );
    }
    if (access.exam?.openAt && access.exam.openAt > new Date()) {
      return NextResponse.json(
        { error: "Bài kiểm tra chưa đến giờ mở đề, không thể báo lỗi câu hỏi." },
        { status: 403 }
      );
    }
    if (d.questionId) {
      const hasAttempt = await prisma.attempt.findFirst({
        where: { studentId: guard.user.id, examId: effectiveExamId, deletedAt: null },
        select: { id: true },
      });
      if (!hasAttempt) {
        return NextResponse.json(
          {
            error:
              "Bạn chỉ có thể gửi báo lỗi câu hỏi sau khi đã mở lượt làm bài của bài kiểm tra này.",
          },
          { status: 403 }
        );
      }
    }
  } else if (effectiveExamId && guard.user.role === "TEACHER") {
    const access = await canTeacherManageExam({
      userId: guard.user.id,
      role: guard.user.role,
      examId: effectiveExamId,
    });
    if (!access.allowed) {
      return NextResponse.json(
        { error: "Bạn không có quyền gửi phản hồi gắn bài kiểm tra của giảng viên khác." },
        { status: 403 }
      );
    }
  }

  if (d.attemptId) {
    const attemptMeta = await prisma.attempt.findUnique({
      where: { id: d.attemptId },
      select: { studentId: true, examId: true, deletedAt: true },
    });
    if (
      !attemptMeta ||
      (guard.user.role === "STUDENT" &&
        (attemptMeta.studentId !== guard.user.id || Boolean(attemptMeta.deletedAt))) ||
      (effectiveExamId && attemptMeta.examId !== effectiveExamId)
    ) {
      return NextResponse.json(
        { error: "Lượt làm bài không hợp lệ hoặc không thuộc quyền của bạn." },
        { status: 403 }
      );
    }
    effectiveExamId = attemptMeta.examId;
  }

  if (q) {

    let studentAnswerText = d.studentAnswerSummary || "";
    let systemGraded: string | null = null;

    if (d.attemptId && q) {
      const attAns = await prisma.attemptAnswer.findFirst({
        where: {
          attemptId: d.attemptId,
          questionId: d.questionId,
          attempt: { studentId: guard.user.id, examId: q.examId },
        },
        include: { selectedChoice: true },
      });
      if (attAns) {
        if (attAns.selectedChoice) {
          studentAnswerText = attAns.selectedChoice.content
            ? `${attAns.selectedChoice.label}. ${attAns.selectedChoice.content}`
            : `(${attAns.selectedChoice.label})`;
        } else if (attAns.textAnswer) {
          studentAnswerText = attAns.textAnswer;
        } else if (attAns.matchingAnswers) {
          studentAnswerText = JSON.stringify(attAns.matchingAnswers);
        }
        if (attAns.isCorrect !== null) {
          systemGraded = attAns.isCorrect ? "Máy chấm: Đúng" : "Máy chấm: Sai";
        }
      }
    }

    snapshot = {
      questionOrder: q.orderIndex,
      questionType: q.questionType,
      content: q.content,
      expectedAnswer:
        q.questionType === "ESSAY"
          ? q.essaySampleAnswer || ""
          : q.questionType === "MATCHING"
          ? JSON.stringify(q.matchingPairs || [])
          : q.correctOptionLabel || "",
      choices: q.choices.map((c) =>
        c.content ? `${c.label}. ${c.content}` : `(${c.label})`
      ),
      studentAnswer: studentAnswerText || "(Chưa trả lời)",
      systemGraded,
    } as Prisma.InputJsonValue;
  }

  const created = await prisma.feedbackReport.create({
    data: {
      userId: guard.user.id,
      category: d.category,
      status: "NEW",
      pageUrl: d.pageUrl || null,
      title: d.title,
      description: d.description,
      examId: effectiveExamId || null,
      questionId: d.questionId || null,
      attemptId: d.attemptId || null,
      questionSnapshot: snapshot ?? Prisma.JsonNull,
    },
    select: {
      id: true,
      category: true,
      status: true,
      title: true,
      createdAt: true,
    },
  });

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: d.category === "QUESTION_BUG" ? "REPORT_QUESTION_BUG" : "SUBMIT_FEEDBACK",
    examId: effectiveExamId,
    detail: `${d.title}`,
    ...extractClientIpInfo(request),
  });

  const feedbackLabel =
    d.category === "QUESTION_BUG" ? "Báo lỗi câu hỏi mới" : "Góp ý mới";
  await notifyAllAdmins({
    type: "ADMIN_NEW_FEEDBACK",
    title: `${feedbackLabel}: ${d.title.slice(0, 120)}`,
    message: `${guard.user.fullName} (${guard.user.username}) vừa gửi ${feedbackLabel.toLowerCase()}: "${d.title}".`,
    actionUrl: `/admin/feedback?tab=feedback&reportId=${encodeURIComponent(created.id)}`,
    refId: created.id,
    createdById: guard.user.id,
    excludeUserIds: [guard.user.id],
  });

  try {
    const teacherIds = new Set<string>();
    if (effectiveExamId) {
      const ex = await prisma.exam.findUnique({
        where: { id: effectiveExamId },
        select: {
          creator: { select: { id: true, role: true, status: true, deletedAt: true } },
          allowedClasses: {
            select: {
              class: {
                select: {
                  teacher: { select: { id: true, role: true, status: true, deletedAt: true } },
                },
              },
            },
          },
        },
      });
      if (ex?.creator && ex.creator.role === "TEACHER" && ex.creator.status === "ACTIVE" && !ex.creator.deletedAt) {
        teacherIds.add(ex.creator.id);
      }
      for (const ec of ex?.allowedClasses ?? []) {
        const t = ec.class.teacher;
        if (t && t.role === "TEACHER" && t.status === "ACTIVE" && !t.deletedAt) {
          teacherIds.add(t.id);
        }
      }
    } else if (guard.user.role === "STUDENT") {
      const enrs = await prisma.classEnrollment.findMany({
        where: {
          studentId: guard.user.id,
          approvalStatus: "APPROVED",
          class: { teacher: { role: "TEACHER", status: "ACTIVE", deletedAt: null } },
        },
        select: { class: { select: { teacherId: true } } },
      });
      for (const enr of enrs) {
        if (enr.class.teacherId) teacherIds.add(enr.class.teacherId);
      }
    }
    teacherIds.delete(guard.user.id);
    if (teacherIds.size > 0) {
      await createDedupedUserNotifications(
        Array.from(teacherIds).map((tid) => ({
          userId: tid,
          type: "TEACHER_NEW_FEEDBACK",
          title: `${feedbackLabel}: ${d.title.slice(0, 120)}`,
          message: `${guard.user.fullName} (${guard.user.username}) vừa gửi ${feedbackLabel.toLowerCase()}: "${d.title}".`,
          actionUrl: `/teacher/feedback?reportId=${encodeURIComponent(created.id)}`,
          refId: created.id,
          createdById: guard.user.id,
        }))
      );
    }
  } catch {
    // Không chặn gửi góp ý nếu gửi thông báo cho giảng viên gặp lỗi
  }

  return NextResponse.json({ report: created }, { status: 201 });
}
