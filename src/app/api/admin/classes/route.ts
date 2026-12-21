import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";

import {
  normalizeClassCode,
  VISIBLE_ENROLLMENT_COUNT_SELECT,
} from "@/lib/class-service";

const createClassSchema = z.object({
  code: z.string().trim().min(2, "Mã lớp phải có ít nhất 2 ký tự."),
  name: z.string().trim().min(2, "Tên lớp phải có ít nhất 2 ký tự."),
  teacherId: z.string().optional().nullable(),
  maxCapacity: z.coerce
    .number()
    .int("Sĩ số tối đa phải là số nguyên.")
    .min(1)
    .max(1000, "Sĩ số tối đa là 1000 sinh viên mỗi lớp.")
    .optional()
    .default(1000),
  isOpen: z.boolean().optional().default(true),
});

export async function GET() {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const classes = await prisma.class.findMany({
    orderBy: { code: "asc" },
    include: {
      teacher: { select: { id: true, fullName: true, username: true } },
      _count: {
        select: {
          ...VISIBLE_ENROLLMENT_COUNT_SELECT,
          examAssignments: { where: { exam: { deletedAt: null } } },
        },
      },
    },
  });

  return NextResponse.json({ classes });
}

export async function POST(request: Request) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  const parsed = createClassSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu lớp học không hợp lệ." },
      { status: 400 }
    );
  }

  const code = normalizeClassCode(parsed.data.code);
  const existing = await prisma.class.findUnique({ where: { code } });
  if (existing) {
    return NextResponse.json(
      { error: `Mã lớp "${code}" đã tồn tại.` },
      { status: 409 }
    );
  }

  const created = await prisma.class.create({
    data: {
      code,
      name: parsed.data.name,
      teacherId: parsed.data.teacherId || null,
      maxCapacity: parsed.data.maxCapacity,
      isOpen: parsed.data.isOpen,
    },
    include: {
      teacher: { select: { id: true, fullName: true, username: true } },
      _count: {
        select: {
          ...VISIBLE_ENROLLMENT_COUNT_SELECT,
          examAssignments: { where: { exam: { deletedAt: null } } },
        },
      },
    },
  });

  revalidateCacheTagsNow(
    CACHE_TAGS.classes,
    CACHE_TAGS.publicClasses,
    CACHE_TAGS.registerClasses,
    CACHE_TAGS.homePublic
  );
  return NextResponse.json({ class: created }, { status: 201 });
}
