import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { isBellExcludedUserNotificationType } from "@/lib/bell-notifications";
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
      dismissedAt: true,
    },
  });

  let countedInBell = false;
  if (target) {
    const now = new Date();
    countedInBell =
      !target.dismissedAt && !isBellExcludedUserNotificationType(target.type);
    // Chỉ đóng thông báo nổi; phản hồi góp ý được đồng bộ khi đánh dấu đã đọc ở /api/feedback/[id]/seen.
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
    } else if (target.refId) {
      await prisma.userNotification.updateMany({
        where: {
          userId: guard.user.id,
          dismissedAt: null,
          OR: [
            { id: target.id },
            {
              type: target.type,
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
    { ok: true, id: target?.id ?? id, countedInBell },
    { headers: { "Cache-Control": "no-store" } }
  );
}
