import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";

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

  await prisma.userNotification.updateMany({
    where: {
      id,
      userId: guard.user.id,
      dismissedAt: null,
    },
    data: {
      dismissedAt: new Date(),
    },
  });

  return NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } }
  );
}
