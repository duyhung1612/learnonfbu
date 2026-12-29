import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  diffInclusiveDays,
  getTodayVietnamDateKey,
  isValidDateKey,
  MAX_CUSTOM_RANGE_DAYS,
  shiftVietnamDateKey,
  type DailySubmissionPoint,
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

  // Đếm trực tiếp theo ngày giờ Việt Nam trong PostgreSQL (tối đa 90 dòng thay vì tải toàn bộ lượt nộp)
  const dailyRows = await prisma.$queryRaw<
    Array<{ dateKey: string; cnt: number }>
  >(Prisma.sql`
    SELECT
      to_char(a."submittedAt" AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS "dateKey",
      COUNT(*)::int AS "cnt"
    FROM "Attempt" a
    INNER JOIN "User" u ON u."id" = a."studentId"
    ${
      isAdmin
        ? Prisma.empty
        : Prisma.sql`INNER JOIN "Exam" e ON e."id" = a."examId"`
    }
    WHERE a."deletedAt" IS NULL
      AND a."status" <> 'IN_PROGRESS'
      AND a."submittedAt" >= ${startUtc}::timestamptz
      AND a."submittedAt" <= ${endUtc}::timestamptz
      AND u."isTestAccount" = false
      AND u."deletedAt" IS NULL
      ${
        isAdmin
          ? Prisma.empty
          : Prisma.sql`AND (
              e."creatorId" = ${guard.user.id}
              OR EXISTS (
                SELECT 1 FROM "ExamCollaborator" ec
                WHERE ec."examId" = e."id" AND ec."teacherId" = ${guard.user.id}
              )
            )`
      }
    GROUP BY 1
  `);

  const countMap = new Map<string, number>();
  for (const row of dailyRows) {
    countMap.set(row.dateKey, Number(row.cnt) || 0);
  }

  const totalDays = Math.min(Math.max(inclusiveDays, 1), MAX_CUSTOM_RANGE_DAYS);
  const series: DailySubmissionPoint[] = [];
  for (let i = 0; i < totalDays; i++) {
    const key = shiftVietnamDateKey(fromKey, i);
    const [yyyy, mm, dd] = key.split("-");
    series.push({
      dateKey: key,
      label: `${dd}/${mm}`,
      fullDate: `${dd}/${mm}/${yyyy}`,
      count: countMap.get(key) || 0,
    });
  }
  const total = series.reduce((sum, pt) => sum + pt.count, 0);

  return NextResponse.json({
    fromKey,
    toKey,
    total,
    series,
  });
}
