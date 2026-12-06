import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";

const MAX_AUDIO_PLAYS = 2;

const audioPlaySchema = z.object({
  audioKey: z.string().trim().min(1),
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

  const validQuestion = await prisma.question.findFirst({
    where: {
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

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.attemptAudioPlay.findUnique({
      where: {
        attemptId_audioKey: {
          attemptId: attempt.id,
          audioKey: parsed.data.audioKey,
        },
      },
    });

    if (existing && existing.playCount >= MAX_AUDIO_PLAYS) {
      return { blocked: true, playCount: existing.playCount };
    }

    const updated = existing
      ? await tx.attemptAudioPlay.update({
          where: { id: existing.id },
          data: { playCount: { increment: 1 } },
        })
      : await tx.attemptAudioPlay.create({
          data: {
            attemptId: attempt.id,
            audioKey: parsed.data.audioKey,
            playCount: 1,
          },
        });

    return { blocked: false, playCount: updated.playCount };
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
