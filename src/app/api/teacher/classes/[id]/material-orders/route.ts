import { NextResponse } from "next/server";
import { MaterialOrderStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canUserManageClass } from "@/lib/class-service";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";

const patchOrderSchema = z.object({
  orderId: z.string().trim().min(1, "Thiếu mã đơn đăng ký."),
  status: z.nativeEnum(MaterialOrderStatus),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id: classId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = patchOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu cập nhật đơn không hợp lệ." },
      { status: 400 }
    );
  }

  const [cls, existingOrder] = await Promise.all([
    prisma.class.findUnique({
      where: { id: classId },
      select: { id: true, code: true, teacherId: true },
    }),
    prisma.classMaterialOrder.findUnique({
      where: { id: parsed.data.orderId },
      select: { id: true, classId: true, orderCode: true, buyerName: true },
    }),
  ]);

  if (!cls) {
    return NextResponse.json({ error: "Không tìm thấy lớp học phần." }, { status: 404 });
  }
  if (!canUserManageClass(guard.user, cls)) {
    return NextResponse.json(
      { error: "Bạn chỉ được xử lý yêu cầu mua tài liệu của lớp mình phụ trách." },
      { status: 403 }
    );
  }
  if (!existingOrder || existingOrder.classId !== classId) {
    return NextResponse.json(
      { error: "Không tìm thấy yêu cầu mua tài liệu thuộc lớp này." },
      { status: 404 }
    );
  }

  const updated = await prisma.classMaterialOrder.update({
    where: { id: existingOrder.id },
    data: { status: parsed.data.status },
    select: {
      id: true,
      orderCode: true,
      buyerName: true,
      buyerContact: true,
      studentCode: true,
      note: true,
      amountVnd: true,
      status: true,
      createdAt: true,
    },
  });

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "TEACHER_UPDATE_MATERIAL_ORDER",
    detail: `Cập nhật đơn ${updated.orderCode} (${cls.code}) -> ${updated.status}`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    order: { ...updated, createdAt: updated.createdAt.toISOString() },
    message: `Đã cập nhật trạng thái đơn ${updated.orderCode}.`,
  });
}
