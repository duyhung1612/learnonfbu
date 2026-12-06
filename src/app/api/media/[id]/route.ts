import { NextResponse } from "next/server";
import { MediaApprovalStatus, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { awardDiligencePoints } from "@/lib/gamification";

const patchMediaSchema = z.object({
  approvalStatus: z.nativeEnum(MediaApprovalStatus).optional(),
  completedSteps: z.array(z.number().int().min(1).max(4)).optional(),
  ownSentence: z.string().trim().max(1000).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = patchMediaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }

  const media = await prisma.mediaResource.findUnique({ where: { id } });
  if (!media) {
    return NextResponse.json({ error: "Không tìm thấy mục này." }, { status: 404 });
  }

  const d = parsed.data;
  if (d.approvalStatus !== undefined) {
    if (guard.user.role === "STUDENT") {
      return NextResponse.json(
        { error: "Chỉ giáo viên hoặc quản trị viên mới có quyền duyệt link chia sẻ." },
        { status: 403 }
      );
    }
    const updated = await prisma.mediaResource.update({
      where: { id },
      data: {
        approvalStatus: d.approvalStatus,
        approvedById: guard.user.id,
      },
    });
    return NextResponse.json({ item: updated });
  }

  const steps = Array.from(new Set(d.completedSteps || [])).sort((a, b) => a - b);
  const practice = await prisma.mediaPracticeLog.upsert({
    where: {
      userId_mediaId: { userId: guard.user.id, mediaId: id },
    },
    update: {
      completedSteps: steps as unknown as Prisma.InputJsonValue,
      ...(d.ownSentence !== undefined ? { ownSentence: d.ownSentence } : {}),
    },
    create: {
      userId: guard.user.id,
      mediaId: id,
      completedSteps: steps as unknown as Prisma.InputJsonValue,
      ownSentence: d.ownSentence || null,
    },
  });

  let awardedPoints = 0;
  if (steps.length === 4 && guard.user.role === "STUDENT") {
    const grant = await awardDiligencePoints(prisma, {
      userId: guard.user.id,
      source: "PRACTICE",
      points: 5,
      refId: `media_${id}`,
      note: `Hoàn tất 4 bước học: ${media.title}`,
      updateStreak: true,
    });
    awardedPoints = grant.awarded;
  }

  return NextResponse.json({ practice, awardedPoints });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const media = await prisma.mediaResource.findUnique({ where: { id } });
  if (!media) {
    return NextResponse.json({ error: "Không tìm thấy mục này." }, { status: 404 });
  }

  if (guard.user.role === "STUDENT" && media.createdById !== guard.user.id) {
    return NextResponse.json({ error: "Không có quyền xóa mục này." }, { status: 403 });
  }

  await prisma.mediaResource.delete({ where: { id } });
  return NextResponse.json({ deleted: true });
}
