import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  isAnnouncementActiveAt,
  matchesAnnouncementAudience,
} from "@/lib/announcements";
import { getUserAudienceContext } from "@/lib/announcements-server";

const bodySchema = z.object({
  ack: z.boolean().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  if (!id || id.length > 100) {
    return NextResponse.json(
      { error: "Mã thông báo không hợp lệ." },
      { status: 400 }
    );
  }

  const rawBody = await request.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(rawBody);
  const wantsAck = Boolean(parsed.success && parsed.data.ack);

  const announcement = await prisma.announcement.findUnique({
    where: { id },
    select: {
      id: true,
      isActive: true,
      startsAt: true,
      endsAt: true,
      targetType: true,
      targetClassId: true,
      targetSubject: true,
      requireAck: true,
      contentVersion: true,
    },
  });

  if (!announcement || !isAnnouncementActiveAt(announcement)) {
    return NextResponse.json(
      { error: "Thông báo không tồn tại hoặc đã hết hạn." },
      { status: 404 }
    );
  }

  if (announcement.targetType !== "ALL") {
    const audienceCtx =
      announcement.targetType === "CLASS" || announcement.targetType === "SUBJECT"
        ? await getUserAudienceContext({
            userId: guard.user.id,
            role: guard.user.role,
          })
        : { role: guard.user.role, activeClassIds: [], activeSubjects: [] };

    if (!matchesAnnouncementAudience(announcement, audienceCtx)) {
      return NextResponse.json(
        { error: "Bạn không thuộc đối tượng nhận thông báo này." },
        { status: 403 }
      );
    }
  }

  const now = new Date();
  const existing = await prisma.announcementReceipt.findUnique({
    where: {
      announcementId_userId: {
        announcementId: announcement.id,
        userId: guard.user.id,
      },
    },
    select: {
      readAt: true,
      ackedAt: true,
    },
  });

  const nextReadAt = existing?.readAt ?? now;
  const nextAckedAt = wantsAck ? existing?.ackedAt ?? now : existing?.ackedAt ?? null;

  const receipt = await prisma.announcementReceipt.upsert({
    where: {
      announcementId_userId: {
        announcementId: announcement.id,
        userId: guard.user.id,
      },
    },
    create: {
      announcementId: announcement.id,
      userId: guard.user.id,
      readAt: nextReadAt,
      ackedAt: nextAckedAt,
      lastSeenVersion: announcement.contentVersion,
    },
    update: {
      readAt: nextReadAt,
      ...(wantsAck ? { ackedAt: nextAckedAt } : {}),
      lastSeenVersion: announcement.contentVersion,
    },
    select: {
      readAt: true,
      ackedAt: true,
    },
  });

  return NextResponse.json(
    {
      ok: true,
      readAt: receipt.readAt ? receipt.readAt.toISOString() : null,
      ackedAt: receipt.ackedAt ? receipt.ackedAt.toISOString() : null,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
