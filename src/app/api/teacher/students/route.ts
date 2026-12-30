import { NextResponse } from "next/server";
import { guardApi } from "@/lib/auth/api-guard";
import { prisma } from "@/lib/db/prisma";
import { canUserManageClass } from "@/lib/class-service";
import {
  parseTeacherStudentsParams,
  queryTeacherStudentsPage,
} from "@/lib/teacher-students-query";

export async function GET(request: Request) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const parsed = parseTeacherStudentsParams({
    classId: searchParams.get("classId"),
    q: searchParams.get("q"),
    status: searchParams.get("status"),
    scoreBand: searchParams.get("scoreBand"),
    sort: searchParams.get("sort"),
    page: searchParams.get("page"),
    pageSize: searchParams.get("pageSize"),
  });

  if (guard.user.role !== "ADMIN" && parsed.scopeClassId !== "ALL") {
    if (parsed.scopeClassId === "__UNENROLLED__") {
      return NextResponse.json(
        { error: "Bạn chỉ được xem danh sách sinh viên thuộc lớp mình phụ trách." },
        { status: 403 }
      );
    }
    const targetCls = await prisma.class.findUnique({
      where: { id: parsed.scopeClassId },
      select: { id: true, teacherId: true },
    });
    if (!targetCls || !canUserManageClass(guard.user, targetCls)) {
      return NextResponse.json(
        { error: "Bạn không có quyền xem danh sách sinh viên của lớp không phụ trách." },
        { status: 403 }
      );
    }
  }

  const result = await queryTeacherStudentsPage({
    viewerId: guard.user.id,
    isAdmin: guard.user.role === "ADMIN",
    ...parsed,
  });

  return NextResponse.json(result, {
    headers: { "Cache-Control": "no-store" },
  });
}
