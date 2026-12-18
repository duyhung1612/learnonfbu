import { NextResponse } from "next/server";
import { guardApi } from "@/lib/auth/api-guard";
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

  const result = await queryTeacherStudentsPage({
    viewerId: guard.user.id,
    isAdmin: guard.user.role === "ADMIN",
    ...parsed,
  });

  return NextResponse.json(result, {
    headers: { "Cache-Control": "no-store" },
  });
}
