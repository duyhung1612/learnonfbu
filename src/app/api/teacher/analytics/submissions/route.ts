import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  buildDailySubmissionSeriesForRange,
  diffInclusiveDays,
  getTodayVietnamDateKey,
  isValidDateKey,
  MAX_CUSTOM_RANGE_DAYS,
} from "@/lib/dashboard-analytics";

export async function GET(request: Request) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const fromKey = searchParams.get("from")?.trim() || "";
  const rawToKey = searchParams.get("to")?.trim() || "";

  if (!isValidDateKey(fromKey) || !isValidDateKey(rawToKey)) {
    return NextResponse.json(
      { error: "Định dạng ngày không hợp lệ." },
      { status: 400 }
    );
  }

  const todayKey = getTodayVietnamDateKey();
  const toKey = rawToKey > todayKey ? todayKey : rawToKey;

  if (fromKey > toKey) {
    return NextResponse.json(
      { error: "Ngày bắt đầu phải trước hoặc bằng ngày kết thúc." },
      { status: 400 }
    );
  }

  const inclusiveDays = diffInclusiveDays(fromKey, toKey);
  if (inclusiveDays > MAX_CUSTOM_RANGE_DAYS) {
    return NextResponse.json(
      { error: "Vui lòng chọn khoảng thời gian tối đa 90 ngày." },
      { status: 400 }
    );
  }

  const startUtc = new Date(`${fromKey}T00:00:00.000+07:00`);
  const endUtc = new Date(`${toKey}T23:59:59.999+07:00`);
  const isAdmin = guard.user.role === "ADMIN";

  const attempts = await prisma.attempt.findMany({
    where: {
      deletedAt: null,
      status: { not: "IN_PROGRESS" },
      submittedAt: { gte: startUtc, lte: endUtc },
      student: { isTestAccount: false },
      ...(isAdmin
        ? {}
        : {
            exam: {
              OR: [
                { creatorId: guard.user.id },
                { collaborators: { some: { teacherId: guard.user.id } } },
              ],
            },
          }),
    },
    select: { submittedAt: true },
  });

  const series = buildDailySubmissionSeriesForRange(attempts, fromKey, toKey);
  const total = series.reduce((sum, pt) => sum + pt.count, 0);

  return NextResponse.json({
    fromKey,
    toKey,
    total,
    series,
  });
}
