import { NextResponse } from "next/server";
import { guardApi } from "@/lib/auth/api-guard";
import { loadApprovalsDashboardData } from "@/lib/approvals";

export async function GET() {
  const guard = await guardApi(["ADMIN", "TEACHER"]);
  if (!guard.ok) return guard.response;

  const data = await loadApprovalsDashboardData({
    id: guard.user.id,
    role: guard.user.role,
  });

  return NextResponse.json(data, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
