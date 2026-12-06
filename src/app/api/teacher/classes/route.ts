import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { normalizeClassCode } from "@/lib/class-service";
import { extractClientIp, recordAccessLogAsync } from "@/lib/access-log";

const createCourseClassSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Mã lớp phải có ít nhất 2 ký tự.")
    .max(30, "Mã lớp tối đa 30 ký tự.")
    .regex(
      /^[A-Za-z0-9_-]+$/,
      "Mã lớp chỉ được chứa chữ cái không dấu, chữ số, dấu gạch ngang (-) hoặc gạch dưới (_)."
    ),
  name: z
    .string()
    .trim()
    .min(2, "Tên lớp phải có ít nhất 2 ký tự.")
    .max(120, "Tên lớp tối đa 120 ký tự."),
  maxCapacity: z.coerce
    .number()
    .int("Sĩ số tối đa phải là số nguyên.")
    .min(1, "Sĩ số tối đa phải lớn hơn hoặc bằng 1.")
    .max(1000, "Sĩ số tối đa tối đa là 1000.")
    .default(60),
  isOpen: z.boolean().optional().default(true),
  teacherId: z.string().optional().nullable(),
});

export async function GET() {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const classes = await prisma.class.findMany({
    orderBy: [{ code: "asc" }],
    include: {
      teacher: { select: { id: true, fullName: true, username: true } },
      enrollments: {
        include: {
          student: {
            select: {
              id: true,
              fullName: true,
              username: true,
              status: true,
              role: true,
            },
          },
        },
      },
      _count: { select: { enrollments: true, examAssignments: true } },
    },
  });

  const formatted = classes.map((c) => {
    const students = c.enrollments
      .map((e) => e.student)
      .filter((s) => s.role === "STUDENT")
      .sort((a, b) => a.username.localeCompare(b.username));

    return {
      id: c.id,
      code: c.code,
      name: c.name,
      teacherId: c.teacherId,
      maxCapacity: c.maxCapacity,
      isOpen: c.isOpen,
      isMyClass: c.teacherId === guard.user.id,
      teacher: c.teacher,
      _count: {
        enrollments: students.length,
        examAssignments: c._count.examAssignments,
      },
      students,
    };
  });

  return NextResponse.json({ classes: formatted });
}

export async function POST(request: Request) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  const parsed = createCourseClassSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu lớp học phần không hợp lệ." },
      { status: 400 }
    );
  }

  const code = normalizeClassCode(parsed.data.code);
  const existing = await prisma.class.findUnique({ where: { code } });
  if (existing) {
    return NextResponse.json(
      { error: `Mã lớp học phần "${code}" đã tồn tại.` },
      { status: 409 }
    );
  }

  const teacherId =
    guard.user.role === "ADMIN" && parsed.data.teacherId !== undefined
      ? parsed.data.teacherId || null
      : guard.user.id;

  const created = await prisma.class.create({
    data: {
      code,
      name: parsed.data.name,
      maxCapacity: parsed.data.maxCapacity,
      isOpen: parsed.data.isOpen,
      teacherId,
    },
    include: {
      teacher: { select: { id: true, fullName: true, username: true } },
      _count: { select: { enrollments: true, examAssignments: true } },
    },
  });

  revalidateTag("classes", { expire: 0 });
  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "TEACHER_CREATE_CLASS",
    detail: `Tạo lớp học phần ${created.code} (sĩ số tối đa: ${created.maxCapacity})`,
    ipAddress: extractClientIp(request),
  });

  return NextResponse.json(
    {
      class: {
        ...created,
        isMyClass: created.teacherId === guard.user.id,
        students: [],
      },
      message: `Đã tạo lớp học phần ${created.code} thành công!`,
    },
    { status: 201 }
  );
}
