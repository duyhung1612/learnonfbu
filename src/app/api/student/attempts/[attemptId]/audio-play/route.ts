import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";

const MAX_AUDIO_PLAYS = 2;
const ACTIVE_PLAY_WINDOW_MS = 5 * 60 * 1000;
const REFUND_GRACE_MS = 15 * 1000;

const audioPlaySchema = z.object({
  audioKey: z.string().trim().min(1),
  questionId: z.string().trim().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const { attemptId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = audioPlaySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Thiếu thông tin file nghe cần ghi nhận." },
      { status: 400 }
    );
  }

  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      studentId: true,
      examId: true,
      status: true,
      expiresAt: true,
    },
  });

  if (!attempt) {
    return NextResponse.json(
      { error: "Không tìm thấy lượt làm bài." },
      { status: 404 }
    );
  }
  if (attempt.studentId !== guard.user.id) {
    return NextResponse.json(
      { error: "Bạn không có quyền truy cập lượt làm bài này." },
      { status: 403 }
    );
  }
  if (attempt.status !== "IN_PROGRESS" || new Date() >= attempt.expiresAt) {
    return NextResponse.json(
      { error: "Lượt làm bài đã kết thúc." },
      { status: 409 }
    );
  }

  const questionKey = parsed.data.questionId || "";
  const validQuestion = await prisma.question.findFirst({
    where: {
      ...(questionKey ? { id: questionKey } : {}),
      examId: attempt.examId,
      questionType: "LISTENING",
      audioFileKey: parsed.data.audioKey,
    },
    select: { id: true },
  });

  if (!validQuestion) {
    return NextResponse.json(
      { error: "File nghe không thuộc bài kiểm tra này." },
      { status: 400 }
    );
  }

  const activeUntil = new Date(Date.now() + ACTIVE_PLAY_WINDOW_MS);

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.attemptAudioPlay.findUnique({
      where: {
        attemptId_audioKey_questionKey: {
          attemptId: attempt.id,
          audioKey: parsed.data.audioKey,
          questionKey,
        },
      },
    });

    if (existing) {
      const updatedCount = await tx.attemptAudioPlay.updateMany({
        where: {
          id: existing.id,
          playCount: { lt: MAX_AUDIO_PLAYS },
        },
        data: {
          playCount: { increment: 1 },
          activePlayExpiresAt: activeUntil,
        },
      });
      if (updatedCount.count === 0) {
        return { blocked: true, playCount: MAX_AUDIO_PLAYS };
      }
      return { blocked: false, playCount: existing.playCount + 1 };
    }

    const createdPlay = await tx.attemptAudioPlay.create({
      data: {
        attemptId: attempt.id,
        audioKey: parsed.data.audioKey,
        questionKey,
        playCount: 1,
        activePlayExpiresAt: activeUntil,
      },
    });

    return { blocked: false, playCount: createdPlay.playCount };
  });

  if (result.blocked) {
    return NextResponse.json(
      {
        error: "Đã hết lượt nghe cho file âm thanh này (tối đa 2 lượt).",
        playCount: result.playCount,
        remainingPlays: 0,
      },
      { status: 403 }
    );
  }

  return NextResponse.json({
    ok: true,
    playCount: result.playCount,
    remainingPlays: Math.max(0, MAX_AUDIO_PLAYS - result.playCount),
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const { attemptId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = audioPlaySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }

  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: { studentId: true },
  });
  if (!attempt || attempt.studentId !== guard.user.id) {
    return NextResponse.json({ error: "Không có quyền." }, { status: 403 });
  }

  const questionKey = parsed.data.questionId || "";
  await prisma.attemptAudioPlay.updateMany({
    where: {
      attemptId,
      audioKey: parsed.data.audioKey,
      questionKey,
    },
    data: { activePlayExpiresAt: null },
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const { attemptId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = audioPlaySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }

  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: { id: true, studentId: true, status: true },
  });
  if (!attempt || attempt.studentId !== guard.user.id) {
    return NextResponse.json({ error: "Không có quyền." }, { status: 403 });
  }
  if (attempt.status !== "IN_PROGRESS") {
    return NextResponse.json({ error: "Lượt làm bài đã kết thúc." }, { status: 409 });
  }

  const questionKey = parsed.data.questionId || "";
  const now = new Date();
  const minRefundEligibleExpiry = new Date(
    now.getTime() + ACTIVE_PLAY_WINDOW_MS - REFUND_GRACE_MS
  );
  const refunded = await prisma.$transaction(async (tx) => {
    const existing = await tx.attemptAudioPlay.findUnique({
      where: {
        attemptId_audioKey_questionKey: {
          attemptId: attempt.id,
          audioKey: parsed.data.audioKey,
          questionKey,
        },
      },
    });
    if (
      !existing ||
      existing.playCount <= 0 ||
      !existing.activePlayExpiresAt ||
      existing.activePlayExpiresAt <= minRefundEligibleExpiry
    ) {
      return existing?.playCount ?? 0;
    }

    const updated = await tx.attemptAudioPlay.updateMany({
      where: {
        id: existing.id,
        playCount: { gt: 0 },
        activePlayExpiresAt: { gt: minRefundEligibleExpiry },
      },
      data: {
        playCount: { decrement: 1 },
        activePlayExpiresAt: null,
      },
    });
    return updated.count > 0 ? existing.playCount - 1 : existing.playCount;
  });

  return NextResponse.json({
    ok: true,
    playCount: refunded,
    remainingPlays: Math.max(0, MAX_AUDIO_PLAYS - refunded),
  });
}
