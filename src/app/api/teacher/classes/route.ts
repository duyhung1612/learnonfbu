import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";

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
    },
  });

  const formatted = classes.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    isMyClass: c.teacherId === guard.user.id,
    teacher: c.teacher,
    students: c.enrollments
      .map((e) => e.student)
      .filter((s) => s.role === "STUDENT")
      .sort((a, b) => a.username.localeCompare(b.username)),
  }));

  return NextResponse.json({ classes: formatted });
}
