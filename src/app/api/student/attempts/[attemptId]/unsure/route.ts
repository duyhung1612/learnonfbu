import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { isAttemptHardExpired } from "@/lib/grading";
import { parseStringArrayJson } from "@/lib/premium-shuffle";
import {
  burstRateLimitResponse,
  consumeLocalMemoryRateLimit,
} from "@/lib/rate-limit";

const unsureSchema = z.object({
  questionId: z.string().min(1),
  unsure: z.boolean(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  if (!guard.user.isPremium) {
    return NextResponse.json(
      { error: "Bạn không có quyền sử dụng tính năng này." },
      { status: 403 }
    );
  }

  const burst = consumeLocalMemoryRateLimit({
    key: `attempt_unsure:${guard.user.id}`,
    maxRequests: 60,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn thao tác quá nhanh. Vui lòng đợi vài giây rồi thử lại.",
      burst.retryAfterSeconds
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = unsureSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dữ liệu đánh dấu câu chưa chắc không hợp lệ." },
      { status: 400 }
    );
  }

  const { attemptId } = await context.params;
  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      studentId: true,
      examId: true,
      status: true,
      startedAt: true,
      expiresAt: true,
      deletedAt: true,
      unsureQuestionIds: true,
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
      { error: "Bạn không có quyền sửa bài làm của người khác." },
      { status: 403 }
    );
  }
  if (attempt.status !== "IN_PROGRESS" || isAttemptHardExpired(attempt)) {
    return NextResponse.json(
      { error: "Lượt làm bài đã kết thúc." },
      { status: 409 }
    );
  }

  const question = await prisma.question.findFirst({
    where: { id: parsed.data.questionId, examId: attempt.examId },
    select: { id: true },
  });
  if (!question) {
    return NextResponse.json(
      { error: "Câu hỏi không thuộc bài kiểm tra này." },
      { status: 400 }
    );
  }

  const currentSet = new Set(parseStringArrayJson(attempt.unsureQuestionIds));
  if (parsed.data.unsure) {
    currentSet.add(question.id);
  } else {
    currentSet.delete(question.id);
  }
  const nextList = Array.from(currentSet);

  await prisma.attempt.update({
    where: { id: attempt.id },
    data: { unsureQuestionIds: nextList },
  });

  return NextResponse.json({
    ok: true,
    unsureQuestionIds: nextList,
  });
}

