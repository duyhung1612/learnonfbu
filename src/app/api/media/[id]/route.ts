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
  quizAnswerIndex: z.number().int().min(0).max(5).optional(),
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

  const media = await prisma.mediaResource.findUnique({
    where: { id },
    include: { creator: { select: { role: true } } },
  });
  if (!media) {
    return NextResponse.json({ error: "Không tìm thấy mục này." }, { status: 404 });
  }

  const d = parsed.data;
  if (d.approvalStatus !== undefined) {
    if (guard.user.role === "STUDENT") {
      return NextResponse.json(
        { error: "Chỉ giảng viên hoặc quản trị viên mới có quyền duyệt link chia sẻ." },
        { status: 403 }
      );
    }
    if (
      guard.user.role === "TEACHER" &&
      media.createdById !== guard.user.id &&
      media.creator.role !== "STUDENT"
    ) {
      return NextResponse.json(
        { error: "Bạn không có quyền thay đổi trạng thái tài liệu do Quản trị viên hoặc giảng viên khác tạo." },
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

  if (media.approvalStatus !== "APPROVED") {
    return NextResponse.json(
      {
        error:
          "Tài liệu này cần được giảng viên duyệt hiển thị trước khi luyện tập và nhận Điểm Chăm.",
      },
      { status: 400 }
    );
  }

  const existingPractice = await prisma.mediaPracticeLog.findUnique({
    where: { userId_mediaId: { userId: guard.user.id, mediaId: id } },
    select: {
      quizPassed: true,
      ownSentence: true,
      quizAttempts: true,
      lastQuizAttemptAt: true,
    },
  });

  const quizOpts = Array.isArray(media.quizOptions) ? media.quizOptions : [];
  const hasQuiz = Boolean(
    media.quizQuestion &&
      quizOpts.length >= 2 &&
      typeof media.quizCorrectIndex === "number"
  );

  const now = new Date();
  const windowActive =
    existingPractice?.lastQuizAttemptAt &&
    now.getTime() - existingPractice.lastQuizAttemptAt.getTime() < 15 * 60 * 1000;
  const activeWrongAttempts = windowActive
    ? existingPractice?.quizAttempts ?? 0
    : 0;

  let quizCorrectThisCall: boolean | null = null;
  let quizAlreadyPassed = false;
  let effectiveQuizPassed = Boolean(existingPractice?.quizPassed);
  let nextQuizAttempts = activeWrongAttempts;
  let nextLastQuizAt = existingPractice?.lastQuizAttemptAt ?? null;

  if (hasQuiz) {
    if (typeof d.quizAnswerIndex === "number") {
      if (effectiveQuizPassed) {
        quizAlreadyPassed = true;
      } else {
        if (activeWrongAttempts >= 3) {
          return NextResponse.json(
            {
              error:
                "Bạn đã thử sai quá 3 lần cho câu kiểm tra hiểu này. Vui lòng xem lại nội dung và thử lại sau 15 phút.",
            },
            { status: 429 }
          );
        }
        quizCorrectThisCall = d.quizAnswerIndex === media.quizCorrectIndex;
        effectiveQuizPassed = quizCorrectThisCall;
        nextQuizAttempts = quizCorrectThisCall ? 0 : activeWrongAttempts + 1;
        nextLastQuizAt = now;
      }
    }
  } else {
    effectiveQuizPassed = true;
  }

  const steps = Array.from(new Set(d.completedSteps || [])).sort((a, b) => a - b);
  const nextSentence =
    d.ownSentence !== undefined
      ? d.ownSentence
      : existingPractice?.ownSentence || "";

  const practice = await prisma.mediaPracticeLog.upsert({
    where: {
      userId_mediaId: { userId: guard.user.id, mediaId: id },
    },
    update: {
      completedSteps: steps as unknown as Prisma.InputJsonValue,
      quizPassed: effectiveQuizPassed,
      quizAttempts: nextQuizAttempts,
      ...(nextLastQuizAt ? { lastQuizAttemptAt: nextLastQuizAt } : {}),
      ...(d.ownSentence !== undefined ? { ownSentence: d.ownSentence } : {}),
    },
    create: {
      userId: guard.user.id,
      mediaId: id,
      completedSteps: steps as unknown as Prisma.InputJsonValue,
      ownSentence: d.ownSentence || null,
      quizPassed: effectiveQuizPassed,
      quizAttempts: nextQuizAttempts,
      lastQuizAttemptAt: nextLastQuizAt,
    },
  });

  let awardedPoints = 0;
  let cappedOut = false;
  const sentenceQualified = nextSentence.trim().length >= 8;
  const shouldAwardForFirstQuizPass =
    hasQuiz &&
    quizCorrectThisCall === true &&
    !quizAlreadyPassed &&
    guard.user.role === "STUDENT";
  const shouldAwardForNonQuizCompletion =
    !hasQuiz &&
    steps.length === 4 &&
    sentenceQualified &&
    guard.user.role === "STUDENT";

  if (shouldAwardForFirstQuizPass || shouldAwardForNonQuizCompletion) {
    const grant = await awardDiligencePoints(prisma, {
      userId: guard.user.id,
      source: "PRACTICE",
      points: 5,
      refId: `media_${id}`,
      note: shouldAwardForFirstQuizPass
        ? `Hoàn thành Mini Quiz: ${media.title}`
        : `Hoàn tất 4 bước học & kiểm tra: ${media.title}`,
      updateStreak: true,
    });
    awardedPoints = grant.awarded;
    cappedOut = grant.cappedOut;
  }

  return NextResponse.json({
    practice,
    awardedPoints,
    cappedOut,
    quizPassed: effectiveQuizPassed,
    quizAlreadyPassed,
    hasQuiz,
    quizCorrect: quizCorrectThisCall,
    needsQuizToAward: hasQuiz
      ? !effectiveQuizPassed && steps.length === 4
      : steps.length === 4 && !sentenceQualified,
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const media = await prisma.mediaResource.findUnique({
    where: { id },
    include: { creator: { select: { role: true } } },
  });
  if (!media) {
    return NextResponse.json({ error: "Không tìm thấy mục này." }, { status: 404 });
  }

  if (guard.user.role === "STUDENT" && media.createdById !== guard.user.id) {
    return NextResponse.json({ error: "Không có quyền xóa mục này." }, { status: 403 });
  }
  if (
    guard.user.role === "TEACHER" &&
    media.createdById !== guard.user.id &&
    media.creator.role !== "STUDENT"
  ) {
    return NextResponse.json(
      { error: "Chỉ Quản trị viên hoặc người tạo mới có quyền xóa tài liệu này." },
      { status: 403 }
    );
  }

  await prisma.mediaResource.delete({ where: { id } });
  return NextResponse.json({ deleted: true });
}
