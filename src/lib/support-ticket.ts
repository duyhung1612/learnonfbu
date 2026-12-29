import { NextResponse } from "next/server";
import { SupportMessageStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { CurrentUser } from "@/lib/auth/session";
import { canUserManageClass } from "@/lib/class-service";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import { getLiveBellWorkSummary } from "@/lib/layout-request-cache";

const patchSupportSchema = z.object({
  ticketId: z.string().trim().min(1, "Thiếu mã yêu cầu CSKH."),
  status: z.nativeEnum(SupportMessageStatus),
  adminReply: z
    .string()
    .trim()
    .max(1000, "Phản hồi tối đa 1000 ký tự.")
    .optional()
    .nullable(),
});

/**
 * Handler dùng chung để Admin hoặc Giảng viên phụ trách lớp cập nhật trạng thái tin nhắn CSKH.
 */
export async function handlePatchSupportTicket(
  request: Request,
  user: CurrentUser
): Promise<NextResponse> {
  const body = await request.json().catch(() => null);
  const parsed = patchSupportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu cập nhật CSKH không hợp lệ." },
      { status: 400 }
    );
  }

  const ticket = await prisma.supportMessage.findUnique({
    where: { id: parsed.data.ticketId },
    include: {
      class: { select: { id: true, code: true, teacherId: true } },
    },
  });

  if (!ticket) {
    return NextResponse.json(
      { error: "Không tìm thấy tin nhắn CSKH." },
      { status: 404 }
    );
  }

  if (user.role !== "ADMIN") {
    if (!ticket.class || !canUserManageClass(user, ticket.class)) {
      return NextResponse.json(
        { error: "Bạn chỉ được xử lý tin nhắn CSKH thuộc lớp mình phụ trách." },
        { status: 403 }
      );
    }
  }

  const updated = await prisma.supportMessage.update({
    where: { id: ticket.id },
    data: {
      status: parsed.data.status,
      adminReply:
        parsed.data.adminReply !== undefined
          ? parsed.data.adminReply?.trim() || null
          : ticket.adminReply,
      repliedById: user.id,
      repliedAt: new Date(),
    },
    select: {
      id: true,
      ticketCode: true,
      status: true,
      adminReply: true,
      repliedAt: true,
    },
  });

  recordAccessLogAsync({
    userId: user.id,
    username: user.username,
    action: "ADMIN_UPDATE_SUPPORT_TICKET",
    detail: `Cập nhật CSKH ${updated.ticketCode} -> ${updated.status}`,
    ...extractClientIpInfo(request),
  });

  const bellSummary = await getLiveBellWorkSummary(user.id, user.role);

  return NextResponse.json({
    ticket: {
      ...updated,
      repliedAt: updated.repliedAt?.toISOString() ?? null,
    },
    bellSummary,
    message: `Đã cập nhật yêu cầu CSKH ${updated.ticketCode}.`,
  });
}
