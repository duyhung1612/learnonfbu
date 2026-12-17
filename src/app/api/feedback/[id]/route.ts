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

  const nextReplyText =
    d.teacherReply !== undefined
      ? d.teacherReply.trim()
      : (existing.teacherReply || "").trim();
  const prevReplyText = (existing.teacherReply || "").trim();
  const shouldNotifyStudentOfAdminReply =
    guard.user.role === "ADMIN" &&
    existing.user.role === "STUDENT" &&
    nextReplyText.length > 0 &&
    nextReplyText !== prevReplyText;

  const updated = await prisma.$transaction(async (tx) => {
    let nextBonusAwarded = existing.bonusAwarded;

    if (
      d.awardBugBonus &&
      !existing.bonusAwarded &&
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
          "Không cộng thêm điểm vì học sinh đã đạt giới hạn 5 lỗi/tháng hoặc 100 điểm/ngày.";
      }
    }

    const updatedReport = await tx.feedbackReport.update({
      where: { id: existing.id },
      data: {
        status: d.status,
        teacherReply: d.teacherReply ?? existing.teacherReply,
        repliedById: guard.user.id,
        repliedAt: now,
        ...(shouldNotifyStudentOfAdminReply ? { studentSeenReplyAt: null } : {}),
        bonusAwarded: nextBonusAwarded,
      },
    });

    if (shouldNotifyStudentOfAdminReply) {
      await tx.userNotification.updateMany({
        where: {
          userId: existing.userId,
          type: "ADMIN_FEEDBACK_REPLY",
          refId: existing.id,
          dismissedAt: null,
        },
        data: { dismissedAt: now },
      });

      await tx.userNotification.create({
        data: {
          userId: existing.userId,
          type: "ADMIN_FEEDBACK_REPLY",
          title: "Admin đã trả lời góp ý của bạn",
          message: `Góp ý "${existing.title}" đã có phản hồi mới từ Quản trị viên.`,
          note: nextReplyText.slice(0, 180),
          actionUrl: `/feedback?reportId=${existing.id}`,
          refId: existing.id,
          createdById: guard.user.id,
        },
      });
    }

    return updatedReport;
  });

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

  return NextResponse.json({
    report: updated,
    awardedPoints,
    message:
      bonusNote || "Đã cập nhật trạng thái và nội dung phản hồi.",
  });
}
