import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  canUserManageClass,
  mapAndSortClassStudents,
  normalizeClassCode,
  VISIBLE_ENROLLMENT_COUNT_SELECT,
} from "@/lib/class-service";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";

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
  maxCapacity: z.preprocess(
    (val) => {
      if (val === undefined || val === null || val === "") return 1000;
      return Number(val);
    },
    z
      .number({ message: "Sĩ số tối đa phải là số nguyên lớn hơn 0" })
      .refine(
        (n) => Number.isInteger(n) && n >= 1,
        "Sĩ số tối đa phải là số nguyên lớn hơn 0"
      )
      .refine((n) => n <= 1000, "Sĩ số tối đa tối đa là 1000.")
  ),
  isOpen: z.boolean().optional().default(true),
  teacherId: z.string().optional().nullable(),
});

export async function GET() {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const classes = await prisma.class.findMany({
    where: guard.user.role === "ADMIN" ? undefined : { teacherId: guard.user.id },
    orderBy: [{ code: "asc" }],
    include: {
      teacher: { select: { id: true, fullName: true, username: true } },
      enrollments: {
        where: {
          approvalStatus: "APPROVED",
          student: { isTestAccount: false },
        },
        select: {
          studentOrder: true,
          student: {
            select: {
              id: true,
              fullName: true,
              username: true,
              status: true,
              role: true,
              isTestAccount: true,
            },
          },
        },
      },
      _count: {
        select: {
          ...VISIBLE_ENROLLMENT_COUNT_SELECT,
          examAssignments: { where: { exam: { deletedAt: null } } },
        },
      },
    },
  });

  const formatted = classes.map((c) => {
    const canSeeStudents = canUserManageClass(guard.user, c);
    const students = canSeeStudents ? mapAndSortClassStudents(c.enrollments) : [];

    return {
      id: c.id,
      code: c.code,
      name: c.name,
      teacherId: c.teacherId,
      maxCapacity: c.maxCapacity,
      isOpen: c.isOpen,
      materialPurchaseEnabled: c.materialPurchaseEnabled,
      materialPrice: c.materialPrice,
      materialPaymentNote: c.materialPaymentNote,
      isMyClass: c.teacherId === guard.user.id,
      teacher: c.teacher,
      _count: {
        enrollments: c._count.enrollments,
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
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      {
        error: issue?.message || "Dữ liệu lớp học phần không hợp lệ.",
        field: issue?.path?.[0] ? String(issue.path[0]) : undefined,
      },
      { status: 400 }
    );
  }

  const code = normalizeClassCode(parsed.data.code);
  const existing = await prisma.class.findUnique({ where: { code } });
  if (existing) {
    return NextResponse.json(
      { error: "Mã lớp này đã tồn tại", field: "code" },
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

  revalidateCacheTagsNow(
    CACHE_TAGS.classes,
    CACHE_TAGS.publicClasses,
    CACHE_TAGS.registerClasses,
    CACHE_TAGS.homePublic
  );
  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "TEACHER_CREATE_CLASS",
    detail: `Tạo lớp học phần ${created.code} (sĩ số tối đa: ${created.maxCapacity})`,
    ...extractClientIpInfo(request),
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
