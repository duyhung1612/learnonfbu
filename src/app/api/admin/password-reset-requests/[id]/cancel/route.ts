import { NextResponse } from "next/server";
import { guardApi } from "@/lib/auth/api-guard";
import { prisma } from "@/lib/db/prisma";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const log = await prisma.accessLog.findUnique({
    where: { id },
    select: {
      id: true,
      userId: true,
      username: true,
      action: true,
      detail: true,
    },
  });

  if (
    !log ||
    (log.action !== "PASSWORD_RESET_REQUEST" &&
      log.action !== "PASSWORD_RESET_REQUEST_DONE" &&
      log.action !== "PASSWORD_RESET_REQUEST_CANCELLED")
  ) {
    return NextResponse.json(
      { error: "Không tìm thấy yêu cầu quên mật khẩu." },
      { status: 404 }
    );
  }

  if (log.action === "PASSWORD_RESET_REQUEST_DONE") {
    return NextResponse.json(
      { error: "Yêu cầu này đã được cấp lại mật khẩu hoàn thành trước đó." },
      { status: 409 }
    );
  }

  if (log.action === "PASSWORD_RESET_REQUEST_CANCELLED") {
    return NextResponse.json({
      ok: true,
      id: log.id,
      requestStatus: "CANCELLED",
      message: "Yêu cầu này đã được hủy trước đó (không cấp mật khẩu và không gửi Gmail).",
    });
  }

  await prisma.accessLog.update({
    where: { id: log.id },
    data: {
      action: "PASSWORD_RESET_REQUEST_CANCELLED",
      detail: `${log.detail || "Yêu cầu cấp lại mật khẩu"} [Admin hủy yêu cầu]`,
    },
    select: { id: true },
  });

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "ADMIN_CANCEL_PASSWORD_RESET_REQUEST",
    detail: `Hủy yêu cầu quên mật khẩu của ${log.username || log.userId || log.id} (không cấp mật khẩu mới, không gửi Gmail)`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    id: log.id,
    requestStatus: "CANCELLED",
    message:
      "Đã hủy yêu cầu quên mật khẩu (không cấp mật khẩu mới và không gửi Gmail).",
  });
}
