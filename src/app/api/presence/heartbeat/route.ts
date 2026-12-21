import { NextRequest, NextResponse } from "next/server";
import { guardApiLite } from "@/lib/auth/api-guard";
import { prisma } from "@/lib/db/prisma";
import { sanitizePresencePath } from "@/lib/presence";

export async function POST(request: NextRequest) {
  const guard = await guardApiLite(["ADMIN", "TEACHER", "STUDENT"], {
    allowForcePasswordChange: true,
  });
  if (!guard.ok) return guard.response;

  let payload: { path?: unknown; offline?: unknown } = {};
  try {
    const rawText = await request.text();
    if (rawText.trim()) {
      const parsed = JSON.parse(rawText);
      if (parsed && typeof parsed === "object") {
        payload = parsed as { path?: unknown; offline?: unknown };
      }
    }
  } catch {
    payload = {};
  }

  const cleanPath = sanitizePresencePath(payload.path);
  const isOfflineSignal = payload.offline === true;
  const now = new Date();

  try {
    await prisma.user.update({
      where: { id: guard.user.id },
      data: isOfflineSignal
        ? {
            lastOfflineAt: now,
            ...(cleanPath ? { lastActivePath: cleanPath } : {}),
          }
        : {
            lastActiveAt: now,
            lastOfflineAt: null,
            ...(cleanPath ? { lastActivePath: cleanPath } : {}),
          },
      select: { id: true },
    });
  } catch {
    // Bỏ qua lỗi ghi nhịp nhẹ để không làm gián đoạn trải nghiệm người dùng
  }

  return NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } }
  );
}
