import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  FEEDBACK_REPLY_NOTIFICATION_TYPES,
  isFeedbackReplyNotificationType,
} from "@/lib/feedback-notifications";

export async function PATCH(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"], {
    allowForcePasswordChange: true,
  });
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  if (!id || id.length > 100) {
    return NextResponse.json(
      { error: "Mã thông báo không hợp lệ." },
      { status: 400 }
    );
  }

  const target = await prisma.userNotification.findFirst({
    where: {
      id,
      userId: guard.user.id,
    },
    select: {
      id: true,
      type: true,
      refId: true,
    },
  });

  if (target) {
    const now = new Date();
    // Chỉ đóng thông báo nổi; không đánh dấu đã đọc phản hồi để dấu chấm đỏ vẫn còn trong Góp ý của bạn cho đến khi đọc.
    if (isFeedbackReplyNotificationType(target.type) && target.refId) {
      await prisma.userNotification.updateMany({
        where: {
          userId: guard.user.id,
          dismissedAt: null,
          OR: [
            { id: target.id },
            {
              type: { in: [...FEEDBACK_REPLY_NOTIFICATION_TYPES] },
              refId: target.refId,
            },
          ],
        },
        data: { dismissedAt: now },
      });
    } else {
      await prisma.userNotification.updateMany({
        where: {
          id: target.id,
          userId: guard.user.id,
          dismissedAt: null,
        },
        data: { dismissedAt: now },
      });
    }
  }

  return NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } }
  );
}
