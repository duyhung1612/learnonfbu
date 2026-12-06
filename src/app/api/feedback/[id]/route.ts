import { NextResponse } from "next/server";
import { FeedbackStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  awardDiligencePoints,
  BUG_REPORT_BONUS_POINTS,
} from "@/lib/gamification";
import { extractClientIp, recordAccessLog } from "@/lib/access-log";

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

  const d = parsed.data;
  const now = new Date();
  let awardedPoints = 0;
  let bonusNote = "";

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

    return tx.feedbackReport.update({
      where: { id: existing.id },
      data: {
        status: d.status,
        teacherReply: d.teacherReply ?? existing.teacherReply,
        repliedById: guard.user.id,
        repliedAt: now,
        bonusAwarded: nextBonusAwarded,
      },
    });
  });

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "REPLY_FEEDBACK",
    examId: existing.examId || undefined,
    detail: `Cập nhật phản hồi #${existing.id} → ${d.status}${
      awardedPoints > 0 ? ` (+${awardedPoints}đ Chăm)` : ""
    }`,
    ipAddress: extractClientIp(request),
  });

  return NextResponse.json({
    report: updated,
    awardedPoints,
    message:
      bonusNote || "Đã cập nhật trạng thái và nội dung phản hồi.",
  });
}
