import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";

const patchClassSchema = z.object({
  name: z.string().trim().min(2).optional(),
  teacherId: z.string().nullable().optional(),
  studentIds: z.array(z.string()).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = patchClassSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dữ liệu cập nhật lớp không hợp lệ." },
      { status: 400 }
    );
  }

  const existing = await prisma.class.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (parsed.data.studentIds) {
      await tx.classEnrollment.deleteMany({ where: { classId: id } });
      if (parsed.data.studentIds.length > 0) {
        await tx.classEnrollment.createMany({
          data: Array.from(new Set(parsed.data.studentIds)).map((studentId) => ({
            classId: id,
            studentId,
          })),
          skipDuplicates: true,
        });
      }
    }

    return tx.class.update({
      where: { id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.teacherId !== undefined
          ? { teacherId: parsed.data.teacherId }
          : {}),
      },
      include: {
        teacher: { select: { id: true, fullName: true, username: true } },
        enrollments: {
          include: {
            student: { select: { id: true, fullName: true, username: true } },
          },
        },
        _count: { select: { enrollments: true, examAssignments: true } },
      },
    });
  });

  revalidateTag("classes", { expire: 0 });
  return NextResponse.json({ class: updated });
}
