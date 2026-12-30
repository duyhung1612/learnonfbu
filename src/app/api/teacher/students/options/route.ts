import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";

const MAX_OPTIONS = 50;

export async function GET(request: Request) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim().slice(0, 80);

  const students = await prisma.user.findMany({
    where: {
      role: "STUDENT",
      status: "ACTIVE",
      isTestAccount: false,
      deletedAt: null,
      ...(guard.user.role === "ADMIN"
        ? {}
        : {
            enrollments: {
              some: {
                approvalStatus: "APPROVED",
                class: { teacherId: guard.user.id },
              },
            },
          }),
      ...(q
        ? {
            OR: [
              { username: { contains: q, mode: "insensitive" } },
              { fullName: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: { username: "asc" },
    take: MAX_OPTIONS,
    select: { id: true, fullName: true, username: true },
  });

  return NextResponse.json(
    { students, truncated: students.length === MAX_OPTIONS },
    { headers: { "Cache-Control": "no-store" } }
  );
}
