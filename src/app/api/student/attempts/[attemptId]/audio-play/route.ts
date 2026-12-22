import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApiLite } from "@/lib/auth/api-guard";
import { buildOpaqueAudioToken } from "@/lib/attempt-service";
import {
  burstRateLimitResponse,
  consumeLocalMemoryRateLimit,
} from "@/lib/rate-limit";

const MAX_AUDIO_PLAYS = 2;
const MIN_ACTIVE_PLAY_WINDOW_MS = 2 * 60 * 1000; // Tối thiểu 2 phút
const MAX_ACTIVE_PLAY_WINDOW_MS = 12 * 60 * 1000; // Trần an toàn 12 phút

function computeActivePlayWindowMs(
  audioFileSize: number | null | undefined,
  audioMimeType: string | null | undefined
): number {
  if (!audioFileSize || audioFileSize <= 0) {
    return MIN_ACTIVE_PLAY_WINDOW_MS;
  }
  const mime = (audioMimeType || "").toLowerCase();
  const isWav = mime.includes("wav");
  const estimatedBytesPerSecond = isWav ? 88_000 : 12_000;
  const estimatedDurationMs = Math.ceil((audioFileSize / estimatedBytesPerSecond) * 1000);
  const withPauseBuffer = estimatedDurationMs + 60_000;
  return Math.max(
    MIN_ACTIVE_PLAY_WINDOW_MS,
    Math.min(MAX_ACTIVE_PLAY_WINDOW_MS, withPauseBuffer)
  );
}

const audioPlaySchema = z
  .object({
    audioKey: z.string().trim().min(1).optional(),
    questionId: z.string().trim().min(1).optional(),
  })
  .refine((d) => Boolean(d.questionId || d.audioKey), {
    message: "Thiếu mã câu hỏi hoặc tệp nghe.",
  });

async function resolveListeningAudioQuestion(params: {
  attemptId: string;
  examId: string;
  questionId?: string;
  audioKey?: string;
}) {
  if (params.questionId) {
    const q = await prisma.question.findFirst({
      where: {
        id: params.questionId,
        examId: params.examId,
        questionType: "LISTENING",
        audioFileKey: { not: null },
      },
      select: {
        id: true,
        audioFileKey: true,
        audioFileSize: true,
        audioMimeType: true,
      },
    });
    if (!q?.audioFileKey) return null;
    if (params.audioKey) {
      const opaque = buildOpaqueAudioToken(params.attemptId, q.audioFileKey);
      if (params.audioKey !== opaque && params.audioKey !== q.audioFileKey) {
        return null;
      }
    }
    return {
      id: q.id,
      audioFileKey: q.audioFileKey,
      audioFileSize: q.audioFileSize,
      audioMimeType: q.audioMimeType,
    };
  }
  if (!params.audioKey) return null;
  const q = await prisma.question.findFirst({
    where: {
      examId: params.examId,
      questionType: "LISTENING",
      audioFileKey: params.audioKey,
    },
    select: {
      id: true,
      audioFileKey: true,
      audioFileSize: true,
      audioMimeType: true,
    },
  });
  if (!q?.audioFileKey) return null;
  return {
    id: q.id,
    audioFileKey: q.audioFileKey,
    audioFileSize: q.audioFileSize,
    audioMimeType: q.audioMimeType,
  };
}

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApiLite(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const burst = consumeLocalMemoryRateLimit({
    key: `audio_play:${guard.user.id}`,
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn thao tác phát file nghe quá nhanh. Vui lòng đợi vài giây rồi thử lại.",
      burst.retryAfterSeconds
    );
  }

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
      deletedAt: true,
    },
  });

  if (!attempt || attempt.deletedAt) {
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

  const validQuestion = await resolveListeningAudioQuestion({
    attemptId: attempt.id,
    examId: attempt.examId,
    questionId: parsed.data.questionId,
    audioKey: parsed.data.audioKey,
  });

  if (!validQuestion) {
    return NextResponse.json(
      { error: "File nghe không thuộc bài kiểm tra này." },
      { status: 400 }
    );
  }

  const questionKey = parsed.data.questionId || "";
  const resolvedAudioKey = validQuestion.audioFileKey;
  const activeUntil = new Date(
    Date.now() +
      computeActivePlayWindowMs(
        validQuestion.audioFileSize,
        validQuestion.audioMimeType
      )
  );

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.attemptAudioPlay.findUnique({
      where: {
        attemptId_audioKey_questionKey: {
          attemptId: attempt.id,
          audioKey: resolvedAudioKey,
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
        audioKey: resolvedAudioKey,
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
  const guard = await guardApiLite(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const { attemptId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = audioPlaySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }

  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: { id: true, examId: true, studentId: true, deletedAt: true },
  });
  if (!attempt || attempt.deletedAt || attempt.studentId !== guard.user.id) {
    return NextResponse.json({ error: "Không có quyền." }, { status: 403 });
  }

  const validQuestion = await resolveListeningAudioQuestion({
    attemptId: attempt.id,
    examId: attempt.examId,
    questionId: parsed.data.questionId,
    audioKey: parsed.data.audioKey,
  });
  if (!validQuestion) {
    return NextResponse.json({ ok: true });
  }

  const questionKey = parsed.data.questionId || "";
  await prisma.attemptAudioPlay.updateMany({
    where: {
      attemptId,
      audioKey: validQuestion.audioFileKey,
      questionKey,
    },
    data: { activePlayExpiresAt: null },
  });

  return NextResponse.json({ ok: true });
}
