import { NextResponse } from "next/server";
import { guardApiLite } from "@/lib/auth/api-guard";
import { getTodayVietnamDateKey } from "@/lib/dashboard-analytics";
import { validateTeacherAnalyticsRange } from "@/lib/teacher-dashboard-analytics";
import { loadAdminDashboardRangeData } from "@/lib/admin-dashboard-server";

export async function GET(request: Request) {
  const guard = await guardApiLite(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const todayKey = getTodayVietnamDateKey();
  const validated = validateTeacherAnalyticsRange(
    searchParams.get("from") || "",
    searchParams.get("to") || "",
    todayKey
  );

  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  const data = await loadAdminDashboardRangeData({
    userId: guard.user.id,
    fromKey: validated.fromKey,
    toKey: validated.toKey,
  });

  return NextResponse.json(data);
}
