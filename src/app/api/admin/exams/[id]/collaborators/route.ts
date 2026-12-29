import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";

const collabSchema = z.object({
  teacherId: z.string().min(1),
  canEdit: z.boolean().default(false),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id: examId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = collabSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Thông tin giảng viên cộng tác không hợp lệ." },
      { status: 400 }
    );
  }

  const [exam, teacher] = await Promise.all([
    prisma.exam.findUnique({ where: { id: examId }, select: { id: true, title: true, creatorId: true } }),
    prisma.user.findUnique({ where: { id: parsed.data.teacherId }, select: { id: true, role: true, fullName: true, username: true } }),
  ]);

  if (!exam) {
    return NextResponse.json({ error: "Không tìm thấy bài kiểm tra." }, { status: 404 });
  }
  if (!teacher || teacher.role !== "TEACHER") {
    return NextResponse.json({ error: "Người được chọn không phải Giảng viên." }, { status: 400 });
  }
  if (exam.creatorId === teacher.id) {
    return NextResponse.json({ error: "Giảng viên này đã là người tạo bài." }, { status: 400 });
  }

  const collaborator = await prisma.examCollaborator.upsert({
    where: { examId_teacherId: { examId, teacherId: teacher.id } },
    update: { canEdit: parsed.data.canEdit },
    create: {
      examId,
      teacherId: teacher.id,
      canEdit: parsed.data.canEdit,
    },
    include: {
      teacher: { select: { id: true, fullName: true, username: true } },
    },
  });

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "ADMIN_GRANT_EXAM_COLLABORATOR",
    examId,
    detail: `Cấp quyền cho GV ${teacher.username} (${parsed.data.canEdit ? "Xem & Sửa" : "Chỉ xem kết quả"})`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({ collaborator });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id: examId } = await context.params;
  const { searchParams } = new URL(request.url);
  const teacherId = searchParams.get("teacherId");
  if (!teacherId) {
    return NextResponse.json({ error: "Thiếu teacherId." }, { status: 400 });
  }

  await prisma.examCollaborator.deleteMany({
    where: { examId, teacherId },
  });

  return NextResponse.json({ ok: true });
}
