import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/auth/api-guard";
import { prisma } from "@/lib/db/prisma";
import {
  loadAdminPresenceSnapshot,
  type PresenceRoleFilter,
  type PresenceStatusFilter,
} from "@/lib/presence";

const VALID_ROLES = new Set<PresenceRoleFilter>([
  "STUDENT",
  "ALL",
  "TEACHER",
  "ADMIN",
]);
const VALID_STATUSES = new Set<PresenceStatusFilter>([
  "all",
  "online",
  "offline",
]);

export async function GET(request: NextRequest) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  await prisma.user
    .update({
      where: { id: guard.user.id },
      data: {
        lastActiveAt: new Date(),
        lastOfflineAt: null,
      },
      select: { id: true },
    })
    .catch(() => null);

  const params = request.nextUrl.searchParams;
  const rawRole = (params.get("role") || "STUDENT").toUpperCase();
  const rawStatus = (params.get("status") || "all").toLowerCase();
  const classId = (params.get("classId") || "").trim();
  const q = (params.get("q") || "").trim().slice(0, 100);

  const role: PresenceRoleFilter = VALID_ROLES.has(rawRole as PresenceRoleFilter)
    ? (rawRole as PresenceRoleFilter)
    : "STUDENT";
  const status: PresenceStatusFilter = VALID_STATUSES.has(
    rawStatus as PresenceStatusFilter
  )
    ? (rawStatus as PresenceStatusFilter)
    : "all";

  const snapshot = await loadAdminPresenceSnapshot({
    role,
    status,
    classId,
    q,
  });

  return NextResponse.json(snapshot, {
    headers: { "Cache-Control": "no-store" },
  });
}
