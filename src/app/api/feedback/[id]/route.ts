import { NextResponse } from "next/server";
import { FeedbackStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canTeacherManageExam } from "@/lib/exam-access";
import {
  awardDiligencePoints,
  BUG_REPORT_BONUS_POINTS,
} from "@/lib/gamification";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";
import { getLiveBellWorkSummary } from "@/lib/layout-request-cache";
import {
  ADMIN_FEEDBACK_REPLY_TYPE,
  FEEDBACK_REPLY_NOTIFICATION_TYPES,
  normalizeFeedbackReplyText,
  TEACHER_FEEDBACK_REPLY_TYPE,
} from "@/lib/feedback-notifications";

const updateFeedbackSchema = z.object({
  status: z.nativeEnum(FeedbackStatus),
  teacherReply: z.string().trim().max(3000).optional(),
  awardBugBonus: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN", "TEACHER"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = updateFeedbackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu phản hồi không hợp lệ." },
      { status: 400 }
    );
  }

  const existing = await prisma.feedbackReport.findUnique({
    where: { id },
    include: { user: { select: { id: true, role: true, username: true } } },
  });
  if (!existing) {
    return NextResponse.json(
      { error: "Không tìm thấy góp ý/báo lỗi." },
      { status: 404 }
    );
  }

  if (guard.user.role === "TEACHER") {
    if (existing.examId) {
      const access = await canTeacherManageExam({
        userId: guard.user.id,
        role: guard.user.role,
        examId: existing.examId,
      });
      if (!access.allowed) {
        return NextResponse.json(
          {
            error:
              "Bạn không có quyền xử lý báo lỗi của bài kiểm tra không thuộc phạm vi phụ trách.",
          },
          { status: 403 }
        );
      }
    } else {
      const teachesAuthor = await prisma.classEnrollment.count({
        where: {
          studentId: existing.userId,
          class: {
            teacherId: guard.user.id,
          },
        },
      });
      if (teachesAuthor === 0) {
        return NextResponse.json(
          {
            error:
              "Bạn chỉ được xử lý góp ý từ sinh viên thuộc lớp học phần bạn phụ trách.",
          },
          { status: 403 }
        );
      }
    }
  }

  const d = parsed.data;
  const now = new Date();
  let awardedPoints = 0;
  let bonusNote = "";

  const isStaffReplier =
    guard.user.role === "ADMIN" || guard.user.role === "TEACHER";
  const hasNormalizedInputReply = d.teacherReply !== undefined;
  const normalizedInputReply = hasNormalizedInputReply
    ? normalizeFeedbackReplyText(d.teacherReply)
    : undefined;

  const updated = await prisma.$transaction(async (tx) => {
    // Khóa dòng góp ý để tránh tạo thông báo trùng khi bấm lưu 2 lần song song.
    const lockedRows = await tx.$queryRaw<
      Array<{
        id: string;
        teacherReply: string | null;
        repliedById: string | null;
        repliedAt: Date | null;
        bonusAwarded: boolean;
      }>
    >`SELECT id, "teacherReply", "repliedById", "repliedAt", "bonusAwarded" FROM "FeedbackReport" WHERE id = ${existing.id} FOR UPDATE`;

    const current = lockedRows[0];
    if (!current) {
      return null;
    }

    const prevReplyText = normalizeFeedbackReplyText(current.teacherReply);
    const nextReplyText =
      normalizedInputReply !== undefined ? normalizedInputReply : prevReplyText;
    const replyChanged = nextReplyText !== prevReplyText;
    const shouldNotifyRecipient =
      isStaffReplier &&
      existing.userId !== guard.user.id &&
      nextReplyText.length > 0 &&
      replyChanged;

    let nextBonusAwarded = current.bonusAwarded;

    if (
      d.awardBugBonus &&
      !current.bonusAwarded &&
      existing.category === "QUESTION_BUG" &&
      existing.user.role === "STUDENT" &&
      (d.status === "RESOLVED" || d.status === "EXPLAINED")
    ) {
      const awardRes = await awardDiligencePoints(tx, {
        userId: existing.userId,
        source: "BUG_REPORT",
        points: BUG_REPORT_BONUS_POINTS,
        refId: existing.id,
        note: `Báo lỗi câu hỏi được xác nhận: ${existing.title}`,
      });
      awardedPoints = awardRes.awarded;
      if (awardRes.awarded > 0) {
        nextBonusAwarded = true;
        bonusNote = `Đã cộng +${awardRes.awarded} Điểm Chăm cho ${existing.user.username}.`;
      } else {
        bonusNote =
          "Không cộng thêm điểm vì sinh viên đã đạt giới hạn 5 lỗi/tháng hoặc 100 điểm/ngày.";
      }
    }

    const updatedReport = await tx.feedbackReport.update({
      where: { id: existing.id },
      data: {
        status: d.status,
        ...(replyChanged
          ? {
              teacherReply: nextReplyText || null,
              repliedById: nextReplyText ? guard.user.id : null,
              repliedAt: nextReplyText ? now : null,
            }
          : {}),
        ...(shouldNotifyRecipient ? { studentSeenReplyAt: null } : {}),
        bonusAwarded: nextBonusAwarded,
      },
    });

    if (shouldNotifyRecipient) {
      const isAdminReplier = guard.user.role === "ADMIN";
      const replierName = (guard.user.fullName || "").trim();
      const notificationPayload = {
        type: isAdminReplier
          ? ADMIN_FEEDBACK_REPLY_TYPE
          : TEACHER_FEEDBACK_REPLY_TYPE,
        title: isAdminReplier
          ? "Admin đã phản hồi góp ý của bạn"
          : "Giảng viên đã phản hồi góp ý của bạn",
        message: `Góp ý "${existing.title}" đã có phản hồi từ ${
          isAdminReplier ? "Quản trị viên" : "giảng viên"
        }${replierName ? ` (${replierName})` : ""}.`,
        note: nextReplyText,
        actionUrl: `/feedback?reportId=${existing.id}`,
        refId: existing.id,
        createdById: guard.user.id,
        createdAt: now,
      };

      const activeNotifications = await tx.userNotification.findMany({
        where: {
          userId: existing.userId,
          type: { in: [...FEEDBACK_REPLY_NOTIFICATION_TYPES] },
          refId: existing.id,
          dismissedAt: null,
        },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      });

      if (activeNotifications.length > 0) {
        const [primary, ...duplicates] = activeNotifications;
        await tx.userNotification.update({
          where: { id: primary.id },
          data: notificationPayload,
        });
        if (duplicates.length > 0) {
          await tx.userNotification.updateMany({
            where: { id: { in: duplicates.map((item) => item.id) } },
            data: { dismissedAt: now },
          });
        }
      } else {
        await tx.userNotification.create({
          data: {
            userId: existing.userId,
            ...notificationPayload,
          },
        });
      }
    }

    return updatedReport;
  });

  if (!updated) {
    return NextResponse.json(
      { error: "Không tìm thấy góp ý/báo lỗi." },
      { status: 404 }
    );
  }

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "REPLY_FEEDBACK",
    examId: existing.examId || undefined,
    detail: `Cập nhật phản hồi #${existing.id} → ${d.status}${
      awardedPoints > 0 ? ` (+${awardedPoints}đ Chăm)` : ""
    }`,
    ...extractClientIpInfo(request),
  });

  const bellSummary = await getLiveBellWorkSummary(
    guard.user.id,
    guard.user.role
  );

  return NextResponse.json({
    report: updated,
    awardedPoints,
    bellSummary,
    message:
      bonusNote || "Đã cập nhật trạng thái và nội dung phản hồi.",
  });
}
