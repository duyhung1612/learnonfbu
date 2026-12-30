import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { isBellExcludedUserNotificationType } from "@/lib/bell-notifications";

export async function DELETE(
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
      dismissedAt: true,
    },
  });

  if (!target) {
    return NextResponse.json(
      { error: "Không tìm thấy thông báo thuộc tài khoản của bạn." },
      { status: 404 }
    );
  }

  await prisma.userNotification.deleteMany({
    where: {
      id: target.id,
      userId: guard.user.id,
    },
  });

  return NextResponse.json(
    {
      ok: true,
      deletedId: target.id,
      countedInBell:
        !target.dismissedAt && !isBellExcludedUserNotificationType(target.type),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
