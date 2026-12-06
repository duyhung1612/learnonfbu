import { prisma } from "@/lib/db/prisma";

export async function recordAccessLog(params: {
  userId?: string | null;
  username: string;
  action: string;
  examId?: string | null;
  detail?: string | null;
  ipAddress?: string | null;
}) {
  try {
    await prisma.accessLog.create({
      data: {
        userId: params.userId ?? null,
        username: params.username,
        action: params.action,
        examId: params.examId ?? null,
        detail: params.detail ?? null,
        ipAddress: params.ipAddress ?? null,
      },
    });
  } catch (err) {
    console.error("Failed to record access log:", err);
  }
}

export function extractClientIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || null;
  }
  return request.headers.get("x-real-ip");
}
