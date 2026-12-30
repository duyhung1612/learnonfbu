import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";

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

  const deleted = await prisma.userNotification.deleteMany({
    where: {
      id,
      userId: guard.user.id,
    },
  });

  if (deleted.count === 0) {
    return NextResponse.json(
      { error: "Không tìm thấy thông báo thuộc tài khoản của bạn." },
      { status: 404 }
    );
  }

  return NextResponse.json(
    { ok: true, deletedId: id },
    { headers: { "Cache-Control": "no-store" } }
  );
}
